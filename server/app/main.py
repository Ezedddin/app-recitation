import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routers import analyze, audio, quran, reciters
from app.upload_limit import UploadLimitMiddleware

# Failure details go to the server log; users only get a readable message.
logging.basicConfig(level=logging.INFO)
logging.getLogger("httpx").setLevel(logging.WARNING)

app = FastAPI(title="App Recitatie Analysis Backend", version="1.0.0")

app.add_middleware(UploadLimitMiddleware, max_bytes=settings.max_upload_bytes)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(reciters.router)
app.include_router(quran.router)
app.include_router(analyze.router)
app.include_router(audio.router)


@app.get("/health")
async def health() -> dict[str, bool]:
    return {"ok": True}
