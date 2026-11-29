import fs from "node:fs/promises";
import { GENERATED_LINKS, canonicalUrl, canonicalNotFound, fallbackMarkup } from "./html.mjs";

const html = await fs.readFile("index.html", "utf8");
const links = JSON.parse(await fs.readFile("assets/links.json", "utf8"));
await fs.writeFile(
  "index.html",
  html.replace(
    GENERATED_LINKS,
    `<!-- generated-links:start -->\n${fallbackMarkup(links)}\n          <!-- generated-links:end -->`
  )
);
const base = new URL(canonicalUrl(html));
await fs.writeFile("404.html", canonicalNotFound(await fs.readFile("404.html", "utf8"), base));
