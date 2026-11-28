import fs from "node:fs/promises";
import tls from "node:tls";
import { publicHtmlFingerprint, VERSIONED_ASSETS } from "./html.mjs";
import { NETWORKS, validateMetrics } from "./publish-metrics.mjs";

const origin = "https://links.seeknay.com";
const now = Date.now();
let failures = 0;
// Accepted risk (#186): Cloudflare uses Full TLS, which encrypts the origin connection without
// validating it, and Pages has no certificate for the custom hostname. Only that hostname mismatch
// is accepted; any other probe failure needs review.
// Started first so the handshake overlaps the HTTP checks.
const originProbe = new Promise((resolve) => {
  // Connect directly to the public Pages origin while validating the custom-domain SNI.
  const socket = tls.connect({
    host: "pbuffolino.github.io",
    port: 443,
    servername: "links.seeknay.com",
    rejectUnauthorized: true,
  });
  socket.setTimeout(15000);
  const done = (result) => {
    socket.destroy();
    resolve(result);
  };
  socket.once("secureConnect", () => done("valid"));
  socket.once("error", (error) => done(error.code));
  socket.once("timeout", () => done("timeout"));
});
async function check(name, run) {
  try {
    if (!(await run())) throw new Error("Check failed");
    console.log(`PASS: ${name}`);
  } catch {
    failures++;
    console.error(`REVIEW: ${name}`);
  }
}
async function get(pathname) {
  return fetch(`${origin}${pathname}`, {
    signal: AbortSignal.timeout(20000),
    headers: { "Cache-Control": "no-cache" },
    redirect: "manual",
  });
}
function headers(response) {
  return (
    response.headers.get("x-content-type-options") === "nosniff" &&
    response.headers.get("x-frame-options") === "DENY" &&
    response.headers.get("referrer-policy") === "strict-origin-when-cross-origin" &&
    /frame-ancestors\s+'none'/.test(response.headers.get("content-security-policy") || "")
  );
}
await check("HTTPS homepage matches this checkout and has security headers", async () => {
  const response = await get(`/?health=${now}`);
  const html = await response.text();
  return (
    response.status === 200 &&
    headers(response) &&
    publicHtmlFingerprint(html) ===
      publicHtmlFingerprint(await fs.readFile("index.html", "utf8")) &&
    !html.includes("static.cloudflareinsights.com/beacon")
  );
});
await check("HTTP redirects to HTTPS", async () => {
  const response = await fetch("http://links.seeknay.com/", {
    redirect: "manual",
    signal: AbortSignal.timeout(20000),
  });
  return [301, 308].includes(response.status) && response.headers.get("location") === `${origin}/`;
});
await check("Nested 404 has the saved error page and security headers", async () => {
  const response = await get(`/health-check-missing-${now}/nested/path`);
  return (
    response.status === 404 &&
    headers(response) &&
    (await response.text()) === (await fs.readFile("404.html", "utf8"))
  );
});
// Only literal public paths are sent over the network. Never derive request URLs from local files.
const resources = [
  ...VERSIONED_ASSETS,
  "assets/links.json",
  "assets/icons/linkedin.svg",
  "robots.txt",
  "sitemap.xml",
  "assets/og.png",
  "assets/avatar-96.jpg",
  "assets/avatar-192.jpg",
];
for (const resource of resources) {
  await check(`Published resource matches this checkout: ${resource}`, async () => {
    const response = await get(`/${resource}`);
    const expected = await fs.readFile(resource);
    return response.status === 200 && Buffer.from(await response.arrayBuffer()).equals(expected);
  });
}
await check("Metrics feed permits cross-origin reads and scheduled counts are fresh", async () => {
  const response = await get(`/assets/social-metrics.json?health=${now}`);
  const metrics = validateMetrics(await response.json());
  return (
    response.status === 200 &&
    response.headers.get("access-control-allow-origin") === "*" &&
    NETWORKS.every((network) => {
      const value = metrics[network];
      const age = now - Date.parse(value.lastSuccessAt);
      return !value.lastError && age >= -5 * 60 * 1000 && age <= 48 * 60 * 60 * 1000;
    })
  );
});
const originState = await originProbe;
if (originState === "valid") {
  console.log("INFO: Pages origin certificate validates the custom hostname; plan Full (strict)");
} else if (originState === "ERR_TLS_CERT_ALTNAME_INVALID") {
  console.log("ACCEPTED RISK: Pages origin certificate lacks the custom hostname (Full TLS, #186)");
} else {
  failures++;
  console.error(`REVIEW: Pages origin TLS probe failed unexpectedly (${originState})`);
}
process.exitCode = failures ? 1 : 0;
