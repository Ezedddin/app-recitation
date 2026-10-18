import time
from datetime import UTC, datetime

import httpx

_SUBSCRIBERS_URL = "https://api.revenuecat.com/v1/subscribers/"
# Only positive answers are cached: right after a purchase the very next
# request must see the new subscription, while an expired one lapsing a few
# minutes late is harmless.
_ACTIVE_CACHE_SECONDS = 600


class EntitlementCheckFailedError(RuntimeError):
    """RevenueCat couldn't be reached — the caller must not treat this as
    "not subscribed", or paying users would get a paywall during an outage."""


def _is_future(value: str | None) -> bool:
    if not value:
        return False
    return datetime.fromisoformat(value.replace("Z", "+00:00")) > datetime.now(UTC)


class EntitlementChecker:
    """Asks RevenueCat whether an app user has the paid entitlement. The app
    configures RevenueCat with the same anonymous user ID it sends us, so the
    purchase made through Apple/Google is attached to that ID."""

    def __init__(self, secret_key: str | None, entitlement: str) -> None:
        self._secret_key = secret_key
        self._entitlement = entitlement
        self._active_until: dict[str, float] = {}

    async def is_active(self, user_id: str) -> bool:
        if not self._secret_key:
            return False
        if self._active_until.get(user_id, 0) > time.monotonic():
            return True

        try:
            async with httpx.AsyncClient(timeout=10) as client:
                response = await client.get(
                    _SUBSCRIBERS_URL + user_id,
                    headers={"Authorization": f"Bearer {self._secret_key}"},
                )
            response.raise_for_status()
            entitlement = response.json()["subscriber"]["entitlements"].get(self._entitlement)
        except (httpx.HTTPError, KeyError, ValueError) as error:
            raise EntitlementCheckFailedError(f"Could not check subscription: {error}") from error

        active = entitlement is not None and (
            entitlement.get("expires_date") is None  # lifetime purchase
            or _is_future(entitlement.get("expires_date"))
            or _is_future(entitlement.get("grace_period_expires_date"))
        )
        if active:
            self._active_until[user_id] = time.monotonic() + _ACTIVE_CACHE_SECONDS
        return active
