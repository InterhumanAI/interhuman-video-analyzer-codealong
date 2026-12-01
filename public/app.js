import { MAX_FILE_BYTES, MODEL, analyzeFile } from "./upload-job.js";

// What to tell the user for the error codes a file or account can cause.
// Every code: https://docs.interhuman.ai/api-reference/error-handling
const ERROR_HINTS = {
  ih1003: "The service is unavailable right now. Try again in a few minutes.",
  ih1001: "Something went wrong on Interhuman's side. Try again.",
  ih1002: "The model is unavailable right now. Try again in a minute or two.",
  ih1004: "The analysis was interrupted on the server, twice. Try again later.",
  ih2001: "The server's API key is not valid. Check INTERHUMAN_API_KEY.",
  ih2003: "The upload token lacks the interhumanai.upload scope.",
  ih2009: "The server's API key does not have the interhumanai.upload scope.",
  ih3001: "Too many requests. Wait a moment and try again.",
  ih3002: "Too many analyses are running at once. Wait for one to finish.",
  ih3003: "The account has used up its quota.",
  ih3006: "The upload token has used up its video budget. Try again to get a new one.",
  ih4002: "This file type is not supported. Use mp4, mov, avi, mkv, webm or mpeg-ts.",
  ih4003: "The file is larger than 100 MB.",
  ih4004: "The recording is longer than 30 minutes.",
  ih4007: "The recording is shorter than 3 seconds.",
  ih4021: "The job was not found or has expired. Analyze the file again.",
  ih5001: "The file has no video track, or is empty.",
  ih5002: "The file could not be read as a video. Re-encode it and try again.",
  ih5008: "The file has no audio track. inter-2 needs both picture and sound.",
};

const fileInput = document.getElementById("file");
const analyzeBtn = document.getElementById("analyzeBtn");
const statusEl = document.getElementById("status");
const spinner = document.getElementById("spinner");
const resultsEl = document.getElementById("results");
const rawEl = document.getElementById("raw");

document.getElementById("model").textContent = MODEL;

fileInput.addEventListener("change", () => {
  statusEl.textContent = "";
});

analyzeBtn.addEventListener("click", async () => {
  const file = fileInput.files?.[0];
  if (!file) {
    statusEl.textContent = "Please select a video file first.";
    return;
  }
  if (file.size > MAX_FILE_BYTES) {
    const sizeMB = (file.size / (1024 * 1024)).toFixed(1);
    statusEl.textContent = `File is too large (${sizeMB} MB). The maximum is 100 MB.`;
    return;
  }

  analyzeBtn.disabled = true;
  spinner.hidden = false;
  resultsEl.replaceChildren();
  rawEl.textContent = "";
  try {
    const job = await analyzeFile(file, showProgress);
    rawEl.textContent = JSON.stringify(job, null, 2);
    if (job.status === "completed") {
      statusEl.textContent = `Done. Job ${job.job_id}, readable until ${new Date(job.expires_at).toLocaleString()}.`;
      renderResult(job.result);
    } else {
      showError(job.error?.error_id, job.error?.message, job.error?.correlation_id);
    }
  } catch (err) {
    showError(err.errorId, err.body?.message ?? err.message, err.correlationId);
  } finally {
    spinner.hidden = true;
    analyzeBtn.disabled = false;
  }
});

function showProgress({ phase, job, error, seconds }) {
  const id = job ? ` (job ${job.job_id})` : "";
  const messages = {
    uploading: "Uploading…",
    queued: `Queued${id}…`,
    running: `Analyzing${id}…`,
    retrying: `${error?.errorId ? `The API asked us to wait (${error.errorId})` : error?.status ? `The API answered ${error.status}` : "No answer from the API"}. Retrying in ${seconds} s…`,
    resubmitting: `The job failed (${job?.error?.error_id}). Submitting the file again${seconds ? ` in ${seconds} s` : ""}…`,
  };
  statusEl.textContent = messages[phase] ?? phase;
}

function showError(code, message, correlationId) {
  const hint = code ? ERROR_HINTS[code] : undefined;
  let text = `${code ? `Error ${code}` : "Error"}: ${hint ?? message ?? "Something went wrong."}`;
  if (hint && message) text += ` (${message})`;
  if (correlationId) text += ` Correlation ID: ${correlationId}.`;
  statusEl.textContent = text;
}

// --- Rendering. Everything from the API goes in through textContent. ---

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

const fmt = (seconds) => `${Number(seconds).toFixed(1)}s`;

function signalItem(signal) {
  const li = el("li");
  li.append(el("strong", signal.type), ` ${fmt(signal.start)}–${fmt(signal.end)}`);
  if (signal.probability) li.append(" ", el("span", signal.probability, `prob prob-${signal.probability}`));
  if (signal.rationale) li.append(el("p", signal.rationale, "rationale"));
  return li;
}

function signalList(signals) {
  if (!signals?.length) return el("p", "No signals detected.", "muted");
  const ul = el("ul", null, "signals");
  ul.append(...signals.map(signalItem));
  return ul;
}

function qualityTable(rows) {
  const keys = ["quality_index", "clarity", "authority", "energy", "rapport", "learning"];
  const table = el("table");
  const head = el("tr");
  head.append(el("th", "Span"), ...keys.map((k) => el("th", k.replace("_", " "))));
  table.append(head);
  for (const { label, values } of rows) {
    const tr = el("tr");
    tr.append(el("td", label), ...keys.map((k) => el("td", values?.[k] ?? "–")));
    table.append(tr);
  }
  return table;
}

function renderResult(result) {
  const sections = [];

  const quality = result.conversation_quality;
  if (quality?.overall || quality?.timeline?.length) {
    const section = el("section");
    section.append(el("h3", "Conversation quality"));
    const rows = [];
    if (quality.overall) rows.push({ label: "Overall", values: quality.overall });
    for (const entry of quality.timeline ?? []) {
      rows.push({ label: `${fmt(entry.start)}–${fmt(entry.end)}`, values: entry.values });
    }
    section.append(qualityTable(rows));
    sections.push(section);
  }

  if (result.signals) {
    const section = el("section");
    section.append(el("h3", "Signals across the file"), signalList(result.signals));
    sections.push(section);
  }

  const windows = el("section");
  windows.append(
    el("h3", `Windows (${result.windows.length} × ${result.window_seconds}s, ${fmt(result.duration_seconds)} in all)`),
  );
  for (const w of result.windows) {
    const card = el("div", null, "window");
    const header = el("div", null, "window-head");
    header.append(
      el("span", `#${w.index} ${fmt(w.start_seconds)}–${fmt(w.end_seconds)}`),
      el("span", w.engagement_status, `engagement engagement-${w.engagement_status}`),
    );
    card.append(header, signalList(w.signals));
    windows.append(card);
  }
  sections.push(windows);

  resultsEl.replaceChildren(...sections);
}
