import { progressService } from '@/services/progress';
import type { PracticeAttempt } from '@/types';

const NOW = new Date(2027, 0, 15, 12);

function attempt(daysAgo: number, overrides: Partial<PracticeAttempt> = {}, score = 70): PracticeAttempt {
  const createdAt = new Date(NOW);
  createdAt.setDate(createdAt.getDate() - daysAgo);
  const base = { id: `${daysAgo}`, surahId: '1', ayahNumber: 2, reciterId: '1', createdAt: createdAt.toISOString() };
  return {
    ...base,
    durationSeconds: 30,
    recordingUri: 'file:///r.m4a',
    analysis: { ...base, attemptNumber: 1, overallScore: score, feedback: '' },
    ...overrides,
  };
}

beforeEach(() => jest.useFakeTimers({ now: NOW }));
afterEach(() => jest.useRealTimers());

test('a new user has an empty summary', () => {
  expect(progressService.summarize([])).toMatchObject({
    streakDays: 0,
    totalMinutesPracticed: 0,
    ayatPracticed: 0,
    ayatMastered: 0,
    averageScore: 0,
  });
});

test('minutes add up over all attempts', () => {
  expect(progressService.summarize([attempt(0), attempt(0), attempt(1), attempt(1)]).totalMinutesPracticed).toBe(2);
});

test('the streak counts consecutive days up to today and stops at a gap', () => {
  expect(progressService.summarize([attempt(0), attempt(1), attempt(2), attempt(4)]).streakDays).toBe(3);
});

test('a flow counts every ayah as practiced but none as mastered', () => {
  const summary = progressService.summarize([attempt(0, { ayahNumber: 1, ayahNumberEnd: 5 }, 95)]);
  expect(summary).toMatchObject({ ayatPracticed: 5, ayatMastered: 0 });
});

test('the best score decides whether an ayah is mastered', () => {
  const summary = progressService.summarize([attempt(0, {}, 90), attempt(0, {}, 50), attempt(0, { ayahNumber: 3 }, 80)]);
  expect(summary).toMatchObject({ ayatPracticed: 2, ayatMastered: 1 });
});
