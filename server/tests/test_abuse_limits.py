"""What keeps the OpenAI bill bounded and failure details private: upload and
recording limits, the client address behind a proxy, the total free cap and
the messages users get. Offline."""

from dataclasses import replace

import numpy as np
import pytest
import soundfile as sf
from fastapi.testclient import TestClient
from starlette.requests import Request

from app import client_ip as client_ip_module
from app.client_ip import client_ip
from app.config import settings
from app.dependencies import get_analysis_engine, get_provider, get_usage_limiter
from app.main import app
from app.providers.ummah_api_provider import UmmahApiError
from app.services.analysis_engine import AnalysisEngine, AnalysisFailedError, RecordingRejectedError
from app.services.usage_limits import LimitReachedError, UsageLimiter
from tests.test_analysis_engine import _FEATURES, _Feedback, _Provider, _References
from tests.test_usage_limits import _LIMITS, _Entitlements

USER = {"X-User-Id": "0b6f0c52-0d0e-4a43-9a3e-5b9a2f1c7d11"}
FORM = {"reciterId": "1", "surahNumber": "1", "ayahNumber": "2"}


@pytest.fixture
def client():
    yield TestClient(app)
    app.dependency_overrides.clear()


class _Engine:
    def __init__(self, error=None):
        self.error = error
        self.calls = 0

    async def analyze(self, **kwargs):
        self.calls += 1
        raise self.error or AssertionError("should not be reached")


def _use(engine, limiter=None):
    app.dependency_overrides[get_analysis_engine] = lambda: engine
    app.dependency_overrides[get_usage_limiter] = lambda: limiter


def _post(client, audio=b"x", **form):
    return client.post("/api/v1/analyze", headers=USER, files={"audio": ("r.m4a", audio)}, data={**FORM, **form})


def _request(headers=(), host="10.0.0.1"):
    raw = [(name.lower().encode(), value.encode()) for name, value in headers]
    return Request({"type": "http", "headers": raw, "client": (host, 1234)})


def test_made_up_forwarded_header_does_not_change_the_address(monkeypatch):
    monkeypatch.setattr(settings, "client_ip_header", None)
    monkeypatch.setattr(client_ip_module, "_warned", False)
    assert client_ip(_request([("X-Forwarded-For", "6.6.6.6")])) == "10.0.0.1"


def test_configured_header_uses_the_part_our_proxy_added(monkeypatch):
    monkeypatch.setattr(settings, "client_ip_header", "X-Forwarded-For")
    assert client_ip(_request([("X-Forwarded-For", "6.6.6.6, 203.0.113.7")])) == "203.0.113.7"
    assert client_ip(_request([("X-Forwarded-For", "6.6.6.6"), ("X-Forwarded-For", "203.0.113.7")])) == "203.0.113.7"
    assert client_ip(_request()) == "10.0.0.1"


def test_ipv6_addresses_of_one_connection_count_as_one(monkeypatch):
    monkeypatch.setattr(settings, "client_ip_header", None)
    assert client_ip(_request(host="2001:db8:1:2::1")) == client_ip(_request(host="2001:db8:1:2:ffff::9"))
    assert client_ip(_request(host="2001:db8:1:2::1")) != client_ip(_request(host="2001:db8:1:3::1"))
    assert client_ip(_request(host="::ffff:203.0.113.7")) == "203.0.113.7"


async def test_new_user_ids_cannot_pass_the_total_free_cap(tmp_path):
    limiter = UsageLimiter(tmp_path / "u.sqlite3", replace(_LIMITS, free_analyses_total_per_day=2), _Entitlements())

    async def reserve(n):
        return await limiter.reserve(
            user_id=f"new-{n}", ip=f"198.51.100.{n}", surah=1, ayah_start=1, ayah_end=1, onboarding=True
        )

    first = await reserve(1)
    await reserve(2)
    with pytest.raises(LimitReachedError, match="everyone"):
        await reserve(3)
    first.release()  # a failed analysis frees its place again
    await reserve(4)


async def test_total_free_cap_does_not_affect_subscribers(tmp_path):
    limits = replace(_LIMITS, free_analyses_total_per_day=0)
    limiter = UsageLimiter(tmp_path / "u.sqlite3", limits, _Entitlements(active=True))
    await limiter.reserve(user_id="p", ip="1.1.1.1", surah=1, ayah_start=1, ayah_end=1, onboarding=False)


