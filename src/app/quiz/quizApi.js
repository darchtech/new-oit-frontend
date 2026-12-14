// Network helpers for the quiz page.
//
// Every quiz endpoint used with fetchWithRetry is idempotent on the server
// (register / start / submit-answer / submit-quiz), so a request whose
// response was lost can safely be sent again.

// Only these statuses mean "the server was too busy - try again later"
const RETRYABLE_STATUSES = new Set([429, 502, 503, 504]);
// Statuses whose Retry-After header we honour
const RETRY_AFTER_STATUSES = new Set([429, 503]);
const MAX_RETRY_AFTER_MS = 5000;
const BASE_BACKOFF_MS = 500;
const MAX_JITTER_MS = 300;
// Statuses that must not carry a body when re-creating a Response
const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

const TIMEOUT_MESSAGE =
  "The server is taking too long to respond. Please try again.";
const NETWORK_MESSAGE =
  "Network error. Please check your connection and try again.";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 500ms * 2^n plus 0-300ms random jitter
const backoffDelay = (retryIndex) =>
  BASE_BACKOFF_MS * 2 ** retryIndex + Math.floor(Math.random() * MAX_JITTER_MS);

// Retry-After in seconds (429 / 503 only), capped. null if absent / unusable.
// Note: cross-origin, the header is only readable if the server exposes it.
const retryAfterDelay = (response) => {
  if (!RETRY_AFTER_STATUSES.has(response.status)) return null;
  const header = response.headers.get("Retry-After");
  if (header === null || header.trim() === "") return null;
  const seconds = Number(header);
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  return Math.min(seconds * 1000, MAX_RETRY_AFTER_MS);
};

// One attempt. The timeout covers the whole exchange, including reading the
// body, so a stalled response can never leave the page waiting forever.
const fetchOnce = async (url, options, timeoutMs) => {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const body = await response.text();
    // Hand back a fully-buffered Response so callers can still use .json()
    return new Response(
      NULL_BODY_STATUSES.has(response.status) ? null : body,
      {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      },
    );
  } catch (err) {
    const error = new Error(timedOut ? TIMEOUT_MESSAGE : NETWORK_MESSAGE);
    error.isNetworkError = true;
    error.isTimeout = timedOut;
    error.cause = err;
    throw error;
  } finally {
    clearTimeout(timer);
  }
};

/**
 * fetch() with a per-attempt timeout and retries for transient failures.
 *
 * Retries on network errors, timeouts and HTTP 429 / 502 / 503 / 504 with
 * exponential backoff (500ms * 2^n + 0-300ms jitter, or Retry-After capped at
 * 5s). Any other response - including other 4xx / 5xx - is returned as is.
 *
 * If every attempt fails with a retryable status, the last response is
 * returned; if every attempt fails with a network error / timeout, an Error
 * with a user-friendly message is thrown.
 *
 * @param {string} url
 * @param {RequestInit} options
 * @param {{retries?: number, timeoutMs?: number,
 *   onRetry?: (info: {attempt: number, delayMs: number, status?: number, error?: Error}) => void}} config
 * @returns {Promise<Response>}
 */
export const fetchWithRetry = async (
  url,
  options = {},
  { retries = 3, timeoutMs = 15000, onRetry } = {},
) => {
  for (let attempt = 0; ; attempt += 1) {
    const isLastAttempt = attempt >= retries;
    let response = null;
    let error = null;

    try {
      response = await fetchOnce(url, options, timeoutMs);
    } catch (err) {
      error = err;
    }

    if (response && !RETRYABLE_STATUSES.has(response.status)) {
      return response;
    }
    if (isLastAttempt) {
      if (response) return response;
      throw error;
    }

    const retryAfter = response ? retryAfterDelay(response) : null;
    const delayMs = retryAfter !== null ? retryAfter : backoffDelay(attempt);

    if (onRetry) {
      try {
        onRetry({
          attempt: attempt + 1,
          delayMs,
          status: response ? response.status : undefined,
          error: error || undefined,
        });
      } catch {
        // a UI callback must never break the request
      }
    }

    await sleep(delayMs);
  }
};
