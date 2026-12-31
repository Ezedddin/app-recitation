"""Silence and noise are refused before OpenAI is called; anything with a
pitched voice in it, even soft, short or noisy, is not. Synthetic audio."""

import numpy as np
import pytest
import soundfile as sf

from app.services.analysis_engine import RecordingRejectedError
from app.services.voice_detection import has_voice
from tests.test_abuse_limits import _analyze
from tests.test_analysis_engine import _Feedback

SR = 16000
RNG = np.random.default_rng(1)


def _voice(seconds, hz=130.0):
    """A gliding tone with overtones, like a sung vowel."""
    t = np.arange(int(seconds * SR)) / SR
    phase = 2 * np.pi * np.cumsum(hz * (1 + 0.1 * np.sin(2 * np.pi * 1.5 * t))) / SR
    y = sum(np.sin(n * phase) / n for n in range(1, 12))
    return 0.3 * y / np.abs(y).max()


def _write(tmp_path, y):
    path = tmp_path / "r.wav"
    sf.write(path, y.astype("float32"), SR)
    return str(path)


@pytest.mark.parametrize(
    "y",
    [
        np.zeros(3 * SR),
        np.zeros(100),
        0.1 * RNG.standard_normal(20 * SR),
        0.001 * RNG.standard_normal(20 * SR),
        np.sin(2 * np.pi * 30 * np.arange(5 * SR) / SR) * 0.3,  # rumble
    ],
    ids=["silence", "too-short", "loud-noise", "soft-noise", "rumble"],
)
def test_no_voice(tmp_path, y):
    assert not has_voice(_write(tmp_path, y))


@pytest.mark.parametrize("hz", [85, 130, 220, 400])
def test_voice_at_any_pitch(tmp_path, hz):
    assert has_voice(_write(tmp_path, _voice(1, hz)))


def test_soft_noisy_and_late_voices_count(tmp_path):
    assert has_voice(_write(tmp_path, 0.01 * _voice(1)))
    noisy = _voice(2)
    assert has_voice(_write(tmp_path, noisy + 0.5 * noisy.std() * RNG.standard_normal(len(noisy))))
    assert has_voice(_write(tmp_path, np.concatenate([np.zeros(60 * SR), _voice(0.5), np.zeros(5 * SR)])))


async def test_recording_without_voice_never_reaches_openai(tmp_path):
    feedback = _Feedback()
    with pytest.raises(RecordingRejectedError, match="hear a voice"):
        await _analyze(_write(tmp_path, np.zeros(3 * SR)), feedback=feedback)
    assert feedback.call is None
