import { act, renderHook } from '@testing-library/react-native';

import { useAsync } from '@/hooks/useAsync';

test('reports a failure and recovers with retry', async () => {
  const load = jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('data');
  const { result } = await renderHook(() => useAsync<string>(load, []));
  expect(result.current).toMatchObject({ data: null, loading: false, error: new Error('offline') });
  await act(async () => result.current.retry());
  expect(result.current).toMatchObject({ data: 'data', loading: false, error: null });
  expect(load).toHaveBeenCalledTimes(2);
});
