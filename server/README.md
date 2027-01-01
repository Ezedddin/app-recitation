# Analysis backend

Real analysis engine for the app: UmmahAPI for Quran text/reciters/reference
audio, deterministic DSP (librosa) for pitch/rhythm/timing, OpenAI for
the overall score and feedback text on the user's own recording. No mock mode —
see the module docstrings in `app/` for how each piece fits together.

## Run it

```bash
cd server
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # fill in OPENAI_API_KEY at minimum
uvicorn app.main:app --host 0.0.0.0 --port 8787
```

Requires `ffmpeg` on PATH (used by librosa/audioread to decode the app's
`.m4a` recordings and UmmahAPI's `.mp3` reference audio).

Reciters that UmmahAPI only has as full-surah audio (Bandar Baleela,
Abdullah Al-Buajan) get per-ayah clips cut from mp3quran.net using its
published ayah timings — served at `/api/v1/audio/...` and cached in
`audio_clips/` (see `app/providers/mp3quran_clip_source.py`).

The iOS Simulator reaches `http://localhost:8787` directly. A physical
device needs the Mac's LAN IP — set `EXPO_PUBLIC_API_BASE_URL` when starting
Expo.

## Deploy

The `Dockerfile` runs on any container host (Render, Railway, Fly.io…) —
point it at the `server/` directory. The host's `PORT` variable is used
automatically. Set these environment variables there instead of a `.env`:

- `OPENAI_API_KEY` (required), optionally `OPENAI_MODEL` and `UMMAHAPI_KEY`
- `REVENUECAT_SECRET_KEY` — without it nobody counts as subscribed, so
  everyone gets the free daily limit
- `CORS_ORIGINS` — e.g. `["https://your-site.example"]`; the mobile app
  itself doesn't need CORS

- `CLIENT_IP_HEADER` — the header in which your host passes on the client's
  address, used for the per-network limit. Fly.io: `Fly-Client-IP`. A single
  nginx/Caddy proxy that appends the address: `X-Forwarded-For`. Without it all
  users behind the proxy share one network limit; with a header that clients
  can set themselves, the limit can be bypassed — check your host's docs.

Keep a single instance: the reference-cache locks and the usage database
live on that one machine. Mount a persistent disk at `/app/data` — it holds
the free-usage counts, and without it every deploy resets them. Do the same
for `/app/reference_features` and `/app/audio_clips` if you can (otherwise
the caches rebuild after every deploy: slower first analyses, same results).

## Usage limits

`POST /api/v1/analyze` needs an `X-User-Id` header (the app's anonymous
UUID, also its RevenueCat app user ID). Free users get one ayah per day with
unlimited attempts on it (capped by `FREE_ATTEMPTS_PER_DAY`) and the three
onboarding ayat once; flows over several ayat need a subscription.
Subscribers (RevenueCat entitlement `premium`) are unlimited apart from the
`PAID_ANALYSES_PER_DAY` fair-use cap. Free users are also capped per network
(`FREE_ANALYSES_PER_IP_PER_DAY`) and all together
(`FREE_ANALYSES_TOTAL_PER_DAY`, 1000), which bounds the OpenAI bill; also set a
spending limit at OpenAI itself. Out of quota → `402` with
`detail.code = "limit_reached"`, which makes the app open the paywall. Failed
analyses don't use quota. Set `USAGE_LIMITS_ENABLED=false` to switch it off
locally.

Build the app against it with `EXPO_PUBLIC_API_BASE_URL=https://your-server`.

Recordings may last three times as long as the reciter, with at least 2 and at
most 10 minutes (`422` otherwise); uploads over 20 MB get `413`. Failure details
are only in the server log, users get a readable message. Recordings without any
voice (silence, noise) are refused with `422` before OpenAI is called.

## Prewarm popular references

```bash
python scripts/prewarm_references.py --reciter 9 --surah 1
```

## Tests

```bash
pip install -r requirements-dev.txt
PYTHONPATH=. pytest tests/ -v                        # offline, fast — proves the caching/locking behavior
PYTHONPATH=. python tests/manual_reference_check.py   # hits real UmmahAPI + real DSP, not part of the suite
```
