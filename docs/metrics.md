# Follower metrics

A scheduled GitHub Actions workflow refreshes the automated counts. The site shows the last saved counts between runs.

## How it works

`.github/workflows/update-social-metrics.yml` runs daily at 14:17 UTC and can also be started by hand from the Actions tab.

1. `scripts/update-social-metrics.mjs` fetches the scheduled counts and carries the owner-maintained LinkedIn entry through unchanged.
2. The workflow opens or updates one pull request that changes only `assets/social-metrics.json`.
3. `scripts/publish-metrics.mjs` validates the file against a bounded schema at that exact commit, waits for its CodeQL scan, then requests a protected merge and a Pages build.

The publisher cannot merge code changes. It uses the repository-scoped workflow token, so no personal access token is required.

The workflow manages the scheduled entries and the top-level `updatedAt` and `lastAttemptAt` fields.

## Updating LinkedIn

1. Read the total follower count from the owner’s LinkedIn analytics.
2. On a branch from `main`, edit only the `linkedin` entry in `assets/social-metrics.json`. Set `count` to the total as a non-negative safe integer and `display` to the formatted total followed by “followers.” Set `lastSuccessAt` and `lastAttemptAt` to the reading date in `YYYY-MM-DD` format. Keep `source` set to `"manual"`.
3. Submit the change to `main` through the repository’s normal pull request process. The updated count publishes with Pages.

Publish only the follower total and its reading date. LinkedIn has no authorized count integration for this site. The scheduled workflow makes no LinkedIn request, preserves the full entry, and rejects automated PRs that change it.

## Secrets

Add the secrets for the platforms you use under Settings → Secrets and variables → Actions.

| Platform  | Secrets                                                             |
| --------- | ------------------------------------------------------------------- |
| YouTube   | `YT_API_KEY`, `YT_CHANNEL_ID`                                       |
| Instagram | `IG_ACCESS_TOKEN`, `IG_USER_ID`                                     |
| TikTok    | `TIKTOK_USERNAME`. Optional: `TIKTOK_SESSION_ID`, `TIKTOK_MS_TOKEN` |
| Bluesky   | `BSKY_HANDLE`                                                       |
| Facebook  | `FB_PAGE_ACCESS_TOKEN`, `FB_PAGE_ID`                                |

The optional `META_GRAPH_VERSION` environment value selects the Graph API version used for Instagram and Facebook.

Never put credential values in code, issues, screenshots, commit messages or logs.

## TikTok

TikTok has no simple public API for follower counts, so the updater reads the public profile. This is sensitive to changes on TikTok's side.

- The updater reads the exact `statsV2.followerCount` and falls back to the rounded `stats.followerCount`.
- The session cookie is optional. When set, the updater tries it first, then retries anonymously.

## When something fails

- An invalid count or a single platform failure keeps that platform's last successful count and timestamp.
- A partial failure produces a warning and a per-platform summary on the workflow run.
- If every scheduled platform fails, the job fails and the saved file is left unchanged.

The page uses scheduled metrics for cached and partial status. LinkedIn contributes to the per-network display and combined total regardless of the age of its reading. The combined total adds the platform counts together. It does not represent unique people or audience reach.

## Adding a platform

Update the link data, the fetcher, the supported-network lists, the workflow secrets and the regression tests.
