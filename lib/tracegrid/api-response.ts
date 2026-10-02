export const AUTHENTICATION_REQUIRED_EVENT = 'tracegrid-authentication-required';
export const SESSION_REQUIRED_MESSAGE = 'Your sign-in has expired or is unavailable. Download your local draft before signing in again. A new sign-in opens a blank workspace.';
export const isStorageRateLimitMessage = (message: string) => /HTTP 429/.test(message) || message.includes('NoCodeBackend journal storage is not available');

type ErrorDetails = { code?: string; recovery?: unknown };
export class ApiResponseError extends Error {
  readonly code: string;
  readonly status: number;
  readonly recovery?: unknown;
  constructor(message: string, status: number, details: ErrorDetails = {}) {
    super(message);
    this.name = 'ApiResponseError';
    this.status = status;
    this.code = details.code ?? 'unexpected_response';
    this.recovery = details.recovery;
  }
}

function fail(message: string, status: number, details: ErrorDetails = {}): never {
  const error = new ApiResponseError(message, status, details);
  if (error.status === 401 && error.code === 'authentication_required' && typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AUTHENTICATION_REQUIRED_EVENT));
  }
  throw error;
}

function isLoginResponse(response: Response): boolean {
  if (!response.redirected || !response.url) return false;
  try { return new URL(response.url).pathname.replace(/\/$/, '') === '/login'; } catch { return false; }
}

/** Parse API responses without displaying upstream HTML or treating a followed
 * login redirect as success. Callers retain their request IDs and decide when
 * to retry; this reader never replays a request or navigates away from edits. */
export async function readApiJson<T = any>(response: Response, fallback = 'The request could not be confirmed.'): Promise<T> {
  if (response.status === 401 || isLoginResponse(response)) {
    fail(SESSION_REQUIRED_MESSAGE, 401, { code: 'authentication_required' });
  }
  const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
  const isJson = contentType === 'application/json' || contentType.startsWith('application/') && contentType.endsWith('+json');
  const unexpected = () => {
    // Retain transport diagnostics without logging a body, mission, URL or credential.
    console.warn('[TraceGrid] Unexpected API response', { status: response.status, contentType, redirected: response.redirected });
    const reason = response.status === 413 ? 'The server rejected the request because it is too large.'
      : response.status === 429 ? 'The server is receiving too many requests. Wait before checking again.'
      : response.status === 504 || response.status === 408 ? 'The server did not confirm the request before its time limit.'
      : 'The server returned an unexpected response instead of mission data.';
    return fail(`${fallback} ${reason} Your inputs are retained. Check the saved status before retrying a submission.`, response.status);
  };
  if (!isJson || response.redirected) return unexpected();
  let data;
  try { data = await response.json(); } catch { return unexpected(); }
  if (!data || typeof data !== 'object') return unexpected();
  if (!response.ok) {
    const code = typeof data.error?.code === 'string' ? data.error.code : undefined;
    const message = typeof data.error === 'string' ? data.error : data.error?.message;
    const safeMessage = typeof message === 'string' && message.trim() && !/<(?:!doctype|html|head|body)\b/i.test(message) ? message : fallback;
    fail(safeMessage, response.status, { code, recovery: data.recovery });
  }
  return data as T;
}
