from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

SERVER_ROOT = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # Optional — UmmahAPI works anonymously; a key only raises the rate limit.
    ummahapi_key: str | None = None
    ummahapi_base_url: str = "https://ummahapi.com/api"

    # Required for the recitation score and AI feedback text. Analysis
    # requests fail with a clear error (never fake results) if this is unset.
    openai_api_key: str | None = None
    # "gpt-4o-audio-preview" (the name in most docs at build time) 404'd on
    # the account this was tested with — `gpt-audio` is what that account's
    # model list actually exposes for audio-capable chat completions.
    # Override via OPENAI_MODEL if your account differs.
    openai_model: str = "gpt-audio"
    # Low temperature for a steadier score: 5 runs on the same recording
    # spread 11 points at the default vs. 6 at 0.2. None = model default.
    openai_temperature: float | None = 0.2

    reference_features_dir: Path = SERVER_ROOT / "reference_features"
    # v2: switched pitch extraction from librosa.pyin to librosa.yin + an
    # energy-based voicing gate (pyin was ~35s per short ayah clip; yin is
    # near-instant). Bumping this deliberately regenerates references —
    # normal requests never do this automatically.
    reference_analysis_version: int = 2

    # Ayah clips cut from mp3quran full-surah audio (see mp3quran_clip_source.py).
    audio_clip_dir: Path = SERVER_ROOT / "audio_clips"

    # Usage limits (see services/usage_limits.py). The secret key is RevenueCat's
    # v1 secret API key — without it nobody counts as subscribed.
    usage_limits_enabled: bool = True
    revenuecat_secret_key: str | None = None
    revenuecat_entitlement: str = "premium"
    free_ayahs_per_day: int = 1
    # Abuse caps: free attempts on the free ayah, free analyses from one IP
    # (catches reinstall-for-a-new-ID), and fair use for subscribers.
    free_attempts_per_day: int = 30
    onboarding_free_analyses: int = 3
    free_analyses_per_ip_per_day: int = 100
    paid_analyses_per_day: int = 300
    usage_timezone: str = "Europe/Amsterdam"
    # Usage counts live here — put it on a persistent disk in production.
    data_dir: Path = SERVER_ROOT / "data"

    cors_origins: list[str] = ["*"]


settings = Settings()
