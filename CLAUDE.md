# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Purpose of this site

This is the marketing website for Chris Pecoraro, a professional electric and upright bassist based in Chicago (chrispecmusic.com). The site exists to convert visitors into paying clients: it showcases his portfolio, audio samples, discography, and client reviews (pulled from his Fiverr history), and drives visitors to book remote bass-recording sessions via the contact form / booking page. Every feature should be evaluated against that goal — does it help a prospective client trust his playing and reach out to hire him.

## Architecture

Two independently deployed halves in one repo:

- `frontend/` — a Nuxt 4 (Vue 3) SSR site, statically generated (`nuxi generate`) and deployed to GitHub Pages, served at chrispecmusic.com.
- `backend/` — a set of standalone AWS Lambda functions (plain Node.js, one `index.js` + `package.json` per folder, no shared framework), fronted by API Gateway at `https://api.chrispecmusic.com`, deployed to AWS S3/Lambda.

There is no shared code between the two halves and no local dev server/emulator for the Lambdas — they're only reachable at the deployed `api.chrispecmusic.com` endpoints, so frontend components hit that URL directly (see `EventsList.vue`, `ContactForm.vue`, `pages/photos.vue`) even during local frontend development.

### Frontend (`frontend/`)

- `pages/` — one file per route (Nuxt file-based routing): `index`, `about`, `book-session`, `contact`, `events`, `gear`, `links`, `photos`, `portfolio`, `privacy`.
- `components/` — shared building blocks: `ReviewList.vue` (hardcoded client testimonials pulled from Fiverr — edit this array directly to add reviews, there is no CMS/backend for reviews), `ContactForm.vue`, `EventsList.vue`, `BassAudioSamples.vue`, `DiscographyList.vue`, `BottomSheet.vue`, `SwipeRow.vue`, `SiteHeader.vue`, `SiteFooter.vue`, `SocialLinks.vue`.
- `pages/privacy.vue` — the privacy policy, linked from the footer and under every form. Update it (and its date) whenever the site starts collecting something new or adds a tracker or embed.
- Analytics: Tag Manager loads Google Analytics 4 only. `trackEvent` sends events straight to GA4, so don't add GTM tags for the same names. Analytics cookies are off for visitors in the EEA, UK and Switzerland (consent defaults in `nuxt.config.ts`), which is why there's no cookie banner; a new tracker would change that.
- `data/photoAlts.ts` — descriptions of the gallery photos for screen readers; add one with each new photo.
- `nuxt.config.ts` — loads Bootstrap 5 (CSS/JS from CDN) and Font Awesome as global head assets, plus Google Tag Manager (GTM-MFS3DSBM). Custom Vite `rollupOptions` rename JS output to `assets/[name]-[hash].js`.
- `public/` — static assets (favicon, sitemap, robots.txt, `audio/`, `img/`).
- `BottomSheet.vue` is the site's pop-up: it slides up and drags closed on phones, and is a centred dialog on wider screens. It is built on Reka UI's stable Dialog, with the dragging written in the component. Reka's own Drawer was still **alpha** in December 2026 and the Vaul libraries are unmaintained, so don't swap to those without checking. After updating `reka-ui`, open and drag closed a record and a gear item at phone size. Use it as `<LazyBottomSheet v-if>` so pages don't load Reka until it's needed. `SwipeRow.vue` is a grid that becomes a sideways-swiping row on phones, using native scroll-snap (no carousel library).
- The look: a Daphne blue page with full-width sections alternating between Daphne, `band-deep` and `band-charcoal`; charcoal header, footer and closing call to action; centred headings; cream review cards; soft shadows. A redesign on one flat blue with left-aligned headings was live for a day in December 2026 and Chris asked for this look back, so don't flatten the bands or left-align the sections. Gear photos sit on a mid blue-grey because a pale backdrop was too bright. Everything on the gear page stays visible, with no tabs.
- Styling is plain scoped `<style>` blocks per component using Bootstrap classes plus CSS custom properties (`--bg-grey`, `--text-color-dark`, `--bg-dark-blue`, etc.) for theming — no CSS framework like Tailwind.
- The folders sit directly in `frontend/`, not in the `app/` folder Nuxt 4 uses by default; Nuxt detects this layout on its own. There are no Nitro server routes/API handlers.

### Backend (`backend/`)

Each subfolder is one independently deployable Lambda function (matching AWS function name), invoked through API Gateway:

