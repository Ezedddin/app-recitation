import sqlite3
import threading
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from app.services.entitlements import EntitlementChecker, EntitlementCheckFailedError

_SUBSCRIBE = "Subscribe to practise every ayah without limits."
_FLOW_IS_PAID = f"Flowing recitation over several ayat is part of the subscription. {_SUBSCRIBE}"
_FREE_AYAH_USED = f"You've used today's free ayah. {_SUBSCRIBE}"
_FREE_ATTEMPTS_USED = f"You've used today's free attempts. {_SUBSCRIBE}"
_NETWORK_LIMIT = f"Too many free analyses from this network today. {_SUBSCRIBE}"

_FREE_POOL_USED = f"Free analyses are used up for everyone today. Please try again tomorrow. {_SUBSCRIBE}"

_SCHEMA = """
CREATE TABLE IF NOT EXISTS free_ayah (
    user_id TEXT, day TEXT, surah INTEGER, ayah INTEGER, attempts INTEGER,
    PRIMARY KEY (user_id, day, surah, ayah)
);
CREATE TABLE IF NOT EXISTS onboarding (user_id TEXT PRIMARY KEY, used INTEGER);
CREATE TABLE IF NOT EXISTS ip_usage (ip TEXT, day TEXT, count INTEGER, PRIMARY KEY (ip, day));
CREATE TABLE IF NOT EXISTS paid_usage (user_id TEXT, day TEXT, count INTEGER, PRIMARY KEY (user_id, day));
"""


class LimitReachedError(RuntimeError):
    """The user is out of free analyses — the app answers with the paywall."""


class UsageCheckUnavailableError(RuntimeError):
    """The subscription couldn't be verified, so we can neither allow nor
    send the user to a paywall they may already have paid for."""


@dataclass
class UsageLimits:
    free_ayahs_per_day: int
    free_attempts_per_day: int
    onboarding_free_analyses: int
    free_analyses_per_ip_per_day: int
    free_analyses_total_per_day: int
    paid_analyses_per_day: int
    timezone: str


@dataclass
class Reservation:
    """One analysis' worth of quota. `release()` gives it back when the
    analysis fails, so users never lose quota to a server error."""

    _undo: list[tuple[str, tuple]] = field(default_factory=list)
    _limiter: "UsageLimiter | None" = None

    def release(self) -> None:
        if self._limiter and self._undo:
            self._limiter._run(self._undo)
            self._undo = []


# Daily counts older than this are deleted (the privacy policy promises it).
_RETENTION_DAYS = 30


