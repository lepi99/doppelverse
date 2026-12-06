# doppelverse

Doppelverse is a community site for finding and voting on look-alikes: people
who resemble celebrities, animals, cartoon characters, statues, paintings, or
historic figures. Visitors browse and vote on community-submitted pairs, suggest
new ones, and upload a photo to get matched. Face analysis runs through Gemini in
Cloud Functions; the animal, cartoon, statue, painting, historic-figure, and
known-people modes then score the described face against static datasets in the
browser.

Stack: Next.js 16 (static export) + React 19 + MUI, Firebase (Auth, Firestore,
Storage, Hosting, Cloud Functions), and Vitest + React Testing Library for
tests. Live site: https://doppelverse.web.app.

## Local configuration

Requires Node.js 20.9 or newer (Next.js 16, React 19). `npm run dev` serves
deep links such as `/browse` and `/pair/<id>` through a development-only rewrite
in `next.config.js`; production uses the Firebase Hosting rewrites.

Copy `.env.example` to `.env.local` and fill in the Firebase web app values from
Firebase Console → Project settings → Your apps. The `NEXT_PUBLIC_FIREBASE_*`
values are public Firebase client configuration and will be included in the
browser build; they are not a way to protect Firebase data. Use Firebase
Security Rules (and App Check where appropriate) to secure Firestore and
Storage.

Never put Gemini or other privileged API keys in client-side code or in a
`NEXT_PUBLIC_*` variable. Store those in your hosting provider's server-side
environment settings and call the API from server-side code.

## Gemini matcher deployment

The AI matcher runs through an authenticated Firebase Function. Install the
function dependencies, set the server-side secret, and deploy:

```sh
npm --prefix functions install
firebase functions:secrets:set GEMINI_API_KEY
firebase deploy --only functions
```

The secret is required at deploy/runtime and is never included in the browser
bundle.

`findDoppel` protects the Gemini quota in three ways:

- Callers must be signed in, and each user is limited to
  `FIND_DOPPEL_DAILY_LIMIT` calls per UTC day (default `20`; failed calls are
  refunded). Counters live in the `rateLimits` collection, which only the Admin
  SDK can access. Add a Firestore TTL policy on `rateLimits.expiresAt` to clean
  them up.
- `maxInstances` caps concurrent function instances.
- App Check: set `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` for the web app, register the
  app and reCAPTCHA v3 provider in Firebase Console, then set the
  `ENFORCE_APP_CHECK` function parameter to `true` (default `false`, so it does
  not block clients until the site key is deployed).

Gemini calls time out after 25 seconds and are retried once (with backoff) on
timeouts, network errors, 429s, and 5xx responses. The model defaults to
`gemini-3.5-flash-lite`; set the `GEMINI_MODEL` function parameter to change it
without a code change.
## Routing and link previews