def test_oversized_upload_is_refused(client):
    engine = _Engine()
    _use(engine)
    response = _post(client, b"0" * (settings.max_upload_bytes + 1))
    assert response.status_code == 413
    assert "too large" in response.json()["detail"]
    assert engine.calls == 0


def test_oversized_upload_without_content_length_is_refused(client):
    engine = _Engine()
    _use(engine)

    def body():
        yield b'--b\r\nContent-Disposition: form-data; name="audio"; filename="r.m4a"\r\n\r\n'
        for _ in range(settings.max_upload_bytes // 2**20 + 1):
            yield b"0" * 2**20
        yield b"\r\n--b--\r\n"

    headers = {**USER, "Content-Type": "multipart/form-data; boundary=b"}
    response = client.post("/api/v1/analyze", headers=headers, content=body())
    assert response.status_code == 413
    assert engine.calls == 0


def test_too_many_ayat_are_refused_before_anything_runs(client):
    engine = _Engine()
    _use(engine)
    assert _post(client, ayahNumber="1", ayahNumberEnd="286").status_code == 422
    assert engine.calls == 0


def _wav(path, seconds):
    sf.write(path, np.zeros(int(seconds * 16000), dtype="float32"), 16000)
    return str(path)


async def _analyze(recording, features=_FEATURES, feedback=None, **extra):
    class References(_References):
        async def get_or_create(self, *args):
            return features

        async def get_or_create_range(self, *args):
            return features

    engine = AnalysisEngine(_Provider(), References(), feedback or _Feedback())
    await engine.analyze(
        surah_number=1, ayah_number=1, reciter_id="1", attempt_number=1, recording_path=recording, **extra
    )


async def test_recording_much_longer_than_the_passage_never_reaches_openai(tmp_path):
    feedback = _Feedback()
    with pytest.raises(RecordingRejectedError, match="up to 2 min"):
        await _analyze(_wav(tmp_path / "long.wav", 125), feedback=feedback)
    assert feedback.call is None


async def test_long_ayah_allows_a_longer_recording(tmp_path, monkeypatch):
    monkeypatch.setattr("app.services.analysis_engine.has_voice", lambda path: True)
    long_ayah = _FEATURES.model_copy(update={"durationSeconds": 60.0})
    # 125s fits in 3 x 60s, so it gets past the limit and fails only on the fake reference file.
    with pytest.raises(AnalysisFailedError, match="reference recording"):
        await _analyze(_wav(tmp_path / "ok.wav", 125), features=long_ayah)


async def test_flow_with_too_much_reciter_audio_is_refused(tmp_path):
    hours = _FEATURES.model_copy(update={"durationSeconds": 3600.0})
    with pytest.raises(RecordingRejectedError, match="fewer ayat"):
        await _analyze(_wav(tmp_path / "r.wav", 1), features=hours, ayah_number_end=3)


async def test_unreadable_recording_gets_a_readable_message(tmp_path):
    broken = tmp_path / "r.m4a"
    broken.write_bytes(b"not audio")
    with pytest.raises(RecordingRejectedError, match="record it again"):
        await _analyze(str(broken))


def test_failure_details_stay_on_the_server(client, caplog):
    secret = "OpenAI request failed: 429 credit_balance_exhausted"
    _use(_Engine(AnalysisFailedError(secret)))
    response = _post(client)
    assert response.status_code == 502
    assert "credit" not in response.text and "OpenAI" not in response.text
    assert secret in caplog.text

    _use(_Engine(RecordingRejectedError("Your recording is too long.")))
    response = _post(client)
    assert (response.status_code, response.json()["detail"]) == (422, "Your recording is too long.")


def test_quran_source_errors_stay_on_the_server(client):
    class Provider:
        async def list_surahs(self):
            raise UmmahApiError("UmmahAPI returned 500 for /quran/surahs")

    app.dependency_overrides[get_provider] = Provider
    response = client.get("/api/v1/surahs")
    assert response.status_code == 502
    assert "UmmahAPI" not in response.text
