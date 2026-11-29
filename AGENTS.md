# AGENTS.md — seeknay-links

## Project Overview

Link-in-bio static site deployed to GitHub Pages at links.seeknay.com. No build step — vanilla HTML/CSS/JS only. All content is driven by JSON data files.

**This repository is public.** Never commit secrets, tokens, API keys, or personal data. All credentials must go through GitHub Secrets / environment variables.

---

## Development Commands

```bash
npm test              # Lint, unit tests and site validation
npm run check:local   # Full local gate (also audit, browser tests, link check)
npm run format        # Auto-fix formatting with Prettier
npm run update-metrics  # Fetch live follower counts (requires env vars; normally runs via GitHub Actions)
```

---

## Architecture

| File/Dir                            | Purpose                                                                 |
| ----------------------------------- | ----------------------------------------------------------------------- |
| `index.html`                        | Single-page entry point; hardened CSP; **no inline scripts allowed**    |
| `assets/links.json`                 | Source of truth for link cards — edit here, not in HTML                 |
| `assets/social-metrics.json`        | Saved follower counts; GitHub Actions updates scheduled entries only    |
| `css/styles.css`                    | All styling; uses CSS custom properties for theming                     |
| `js/links.js`                       | Renders link cards from `links.json`                                    |
| `js/followers.js`                   | Displays follower/subscriber metrics                                    |
| `js/theme.js`                       | Applies the saved or system theme before first paint (render-blocking)  |
| `js/ui.js`                          | Theme toggle and share functionality                                    |
| `js/analytics.js`                   | GA4 event tracking                                                      |
| `scripts/update-social-metrics.mjs` | Node.js script to fetch live metrics; all credentials via env vars only |

---

## Validation and publication

- Run `npm run check:local` after `npm ci --ignore-scripts`, installing Playwright Chromium and the lychee CLI. Code tests, browser checks, lint, audit and links run locally.
- Obtain independent native Codex code/security review on the exact candidate SHA; record review and local check results in the PR before merge. New source changes require fresh evidence. Do not equate absent hosted checks with local success.
- Hosted CodeQL remains for GitHub-integrated code scanning. Native Pages and `update-social-metrics.yml` remain for deployment and daily generated-data publication. The publisher validates only its generated metrics data and cannot merge code.
- Hosted general CI and dependency auto-merge/reconciliation are retired. Dependabot still opens updates, which require local checks and Codex review. See [security operations](docs/security-operations.md).

---

## Key Conventions

- **UX approval:** Every UX change requires explicit approval from the repository owner before implementation or publication. This includes visible copy, layout, styling, controls, and interaction behavior. General repair instructions do not authorize UX changes. Present the proposed change and wait for approval.
- **UX direction:** Keep the site clean, simple, fast, and mobile first. Favor essential content and compact layouts.
- **Brand spelling:** Always spell the brand `seeknay` in lowercase, including copy, metadata, shared text, artwork, and profile links.
- **Branch cleanup:** Remove completed merged feature branches and clean Orca worktrees as work progresses. For squash merges, verify that the branch tip matches the merged PR head and that the PR merge commit is in `main`. Preserve uncommitted work and private handoff notes. Keep active runs, runtime-owned preparation checkouts, and reusable bot branches. Completed disposable automation checkouts are eligible for owner-authorized cleanup after run output and private evidence are archived; an unresolved review finding must remain visible in durable records. Verify removal through filesystem, Git, and Orca readbacks because a removal acknowledgment can precede deletion. Do not delete the workspace of a running agent.
- **Review artifacts:** Deliver standalone rendered Markdown or HTML files and open them in Orca with the intended repository selected. Verify the rendered title and content. Do not make TSX/canvas source the only review deliverable. Opening a private local artifact does not authorize public publication.
- **Formatting:** 2-space indent, double quotes, ES5 trailing commas, 100-char line width (Prettier)
- **CSP:** No inline scripts in HTML — the Content Security Policy in `index.html` enforces this
- **Secrets:** No hardcoded credentials anywhere — all secrets via GitHub Actions environment variables
- **Adding a new social platform:** add an entry to `assets/links.json`, add a handler in `scripts/update-social-metrics.mjs`, and add the required secrets to `.github/workflows/update-social-metrics.yml`

---

## Things to Be Careful About

- Update only the owner-maintained LinkedIn entry by hand. Follow [the metrics guide](docs/metrics.md#updating-linkedin).
- The CSP in `index.html` must be updated if new external script or style domains are added
- `npm audit --audit-level=low` runs in the local gate — keep dependencies free of high/critical vulnerabilities
- **All changes should be reviewed for privacy/security risk before committing** — this is a public repository
