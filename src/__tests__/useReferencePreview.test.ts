import { act, renderHook } from '@testing-library/react-native';

import { useAudioPlayback } from '@/hooks/useAudioPlayback';
import { useReferencePreview } from '@/hooks/useReferencePreview';

jest.mock('@/hooks/useAudioPlayback', () => ({ useAudioPlayback: jest.fn() }));

const player = {
  isPlaying: false,
  isLoaded: true,
  positionSeconds: 0,
  durationSeconds: 5,
  rate: 1,
  error: null as string | null,
  play: jest.fn(),
  pause: jest.fn(),
  replay: jest.fn(async () => {}),
  setRate: jest.fn(),
};
const sources = () => jest.mocked(useAudioPlayback).mock.calls.map(([source]) => source);

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(player, { isPlaying: false, positionSeconds: 0, error: null });
  jest.mocked(useAudioPlayback).mockImplementation(() => ({ ...player }));
});

const url = (value: string | null) => jest.fn(async () => value);

test('the same item pauses, resumes, and starts over once finished', async () => {
  const { result, rerender } = await renderHook(() => useReferencePreview());
  const load = url('a.mp3');
  await act(() => result.current.toggle('a', load));
  expect(player.replay).toHaveBeenCalledTimes(1);

  Object.assign(player, { isPlaying: true, positionSeconds: 2 });
  await rerender(undefined);
  expect(result.current.playingKey).toBe('a');
  await act(() => result.current.toggle('a', load));
  expect(player.pause).toHaveBeenCalledTimes(1);

  player.isPlaying = false;
  await rerender(undefined);
  await act(() => result.current.toggle('a', load));
  expect(player.play).toHaveBeenCalledTimes(1);

  player.positionSeconds = 5;
  await rerender(undefined);
  await act(() => result.current.toggle('a', load));
  expect(player.replay).toHaveBeenCalledTimes(2);
  expect(load).toHaveBeenCalledTimes(1);
});

test('reports missing audio and failed loading', async () => {
  const { result } = await renderHook(() => useReferencePreview());
  await act(() => result.current.toggle('a', url(null)));
  expect(result.current.problem).toBe('unavailable');
  await act(() => result.current.toggle('b', jest.fn().mockRejectedValue(new Error('offline'))));
  expect(result.current.problem).toBe('failed');
  await act(() => result.current.toggle('c', url('c.mp3')));
  expect(result.current.problem).toBeNull();
});

test('a slow earlier tap does not replace the latest one', async () => {
  const { result } = await renderHook(() => useReferencePreview());
  let finishSlow: (value: string) => void = () => {};
  const slow = () => new Promise<string>((resolve) => (finishSlow = resolve));
  await act(async () => {
    const first = result.current.toggle('slow', slow);
    await result.current.toggle('fast', url('fast.mp3'));
    finishSlow('slow.mp3');
    await first;
  });
  expect(sources()).toContain('fast.mp3');
  expect(sources()).not.toContain('slow.mp3');
});
