// Which failed requests to send again, and how long to wait first.
// It reads only `status`, `errorId` and `retryAfterSeconds`, the fields of the
// SDK's InterhumanApiError, so it has no imports and runs in Node tests too.
// Guidance: https://docs.interhuman.ai/api-reference/error-handling#retry-after-a-wait

export const MAX_ATTEMPTS = 5;

// 429 codes that clear on their own. The others, ih3003 (account quota) and
// ih3006 (token video budget), need a plan change or a new token, so a retry
// sooner doesn't help.
const RETRYABLE_429 = new Set(["ih3001", "ih3002"]);

/** Whether the error came back from the API (as opposed to the network). */
export function isApiError(err) {
  return typeof err?.status === "number";
}

/**
 * Whether a request that failed with `err` is worth sending again unchanged.
 * - 503 (ih1002, ih1003) and any other 5xx: a transient fault on the API's side.
 * - 409 ih4024: the first submit with this Idempotency-Key is still being accepted.
 * - 429 ih3001 (rate limit) and ih3002 (concurrent requests).
 * - No answer at all (fetch rejects with a TypeError): the request may or may
 *   not have arrived, which the submit's Idempotency-Key makes safe to repeat.
 */
export function isRetryable(err) {
  if (err?.name === "AbortError") return false;
  if (!isApiError(err)) return err instanceof TypeError;
  if (err.status >= 500) return true;
  if (err.status === 409) return err.errorId === "ih4024";
  if (err.status === 429) return err.errorId === undefined || RETRYABLE_429.has(err.errorId);
  return false;
}

/**
 * Milliseconds to wait before attempt `attempt + 1`. Waits the Retry-After
 * seconds when the API sent them, and otherwise backs off exponentially from
 * 2 s (2, 4, 8, 16, capped at 30). Both add up to 3 s of random jitter, so
 * many clients don't retry at the same moment.
 */
export function retryDelayMs(err, attempt, random = Math.random) {
  const jitter = random() * 3000;
  const retryAfter = err?.retryAfterSeconds;
  if (typeof retryAfter === "number" && retryAfter >= 0) return retryAfter * 1000 + jitter;
  return Math.min(2000 * 2 ** (attempt - 1), 30_000) + jitter;
}
