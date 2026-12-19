"""Auth settings — merge these fields into the project's existing Settings class.

The reason this is a file and not a paragraph of advice is the validator at the
bottom. A production process must refuse to start with a guessable JWT secret,
a wildcard CORS origin, or plaintext URLs. Each of those is a complete auth
bypass in exactly the environment where it matters, and none of them fails
loudly on its own — the app comes up, serves traffic, and looks fine.

Requires pydantic v2 / pydantic-settings v2.
"""
from typing import List, Optional

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Fixed rather than random so local tokens survive an autoreload. Rejected
# outright in production by the validator below.
DEV_JWT_SECRET = "dev-only-insecure-jwt-secret-do-not-use-in-production"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    ENVIRONMENT: str = "development"

    APP_URL: str = "http://localhost:3000"   # frontend origin, OAuth landing
    API_URL: str = "http://localhost:8000"   # backend origin, OAuth redirect_uri
    BACKEND_CORS_ORIGINS: List[str] = ["http://localhost:3000"]

    # --- Access tokens ---
    # Generate with: openssl rand -base64 48
    JWT_SECRET: str = ""
    JWT_ISSUER: str = "change-me"
    JWT_AUDIENCE: str = "change-me-api"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15

    # --- Sessions / refresh tokens ---
    # Sliding window per refresh...
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    # ...bounded by a hard ceiling, so an actively-refreshing session still ends.
    REFRESH_TOKEN_ABSOLUTE_EXPIRE_DAYS: int = 30
    MAX_SESSIONS_PER_USER: int = 10
    # Spent tokens are kept this long purely so replay stays detectable.
    ROTATED_SESSION_GRACE_HOURS: int = 24

    # --- Brute force ---
    MAX_FAILED_LOGINS: int = 10
    LOCKOUT_MINUTES: int = 15
    # Only enable behind a proxy you control that overwrites X-Forwarded-For.
    # Otherwise any client can forge the header and reset its own rate limit.
    TRUST_PROXY_HEADERS: bool = False
    # Unset -> per-process in-memory rate limiting (a speed bump, not a control).
    REDIS_URL: Optional[str] = None

    # --- Google OAuth ---
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT.lower() in {"production", "prod"}

    @property
    def google_oauth_configured(self) -> bool:
        return bool(self.GOOGLE_CLIENT_ID and self.GOOGLE_CLIENT_SECRET)

    @property
    def google_redirect_uri(self) -> str:
        """Must match the Authorised redirect URI in the Google Cloud console."""
        return f"{self.API_URL}/api/auth/google/callback"

    @model_validator(mode="after")
    def _enforce_production_hardening(self) -> "Settings":
        if not self.is_production:
            if not self.JWT_SECRET:
                self.JWT_SECRET = DEV_JWT_SECRET
            return self

        problems: List[str] = []

        if not self.JWT_SECRET or self.JWT_SECRET == DEV_JWT_SECRET:
            problems.append("JWT_SECRET is unset or still the development default")
        elif len(self.JWT_SECRET) < 32:
            problems.append("JWT_SECRET is shorter than 32 characters")

        if "*" in self.BACKEND_CORS_ORIGINS:
            problems.append(
                "BACKEND_CORS_ORIGINS contains '*', which browsers reject alongside "
                "allow_credentials=True — list the real origins"
            )

        # The refresh cookie is Secure in production, so a plaintext origin means
        # the browser silently never sends it and auth appears to work until the
        # first token expiry.
        for field in ("APP_URL", "API_URL"):
            if not getattr(self, field).startswith("https://"):
                problems.append(f"{field} must be https:// in production")

        if problems:
            raise ValueError(
                "Refusing to start in production:\n  - " + "\n  - ".join(problems)
            )
        return self


settings = Settings()
