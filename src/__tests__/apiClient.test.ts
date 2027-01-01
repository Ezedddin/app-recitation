import { ApiError, getJSON, postForm } from '@/services/api/client';

jest.mock('@/services/user/userId', () => ({ getUserId: async () => 'user-1' }));

const fetchMock = jest.fn();
const realFetch = globalThis.fetch;

beforeEach(() => {
  fetchMock.mockReset();
  globalThis.fetch = fetchMock;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  jest.useRealTimers();
});

function respond(status: number, body: unknown) {
  fetchMock.mockResolvedValue({
    ok: status < 400,
    status,
    json: async () => {
      if (body === undefined) throw new SyntaxError('not JSON');
      return body;
    },
  });
}

test('returns the answer and identifies the user on analyses', async () => {
  respond(200, { ok: true });
  await expect(postForm('/x', new FormData())).resolves.toEqual({ ok: true });
  expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'POST', headers: { 'X-User-Id': 'user-1' } });
});

test('passes on the readable message and code from the server', async () => {
  respond(402, { detail: { code: 'limit_reached', message: 'Used up.' } });
  await expect(getJSON('/x')).rejects.toMatchObject({ message: 'Used up.', status: 402, code: 'limit_reached' });
  respond(422, { detail: 'Your recording is too long.' });
  await expect(getJSON('/x')).rejects.toThrow('Your recording is too long.');
});

test('hides technical errors', async () => {
  respond(500, undefined);
  await expect(getJSON('/x')).rejects.toThrow('Something went wrong on our side');
  fetchMock.mockRejectedValue(new TypeError('getaddrinfo ENOTFOUND'));
  const error = await getJSON('/x').catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect((error as ApiError).message).toMatch(/^No connection to the server/);
});

test('gives up when the server does not answer', async () => {
  jest.useFakeTimers();
  fetchMock.mockImplementation(
    (_url: string, init: { signal: AbortSignal }) =>
      new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')))),
  );
  const result = expect(getJSON('/x')).rejects.toThrow('taking too long');
  await jest.advanceTimersByTimeAsync(30_000);
  await result;
});
