import assert from "node:assert/strict";
import test from "node:test";
import { InterhumanApiError } from "@interhumanai/sdk";
import { isRetryable, retryDelayMs } from "../public/retry-policy.js";

// Build the same error the SDK throws for an error response.
const apiError = (status, errorId, retryAfterSeconds) =>
  new InterhumanApiError({ status, body: errorId ? { error_id: errorId } : undefined, retryAfterSeconds });

test("retries 503 (ih1002, ih1003) and other 5xx", () => {
  assert.equal(isRetryable(apiError(503, "ih1002", 10)), true);
  assert.equal(isRetryable(apiError(503, "ih1003")), true);
  assert.equal(isRetryable(apiError(500, "ih1001")), true);
  assert.equal(isRetryable(apiError(502)), true);
});

test("retries 409 only for ih4024", () => {
  assert.equal(isRetryable(apiError(409, "ih4024", 5)), true);
  assert.equal(isRetryable(apiError(409, "ih9999")), false);
});

test("retries 429 rate and concurrency limits, not quota or token budget", () => {
  assert.equal(isRetryable(apiError(429, "ih3001", 30)), true);
  assert.equal(isRetryable(apiError(429, "ih3002")), true);
  assert.equal(isRetryable(apiError(429, "ih3003")), false);
  assert.equal(isRetryable(apiError(429, "ih3006")), false);
});

test("does not retry requests that need fixing", () => {
  for (const [status, id] of [[400, "ih4002"], [401, "ih2011"], [403, "ih2003"], [404, "ih4021"], [413, "ih4003"], [422, "ih4023"], [422, "ih5008"]]) {
    assert.equal(isRetryable(apiError(status, id)), false, `${status} ${id}`);
  }
});

test("retries a request that got no answer, but not an abort", () => {
  // What the SDK throws when fetch itself fails: status 0, no error_id.
  assert.equal(isRetryable(new InterhumanApiError({ status: 0, message: "Network request to https://api.interhuman.ai/v2/upload/analyze failed: Failed to fetch" })), true);
  assert.equal(isRetryable(new TypeError("Failed to fetch")), true);
  assert.equal(isRetryable(new DOMException("aborted", "AbortError")), false);
  assert.equal(isRetryable(new Error("something else")), false);
});

test("waits Retry-After plus up to 3 s of jitter", () => {
  assert.equal(retryDelayMs(apiError(503, "ih1002", 10), 1, () => 0), 10_000);
  assert.equal(retryDelayMs(apiError(503, "ih1002", 60), 4, () => 0.5), 61_500);
  assert.equal(retryDelayMs(apiError(409, "ih4024", 5), 1, () => 0.999) < 8000, true);
});

test("backs off exponentially without Retry-After, capped at 30 s", () => {
  const delays = [1, 2, 3, 4, 5, 6].map((attempt) => retryDelayMs(new InterhumanApiError({ status: 0 }), attempt, () => 0));
  assert.deepEqual(delays, [2000, 4000, 8000, 16_000, 30_000, 30_000]);
});
