import { useCallback, useEffect, useRef, useState } from 'react';

import { useAudioPlayback } from './useAudioPlayback';

type PreviewProblem = 'unavailable' | 'failed';

export interface UseReferencePreviewResult {
  /** The item that is audible right now, if any. */
  playingKey: string | null;
  /** Why the last tapped item can't be played: it has no audio, or loading it failed. */
  problem: PreviewProblem | null;
  /** Plays an item, pauses it when it is playing, and starts over when it had finished. */
  toggle: (key: string, loadUrl: () => Promise<string | null>) => Promise<void>;
}

/** One player shared by a list of items whose audio URL is only looked up when tapped. */
export function useReferencePreview(): UseReferencePreviewResult {
  const [clip, setClip] = useState<{ key: string; url: string } | null>(null);
  const [problem, setProblem] = useState<PreviewProblem | null>(null);
  const player = useAudioPlayback(clip?.url ?? null);
  const latestRequest = useRef(0);

  useEffect(
    () => () => {
      latestRequest.current = -1;
    },
    [],
  );

  const { replay } = player;
  useEffect(() => {
    if (clip) replay();
  }, [clip, replay]);

  const toggle = useCallback(
    async (key: string, loadUrl: () => Promise<string | null>) => {
      const request = ++latestRequest.current;
      setProblem(null);

      if (clip?.key === key && !player.error) {
        const finished = player.durationSeconds > 0 && player.positionSeconds >= player.durationSeconds - 0.1;
        if (player.isPlaying) player.pause();
        else if (finished) await player.replay();
        else player.play();
        return;
      }

      setClip(null);
      try {
        const url = await loadUrl();
        if (latestRequest.current !== request) return;
        if (url) setClip({ key, url });
        else setProblem('unavailable');
      } catch {
        if (latestRequest.current === request) setProblem('failed');
      }
    },
    [clip, player],
  );

  return {
    playingKey: clip && player.isPlaying ? clip.key : null,
    problem: problem ?? (player.error ? 'failed' : null),
    toggle,
  };
}
