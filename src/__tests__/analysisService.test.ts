import { LimitReachedError, RemoteAnalysisService } from '@/services/analysis';
import { PaywalledAnalysisService } from '@/services/analysis/PaywalledAnalysisService';
import { ApiError, postForm } from '@/services/api/client';
import { presentPaywall } from '@/services/purchases';
import { useAppStore } from '@/stores/useAppStore';

jest.mock('@/services/purchases', () => ({ presentPaywall: jest.fn() }));
jest.mock('@/services/api/client', () => ({
  ...jest.requireActual('@/services/api/client'),
  postForm: jest.fn(),
}));
jest.mock('expo-file-system', () => ({
  File: class extends Blob {
    constructor(_uri: string) {
      super(['audio']);
    }
  },
}));

const request = { surahId: '1', ayahNumber: 2, reciterId: '1', recordingUri: 'file:///r.m4a', attemptNumber: 1 };
const result = { id: 'a' };
const limit = new ApiError('Used up.', 402, 'limit_reached');
const paywall = jest.mocked(presentPaywall);
const upload = jest.mocked(postForm);

beforeEach(() => {
  paywall.mockReset();
  upload.mockReset().mockResolvedValue(result);
});

describe('permission for AI', () => {
  test('nothing is uploaded without it, or after withdrawing it', async () => {
    const { giveAiConsent, withdrawAiConsent } = useAppStore.getState();
    withdrawAiConsent();
    await expect(new RemoteAnalysisService().analyze(request)).rejects.toThrow('permission');
    giveAiConsent();
    withdrawAiConsent();
    await expect(new RemoteAnalysisService().analyze(request)).rejects.toThrow('permission');
    expect(upload).not.toHaveBeenCalled();
  });

  test('with it, the recording is sent', async () => {
    useAppStore.getState().giveAiConsent();
    await expect(new RemoteAnalysisService().analyze(request)).resolves.toBe(result);
    expect(upload).toHaveBeenCalledTimes(1);
  });
});

describe('paywall', () => {
  const inner = { analyze: jest.fn() };
  const service = new PaywalledAnalysisService(inner);
  beforeEach(() => inner.analyze.mockReset());

  test('analyses the same recording after subscribing', async () => {
    inner.analyze.mockRejectedValueOnce(limit).mockResolvedValueOnce(result);
    paywall.mockResolvedValue(true);
    await expect(service.analyze(request)).resolves.toBe(result);
    expect(inner.analyze).toHaveBeenLastCalledWith(request);
  });

  test('explains the limit when the user does not subscribe or the store fails', async () => {
    inner.analyze.mockRejectedValue(limit);
    paywall.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('store down'));
    await expect(service.analyze(request)).rejects.toThrow(LimitReachedError);
    await expect(service.analyze(request)).rejects.toThrow('Used up.');
  });

  test('stays closed for other errors', async () => {
    inner.analyze.mockRejectedValue(new ApiError('Broken.', 502));
    await expect(service.analyze(request)).rejects.toThrow('Broken.');
    expect(paywall).not.toHaveBeenCalled();
  });
});