The app is a static export served by Firebase Hosting. Views have shareable URLs
handled client-side with the History API (`src/hooks/useRoute.js`,
`src/utils/routes.js`): `/`, `/browse`, `/create`, `/suggest`, `/admin/upload`,
`/admin/visualize`, `/admin/moderation`, and `/pair/<id>` (opens a pair's detail dialog). The back
button, deep links, and the pair dialog's **Share** button all use these URLs.

Hosting rewrites `/pair/**` to the `pairPage` Cloud Function, which returns the
same app shell with that pair's title, description, and Open Graph/Twitter tags
(preferring a generated 1200x630 side-by-side comparison card when available)
so links show a preview when shared (crawlers do not run JavaScript). Unknown
pairs return a 404 with `noindex`; all other paths fall back to `index.html`.
`pairPage` reads the shell from the `SITE_URL` function parameter (default
`https://doppelverse.web.app`); set it to your public origin when deploying.

Search engines get a `sitemap.xml` served by the `sitemap` function (the public
tabs plus every pair, newest first, skipping moderation statuses `rejected`,
`removed`, and `hidden`; cached by Hosting for a few hours, capped at 50,000
URLs). `robots.txt` must be a static file because Cloud Functions always
answers 404 for that path, so `npm run build` generates `public/robots.txt`
(`scripts/write-robots.mjs`) with the `Sitemap:` line and `Disallow: /admin/`.
Build with `SITE_URL=https://your-domain npm run build` when you use a custom
domain, and use the same value for the function's `SITE_URL`.

The tab bar, the "More" menu, and the pair cards (Home lists and Browse's
"View & comment") are real links (`/browse`, `/create`, `/pair/<id>`, ...), so
they can be opened in a new tab, copied, or crawled; plain clicks still
navigate in-app.

Deploy hosting and functions together so the rewrite has a target:

```sh
npm run build
firebase deploy --only hosting,functions
```

Use a recent Firebase CLI (`npx firebase-tools@latest ...`); older versions
cannot emulate or deploy functions built with `firebase-functions` v7.

## Security headers

`firebase.json` sets a Content-Security-Policy plus `X-Content-Type-Options`,
`X-Frame-Options`, `Referrer-Policy`, and `Permissions-Policy` on every Hosting
response. The CSP allows only the origins the app uses (Firebase and Google
APIs, Google sign-in frames, reCAPTCHA for App Check, and `https:` images, since
pair photos come from Storage and external sources). `script-src` keeps
`'unsafe-inline'` because the static export emits an inline bootstrap script
whose content changes per build. If you add another third-party origin (analytics,
fonts, a new API), add it to the matching CSP directive or the browser will block it.

## Performance

- **Pagination:** Browse loads 24 matches at a time with one-off cursor queries
  (`startAfter`), so "Load more" never re-reads earlier pages
  (`src/utils/matchQueries.js`). Browse results are not live; vote counts shown
  on a card update when you vote, and a refresh picks up others' votes. Home
  keeps small live listeners (top 10, latest 5) and fetches comment counts only
  for those pairs with server-side `count()` aggregation. The admin Visualize
  tab pages characters 48 at a time, and Suggest reads the 300 newest matches
  once (refreshing after a submit) to build name suggestions, instead of
  keeping live listeners open.
- **Images:** photos are resized in the browser before use
  (`src/utils/imageUtils.js`): at most 1600 px for storage, 1024 px for the
  Gemini request (keeping it under the callable request size limit), plus a
  400 px thumbnail used by list cards (`userImageThumbUrl` /
  `famousImageThumbUrl`; older matches fall back to the full image). Uploads
  accept originals up to 25 MB, are stored with long-lived cache headers, and
  list images are lazy-loaded.

## Animal look-alike

"Create Your Doppel" has an extra **Animal look-alike** option. The flow:

1. The browser shrinks the photo and calls the `describeFace` Cloud Function.
2. The function asks Gemini to describe the face using only the allowed values in
   `public/characterization_map.json` (a structured-output schema built from that
   vocabulary; answers are re-validated server-side, and "no face" / "too few
   features" get a friendly error). It uses the same sign-in, daily limit and App
   Check settings as `findDoppel`. Failures caused by the service are refunded;
   photos with no usable face still count against the limit.
3. The browser scores the profile against `public/characterization.json`
   (`src/services/comparisonService.js`: exact matches on normalized values, weighted
   per category across 20 visible facial-geometry categories including eyebrows, lips,
   nose details, chin details, and hairline; `Skin & Facial Texture` and `Eye Details`
   are intentionally excluded from scoring to avoid inferring sensitive attributes) and
   shows the top 5 with a percentage and the features that matched. Nothing is saved:
   no upload, no Firestore write.

Data and scripts:

- `public/characterization.json` stores each animal feature as an array of exact
  vocabulary values. If you edit it by hand, keep to the vocabulary (tests check
  this) or run `npm run normalize:characterization` to map free text onto it.
- Cloud Functions only deploy `functions/`, so the scored part of the vocabulary is
  copied to `functions/faceVocabulary.json`. After editing the map or the scoring
  weights, run `npm run sync:vocabulary` (a test fails if the copy is stale).
- Animal photos: put full-size originals in `assets/animals-original/` (not
  deployed), list the animal, file, confidence and credit in
  `scripts/animal-photo-map.json`, and run `npm run build:animal-photos`. It writes
  640px copies to `public/animal-photos/` and links them from the data (all 72
  animals currently have photos and credits). Animals without a photo show an emoji
  placeholder. Check that you have the right to use each photo; sources are noted in
  the `credit` field.

## Cartoon look-alike

**Cartoon look-alike** works like the animal option, scored against
`public/cartoons_characterization.json` (36 characters, all with public-domain
illustrations). It only lists characters that are public domain in both the US and
the EU (published, and creators dead, long enough ago), so it stays usable whichever
jurisdiction you serve from. Add a character by appending an entry whose feature
values come from `public/characterization_map.json` (the data test checks this).
Photos are optional: set `photo` to a public-domain image under `public/` once you
have verified its license; otherwise an emoji shows.

## Statue look-alike

**Statue look-alike** works like the cartoon option, scored against
`public/statues_characterization.json`: 200 famous sculptures whose face is clearly
visible (busts, heads, and standing figures). Only visible facial shape features are
scored (categories absent on marble/bronze sculptures, such as eye or hair colour,
are omitted from `maxScore` rather than penalised). The feature values are estimates
from the sculptures' appearance, not measurements, so treat them as approximate. All
200 entries have openly licensed Wikimedia Commons photos with credit links.

## Painting look-alike

**Painting look-alike** works like the statue option, scored against
`public/paintings_characterization.json`: 216 famous painted portraits whose face is
clearly visible. Most entries (204 of 216) have public-domain or openly licensed
Wikimedia Commons photos with credit links; modern copyrighted works stay without a
photo and show a 🖼️ placeholder. The features are visual estimates, not measurements.

## Historic figure look-alike

**Historic figure look-alike** works like the painting option, scored against
`public/historic_figures_characterization.json`: 500 historic people who died 70+ years
ago (1955 or earlier, a fixed cutoff). Each entry has a `died` year. The feature
values and death years are estimates from memory, not measurements. Almost all entries
(497 of 500) have an openly licensed Wikimedia Commons photo with a credit link; the
rest show a 🏛️ placeholder.

## Known people look-alike

The same flow powers a **Known people look-alike** option: the face description is
scored against `public/humans_characterization.json` (51 entries, each with fine
facial-geometry features, a `photo` under `public/people/`, and an open-license
credit). Add a person by appending an entry whose feature values come from the
vocabulary in `public/characterization_map.json` (tests check this, that the photo
exists, and that a credit is present), and make sure you have the right to use the
photo.

## Celebrity pairs seed

`scripts/celebrity-pairs.json` lists celebrity pairs that are often compared to
each other (just for fun), each with an openly licensed Wikimedia Commons portrait.

```sh
npm run fetch:celebrity-photos   # downloads photos to public/celebrity-photos/ and writes
                                 # scripts/celebrity-photo-credits.json (author + license)
```

To publish them, run `npm run dev`, sign in (Google works), and press **Publish celebrity
pairs** in the "Developer tools" box at the bottom of the page. That box only exists under
`next dev`; it is not part of production builds. It uploads the photos to Storage under
`matches/<uid>/` and saves each pair with the app's own `saveUserSuggestedMatch` as the
signed-in user, so the Firestore/Storage rules apply as usual. Pairs that already exist are
skipped, so it is safe to re-run. The photo credit page is stored on each person as
`referenceUrl`. Keep the credits for CC BY / CC BY-SA photos. `public/celebrity-photos/` is
excluded from Firebase Hosting (`firebase.json`).

## Firebase rules

### Firestore model

Community suggestions are stored in normalized root collections:

- `entities`, `photos`, `pairs`, `categories`, and `tags` describe public
  matching data.
- `users`, `votes`, `comments`, and `reports` hold community identity and
  activity.
- All records use `createdBy`, `createdAt`, `updatedBy`, and `updatedAt`.
  Moderated content also carries review status and review audit fields.

New suggestions and AI-generated matches are committed with a Firestore transaction. To backfill older doubles_ratings docs into pairs, run ode scripts/backfill-pairs.mjs --write (dry-run without --write). Entity updates restrict non-owners to appending tags/photos or filling blank metadata, and eferenceUrl must use https://. The pair and its
related records are written together with the legacy
`doubles_ratings` compatibility view, so existing screens continue to display
new and old matches during migration. Votes use deterministic IDs by target,
user, and vote type; an upvote updates the normalized counter and compatibility
counter atomically.

Vote counters cannot be forged from the client. A counter change on a `pairs`
or legacy `doubles_ratings` document is only accepted together with the
caller's own deterministic vote document, the total may only grow when the
caller had no reaction before (so one user cannot add +1 repeatedly), and
`votedBy` may only gain or lose the caller's own uid. Free-text fields have
size limits (comments 2000 characters, report details 1000, names and tags 200, entity
`knownFor` 500, `referenceUrl` 2000). These are covered by
`tests/rules/firestore.rules.test.js`.

Admin screens require a Firebase Auth custom claim named `admin` with the value
`true`. Configure the claim from a trusted admin environment, never in browser
code. Deploy Firestore rules, indexes, and Storage rules with:

```sh
firebase deploy --only firestore,storage
```

## Moderation and reports

Signed-in users can **Report** a doppel (button in the pair dialog) or a comment
(button on each comment from someone else). A report picks a reason and optional
details and is stored in `reports` under the id `<targetType>_<targetId>_<uid>`, so a
user can report a target only once; the Firestore rules check the id, the reason list,
the field set, and the size limits.

Admins get a **Moderation** tab (`/admin/moderation`) with the open reports, newest
first (needs the `reports` `status` + `createdAt` index in `firestore.indexes.json`).
**Dismiss** closes one report. **Remove doppel** / **Delete comment** calls the
`moderateReport` Cloud Function, which requires the `admin` claim and, in one
transaction, hides the pair (`moderation.status: "removed"` on the `pairs` and
`doubles_ratings` documents, `isVisible: false` on the pair) or deletes the comment, and
closes every open report about that target. Clients cannot write moderation fields.

Removed pairs disappear from Home, Browse, and Suggest (filtered in the app, because
Firestore rules cannot filter list queries), from `sitemap.xml`, and `pairPage` answers
404 for them, so shared links stop previewing. Admins can still open one by its URL and
see a warning. After the transaction commits, moderateReport also deletes any unshared matches/... Storage files (originals, thumbnails, and OG previews) belonging exclusively to the removed pair.

Deploy the new function together with the rules: `firebase deploy --only firestore,functions`.

## Validation

Run the automated checks before deployment:

```sh
npm run lint
npm test
npm run test:rules
npm run build
npm --prefix functions run lint
```

`npm run lint` checks the app (`src/`, `pages/`, scripts, tests) with ESLint,
including the React hooks rules; the Cloud Functions have their own config.
`npm test` runs two Vitest projects: fast node unit tests, and React Testing
Library component tests (`src/**/*.ui.test.jsx`, jsdom) that mock Firebase.
Run one with `npx vitest run --project unit` or `--project ui`.
CI runs these checks, with the rules tests in a separate parallel job.
`npm run test:rules` runs the Firestore and Storage security-rules tests against
the Firebase emulators, which need Java (JDK 21+) and the Firebase CLI. CI pins
the CLI version in `.github/workflows/ci.yml` (`FIREBASE_TOOLS_VERSION`).

Environment files are ignored by Git. A GitHub Actions secret scan (the
open-source gitleaks CLI, full history) runs on pushes and pull requests to help
catch credentials before merging. Findings that are intentionally public, such
as the Firebase web API key in the first commit, are listed in
`.gitleaksignore`.
