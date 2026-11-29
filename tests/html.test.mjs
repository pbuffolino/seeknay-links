import { test } from "node:test";
import assert from "node:assert/strict";
import { elements, attributes, text, publicHtmlFingerprint } from "../scripts/html.mjs";
import { parseTikTokProfile } from "../scripts/update-social-metrics.mjs";

test("HTML parser recognizes uppercase tags, end-tag attributes, templates, and quoted angle brackets", () => {
  const nodes = elements(
    '<template><SCRIPT data-value=">" data-src="fake">alert(1)</SCRIPT foo="bar"></template>'
  );
  const script = nodes.find((node) => node.tagName === "script");
  assert.equal(text(script), "alert(1)");
  assert.equal(attributes(script).src, undefined);
  assert.equal(attributes(script)["data-value"], ">");
});
test("TikTok JSON extraction accepts browser-recognized script end tags without executing code", () => {
  const data = {
    __DEFAULT_SCOPE__: {
      "webapp.user-detail": {
        userInfo: { user: { uniqueId: "test" }, stats: { followerCount: 12 } },
      },
    },
  };
  assert.equal(
    parseTikTokProfile(`<SCRIPT data-value=">">${JSON.stringify(data)}</SCRIPT foo="bar">`, "test"),
    12
  );
  assert.throws(() =>
    parseTikTokProfile("<script>throw new Error('never execute')</script >", "test")
  );
});
test("live HTML comparison normalizes Cloudflare email protection but catches other changes", () => {
  const original = '<a href="mailto:a@b.co"><span>a@b.co</span></a>';
  const encoded = Buffer.from(
    [17, ...Buffer.from("a@b.co")].map((byte, index) => (index ? byte ^ 17 : byte))
  ).toString("hex");
  const transformed = `<a href="/cdn-cgi/l/email-protection#${encoded}"><span><span class="__cf_email__" data-cfemail="${encoded}">protected</span></span></a><script data-cfasync="false" src="/cdn-cgi/scripts/5c5dd728/cloudflare-static/email-decode.min.js"></script>`;
  assert.equal(publicHtmlFingerprint(original), publicHtmlFingerprint(transformed));
  for (const modified of [
    transformed + "<script>alert(1)</script>",
    transformed.replace("a href", 'a onclick="alert(1)" href'),
    original.replace("a@b.co", "other@example.com"),
    transformed.replace("cloudflare-static", "other"),
  ])
    assert.notEqual(publicHtmlFingerprint(original), publicHtmlFingerprint(modified));
});

test("404 assets all follow a changed canonical URL, with or without version hashes", async () => {
  const { canonicalNotFound, NOT_FOUND_ASSETS } = await import("../scripts/html.mjs");
  const fs = await import("node:fs/promises");
  const source = await fs.readFile("404.html", "utf8");
  const base = new URL("https://links.example.com/project/");
  for (const input of [source, source.replace(/\?v=[a-f0-9]+/g, "")]) {
    const moved = canonicalNotFound(input, base);
    for (const asset of NOT_FOUND_ASSETS)
      assert(moved.includes(`="${new URL(asset, base)}"`), `${asset} must move to the new origin`);
    assert(moved.includes(`<a href="${base}">`));
    assert(!moved.includes("links.seeknay.com"), "No asset may stay on the old origin");
  }
  assert.equal(
    canonicalNotFound(source, "https://links.seeknay.com/").replace(/\?v=[a-f0-9]+/g, ""),
    source.replace(/\?v=[a-f0-9]+/g, "")
  );
});
