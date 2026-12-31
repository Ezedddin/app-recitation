import { getUserId } from '@/services/user/userId';

/**
 * Thin HTTP client for our own FastAPI backend (see /server). This is the
 * ANALYSIS backend — it in turn talks to UmmahAPI for Quran data/reference
 * audio and to OpenAI for the recitation score and feedback, but the mobile app
 * never calls either of those directly, and never holds their credentials.
 *
 * Base URL: for the iOS Simulator, `localhost` reaches the host Mac
 * directly, so the default below works out of the box when running
 * `uvicorn` locally alongside Expo. A physical device needs the Mac's LAN
 * IP instead — set EXPO_PUBLIC_API_BASE_URL to override.
 */
const DEFAULT_BASE_URL = 'http://localhost:8787';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    /** Machine-readable reason from the backend, e.g. "limit_reached". */
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const OFFLINE_MESSAGE = 'No connection to the server. Check your internet connection and try again.';
const TIMEOUT_MESSAGE = 'This is taking too long. Please try again.';
const SERVER_ERROR_MESSAGE = 'Something went wrong on our side. Please try again later.';

const READ_TIMEOUT_MS = 30_000;
// The server gives OpenAI two tries of 80 seconds, plus upload and signal analysis.
const ANALYSIS_TIMEOUT_MS = 200_000;

function baseUrl(): string {
  return process.env.EXPO_PUBLIC_API_BASE_URL ?? DEFAULT_BASE_URL;
}

async function toApiError(response: Response): Promise<ApiError> {
  try {
    const body = await response.json();
    if (typeof body?.detail === 'string') return new ApiError(body.detail, response.status);
    if (typeof body?.detail?.message === 'string') {
      return new ApiError(body.detail.message, response.status, body.detail.code);
    }
  } catch {
    // response wasn't JSON — fall through to the generic message
  }
  return new ApiError(SERVER_ERROR_MESSAGE, response.status);
}

/** One request with a time limit that also covers reading the answer; every failure is an ApiError fit to show. */
async function request<T>(
  path: string,
  timeoutMs: number,
  init?: { method: string; body: FormData; headers: Record<string, string> },
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${baseUrl()}${path}`, { ...init, signal: controller.signal });
    if (!response.ok) throw await toApiError(response);
    return await response.json();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(controller.signal.aborted ? TIMEOUT_MESSAGE : OFFLINE_MESSAGE);
  } finally {
    clearTimeout(timer);
  }
}

export function getJSON<T>(path: string): Promise<T> {
  return request<T>(path, READ_TIMEOUT_MS);
}

export async function postForm<T>(path: string, form: FormData): Promise<T> {
  return request<T>(path, ANALYSIS_TIMEOUT_MS, {
    method: 'POST',
    body: form,
    headers: { 'X-User-Id': await getUserId() },
  });
}
