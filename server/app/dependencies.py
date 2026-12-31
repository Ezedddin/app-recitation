from functools import lru_cache

from app.config import settings
from app.providers.mp3quran_clip_source import Mp3QuranClipSource
from app.providers.quran_audio_provider import QuranAudioProvider
from app.providers.ummah_api_provider import UmmahApiProvider
from app.services.analysis_engine import AnalysisEngine
from app.services.entitlements import EntitlementChecker
from app.services.recitation_feedback_service import RecitationFeedbackService
from app.services.reference_feature_service import ReferenceFeatureService
from app.services.usage_limits import UsageLimiter, UsageLimits
from app.storage.reference_store import ReferenceFeatureStore


@lru_cache
def get_clip_source() -> Mp3QuranClipSource:
    return Mp3QuranClipSource(settings.audio_clip_dir)


@lru_cache
def get_provider() -> QuranAudioProvider:
    return UmmahApiProvider(get_clip_source())


@lru_cache
def get_reference_store() -> ReferenceFeatureStore:
    return ReferenceFeatureStore(settings.reference_features_dir)


@lru_cache
def get_reference_feature_service() -> ReferenceFeatureService:
    return ReferenceFeatureService(get_provider(), get_reference_store(), get_clip_source())


@lru_cache
def get_recitation_feedback_service() -> RecitationFeedbackService:
    return RecitationFeedbackService()


@lru_cache
def get_analysis_engine() -> AnalysisEngine:
    return AnalysisEngine(get_provider(), get_reference_feature_service(), get_recitation_feedback_service())


@lru_cache
def get_usage_limiter() -> UsageLimiter | None:
    if not settings.usage_limits_enabled:
        return None
    return UsageLimiter(
        settings.data_dir / "usage.sqlite3",
        UsageLimits(
            free_ayahs_per_day=settings.free_ayahs_per_day,
            free_attempts_per_day=settings.free_attempts_per_day,
            onboarding_free_analyses=settings.onboarding_free_analyses,
            free_analyses_per_ip_per_day=settings.free_analyses_per_ip_per_day,
            free_analyses_total_per_day=settings.free_analyses_total_per_day,
            paid_analyses_per_day=settings.paid_analyses_per_day,
            timezone=settings.usage_timezone,
        ),
        EntitlementChecker(settings.revenuecat_secret_key, settings.revenuecat_entitlement),
    )
