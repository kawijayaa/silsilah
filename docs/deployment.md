# Deployment and operations

See also the [README](../README.md), the [guide](guide.md) and [architecture](architecture.md).

- [First deployment](#first-deployment)
- [Settings](#settings)
- [Upgrading an existing deployment](#upgrading-an-existing-deployment)
- [Vercel](#vercel), [Netlify](#netlify) and [Docker](#docker)
- [Passkeys and proxies](#passkeys-and-proxies)
- [Login limits](#login-limits)
- [Photo storage](#photo-storage)
- [Backups](#backups)
- [Finding out why it is slow](#finding-out-why-it-is-slow)

## First deployment

For Netlify or Vercel, use the Next.js integration and Node.js 22+:

1. Create a Supabase project and run [supabase/schema.sql](../supabase/schema.sql), [supabase/photo-storage.sql](../supabase/photo-storage.sql), [supabase/login-rate-limits.sql](../supabase/login-rate-limits.sql), [supabase/device-sessions.sql](../supabase/device-sessions.sql), then [supabase/account-recovery.sql](../supabase/account-recovery.sql).
2. Configure `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` on the server. Never use `NEXT_PUBLIC_*` for the service key.
3. Set `SESSION_SECRET` (at least 32 characters), `ADMIN_USERNAME`, and `ADMIN_PASSWORD`.
4. Deploy with `npm run build`.
5. Sign in with the configured default admin, import/create members, then create family accounts.

A new production database starts empty. Missing credentials disable login; Netlify and Vercel require configured durable storage. Existing data is preserved. The schema script can upgrade the earlier table names without discarding records.

## Settings

Copy names from [.env.example](../.env.example). Only the first five are needed in production.

| Variable                           | Purpose                                                                         |
| ---------------------------------- | ------------------------------------------------------------------------------- |
| `SUPABASE_URL`                     | Address of the Supabase project                                                 |
| `SUPABASE_SERVICE_ROLE_KEY`        | Server-only key. Anyone holding it can read everything                          |
| `SESSION_SECRET`                   | Signs sign-in cookies; at least 32 characters (`openssl rand -hex 32`)          |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | The default admin, managed only here                                            |
| `APP_ORIGIN`                       | Public address, when a proxy rewrites the `Host` header                         |
| `TRUSTED_CLIENT_IP_HEADER`         | Self-hosted behind a proxy only: a client-IP header the proxy always overwrites |
| `SILSILAH_DATA_DIR`                | Local data directory (default `.data`)                                          |
| `DEMO_MODE`                        | Demo sign-ins for local development; ignored in production                      |

## Upgrading an existing deployment

Run any script you have not run yet in the Supabase SQL Editor, in this order, **before** deploying the new version. None of them changes family records.

| Script                                                         | Needed for                                                        |
| -------------------------------------------------------------- | ----------------------------------------------------------------- |
| [account-assignments.sql](../supabase/account-assignments.sql) | Accounts linked to several members (already part of `schema.sql`) |
| [photo-storage.sql](../supabase/photo-storage.sql)             | Private photo storage                                             |
| [login-rate-limits.sql](../supabase/login-rate-limits.sql)     | Login limits; without it, signing in returns `503`                |
| [device-sessions.sql](../supabase/device-sessions.sql)         | Invite links, personal devices and passkeys                       |
| [account-recovery.sql](../supabase/account-recovery.sql)       | Trusted helpers and recovery codes                                |

Existing linked members become explicit account assignments. SQLite migrates automatically.

## Vercel

For Vercel, `vercel.json` runs functions in Singapore (`sin1`), next to the Supabase project. Change it if the database lives in another region: distance between the two is added to every request.

## Netlify

For Netlify, import the Git repository. The checked-in `netlify.toml` sets `npm run build`, `.next`, and Node.js 22. Set credentials in the dashboard environment variables for both builds and functions, then deploy. Netlify automatically supplies its Next.js adapter; do not use static export or a catch-all SPA redirect. Keep production database credentials out of deploy previews.

## Docker

```bash
docker build --target production -t silsilah:production .
docker run --rm -p 127.0.0.1:3000:3000 --env-file .env \
  -v silsilah_production_data:/app/.data silsilah:production
```

Production runs as a non-root user. Set real credentials in `.env` before starting it.

## Passkeys and proxies

Passkeys are bound to the site's domain; behind a
proxy that rewrites the `Host` header, set `APP_ORIGIN` (e.g. `https://silsilah.example`).
Passkeys need a domain name and HTTPS (or `localhost`), not a bare IP address.

## Login limits

All Vercel instances share an atomic five-minute window: ten failed/in-flight
attempts per client IP and twenty per normalized username across IPs. Successful
logins release only their own reservation. Blocked logins return `429` with
`Retry-After`; blocked requests do not extend the window. Counter identifiers are
HMAC digests; usernames and IP addresses are not stored in the counter table.
Expired rows are removed in bounded batches during login traffic.

Vercel requests use its edge-set `x-vercel-forwarded-for` header and fail closed if
it is absent or invalid. Direct/local and other non-Vercel deployments conservatively
share one IP bucket rather than trusting supplied forwarding headers. Local counters
live in `login-limits.sqlite` in the data directory and survive process restarts.
This limits password guessing; an attacker can still temporarily exhaust a known
account's allowance, so keep strong passwords and monitor login abuse.

## Photo storage

Run [supabase/photo-storage.sql](../supabase/photo-storage.sql) in Supabase SQL Editor. It creates the private `family-photos` bucket and blocks direct `anon`/`authenticated` client access, including access through existing broad policies. Keep this bucket private. Existing server-only `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` variables are sufficient. New uploads and proposed profile photos use Storage automatically; photos embedded by older versions keep displaying.

Profile photos are at most 600×600; graph thumbnails are at most 160×160, generated with Sharp without relying on paid Storage image transformations. The snapshot stores only immutable content-addressed references such as `storage:profiles/<hash>.webp`. The application serves photos through authenticated, stable URLs. Image bytes are cached per server instance for up to ten minutes, bounded to 16 MiB and 512 entries, with concurrent downloads deduplicated. On Vercel, photos are also kept in its regional Runtime Cache for up to 30 days, so a restarted instance does not download them again; full-size photos are checked against their hash, and any cache failure falls back to Storage. Removing an unwanted photo from the bucket does not clear that copy: purge the Runtime Cache in the Vercel dashboard too. Browser responses use private caching for one day, Cookie variation, and immutable ETags; authorization and visibility are checked before every network response, including 304 responses. Already cached browser images can remain available for up to a day after revocation. This works with existing Storage objects regardless of their original cache-control setting; no re-upload or SQL change is needed.

Old and unreferenced objects are retained to protect review history and concurrent writers, including uploads whose database commit failed. No automatic deletion runs during replacement imports, photo removal, or request rejection. Include the bucket in backups; manual cleanup must preserve all current and historical references. If the bucket is missing or public, photo writes fail rather than embedding new hosted photos as a silent fallback.

## Backups

- **Family records:** **Kelola keluarga → Impor & ekspor → Unduh salinan JSON** includes members, relationships, photos and history, but not accounts, requests or sessions. See [the guide](guide.md#import-export-and-backups).
- **Everything, hosted:** back up the Supabase tables and the `family-photos` bucket.
- **Everything, local:** stop the application and copy the whole data directory, including the SQLite files.

## Finding out why it is slow

Inspect an authenticated API request in browser developer tools → Network → response headers. `Server-Timing` reports `db_revision`, `db_snapshot` (only on full loads), `db_account` (database accounts), `graph`, and total `request`, in milliseconds. Compare initial requests and repeated requests, then repeat after editing a member. Warm unchanged reads should omit `db_snapshot`. These headers contain durations only.

The existing primary keys index family and account lookups; extra indexes do not solve large JSON transfers. Cold instances and writes still transfer the family JSON snapshot, but Storage photos do not contribute to its size. For persistent cold-load/write delays, the next structural change is separate member/relationship/request tables. If revision/account timings dominate, check the hosting-function region against the Supabase region. Server-instance caches are opportunistic and disappear on restart; no cross-instance TTL is used to delay revocation.

Photo requests also report `photo_cache` (Vercel's shared cache) and `storage_download` (a full download from Supabase Storage, expected only the first time).
