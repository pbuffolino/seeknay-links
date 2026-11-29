import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs/promises";
import { NETWORKS } from "../../scripts/publish-metrics.mjs";

const links = JSON.parse(await fs.readFile("assets/links.json", "utf8"));
test.beforeEach(async ({ page }) => {
  await page.route("https://www.googletagmanager.com/**", (route) =>
    route.fulfill({ body: "", contentType: "text/javascript" })
  );
});
for (const colorScheme of ["light", "dark"]) {
  test(`${colorScheme} theme is accessible and has no CSP violations`, async ({ page }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
      window.cspViolations = [];
      document.addEventListener("securitypolicyviolation", (event) =>
        window.cspViolations.push(event.violatedDirective)
      );
    });
    await page.emulateMedia({ colorScheme });
    await page.goto("/");
    await expect(page.locator("#links-container a")).toHaveCount(links.length);
    await expect(page.locator("#total-followers")).not.toHaveText("Loading...");
    await expect(page.locator("#cookie-consent-banner")).toBeVisible();
    const accessibility = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(accessibility.violations).toEqual([]);
    expect(await page.evaluate(() => window.cspViolations)).toEqual([]);
    expect(errors).toEqual([]);
    await page
      .getByRole("button", {
        name: colorScheme === "dark" ? "Switch to light mode" : "Switch to dark mode",
      })
      .click();
    await expect(page.locator("html")).toHaveClass(colorScheme === "dark" ? "" : "dark-mode");
  });
}
test("theme applies before first paint, without waiting for the deferred UI script", async ({
  page,
}) => {
  await page.route(/js\/ui\.js/, (route) => route.abort());
  // Record the theme class at the moment <body> is created. A deferred or late theme script
  // would leave it unset here, which is the state the browser could paint.
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (!document.body) return;
      window.darkWhenBodyCreated = document.documentElement.classList.contains("dark-mode");
      observer.disconnect();
    }).observe(document, { childList: true, subtree: true });
  });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  expect(await page.evaluate(() => window.darkWhenBodyCreated)).toBe(true);
  await expect(page.locator("html")).toHaveClass("dark-mode");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(15, 23, 42)");

  await page.emulateMedia({ colorScheme: "light" });
  await page.evaluate(() => localStorage.setItem("theme", "dark"));
  await page.reload();
  await expect(page.locator("html")).toHaveClass("dark-mode");
  await page.evaluate(() => localStorage.setItem("theme", "light"));
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(page.locator("html")).toHaveClass("");
});
test("404 page follows the system theme", async ({ page }) => {
  await page.route("https://links.seeknay.com/**", async (route) => {
    const response = await page.request.get(new URL(route.request().url()).pathname);
    await route.fulfill({ response });
  });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("https://links.seeknay.com/missing");
  await expect(page.locator("html")).toHaveClass("dark-mode");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(15, 23, 42)");
});
test("matching saved links are kept, so their entrance animation is not restarted", async ({
  page,
}) => {
  let release;
  const held = new Promise((resolve) => (release = resolve));
  await page.route("**/assets/links.json", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/");
  await expect(page.locator("#links-retry")).toBeDisabled();
  await page.evaluate(() =>
    document.querySelectorAll("#links-container a").forEach((anchor) => (anchor.savedRow = true))
  );
  release();
  await expect(page.locator("#links-retry")).toBeEnabled();
  const rows = await page.evaluate(() =>
    [...document.querySelectorAll("#links-container a")].map((anchor) => anchor.savedRow === true)
  );
  expect(rows).toHaveLength(links.length);
  expect(rows.every(Boolean)).toBe(true);
});
test("changed link data still replaces the saved links", async ({ page }) => {
  const changed = links.map((link) => ({ ...link }));
  changed[0].name = "Changed";
  await page.route("**/assets/links.json", (route) => route.fulfill({ json: changed }));
  await page.goto("/");
  await expect(page.locator("#links-container a").first()).toHaveAttribute(
    "data-link-name",
    "Changed"
  );
  await expect(page.locator("#links-container a")).toHaveCount(links.length);
});
test("the open consent banner never covers the focused control", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const banner = page.locator("#cookie-consent-banner");
  await expect(banner).toBeVisible();
  const covered = [];
  for (let step = 0; step < 20; step++) {
    await page.keyboard.press("Tab");
    const result = await page.evaluate(() => {
      const active = document.activeElement;
      const top = document.getElementById("cookie-consent-banner").getBoundingClientRect().top;
      if (active === document.body || active.closest("#cookie-consent-banner")) return null;
      return active.getBoundingClientRect().bottom > top + 1
        ? active.dataset.linkName || active.id || active.textContent.trim()
        : null;
    });
    if (result) covered.push(result);
  }
  expect(covered).toEqual([]);
  await page.getByRole("button", { name: "Decline", exact: true }).click();
  expect(
    await page.evaluate(() => document.documentElement.style.getPropertyValue("--consent-height"))
  ).toBe("");
});
test("Work With Me card keeps a 1px gradient border and a readable email line", async ({
  page,
}) => {
  await page.goto("/");
  const style = await page.evaluate(() => {
    const after = getComputedStyle(document.querySelector(".business-link"), "::after");
    return {
      composite: after.maskComposite,
      opacity: getComputedStyle(document.querySelector(".contact-subtitle")).opacity,
    };
  });
  expect(style.composite).toBe("exclude, exclude");
  expect(style.opacity).toBe("1");

  // Hovering a header button in dark mode must not change its fill.
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  const button = page.getByRole("button", { name: "Share Profile" });
  const fill = () => button.evaluate((element) => getComputedStyle(element).backgroundColor);
  const resting = await fill();
  await button.hover();
  await expect.poll(fill).toBe(resting);
});
test("saved navigation survives failed and invalid JSON, and retry recovers", async ({ page }) => {
  let failure = true;
  await page.route("**/assets/links.json", (route) =>
    failure ? route.fulfill({ status: 503, body: "unavailable" }) : route.continue()
  );
  await page.goto("/");
  await expect(page.locator("#links-status")).toBeVisible();
  for (const link of links)
    await expect(
      page.locator("#links-container").getByRole("link", { name: link.name, exact: false })
    ).toHaveAttribute("href", link.url);
  failure = false;
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.locator("#links-status")).toBeHidden();
  await page.route("**/assets/links.json", (route) =>
    route.fulfill({ json: [{ name: "Injected", url: "javascript:alert(1)" }] })
  );
  await page.reload();
  await expect(page.locator("#links-status")).toBeVisible();
  await expect(page.locator("#links-container a")).toHaveCount(links.length);
});
test("consent works with storage disabled and can be revoked", async ({ page }) => {
  let loads = 0;
  await page.route("https://www.googletagmanager.com/**", (route) => {
    loads++;
    return route.fulfill({ body: "", contentType: "text/javascript" });
  });
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new DOMException("Unavailable", "SecurityError");
    };
    Storage.prototype.setItem = () => {
      throw new DOMException("Unavailable", "SecurityError");
    };
  });
  await page.goto("/");
  expect(loads).toBe(0);
  await page.getByRole("button", { name: "Accept", exact: true }).click();
  await expect.poll(() => loads).toBe(1);
  await page.getByRole("button", { name: "Privacy settings" }).click();
  await page.getByRole("button", { name: "Decline", exact: true }).click();
  expect(await page.evaluate(() => window["ga-disable-G-C9JSC7H6WW"])).toBe(true);
  expect(await page.evaluate(() => typeof window.gtag)).toBe("undefined");
  await expect(page.locator("#cookie-consent-banner")).toBeHidden();
});
test("declining analytics persists and privacy settings remains available", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Decline", exact: true }).click();
  await page.reload();
  await expect(page.locator("#cookie-consent-banner")).toBeHidden();
  expect(await page.locator('script[src*="googletagmanager"]').count()).toBe(0);
  await page.getByRole("button", { name: "Privacy settings" }).click();
  await expect(page.locator("#cookie-consent-banner")).toBeVisible();
});
test("no JavaScript keeps all navigation and hides unavailable dynamic controls", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator("#links-container a")).toHaveCount(links.length);
  await expect(page.locator(".stats-card")).toBeHidden();
  await expect(page.locator("#privacy-settings")).toBeHidden();
  await context.close();
});
test("nested 404 loads its assets and stays on the missing URL", async ({ page }) => {
  const assets = [];
  await page.route("https://links.seeknay.com/**", async (route) => {
    const url = new URL(route.request().url());
    assets.push(url.pathname);
    const response = await page.request.get(url.pathname);
    await route.fulfill({ response });
  });
  const response = await page.goto("https://links.seeknay.com/missing/nested/path");
  expect(response.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
  expect(assets).toContain("/css/styles.css");
  expect(await page.locator('meta[http-equiv="refresh"]').count()).toBe(0);
  await expect(page.getByRole("link", { name: "Back to seeknay's Links" })).toHaveAttribute(
    "href",
    "https://links.seeknay.com/"
  );
});
function freshScheduledMetrics() {
  const now = new Date().toISOString();
  const data = Object.fromEntries(
    NETWORKS.map((network) => [network, { count: 500, lastSuccessAt: now }])
  );
  return {
    ...data,
    linkedin: { count: 2219, lastSuccessAt: "2020-01-01", source: "manual" },
  };
}

for (const width of [320, 1440]) {
  test(`LinkedIn is visible and counted without reporting stale data at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route("**/assets/social-metrics.json", (route) =>
      route.fulfill({ json: freshScheduledMetrics() })
    );
    await page.goto("/");
    const cards = page.locator("#links-container");
    const linkedin = cards.getByRole("link", { name: /^LinkedIn/ });
    await expect(linkedin).toBeVisible();
    await expect(cards.getByRole("link").first()).toHaveAttribute("data-link-name", "TikTok");
    await expect(linkedin).toHaveAttribute(
      "href",
      "https://www.linkedin.com/in/pasqualebuffolino/"
    );
    await expect(linkedin.locator(".fa-linkedin")).toHaveCSS("mask-image", /linkedin\.svg/);
    await expect(linkedin.locator(".link-followers")).toHaveText("2,219 followers");
    await expect(page.locator('.stat-mini-count[data-network="linkedin"]')).toHaveText("2.2K");
    await expect(page.locator("#total-followers")).toHaveText("4.7K");
    await expect(page.locator("#metrics-status")).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
  });
}

test("scheduled counts still report stale and partial data with a LinkedIn count", async ({
  page,
}) => {
  const metrics = freshScheduledMetrics();
  metrics.youtube.lastSuccessAt = "2020-01-01";
  await page.route("**/assets/social-metrics.json", (route) => route.fulfill({ json: metrics }));
  await page.goto("/");
  await expect(page.locator("#total-followers")).toHaveText("4.7K");
  await expect(page.locator("#metrics-status")).toHaveText("Cached counts.");
  await expect(page.locator("#metrics-status")).toBeVisible();

  delete metrics.youtube;
  await page.reload();
  await expect(page.locator("#total-followers")).toHaveText("4.2K (partial)");
  await expect(page.locator("#metrics-status")).toHaveText("Cached counts.");
  await expect(page.locator('[data-network="youtube"]').first()).toHaveText("Unavailable");
});

test("failed metrics show an explicit unavailable state", async ({ page }) => {
  await page.route("**/assets/social-metrics.json", (route) => route.fulfill({ status: 503 }));
  await page.goto("/");
  await expect(page.locator("#total-followers")).toHaveText("Unavailable");
  await expect(page.locator("#metrics-status")).toBeVisible();
  await expect(page.locator("#metrics-status")).toContainText("temporarily unavailable");
});
test("mobile layout fits and clipboard sharing gives feedback", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(() => Object.defineProperty(navigator, "share", { value: undefined }));
  await page.goto("/");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Share Profile" }).click();
  await expect(page.locator("#ui-toast")).toHaveText("Link copied to clipboard!");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    new URL("/", page.url()).href
  );
});

test("saved acceptance loads analytics once and revocation survives reload", async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("consent-test-initialized")) {
      localStorage.setItem("analytics_consent", "granted");
      sessionStorage.setItem("consent-test-initialized", "true");
    }
  });
  await page.goto("/");
  await expect(page.locator('script[src*="googletagmanager"]')).toHaveCount(1);
  await page.evaluate(() => {
    document.cookie = "_ga=test;path=/";
  });
  await page.getByRole("button", { name: "Privacy settings" }).click();
  await page.getByRole("button", { name: "Decline", exact: true }).click();
  expect(await page.evaluate(() => document.cookie)).not.toContain("_ga=");
  await page.reload();
  await expect(page.locator('script[src*="googletagmanager"]')).toHaveCount(0);
  await expect(page.locator("#cookie-consent-banner")).toBeHidden();
});

test("HTML requests versioned assets even when unversioned copies are stale", async ({ page }) => {
  let staleRequests = 0;
  await page.route(/\/(?:js\/[\w.-]+\.js|css\/styles\.css)(?:\?|$)/, (route) => {
    if (!new URL(route.request().url()).searchParams.has("v")) {
      staleRequests++;
      return route.fulfill({
        contentType: "text/javascript",
        body: "throw new Error('stale asset')",
      });
    }
    return route.continue();
  });
  await page.goto("/");
  await expect(page.locator("#links-container a")).toHaveCount(links.length);
  await expect(page.getByRole("button", { name: "Privacy settings" })).toBeVisible();
  expect(staleRequests).toBe(0);
});
