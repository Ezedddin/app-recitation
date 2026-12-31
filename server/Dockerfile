FROM python:3.13-slim

# ffmpeg converts uploads and cuts mp3quran clips; libsndfile backs soundfile.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg libsndfile1 \
    && rm -rf /var/lib/apt/lists/*

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    NUMBA_CACHE_DIR=/tmp/numba \
    PORT=8787

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app
RUN useradd --create-home appuser \
    && mkdir -p reference_features audio_clips data \
    && chown -R appuser /app
USER appuser

EXPOSE 8787
# One worker: the reference-cache locks are per process. --no-proxy-headers
# because uvicorn would believe any X-Forwarded-For a client makes up; the app
# reads the client address itself (set CLIENT_IP_HEADER, see README.md).
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --workers 1 --no-proxy-headers"]
