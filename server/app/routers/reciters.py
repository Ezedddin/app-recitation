import logging

from fastapi import APIRouter, Depends, HTTPException

from app.dependencies import get_provider
from app.models.reciter import Reciter
from app.providers.quran_audio_provider import QuranAudioProvider
from app.providers.ummah_api_provider import UmmahApiError

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1", tags=["reciters"])


def _unavailable(error: UmmahApiError) -> HTTPException:
    logger.error("Quran source failed: %s", error)
    return HTTPException(status_code=502, detail="This content is unavailable right now. Please try again later.")


@router.get("/reciters", response_model=list[Reciter])
async def list_reciters(provider: QuranAudioProvider = Depends(get_provider)) -> list[Reciter]:
    try:
        return await provider.list_reciters()
    except UmmahApiError as error:
        raise _unavailable(error) from error
