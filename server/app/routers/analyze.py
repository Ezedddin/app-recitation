import logging
import shutil
import tempfile
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Request, UploadFile

from app.client_ip import client_ip
from app.config import settings
from app.dependencies import get_analysis_engine, get_usage_limiter
from app.models.analysis import RecitationAnalysis
from app.services.analysis_engine import AnalysisEngine, AnalysisFailedError, RecordingRejectedError
from app.services.usage_limits import LimitReachedError, UsageCheckUnavailableError, UsageLimiter

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1", tags=["analysis"])

ANALYSIS_FAILED_MESSAGE = "We couldn't analyse your recitation right now. Please try again in a few minutes."


def _valid_user_id(user_id: str | None) -> str:
    """The app's anonymous user ID (also its RevenueCat app user ID)."""
    try:
        return str(uuid.UUID(user_id or ""))
    except ValueError:
        raise HTTPException(status_code=400, detail="Missing or invalid X-User-Id header.") from None


@router.post("/analyze", response_model=RecitationAnalysis)
async def analyze_recitation(
    request: Request,
    audio: UploadFile = File(...),
    reciterId: str = Form(...),
    surahNumber: int = Form(...),
    ayahNumber: int = Form(...),
    attemptNumber: int = Form(1),
    ayahNumberEnd: int | None = Form(None),
    purpose: str | None = Form(None),
    x_user_id: str | None = Header(None),
    engine: AnalysisEngine = Depends(get_analysis_engine),
    limiter: UsageLimiter | None = Depends(get_usage_limiter),
) -> RecitationAnalysis:
    """The only analysis endpoint. There is no mock mode and no fallback —
    any failure here becomes a proper error response, never a fake result.
    `ayahNumberEnd` is optional — when set (and greater than `ayahNumber`),
    this analyzes one continuous recitation spanning that ayah range (the
    "flowing recitation" practice mode) instead of a single ayah.

    Quota is reserved before the (paid) analysis runs and given back if it
    fails. Out of quota → 402 with code "limit_reached": the app shows the
    paywall. `purpose=onboarding` draws on the one-time onboarding allowance.
    """
    ayah_end = max(ayahNumber, ayahNumberEnd or ayahNumber)
    if ayah_end - ayahNumber >= settings.max_flow_ayahs:
        raise HTTPException(
            status_code=422, detail=f"Please choose at most {settings.max_flow_ayahs} ayat for one recording."
        )

    reservation = None
    if limiter is not None:
        user_id = _valid_user_id(x_user_id)
        try:
            reservation = await limiter.reserve(
                user_id=user_id,
                ip=client_ip(request),
                surah=surahNumber,
                ayah_start=ayahNumber,
                ayah_end=ayah_end,
                onboarding=purpose == "onboarding",
            )
        except LimitReachedError as error:
            raise HTTPException(status_code=402, detail={"code": "limit_reached", "message": str(error)}) from error
        except UsageCheckUnavailableError as error:
            raise HTTPException(
                status_code=503, detail="Could not check your subscription right now. Please try again."
            ) from error

    suffix = Path(audio.filename or "recording").suffix or ".m4a"
    try:
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=True) as tmp_file:
            shutil.copyfileobj(audio.file, tmp_file)
            tmp_file.flush()

            try:
                return await engine.analyze(
                    surah_number=surahNumber,
                    ayah_number=ayahNumber,
                    reciter_id=reciterId,
                    attempt_number=attemptNumber,
                    recording_path=tmp_file.name,
                    ayah_number_end=ayahNumberEnd,
                )
            except RecordingRejectedError as error:
                raise HTTPException(status_code=422, detail=str(error)) from error
            except AnalysisFailedError as error:
                logger.error(
                    "Analysis failed (reciter %s, surah %s, ayah %s): %s", reciterId, surahNumber, ayahNumber, error
                )
                raise HTTPException(status_code=502, detail=ANALYSIS_FAILED_MESSAGE) from error
    except BaseException:
        if reservation is not None:
            reservation.release()
        raise
