import { useCallback, useEffect, useRef, useState } from 'react';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';

/** Same maximum as `max_recording_seconds` on the server. */
export const MAX_RECORDING_SECONDS = 600;

export type RecorderStatus = 'idle' | 'requestingPermission' | 'recording' | 'stopped' | 'error';

export interface UseRecitationRecorderResult {
  status: RecorderStatus;
  /** Running time while recording, and the length of the recording once stopped. */
  durationMillis: number;
  uri: string | null;
  errorMessage: string | null;
  permissionDenied: boolean;
  /** The recording was stopped automatically at MAX_RECORDING_SECONDS. */
  stoppedAtLimit: boolean;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  cancel: () => Promise<void>;
  reset: () => void;
}

/**
 * Owns all microphone-recording concerns (permissions, lifecycle, cleanup)
 * behind a small state machine so screens never touch expo-audio directly.
 * Recordings are written to the local cache directory; the analysis
 * service uploads them from there.
 */
export function useRecitationRecorder(): UseRecitationRecorderResult {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder, 100);

  const [status, setStatus] = useState<RecorderStatus>('idle');
  const [uri, setUri] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [recordedMillis, setRecordedMillis] = useState(0);
  const [stoppedAtLimit, setStoppedAtLimit] = useState(false);
  const isMountedRef = useRef(true);
  const limitHandledRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      // The recorder's native shared object can already be torn down by the
      // time this runs (e.g. Fast Refresh, or a fast unmount during
      // navigation) — reading `.isRecording` on it then throws rather than
      // returning false, so this must be defensive, not just best-effort.
      try {
        if (recorder.isRecording) {
          recorder.stop().catch(() => {});
        }
      } catch {
        // Native object already released — nothing to clean up.
      }
    };
    // Only run on unmount — intentionally excludes `recorder` from deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const start = useCallback(async () => {
    setErrorMessage(null);
    setStatus('requestingPermission');
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        if (!isMountedRef.current) return;
        setPermissionDenied(true);
        setStatus('error');
        setErrorMessage('Microphone access is required to record your recitation.');
        return;
      }

      setPermissionDenied(false);
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      limitHandledRef.current = false;
      recorder.record();

      if (!isMountedRef.current) return;
      setUri(null);
      setStoppedAtLimit(false);
      setStatus('recording');
    } catch {
      if (!isMountedRef.current) return;
      setStatus('error');
      setErrorMessage('Could not start recording. Please try again.');
    }
  }, [recorder]);

  const stop = useCallback(async () => {
    try {
      // Stopping resets the recorder's clock, so read it first.
      const recorded = recorder.getStatus().durationMillis;
      await recorder.stop();
      // The session stays configured for recording until this runs — the
      // review player's `useAudioPlayer` can otherwise fail to load the
      // just-recorded file right after stopping. Playback still needs
      // audio to play in silent mode, so keep that flag on.
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      if (!isMountedRef.current) return;
      if (recorder.uri) {
        setUri(recorder.uri);
        setRecordedMillis(recorded);
        setStatus('stopped');
      } else {
        setStatus('error');
        setErrorMessage('The recording could not be saved. Please try again.');
      }
    } catch {
      if (!isMountedRef.current) return;
      setStatus('error');
      setErrorMessage('Recording failed. Please try again.');
    }
  }, [recorder]);

  const reachedLimit = status === 'recording' && recorderState.durationMillis >= MAX_RECORDING_SECONDS * 1000;
  useEffect(() => {
    // The duration keeps ticking until the recorder has really stopped.
    if (!reachedLimit || limitHandledRef.current) return;
    limitHandledRef.current = true;
    stop().then(() => {
      if (isMountedRef.current) setStoppedAtLimit(true);
    });
  }, [reachedLimit, stop]);

  const cancel = useCallback(async () => {
    try {
      if (recorder.isRecording) {
        await recorder.stop();
      }
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    } catch {
      // Best-effort cleanup — the recorder is being discarded either way.
    } finally {
      if (isMountedRef.current) {
        setUri(null);
        setStatus('idle');
        setErrorMessage(null);
      }
    }
  }, [recorder]);

  const reset = useCallback(() => {
    setUri(null);
    setStatus('idle');
    setErrorMessage(null);
  }, []);

  return {
    status,
    durationMillis: status === 'stopped' ? recordedMillis : (recorderState.durationMillis ?? 0),
    uri,
    errorMessage,
    permissionDenied,
    stoppedAtLimit,
    start,
    stop,
    cancel,
    reset,
  };
}
