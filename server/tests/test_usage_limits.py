"""Free users get one ayah per day with unlimited attempts on it plus a
one-time onboarding allowance; subscribers are unlimited; failed analyses
give their quota back. Offline — RevenueCat is faked."""

import pytest

from app.services.entitlements import EntitlementCheckFailedError
from app.services.usage_limits import LimitReachedError, UsageCheckUnavailableError, UsageLimiter, UsageLimits

_LIMITS = UsageLimits(
    free_ayahs_per_day=1,
    free_attempts_per_day=30,
    onboarding_free_analyses=3,
    free_analyses_per_ip_per_day=100,
    free_analyses_total_per_day=1000,
    paid_analyses_per_day=300,
    timezone="Europe/Amsterdam",
)


class _Entitlements:
    def __init__(self, active=False, fail=False):
        self.active = active
        self.fail = fail

    async def is_active(self, user_id):
        if self.fail:
            raise EntitlementCheckFailedError("down")
        return self.active


def _limiter(tmp_path, **entitlements):
    return UsageLimiter(tmp_path / "usage.sqlite3", _LIMITS, _Entitlements(**entitlements))


async def _reserve(limiter, ayah=1, ayah_end=None, onboarding=False, user="u1"):
    return await limiter.reserve(
        user_id=user, ip="1.2.3.4", surah=1, ayah_start=ayah, ayah_end=ayah_end or ayah, onboarding=onboarding
    )


async def test_free_user_gets_one_ayah_with_unlimited_attempts(tmp_path):
    limiter = _limiter(tmp_path)
    for _ in range(5):
        await _reserve(limiter, ayah=2)
    with pytest.raises(LimitReachedError, match="free ayah"):
        await _reserve(limiter, ayah=3)
    # Another user has their own free ayah.
    await _reserve(limiter, ayah=3, user="u2")


async def test_flow_needs_a_subscription(tmp_path):
    with pytest.raises(LimitReachedError, match="Flowing"):
        await _reserve(_limiter(tmp_path), ayah=1, ayah_end=3)


async def test_onboarding_is_free_once_and_does_not_use_the_daily_ayah(tmp_path):
    limiter = _limiter(tmp_path)
    for ayah in (2, 3, 4):
        await _reserve(limiter, ayah=ayah, onboarding=True)
    await _reserve(limiter, ayah=7)  # today's free ayah is still available
    with pytest.raises(LimitReachedError):
        await _reserve(limiter, ayah=5, onboarding=True)  # allowance used up


async def test_failed_analysis_gives_the_free_ayah_back(tmp_path):
    limiter = _limiter(tmp_path)
    (await _reserve(limiter, ayah=2)).release()
    await _reserve(limiter, ayah=3)


async def test_subscriber_is_unlimited(tmp_path):
    limiter = _limiter(tmp_path, active=True)
    for ayah in range(1, 8):
        await _reserve(limiter, ayah=ayah)
    await _reserve(limiter, ayah=1, ayah_end=7)


async def test_revenuecat_outage_is_not_a_paywall(tmp_path):
    limiter = _limiter(tmp_path, fail=True)
    await _reserve(limiter, ayah=2)  # free use still works
    with pytest.raises(UsageCheckUnavailableError):
        await _reserve(limiter, ayah=3)


def test_endpoint_returns_402_and_refunds_failed_analyses(tmp_path):
    import asyncio

    from fastapi.testclient import TestClient

    from app.dependencies import get_analysis_engine, get_usage_limiter
    from app.main import app
    from app.services.analysis_engine import AnalysisFailedError

    class _FailingEngine:
        async def analyze(self, **kwargs):
            raise AnalysisFailedError("reference audio unavailable")

    limiter = _limiter(tmp_path)
    app.dependency_overrides[get_usage_limiter] = lambda: limiter
    app.dependency_overrides[get_analysis_engine] = lambda: _FailingEngine()
    try:
        client = TestClient(app)
        user = {"X-User-Id": "0b6f0c52-0d0e-4a43-9a3e-5b9a2f1c7d11"}

        def post(ayah, headers=user):
            return client.post(
                "/api/v1/analyze",
                headers=headers,
                files={"audio": ("r.m4a", b"x")},
                data={"reciterId": "1", "surahNumber": "1", "ayahNumber": str(ayah)},
            )

        assert post(2, headers={}).status_code == 400
        assert post(2).status_code == 502  # failed — the free ayah is refunded
        assert post(3).status_code == 502  # so another ayah is still free
        # Today's free ayah gets used up by a successful analysis.
        asyncio.run(
            limiter.reserve(
                user_id=user["X-User-Id"], ip="testclient", surah=1, ayah_start=5, ayah_end=5, onboarding=False
            )
        )
        response = post(4)
        assert response.status_code == 402
        assert response.json()["detail"]["code"] == "limit_reached"
    finally:
        app.dependency_overrides.clear()


async def test_failed_attempt_does_not_free_the_ayah_another_attempt_used(tmp_path):
    limiter = _limiter(tmp_path)
    first = await _reserve(limiter, ayah=2)
    second = await _reserve(limiter, ayah=2)
    first.release()  # fails while the second attempt succeeds
    with pytest.raises(LimitReachedError, match="free ayah"):
        await _reserve(limiter, ayah=3)
    second.release()  # both failed, so nothing was used
    await _reserve(limiter, ayah=3)
