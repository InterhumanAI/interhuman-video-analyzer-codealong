import { API_KEY_ID, API_KEY_SECRET } from './constants.js';

const API_BASE = 'https://api.interhuman.ai';

export async function getAccessToken() {
  const res = await fetch(API_BASE + '/v1/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      key_id: API_KEY_ID,
      key_secret: API_KEY_SECRET,
      scopes: ['interhumanai.upload']
    })
  });
  const data = await res.json();
  return data.access_token;
}

export async function uploadAndAnalyze(file, token) {
  const form = new FormData();
  form.append('file', file, file.name);
  form.append('include[]', 'conversation_quality_overall');
  form.append('include[]', 'conversation_quality_timeline');

  const controller = new AbortController();

  const res = await fetch(API_BASE + '/v1/upload/analyze', {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + token },
    body: form,
    signal: controller.signal
  });
  return res.json();
}

export async function runUpload(file) {
  const token = await getAccessToken();
  return uploadAndAnalyze(file, token);
}