- `sendContactEmail/` — validates a reCAPTCHA v3 token, then emails the contact-form submission via AWS SES.
- `getCalendarEvents/` — reads upcoming events from a Google Calendar via a service account (`google-auth-library`), used by `EventsList.vue`.
- `getWebsitePhotos/` — paginated listing of the photo gallery from the `chrispecphotos` S3 bucket, used by `pages/photos.vue`.
- `getDownload/` — `POST /download {file, recaptcha}`. Checks the reCAPTCHA (action `DOWNLOAD`) and returns a CloudFront link to one file in `full/` or `audio-wav/` that works for a minute. The frontend side is `composables/useDownload.ts`. Needs `MEDIA_URL`, `SIGNING_KEY_ID`, `SIGNING_PRIVATE_KEY` (its public half is in the CloudFront key group `chrispecmusic-downloads`) and `RECAPTCHA_SECRET`.
- `gigAlerts/` — gig alert sign-up, behind `POST /alerts/subscribe|confirm|unsubscribe`. Double opt-in: sign-up stores the address as `pending` in the DynamoDB table `gig-alert-subscribers` (key `email`, GSI `token-index`) and emails a confirmation link to `/gig-alerts?confirm=<token>` (`pages/gig-alerts.vue`), which POSTs the confirm. Confirm/unsubscribe are POST-only on purpose: mail scanners open every link, so a GET must never change anything. Sign-up form is `components/GigAlertsSignup.vue` on the Events page. On each new confirm (not a repeat click) it emails Chris a plain-text notice with the full confirmed-subscriber list (to `OWNER_ADDRESS`, default `FROM_ADDRESS`; needs `dynamodb:Scan` on the table, granted in the `gigAlerts-role` policy); a failure there is logged as `OwnerNotifyFailed` and never affects the subscriber.
- `sendGigAlerts/` — not behind API Gateway. EventBridge Scheduler (`gig-alerts-monthly`: 1st, `gig-alerts-weekly`: Mondays, both 10 AM America/Chicago, no retries so a partial failure never double-sends) invokes it with `{kind}`. It emails confirmed subscribers the gigs in that month/week, and sends nothing when there are none; the weekly is skipped on the 1st-3rd since the monthly just covered it. The weekly marks gigs whose Google Calendar `created` time is after this month's monthly send (10 AM on the 1st, hard-coded in `lastMonthlySend`; keep it in step with the schedule) as "Just added", but only if a monthly actually went out that month. Everything on the gigs calendar is public by design, so every non-cancelled event is included, matching the Events page. `{kind, onlyTo, dryRun}` in a manual invoke sends to one address / logs instead of sending. Every email carries one-click `List-Unsubscribe`. The HTML email has the white logo and a header photo, both from the bucket's `email/` prefix: 1200x630 JPGs (not WebP: Outlook can't show it) of the gallery's landscape/feature photos, a different one each week from `sendGigAlerts/email-photos.json`. After adding wide photos to the gallery, run `node scripts/make-email-photos.mjs` (makes the missing JPGs, rewrites that list) and push so the Lambda picks them up. The alarm `gig-alerts-problem` covers crashes and failed sends.
- `costGuard/` — the spending shut-off; not behind API Gateway. AWS has no built-in spending cap, so CloudWatch alarms and the AWS budget invoke this to block public downloads from `chrispecphotos` (`RestrictPublicBuckets`) or pause all SES sending. It emails Chris through `aws-account-alerts` and never turns anything back on by itself: once the cause is known, invoke it with `{"restore": "all"}` (or `"photos"` / `"email"`). If the gallery images or the contact form suddenly all fail, check whether this fired. Triggers: `cost-guard-photos-5min` (3 GB), `cost-guard-photos-day` (30 GB), `cost-guard-photos-requests` (100,000 an hour), `cost-guard-email-hour` (200 emails; **raise it before the gig alert list nears 200**), and the budget `monthly-5-dollars` at $10 through the SNS topic `cost-guard`, which shuts off both. Budget data lags by many hours, so it is only the backstop. The alarms read S3 request metrics (filter `EntireBucket`); deleting that filter silently disables them. The API isn't shut off, only throttled to 5 requests a second (1 for the contact form and sign-up).

### Media on S3

The `chrispecphotos` bucket holds everything too large to commit. It is served through CloudFront (distribution `E33K2GHDHJAVPC`, `https://d1tj5gun4t07b9.cloudfront.net`), which is on the **Free flat-rate plan** so that a traffic flood is never billed. Always link to CloudFront, never to the S3 address, which is billed per GB. CloudFront reads the bucket through its origin access control. `web/` and `email/` open to anyone; `full/` and `audio-wav/` need a signed link from `getDownload`. Keep the distribution on that plan: it needs its web ACL (`chrispecmusic-media`: 1,000 requests per visitor per 5 minutes, plus AWS's bad-address list), and only allows 5 WAF rules, 5 cache behaviours and AWS's managed cache policies. The folders:

- `web/` — 1400 px WebP, one per photo. Serves the gallery grid *and* the lightbox; one file for both means opening a photo is a cache hit, not a second download.
- `full/` — the full-resolution original of each photo, for the download link.
- `audio-wav/` — the twelve uncompressed bass samples, for the "Download WAV" buttons in `BassAudioSamples.vue`, which no page currently uses. The MP3s that actually play on the page are committed under `frontend/public/audio/`.

The gallery order is `backend/getWebsitePhotos/photo-order.json`, a list of `{name, shape}` entries. A new photo appears without being added, but at the end; add it to place it. `shape` is `portrait` (1 column), `landscape` (2), `tall-feature` (2 wide, double height, for a strong portrait) or `feature` (4 wide, double height, for a strong landscape); every tile is a multiple of one 3-row band, which is what keeps the mosaic gap-free. The order was arranged so the six-column desktop grid fills every band and ends flush — after reordering, check that the column counts per band still add up to six.

`web/` and `full/` must hold **identically-named files** (same stem, `.webp` vs `.jpg`). `getWebsitePhotos` lists only `web/` and derives the `full/` URL from the stem, so a mismatch is a broken download link rather than a build error.

To add photos, use `scripts/upload-photo.mjs` (or drag files onto `scripts/Upload Photo.bat`; the `/add-photo` skill wraps it and also handles naming and placement). It makes the WebP, uploads both files with the right headers, strips GPS from downloads, and refuses to overwrite an existing name. `node scripts/upload-photo.mjs --check-order` simulates the mosaic at all three widths and reports any band that isn't full.

Two non-obvious things about uploading, both of which have bitten before (the script handles both):

- The AWS CLI's MIME table does not know `.webp`, so a plain `aws s3 sync` uploads WebP as `binary/octet-stream`. Browsers sniff and render it anyway, so the page looks fine — pass `--content-type image/webp` explicitly, and use `cp --recursive` rather than `sync` to fix existing objects (`sync` skips files whose size and mtime already match).
- Anything meant to download rather than display needs `Content-Disposition: attachment` set on the object. The `download` attribute on an `<a>` is **ignored cross-origin**, and these links point at CloudFront. The header also carries a `filename=ChrisPecMusic-<stem>` so saved files are branded.

`email/` holds the gig alert emails' header photos and logo (see `sendGigAlerts` above). `low/` is a legacy prefix, superseded by `web/`. Photos are free to download; there is no purchase flow. Two Lambdas (`createCheckoutSession`, `downloadRedirect`) previously sold full-res downloads through Stripe and were removed. The originals were once linked directly on purpose; since December 2026 `getDownload` sits in front of them, not to sell or restrict them but so that a script can't pull the largest files endlessly.

`sendContactEmail` catches all of its own errors and returns a 500 response,
which Lambda counts as a *successful* invocation — so the built-in `Errors`
metric never moves when an inquiry is lost, and an alarm on it would never fire.
The handler emits its own metrics in embedded metric format instead, under the
`ChrisPecMusic/ContactForm` namespace with a `Function` dimension: `Failure`
(SES rejected the send, Google was unreachable, the reCAPTCHA secret is wrong),
`Rejected` (a low reCAPTCHA score — the system working, never alarm on it), and
`Success`; plus `AutoReplySent` / `AutoReplyFailed` for the fixed-text
confirmation emailed to the visitor after their inquiry is delivered (it never
echoes their input, so the form can't be used to relay spam; a failure there is
logged and never affects the response). The CloudWatch alarms
`contact-form-inquiry-failed` (on `Failure`) and `contact-form-crashed` (on
`Errors` + `Throttles`) email contact@chrispecmusic.com through the SNS topic
`aws-account-alerts`. Alarming on `Failure` catches the lost inquiries; the built-in
`Errors` and `Throttles` metrics still cover the crashes and timeouts that
happen before any log line runs, so both are worth watching.

Note that a folder added under `backend/` is deployed as a Lambda named after
itself, so anything that is not a function will fail the backend deploy.

All Lambdas read config from environment variables (SES sender address, reCAPTCHA secret, Google service account JSON, S3 bucket name, calendar ID) — there are no `.env` files committed; these are configured directly on the Lambda functions in AWS.

## Commands

### Frontend (`cd frontend`)

- `npm install` — install dependencies (needs Node 22.22.3+ or 24.15+; also runs `nuxt prepare` via `postinstall`)
- `npm run dev` — start the Nuxt dev server
- `npm run build` — production SSR build
- `npm run generate` — static site generation (what CI uses for deployment)
- `npm run preview` — preview a built/generated output locally

There is no configured lint or test command/framework in this repo.

### Backend (`backend/<function>/`)

Each function folder is deployed independently; there's no root build script. To work on one:

```
cd backend/<function-name>
npm install
```

There is no local Lambda emulator configured — testing typically means deploying and hitting the real `api.chrispecmusic.com/<route>` endpoint.

## Deployment (CI)

Two GitHub Actions workflows, both triggered on push to `main` and path-scoped to their half of the repo:

- `.github/workflows/deploy-frontend.yml` — runs `npx nuxi generate` in `frontend/`, force-pushes the generated `frontend/.output/public` contents to the `gh-pages` branch (with a `CNAME` for chrispecmusic.com) for GitHub Pages.
- `.github/workflows/deploy-backend.yml` — zips each `backend/*/` folder (after `npm install`) and pushes it with `aws lambda update-function-code` per function, region `us-east-2`. It authenticates through GitHub OIDC by assuming the IAM role `github-deploy-chrispecmusic`, which has no stored keys and can only update the code of `getWebsitePhotos`, `sendContactEmail`, `getCalendarEvents`, `gigAlerts`, `sendGigAlerts`, `costGuard` and `getDownload` (inline policy `update-site-lambdas`), and only from `main`. **A new function folder must also be added to that role's policy, or its deploy will fail with AccessDenied.**

There's no staging environment — pushing to `main` deploys straight to production for both halves.
