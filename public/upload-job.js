// Submit a file to Interhuman as a V2 upload job and wait for its result,
// through @interhumanai/sdk, with a client token from our own server.
import { UploadClient, newIdempotencyKey } from "/vendor/interhuman-sdk.js";
import { MAX_ATTEMPTS, isApiError, isRetryable, retryDelayMs } from "./retry-policy.js";

export const MODEL = "inter-2";
export const MAX_FILE_BYTES = 100 * 1024 * 1024; // the upload route's limit (ih4003)

// Sections the completed job's result should carry besides `windows`.
const INCLUDE = ["signals", "conversation_quality_overall", "conversation_quality_timeline"];
const POLL_INTERVAL_MS = 3000;
// Give up waiting after this long. A 30-minute file can take a while; the job
// itself keeps running, and stays readable until its `expires_at`.
const POLL_DEADLINE_MS = 30 * 60 * 1000;
// Failed-job codes worth one new submit: ih1004, the worker running the job
// restarted; ih1002, the model was unreachable (as while it restarts) and the
// docs say to retry in about a minute.
const RESUBMIT_AFTER_MS = { ih1004: 0, ih1002: 60_000 };
// Ask for a new token this long before the current one expires.
const TOKEN_REFRESH_MARGIN_MS = 60 * 1000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Client tokens from POST /api/upload-token. `renew()` mints one for a new
 * submit, so every file gets the token's whole video budget; `getToken()`,
 * which the SDK calls before every request, reuses it for that job's polls
 * and mints a new one only when it is about to expire.
 */
class UploadTokens {
  #token = null;

  async renew() {
    const res = await fetch("/api/upload-token", { method: "POST" });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      // Carry the API's error code, e.g. ih2001 (bad key) or ih2009 (key lacks
      // the upload scope), so the page can say what to do about it.
      const err = new Error(body.error ?? "Could not get an upload token from the server.");
      err.errorId = body.errorId;
      throw err;
    }
    const { accessToken, expiresIn } = await res.json();
    this.#token = { value: accessToken, expiresAt: Date.now() + expiresIn * 1000 };
    return accessToken;
  }

  async getToken() {
    if (!this.#token || Date.now() > this.#token.expiresAt - TOKEN_REFRESH_MARGIN_MS) {
      return this.renew();
    }
    return this.#token.value;
  }
}

const tokens = new UploadTokens();
const upload = new UploadClient({ tokenProvider: tokens });

/**
 * Run `request` until it succeeds, retrying what the retry policy allows up to
 * MAX_ATTEMPTS times. A client token that expired mid-job (ih2010) is
 * replaced once, and the request sent again.
 */
async function withRetry(request, onRetry) {
  let renewedToken = false;
  for (let attempt = 1; ; attempt++) {
    try {
      return await request();
    } catch (err) {
      if (isApiError(err) && err.errorId === "ih2010" && !renewedToken) {
        renewedToken = true;
        await tokens.renew();
        continue;
      }
      if (!isRetryable(err) || attempt >= MAX_ATTEMPTS) throw err;
      const delay = retryDelayMs(err, attempt);
      onRetry?.(err, Math.ceil(delay / 1000));
      await sleep(delay);
    }
  }
}

/** Read the job until it is `completed` or `failed`. */
async function pollJob(job, onStatus) {
  const deadline = Date.now() + POLL_DEADLINE_MS;
  while (job.status !== "completed" && job.status !== "failed") {
    onStatus({ phase: job.status, job });
    if (Date.now() > deadline) {
      throw new Error(`Gave up waiting: job ${job.job_id} is still ${job.status}. It stays readable until ${job.expires_at}.`);
    }
    await sleep(POLL_INTERVAL_MS);
    job = await withRetry(() => upload.getJob(job.job_id), (err, seconds) =>
      onStatus({ phase: "retrying", job, error: err, seconds }),
    );
  }
  return job;
}

/**
 * Analyze one file: submit it, wait for the job, and resolve with the
 * terminal job envelope (`completed` with `result`, or `failed` with `error`).
 * A job that failed with ih1004 (worker restarted) or ih1002 (model
 * unreachable) is submitted once more, with a new token and a new
 * Idempotency-Key, since the API does not resume it.
 *
 * `onStatus({ phase, job?, error?, seconds? })` reports progress: phase is
 * `uploading`, `queued`, `running`, `retrying` or `resubmitting`.
 */
export async function analyzeFile(file, onStatus = () => {}) {
  for (let run = 1; ; run++) {
    // One key per submit, sent again on each retry of that submit, so a retry
    // gets the job the first attempt created instead of a second job.
    const idempotencyKey = newIdempotencyKey();
    await tokens.renew();

    onStatus({ phase: "uploading" });
    let job = await withRetry(
      () => upload.submit({ file, filename: file.name, model: MODEL, include: INCLUDE, idempotencyKey }),
      (err, seconds) => onStatus({ phase: "retrying", error: err, seconds }),
    );
    job = await pollJob(job, onStatus);

    const code = job.error?.error_id;
    if (job.status === "failed" && code in RESUBMIT_AFTER_MS && run === 1) {
      onStatus({ phase: "resubmitting", job, seconds: RESUBMIT_AFTER_MS[code] / 1000 });
      await sleep(RESUBMIT_AFTER_MS[code]);
      continue;
    }
    return job;
  }
}
