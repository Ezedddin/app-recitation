import numpy as np
import soundfile as sf

_FRAME = 1024  # 64 ms at 16 kHz
_HOP = 256
_MIN_HZ, _MAX_HZ = 70, 500
# Only what a voice needs: leaves out rumble (handling the phone, traffic).
_BAND_HZ = (100, 4000)
# How much a frame must resemble itself one pitch period later.
_PERIODICITY = 0.6
# Only skips digital silence; a soft recitation is far above this.
_MIN_RMS = 10 ** (-70 / 20)
# Below this share of the total level, what is left in the band is a trace of the rumble itself.
_MIN_BAND_SHARE = 0.03
_FRAMES_PER_STEP = 500

# Deliberately low: refusing a real recitation is worse than analysing noise.
MIN_VOICE_SECONDS = 0.2


def has_voice(wav_path: str) -> bool:
    """Whether a recording contains any sung or spoken sound, so silence and
    plain noise are refused instead of getting a score. Vowels repeat
    themselves at the pitch of the voice; noise doesn't. It can't tell whose
    voice it is or what is recited (music also passes)."""
    y, sr = sf.read(wav_path, dtype="float32")
    needed = int(np.ceil(MIN_VOICE_SECONDS * sr / _HOP))
    found = 0
    # In steps, stopping at the first voice: ten minutes at once takes too much memory.
    for start in range(0, len(y) - _FRAME + 1, _FRAMES_PER_STEP * _HOP):
        chunk = y[start : start + (_FRAMES_PER_STEP - 1) * _HOP + _FRAME]
        found += _voiced_frames(chunk, sr)
        if found >= needed:
            return True
    return False


def _voiced_frames(y: np.ndarray, sr: int) -> int:
    frames = np.lib.stride_tricks.sliding_window_view(y, _FRAME)[::_HOP].astype(np.float64)
    level = np.sqrt(np.mean(frames**2, axis=1))

    spectrum = np.fft.rfft(frames * np.hanning(_FRAME), axis=1)
    hz = np.fft.rfftfreq(_FRAME, 1 / sr)
    spectrum[:, (hz < _BAND_HZ[0]) | (hz > _BAND_HZ[1])] = 0
    frames = np.fft.irfft(spectrum, axis=1)
    band_level = np.sqrt(np.mean(frames**2, axis=1))
    frames = frames[band_level > np.maximum(_MIN_RMS, level * _MIN_BAND_SHARE)]
    if len(frames) == 0:
        return 0

    correlation = np.fft.irfft(np.abs(np.fft.rfft(frames, 2 * _FRAME, axis=1)) ** 2, axis=1)
    lags = np.arange(sr // _MAX_HZ, sr // _MIN_HZ)
    # Normalise by the energy of the two parts that overlap at each lag.
    energy = np.cumsum(np.pad(frames**2, ((0, 0), (1, 0))), axis=1)
    overlap = np.sqrt(energy[:, _FRAME - lags] * (energy[:, [-1]] - energy[:, lags]))
    periodicity = correlation[:, lags] / np.maximum(overlap, 1e-12)
    return int(np.sum(periodicity.max(axis=1) > _PERIODICITY))
