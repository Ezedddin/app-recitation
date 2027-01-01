import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import AiConsentScreen from '@/app/ai-consent';
import { RecitationRecorderPanel } from '@/components/audio';
import type { UseRecitationRecorderResult } from '@/hooks/useRecitationRecorder';
import { useAppStore } from '@/stores/useAppStore';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: jest.fn(),
}));
jest.mock('expo-audio', () => ({}));

const params = jest.mocked(useLocalSearchParams);

beforeEach(() => {
  jest.clearAllMocks();
  params.mockReturnValue({});
  useAppStore.setState({ aiConsentAt: null });
});

test('the screen names OpenAI and saves the permission', async () => {
  await render(<AiConsentScreen />);
  expect(screen.getByText('May we send your recordings to OpenAI?')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('I give permission'));
  expect(useAppStore.getState().aiConsentAt).not.toBeNull();
  expect(router.back).toHaveBeenCalled();
});

test('onboarding goes on without AI after a refusal', async () => {
  params.mockReturnValue({ next: 'onboarding' });
  await render(<AiConsentScreen />);
  await fireEvent.press(screen.getByLabelText('Continue without AI'));
  expect(useAppStore.getState().aiConsentAt).toBeNull();
  expect(router.replace).toHaveBeenCalledWith('/onboarding/choose-reciter');
});

test('a given permission can be withdrawn', async () => {
  useAppStore.getState().giveAiConsent();
  await render(<AiConsentScreen />);
  await fireEvent.press(screen.getByLabelText('Withdraw permission'));
  expect(useAppStore.getState().aiConsentAt).toBeNull();
});

test('recording asks for permission first', async () => {
  const start = jest.fn();
  const recorder = { status: 'idle', uri: null, errorMessage: null, permissionDenied: false, start };
  const panel = <RecitationRecorderPanel recorder={recorder as unknown as UseRecitationRecorderResult} onAnalyze={jest.fn()} />;

  await render(panel);
  await fireEvent.press(screen.getByLabelText('Start recording'));
  expect(router.push).toHaveBeenCalledWith('/ai-consent');
  expect(start).not.toHaveBeenCalled();

  await act(async () => useAppStore.getState().giveAiConsent());
  await fireEvent.press(screen.getByLabelText('Start recording'));
  expect(start).toHaveBeenCalledTimes(1);
});
