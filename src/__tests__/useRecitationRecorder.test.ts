import { act, renderHook } from '@testing-library/react-native';
import { requestRecordingPermissionsAsync, useAudioRecorderState } from 'expo-audio';

import { MAX_RECORDING_SECONDS, useRecitationRecorder } from '@/hooks/useRecitationRecorder';

// Like the real recorder: stopping resets its clock.
const mockRecorder = {
  millis: 0,
  isRecording: false,
  uri: null as string | null,
  prepareToRecordAsync: jest.fn(async () => {}),
  record: jest.fn(() => {
    mockRecorder.isRecording = true;
  }),
  getStatus: () => ({ durationMillis: mockRecorder.millis }),
  stop: jest.fn(async () => {
    mockRecorder.millis = 0;
    mockRecorder.isRecording = false;
    mockRecorder.uri = 'file:///r.m4a';
  }),
};

jest.mock('expo-audio', () => ({
  RecordingPresets: {},
  requestRecordingPermissionsAsync: jest.fn(),
  setAudioModeAsync: jest.fn(async () => {}),
  useAudioRecorder: () => mockRecorder,
  useAudioRecorderState: jest.fn(),
}));

const permission = jest.mocked(requestRecordingPermissionsAsync);

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(mockRecorder, { millis: 0, isRecording: false, uri: null });
  permission.mockResolvedValue({ granted: true } as Awaited<ReturnType<typeof requestRecordingPermissionsAsync>>);
  jest
    .mocked(useAudioRecorderState)
    .mockImplementation(() => ({ durationMillis: mockRecorder.millis }) as ReturnType<typeof useAudioRecorderState>);
});

test('keeps the length of the recording after stopping', async () => {
  const { result } = await renderHook(() => useRecitationRecorder());
  await act(() => result.current.start());
  expect(result.current.status).toBe('recording');
  mockRecorder.millis = 7500;
  await act(() => result.current.stop());
  expect(result.current).toMatchObject({ status: 'stopped', uri: 'file:///r.m4a', durationMillis: 7500, stoppedAtLimit: false });
});

test('stops by itself, once, at the maximum length', async () => {
  const { result, rerender } = await renderHook(() => useRecitationRecorder());
  await act(() => result.current.start());
  mockRecorder.millis = MAX_RECORDING_SECONDS * 1000;
  await rerender(undefined);
  expect(mockRecorder.stop).toHaveBeenCalledTimes(1);
  expect(result.current).toMatchObject({ status: 'stopped', stoppedAtLimit: true, durationMillis: 600_000 });
});

test('explains a refused microphone', async () => {
  permission.mockResolvedValue({ granted: false } as Awaited<ReturnType<typeof requestRecordingPermissionsAsync>>);
  const { result } = await renderHook(() => useRecitationRecorder());
  await act(() => result.current.start());
  expect(result.current).toMatchObject({ status: 'error', permissionDenied: true });
  expect(mockRecorder.record).not.toHaveBeenCalled();
});
