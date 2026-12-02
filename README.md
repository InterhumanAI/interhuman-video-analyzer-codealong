# Interhuman Video Analyzer Codealong

Build a simple web app that uploads a video to the Interhuman API and shows its analysis: engagement and social signals for each window of the video, each signal's rationale, and conversation-quality metrics.

## What this project shows

- A small Node server that keeps your API key and mints a short-lived **client token** for the browser (`POST /v1/client_tokens`, scope `interhumanai.upload`), so the key never reaches the page
- Submitting a video from the browser to `POST /v2/upload/analyze` as an analysis **job** with the [`@interhumanai/sdk`](https://docs.interhuman.ai/sdk-reference/typescript-sdk) and the `inter-2` model
- Polling `GET /v2/upload/jobs/{job_id}` until the job is `completed` or `failed`, with a processing state in between
- Retrying safely: one `Idempotency-Key` per file, `Retry-After` plus jitter, and backoff
- Rendering `result.windows[]`, the whole-file `result.signals`, and `result.conversation_quality`

## Follow along

- Docs codealong: [https://docs.interhuman.ai/how-to/build-video-analyzer-app-codealong](https://docs.interhuman.ai/how-to/build-video-analyzer-app-codealong)
- Video walkthrough: [https://www.youtube.com/watch?v=RTOhpJjGHOU](https://www.youtube.com/watch?v=RTOhpJjGHOU) (recorded against the earlier upload API; follow this repository and the docs page for the API calls)

## Project structure

- `server.mjs`: serves `public/` and the SDK, and exposes `POST /api/upload-token`, which mints a client token with the SDK's `AuthClient`
- `public/index.html`: the page: a file input, an **Analyze** button, a processing indicator and the results
- `public/app.js`: the UI: validates the file, shows progress and errors, and renders the result
- `public/upload-job.js`: submits the file and polls the job through the SDK, with client tokens from the server
- `public/retry-policy.js`: which failures to retry and how long to wait
- `test/`: unit tests for the retry policy

## Prerequisites

- Node.js 20 or later
- An Interhuman API key with the `interhumanai.upload` scope (create one at [platform.interhuman.ai](https://platform.interhuman.ai))
- A local video file with both a video and an audio track, at least 3 seconds long, at most 30 minutes and 100 MB, in mp4, mov, avi, mkv, webm or mpeg-ts. The [docs sample video](https://docs.interhuman.ai/getting-started/whitney-houston%E2%80%99s-response-to-being-vocally-compared-to-mariah-carey.mp4) works.

## Quick start

The app needs one environment variable, `INTERHUMAN_API_KEY`. It is read by the server only.

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the app with your API key:
   ```bash
   INTERHUMAN_API_KEY=ih_your_key npm start
   ```
3. Open [http://localhost:3000](http://localhost:3000). Use `localhost`, not `127.0.0.1`: the server only hands tokens to a page served from `http://localhost:3000`, the origin the tokens are also pinned to.
4. Choose a video file and click **Analyze**. The status line moves through uploading, queued and analyzing, and the results appear when the job completes.

To use another port, set `PORT` as well (`PORT=8080 INTERHUMAN_API_KEY=… npm start`), and open that port instead.

Run the unit tests with `npm test`.

## How it works

1. **Token.** For each file, the page asks the server for a client token. The server mints it with the API key, carrying only the `interhumanai.upload` scope, a 15-minute lifetime, a budget of 30 minutes of video, and the page's own origin as its only allowed origin. The page sends that token, never the key, on the submit and every poll, and asks for a new one if a long job outlives it.
2. **Submit.** `upload.submit()` sends the file to `POST /v2/upload/analyze` with `model: "inter-2"` and the `signals`, `conversation_quality_overall` and `conversation_quality_timeline` include flags. The API answers `202` with a job envelope.
3. **Poll.** The page reads the job every 3 seconds with `upload.getJob()` until its `status` is `completed` (with `result`) or `failed` (with `error`).
4. **Retry.** A `503` (`ih1002`, `ih1003`), other `5xx`, a `409` `ih4024`, a `429` `ih3001` or `ih3002`, or a request that got no answer, is tried up to 5 times in all, after the `Retry-After` seconds plus up to 3 seconds of jitter, or with exponential backoff when there's no `Retry-After`. The submit's `Idempotency-Key` is made once per file and sent with each retry, so a retry never creates a second job. A job that fails with `ih1004` (the worker running it restarted) is submitted once more with a new token and a new key, and so is one that fails with `ih1002` (the model was unreachable), after a minute.
5. **Result.** A job's result stays readable for 24 hours after submission. Errors show their `ih` code and what to do about it.

## Before you deploy

Anyone who can reach `POST /api/upload-token` can mint a token on your account, so the server listens on `localhost` only and accepts token requests only from its own page. Before deploying the app, put the route behind your own sign-in, and set the allowed origin to your app's real origin.

## Learn more

- Interhuman docs: [https://docs.interhuman.ai](https://docs.interhuman.ai)
- Analyze an upload: [https://docs.interhuman.ai/api-reference/upload-analyze](https://docs.interhuman.ai/api-reference/upload-analyze)
- Upload jobs: [https://docs.interhuman.ai/api-reference/upload-jobs](https://docs.interhuman.ai/api-reference/upload-jobs)
- Client tokens: [https://docs.interhuman.ai/api-reference/client-tokens](https://docs.interhuman.ai/api-reference/client-tokens)
- Error handling: [https://docs.interhuman.ai/api-reference/error-handling](https://docs.interhuman.ai/api-reference/error-handling)
- Social signals: [https://docs.interhuman.ai/explanations/social-signals](https://docs.interhuman.ai/explanations/social-signals)
- Conversation quality: [https://docs.interhuman.ai/explanations/conversation-quality](https://docs.interhuman.ai/explanations/conversation-quality)