class UsageLimiter:
    """Free users get a fixed number of ayat per day (unlimited attempts on
    those, up to an abuse cap) plus a one-time onboarding allowance. Paying
    users are unlimited apart from a generous fair-use cap. Counts live in
    SQLite so they survive restarts; keep `data_dir` on a persistent disk."""

    def __init__(self, db_path: Path, limits: UsageLimits, entitlements: EntitlementChecker) -> None:
        db_path.parent.mkdir(parents=True, exist_ok=True)
        self._db = sqlite3.connect(db_path, check_same_thread=False)
        self._db.executescript(_SCHEMA)
        self._lock = threading.Lock()
        self._limits = limits
        self._entitlements = entitlements
        self._purged_on: str | None = None

    def _purge_old_days(self, today: str) -> None:
        if self._purged_on == today:
            return
        cutoff = (datetime.fromisoformat(today) - timedelta(days=_RETENTION_DAYS)).date().isoformat()
        self._run([(f"DELETE FROM {table} WHERE day < ?", (cutoff,)) for table in ("free_ayah", "ip_usage", "paid_usage")])
        self._purged_on = today

    def _today(self) -> str:
        return datetime.now(ZoneInfo(self._limits.timezone)).date().isoformat()

    def _run(self, statements: list[tuple[str, tuple]]) -> None:
        with self._lock, self._db:
            for sql, params in statements:
                self._db.execute(sql, params)

    def _scalar(self, sql: str, params: tuple) -> int:
        row = self._db.execute(sql, params).fetchone()
        return row[0] if row and row[0] is not None else 0

    async def reserve(
        self, *, user_id: str, ip: str, surah: int, ayah_start: int, ayah_end: int, onboarding: bool
    ) -> Reservation:
        try:
            premium = await self._entitlements.is_active(user_id)
        except EntitlementCheckFailedError as error:
            premium = None
            check_error = error

        day = self._today()
        self._purge_old_days(day)
        if premium:
            return self._reserve_paid(user_id, day)

        result = self._reserve_free(user_id, ip, day, surah, ayah_start, ayah_end, onboarding)
        if isinstance(result, Reservation):
            return result
        if premium is None:
            raise UsageCheckUnavailableError(str(check_error)) from check_error
        raise LimitReachedError(result)

    def _reserve_paid(self, user_id: str, day: str) -> Reservation:
        with self._lock, self._db:
            used = self._scalar("SELECT count FROM paid_usage WHERE user_id=? AND day=?", (user_id, day))
            if used >= self._limits.paid_analyses_per_day:
                raise LimitReachedError("You've reached today's fair-use limit. Please try again tomorrow.")
            self._db.execute(
                "INSERT INTO paid_usage VALUES (?, ?, 1) "
                "ON CONFLICT(user_id, day) DO UPDATE SET count = count + 1",
                (user_id, day),
            )
        return Reservation(
            [("UPDATE paid_usage SET count = count - 1 WHERE user_id=? AND day=?", (user_id, day))], self
        )

    def _reserve_free(
        self, user_id: str, ip: str, day: str, surah: int, ayah_start: int, ayah_end: int, onboarding: bool
    ) -> Reservation | str:
        """A reservation, or why the free tier doesn't cover this request."""
        limits = self._limits
        with self._lock, self._db:
            if self._scalar("SELECT count FROM ip_usage WHERE ip=? AND day=?", (ip, day)) >= (
                limits.free_analyses_per_ip_per_day
            ):
                return _NETWORK_LIMIT
            # Every free analysis is counted under some IP, so their sum is the total.
            if self._scalar("SELECT SUM(count) FROM ip_usage WHERE day=?", (day,)) >= (
                limits.free_analyses_total_per_day
            ):
                return _FREE_POOL_USED

            undo: list[tuple[str, tuple]] = []
            if onboarding and ayah_end == ayah_start and (
                self._scalar("SELECT used FROM onboarding WHERE user_id=?", (user_id,))
                < limits.onboarding_free_analyses
            ):
                self._db.execute(
                    "INSERT INTO onboarding VALUES (?, 1) ON CONFLICT(user_id) DO UPDATE SET used = used + 1",
                    (user_id,),
                )
                undo.append(("UPDATE onboarding SET used = used - 1 WHERE user_id=?", (user_id,)))
            else:
                # A flow over several ayat is a paid feature; a single ayah is
                # free if it is one of today's free ayat (or a new one fits).
                if ayah_end != ayah_start:
                    return _FLOW_IS_PAID
                key = (user_id, day, surah, ayah_start)
                attempts_today = self._scalar(
                    "SELECT SUM(attempts) FROM free_ayah WHERE user_id=? AND day=?", (user_id, day)
                )
                if attempts_today >= limits.free_attempts_per_day:
                    return _FREE_ATTEMPTS_USED
                exists = self._db.execute(
                    "SELECT 1 FROM free_ayah WHERE user_id=? AND day=? AND surah=? AND ayah=?", key
                ).fetchone()
                if not exists:
                    ayahs_today = self._scalar(
                        "SELECT COUNT(*) FROM free_ayah WHERE user_id=? AND day=?", (user_id, day)
                    )
                    if ayahs_today >= limits.free_ayahs_per_day:
                        return _FREE_AYAH_USED
                    self._db.execute("INSERT INTO free_ayah VALUES (?, ?, ?, ?, 1)", key)
                    undo.append(("DELETE FROM free_ayah WHERE user_id=? AND day=? AND surah=? AND ayah=?", key))
                else:
                    self._db.execute(
                        "UPDATE free_ayah SET attempts = attempts + 1 "
                        "WHERE user_id=? AND day=? AND surah=? AND ayah=?",
                        key,
                    )
                    undo.append(
                        (
                            "UPDATE free_ayah SET attempts = attempts - 1 "
                            "WHERE user_id=? AND day=? AND surah=? AND ayah=?",
                            key,
                        )
                    )

            self._db.execute(
                "INSERT INTO ip_usage VALUES (?, ?, 1) ON CONFLICT(ip, day) DO UPDATE SET count = count + 1",
                (ip, day),
            )
            undo.append(("UPDATE ip_usage SET count = count - 1 WHERE ip=? AND day=?", (ip, day)))
        return Reservation(undo, self)
