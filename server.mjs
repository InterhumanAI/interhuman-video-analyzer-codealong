// Serves the page and mints short-lived upload tokens. The API key is read
// here, on the server, and never sent to the browser.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { AuthClient, InterhumanApiError, Scope } from "@interhumanai/sdk";

const API_KEY = process.env.INTERHUMAN_API_KEY;
if (!API_KEY) {
  console.error("Set INTERHUMAN_API_KEY before starting the server, e.g.\n  INTERHUMAN_API_KEY=ih_... npm start");
  process.exit(1);
}

const PORT = Number(process.env.PORT ?? 3000);
// The only page allowed to use the tokens this server mints.
const ORIGIN = `http://localhost:${PORT}`;

// Token caps. A token covers one file: its submit and every poll of that job.
// The lifetime is clamped by the API to 60-3600 s; the browser asks for a new
// token when a long job outlives this one.
const TOKEN_TTL_SECONDS = 900;
// Total video the token may analyze: one file of up to 30 minutes, the
// longest file `inter-2` accepts.
const TOKEN_MAX_VIDEO_SECONDS = 1800;

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
// The SDK's ESM build has no imports of its own, so the browser can load it
// as-is. It is read once here, so serving it touches no file per request.
const sdkBrowserBuild = readFileSync(
  require.resolve("@interhumanai/sdk").replace(/index\.cjs$/, "index.js"),
  "utf8",
);

const auth = new AuthClient();
const app = express();

app.use(express.static(path.join(here, "public")));
app.get("/vendor/interhuman-sdk.js", (_req, res) => {
  res.type("text/javascript").send(sdkBrowserBuild);
});

app.post("/api/upload-token", async (req, res) => {
  // Only this app's own page may ask for a token. A browser always sends
  // Origin on a POST from a page; a request from another site carries its own.
  if (req.get("origin") !== ORIGIN) {
    res.status(403).json({ error: "Origin not allowed." });
    return;
  }
  try {
    const token = await auth.createClientToken({
      apiKey: API_KEY,
      scopes: [Scope.Upload], // submit and poll upload jobs, nothing else
      expiresIn: TOKEN_TTL_SECONDS,
      maxVideoSeconds: TOKEN_MAX_VIDEO_SECONDS,
      allowedOrigins: [ORIGIN],
    });
    res.set("Cache-Control", "no-store");
    res.json({ accessToken: token.access_token, expiresIn: token.expires_in });
  } catch (err) {
    // The SDK reports a request that got no answer with status 0.
    const code = !(err instanceof InterhumanApiError) || err.status === 0 ? "network" : err.errorId ?? err.status;
    console.error(`Could not mint an upload token (${code}):`, err.message);
    res.status(502).json({ error: "Could not mint an upload token.", errorId: code });
  }
});

// Listen on this machine only: anyone who can reach the token route can mint
// a token. Put the route behind your own sign-in before deploying the app.
app.listen(PORT, "localhost", () => {
  console.log(`Open ${ORIGIN}`);
});
