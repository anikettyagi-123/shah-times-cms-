# Shah Times CMS – Firestore Billing Optimisation

This update keeps the existing CMS design and editing workflows while reducing unnecessary Firestore document data transfer and list reads.

## Changes included

- All News, Published News and Drafts use server-side cursor pagination (10 records per request). Full article HTML and SEO data are fetched only when an editor opens an article.
- Dashboard totals use Firestore aggregation counts. The dashboard fetches only the 8 recent cards it displays, plus 8 latest published cards, using field projections.
- Videos and Shorts saved lists are fetched only after the corresponding **View saved** button is opened; lists are paginated 10 at a time.
- E-paper saved editions are fetched only after **View saved e-papers** is opened; lists are paginated 10 at a time.
- Special Coverage records and its news picker each fetch at most 10 lightweight Firestore documents per request. Search filters the current 10-record page and Load more advances to the next 10 scanned records, so a filtered page may contain fewer than 10 matches.
- Live News uses 10-item cursor pagination.
- Media, e-paper, special coverage, live news, taxonomy and news list responses use short server-side caches with tag-based invalidation after writes.
- News list, publish-status, user, taxonomy and e-paper reads use Firestore field projections where only a subset of fields is needed.
- E-paper clipping metadata is stored as a compact `publicClippings` array on each page document while the existing clipping subcollection is retained for compatibility. Older pages still fall back to the subcollection until re-saved.
- The CMS writes lightweight `publicNewsIndex` documents for published news and triggers the public website's targeted cache revalidation after news/e-paper/media/taxonomy changes.
- The CMS PDF proxy supports HTTP byte ranges. PDF.js can request the PDF chunks needed for the page being edited rather than buffering the entire PDF through the VPS.

## Required environment variables for immediate website publishing

Set these on the CMS server (server-side only):

```env
SHAH_TIMES_WEBSITE_URL=https://YOUR-PUBLIC-WEBSITE-DOMAIN
PUBLIC_CONTENT_REVALIDATE_SECRET=USE_THE_SAME_LONG_RANDOM_SECRET_AS_THE_WEBSITE
```

Set the exact same `PUBLIC_CONTENT_REVALIDATE_SECRET` on the public website server. Do not prefix it with `NEXT_PUBLIC_` and do not expose it in browser code.

The CMS sends authenticated requests to:

```text
POST ${SHAH_TIMES_WEBSITE_URL}/api/revalidate/public-content
Authorization: Bearer ${PUBLIC_CONTENT_REVALIDATE_SECRET}
Content-Type: application/json

{"kind":"news"}
```

The request is sent after news publish/edit/unpublish/delete and after e-paper upload completion, title changes, page/clipping changes and deletion. The website's one-hour cache therefore does not delay a successful CMS publish when the environment variables are configured and the website endpoint responds successfully.

API responses include `websiteRevalidated` where appropriate. If it is `false`, verify the URL, shared secret, VPS connectivity and website endpoint logs.

## Firestore composite indexes

The filtered, cursor-ordered News and E-paper queries require the composite indexes in `firestore.indexes.json`. Deploy only those indexes (this config deliberately does not deploy or modify Firestore security rules):

```bash
firebase deploy --only firestore:indexes --config firebase.indexes.config.json --project shah-times-news
```

Wait until the indexes show **Enabled** in the Firebase Console before testing the filtered lists.

## Safe deployment order (do not switch the live CMS before migration)

The new list queries order legacy collections by `createdAt`. Older documents may not have that field, so activating the new CMS before the one-time backfill could temporarily hide those older records from paginated lists. Use a staged deployment:

1. Back up the production Firestore database using your normal backup/export process.
2. Deploy the composite indexes using the command above and wait until they show **Enabled**.
3. Upload/extract this new CMS release into a separate staging/release directory on the KVM server. Keep the existing live CMS running. Copy the existing production environment variables into the new release securely; do not put secrets in the ZIP.
4. In the staging directory, run `npm ci` and `npm run build` with Node.js 24.12 or newer. Do not switch the live service unless the build succeeds.
5. From that staging directory, run the one-time migration below using the production Firebase service account.
6. Confirm the script reports `Backfill complete` and the Firestore document `publicConfig/newsIndex` has `ready: true`.
7. Switch the production CMS process to the new release and restart it. Test publish/edit/unpublish for one test article and upload/publish a test e-paper. Confirm the CMS response reports `websiteRevalidated: true` and the website updates immediately.

Do not delete the old CMS release until the new one passes the workflow checks.

## One-time migration before enabling the public index

Run once from the new CMS release directory, before switching the live CMS process:

```bash
npm run backfill:cms-indexes
```

This script:

1. Sets `publicConfig/newsIndex.ready` to `false` so the website continues to use its compatible legacy query while migration is in progress.
2. Reads the source `news` collection in field-masked batches and creates/deletes the matching `publicNewsIndex` records.
3. Fills missing `createdAt` values needed for cursor pagination in `news`, `videos`, `shorts`, `liveNews`, `specialCoverage` and `epapers`, using existing published/updated timestamps when available.
4. Consolidates legacy e-paper clipping subcollection records into each page's `publicClippings` metadata array, so the CMS editor no longer needs one Firestore query per page after migration.
5. Sets `publicConfig/newsIndex.ready` to `true` only after all work finishes.
6. Requests immediate website news-cache revalidation.

Run the migration with valid `FIREBASE_ADMIN_SERVICE_ACCOUNT_BASE64` and `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` settings. The script is safe to re-run; it rebuilds the public index from the `news` collection.

## Billing verification

This code reduces the size of Firestore responses and repeated/oversized list fetches. It does not guarantee a 90% cost reduction. Firestore field projections reduce transferred bytes but do not reduce the number of document reads for each document returned. Aggregation queries, server-side pagination, explicit saved-list loading and caching reduce unnecessary reads. Verify the actual impact in Google Cloud Billing after deployment, using comparable traffic periods and checking the specific `Cloud Firestore Internet Data Transfer Out` SKU plus Firestore read operations.

Firebase Storage PDF/image downloads are separate from the Firestore transfer SKU. The byte-range proxy improves e-paper editing downloads, but Storage transfer must be monitored separately.
