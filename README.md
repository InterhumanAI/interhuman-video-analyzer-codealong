# Interhuman Video Analyzer Codealong

Build a simple web app that uploads a video to the Interhuman API and returns structured analysis, including social signals, per-signal rationale, and optional conversation quality metrics.

## What this project shows

- API authentication flow (`key_id` + `key_secret` -> access token with `interhumanai.upload` scope)
- Video upload and analysis request to `POST /v1/upload/analyze`
- Rendering analysis results in a simple UI
- Optional conversation quality outputs:
  - `conversation_quality_overall`
  - `conversation_quality_timeline`

## Follow along

- Docs codealong: [https://docs.interhuman.ai/how-to/build-video-analyzer-app-codealong](https://docs.interhuman.ai/how-to/build-video-analyzer-app-codealong)
- Video walkthrough: [https://www.youtube.com/watch?v=RTOhpJjGHOU](https://www.youtube.com/watch?v=RTOhpJjGHOU)

## Project structure

- `index.html` - simple UI for selecting a file and displaying API response
- `api.js` - auth + upload/analyze request logic
- `constants.js` - local API credentials

## Prerequisites

- Interhuman account + API key (create one at [platform.interhuman.ai](https://platform.interhuman.ai))
- Node.js
- A local video file for testing (you can download one from [docs.interhuman.ai sample video](https://docs.interhuman.ai/getting-started/whitney-houston%E2%80%99s-response-to-being-vocally-compared-to-mariah-carey.mp4))

## Quick start

> [!WARNING]
> Demo only: this project uses client-side credential handling for learning purposes.
> Do not use this auth pattern in production.

1. Add your credentials in `constants.js`:
   - `API_KEY_ID`
   - `API_KEY_SECRET`
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the app:
   ```bash
   npm start
   ```
4. Open the local URL shown in the terminal.
5. Upload a video file and click **Upload**.

## Learn more

- Interhuman docs: [https://docs.interhuman.ai](https://docs.interhuman.ai)
- Upload & Analyze API reference: [https://docs.interhuman.ai/api-reference/upload-analyze](https://docs.interhuman.ai/api-reference/upload-analyze)
- Social signals explanation: [https://docs.interhuman.ai/explanations/social-signals](https://docs.interhuman.ai/explanations/social-signals)
- Conversation quality explanation: [https://docs.interhuman.ai/explanations/conversation-quality](https://docs.interhuman.ai/explanations/conversation-quality)

## Notes

This repo is intended as a learning/demo implementation from the official codealong.
For production integrations, prefer secure secret management and backend token exchange instead of client-side credentials.
