# Silsilah

A private website for one extended family. The graph is the main workspace, with member search, profiles, relationship lookup, and administration around it. Indonesian is the default; English and system/light/dark appearance are available.

## Local development

```bash
docker compose up --build
```

Open **http://localhost:3000**. Local development includes synthetic family records and these demo credentials:

| Role   | Username   | Password      |
| ------ | ---------- | ------------- |
| Family | `keluarga` | `keluarga123` |
| Admin  | `admin`    | `admin12345`  |

For native development, use Node.js **22.13+**, then `npm ci` and `npm run dev`.

Compose mounts source for hot reload and keeps dependencies, build output, and data in separate named volumes. `docker compose down` preserves data; `docker compose down -v` deletes it. On startup, Compose automatically refreshes the dependency volume when `package.json` or `package-lock.json` changes, including development dependencies. After pulling dependency changes, restart with `docker compose up -d --build`. Set `PORT=3001` to change the local port.

### Isolated synthetic family demo

Run `npm run dev:demo` and open **http://localhost:3101**. This uses **hundreds of entirely fictional members** across nine branches, illustrated synthetic portraits, five generated generations plus the existing deep ancestry example, cross-branch marriages, remarriage, adoption, guardianship, partial dates, death years, and long names. Both partners have their own ancestry, including unequal recorded depths, to reproduce difficult graph layouts.

Use `admin` / `admin12345` or `keluarga` / `keluarga123`. The command forces Supabase credentials to empty values, uses a separate session cookie and stores edits in `.data/synthetic-demo-v2/`. Existing local data and hosted data are not read or overwritten. Restarting preserves demo edits. Production never seeds this fixture, even if the internal demo flag is accidentally set. Synthetic contact emails use the reserved `example.invalid` domain. No production data or external portrait service is used.

Every partnered member has parents and grandparents, except the explicitly recorded oldest boundary ancestors. This includes the original seed spouses, branch founders, and the remarried spouse. The updated fixture uses a new local directory so existing demo edits are preserved.

For the same isolated fixture in Docker:

```bash
docker compose -f compose.yaml -f compose.demo.yaml up -d --build
```

Open **http://localhost:3000** with the demo credentials above. The overlay uses its own named data volume and disables hosted database access. Return to the normal configuration with `docker compose up -d`; both data volumes are retained.

Run `npm run test:e2e:demo` to exercise the realistic fixture in a separate automated test store.

Copy [.env.example](.env.example) to `.env` for Compose or `.env.local` for native development. Set `DEMO_MODE=false` and private credentials when using real family records. Production ignores demo authentication and requires configured credentials.

## Accounts and roles

There are exactly two roles:

- **family:** browse all active members, profiles, and relationships.
- **admin:** edit members and relationships; import/export family data; manage stored accounts and access.

Use **Kelola keluarga → Akun** to create accounts, assign roles and members, reset passwords, or disable and delete accounts. Passwords are stored as bcrypt hashes (cost 12) and are never returned to the browser. Changing a role, password, active status, or member assignments invalidates that account’s existing sessions. Resetting a password also signs out the account’s personal devices; its passkeys stay registered. Family users cannot manage accounts or write family records.

The default admin comes from `ADMIN_USERNAME` and `ADMIN_PASSWORD`. It remains available independently of stored accounts and cannot be modified in the application. There is no shared family login: each family member uses a personal account created in **Kelola keluarga → Akun**, with a password, a device invite or a passkey. `FAMILY_USERNAME` / `FAMILY_PASSWORD` are no longer read. Stored usernames cannot reuse the environment admin's username. Local demo builds create a sample `keluarga` family account on its first sign-in.

Every family account is linked to at least one member. An account for one person opens that profile automatically. A **household account** is linked to up to five people who share one phone; they choose who is using it, proposals record that choice, and fingerprint sign-in is not offered. The choice is self-declared, so do not use a household account for people with their own phones. Accounts created before this rule without a member still work, but can only look until an admin links them; **Akun** marks them **Belum ditautkan**.

Local accounts live in **SQLite** (`accounts.sqlite`); family records live in `family.json`. Hosted accounts live in the private Supabase `family_users` table, alongside the versioned `family_data` table. Native data is in `.data`; Compose uses `/var/lib/silsilah` in its named volume.

Account assignments and deletion: before deploying this version to Supabase, run `supabase/account-assignments.sql` in the SQL Editor (also included in `supabase/schema.sql`). Existing linked members become explicit assignments. SQLite migrates automatically. Admins can assign one or multiple members, remove assignments, and delete database accounts. A family account with one assigned member skips identity selection; multiple assignments limit the chooser to those members. The full family tree and profiles remain readable, while requests from assigned accounts apply directly to their own profiles and count as suggestions on anyone else's. Unlinked accounts can only look. Environment accounts and the currently signed-in admin cannot be deleted. Changing assignments revokes existing sessions; deleting an account prevents further requests immediately.

## Profile edit requests

Family users can open an assigned profile and choose **Ajukan perubahan profil**. Changes stay pending until an admin opens the **Permintaan** page at `/permintaan` and approves or rejects them with a reason. Pending requests appear as a sidebar badge. The list shows compact summaries. Each request has an admin-only detail page at `/permintaan/[id]`, with review actions and profile-style comparisons. An arrow connects original and proposed values, including education, tags, contacts, and photos. On smaller screens, comparison values stack vertically. Users see a compact history of their three latest requests (with an option to show all), status, changed field names, and any rejection reason on their profile. Submission feedback appears inside the profile dialog, above its blur layer, with theme-aware contrast; an account cannot ask to change the same field of a profile twice while the first request is pending.

On anyone else's profile, linked accounts see **Ada yang salah?**, which sends a correction with an optional note on how they know. Suggestions never touch contact details and always wait for review, even while automatic approval is on. Reviewers can choose **Perbaiki dulu** to correct the values and approve in one step.

Family users can also ask to add relatives on the **Permintaan saya** page at `/usulan`, reached from the sidebar or from **Ajukan anggota baru** on a profile, which fills in that person. The form asks for the relationship, name, gender and birth date first; the photo and everything else are under **Tambah detail lain**. Coming from a profile opens it with that person already chosen. A sibling is recorded as a child of the same parents. **Kirim & tambah lagi** keeps the form open for the next person, and a member who is still waiting for review can be chosen as a relative, so a wife and her children can be sent together; they are reviewed in that order. A new child can name both parents at once, in this form and in the admin **Tambah anak** form; the second parent is suggested when the first has exactly one current partner. Likely duplicates appear while the name is typed, ignoring titles (H., Drs.) and common spellings (Achmad/Ahmad). **Ini orangnya** links the recorded member instead of adding a second one. The same page lists the user's proposals with status and any rejection reason. The member and relationship are created together only when an admin approves the request on `/permintaan`. Admins can turn on **Setujui permintaan secara otomatis** at the top of `/permintaan`; while it is on, profile changes and new-member proposals are applied as soon as they are sent (marked as approved automatically in the audit log), and requests already waiting still need a manual review. Proposals are visible only to their author and admins, each account may hold up to 20 pending, and the same name cannot be proposed twice for the same relationship while one is pending.

Approval applies only changed fields and increments the profile version. Edits to other fields made in the meantime are kept. If the same field changed, the admin corrects the request first; if the profile was archived or replaced, the admin must reject it. Replacing the tree through JSON import rejects pending requests. Requests and review history live in the existing private family snapshot, so no additional Supabase migration is needed.

Members can keep their own contact details from other relatives (**Sembunyikan kontak dari kerabat lain**). Children's contact details and schools are visible only to their parents, guardians, their own account and admins. Unlinked accounts cannot send requests. A phone that signed in long ago can still send requests, but they always wait for review: **Setujui permintaan secara otomatis** only applies to people who confirmed their identity in the last 15 minutes.

A child's email, phone and social links are shown only to admins, the child's own account, and accounts linked to a parent or guardian. A member counts as a child while their recorded birth date makes them, or could make them, under 18; members without a birth date are not treated as children.

## Using the graph

- The tree opens on **Keluarga saya**: your target member with parents, partners, siblings and children, at a readable size. Cards with relatives left out carry a button such as “Orang tua Siti” or “3 anak”; **Ringkas lagi** puts them all away.
- **Satu cabang** shows one founding couple and their descendants, **Daftar** a flat list with a section menu and a filter that also takes words such as "sepupu", sorted by closeness, name, or similar age (**Usia sebaya**, living members within a chosen number of years), and **Seluruh keluarga** everyone, including disconnected branches.
- Changing the target or reference recenters the graph. Resizing the window or opening a tool panel preserves the center and zoom.
- **Tampilan lain**, the last button in the same bar, holds the close-family/ancestor/descendant views and takes the name of the one in use, with **Jumlah generasi**. These have a 120-member limit; the whole-family view includes all active records.
- Someone who married within the family can have a second card, marked **Juga tampil di tempat lain**; pressing the mark goes to the other card.
- **Sesuaikan tampilan** fits every loaded member, including cards outside the current viewport; **Kembali ke [nama]** restores the close-up.
- Search matches names, nicknames, partial names, and unordered name tokens across the whole family. Search is the single entry point for finding members.
- Profiles include name, nickname, DOB, residence, education, occupation, photos, expertise, interests, and an optional biography. Dates display with full month names in the selected language, with DD/MM/YYYY entry and a calendar picker in the editor. Historical dates can be entered as MM/YYYY or YYYY. Storage and JSON import/export retain ISO dates (YYYY-MM-DD, YYYY-MM, or YYYY).
- Names and nicknames typed entirely in capitals are saved in ordinary capitalisation ("HJ. SITI BINTI ALI, S.PD" becomes "Hj. Siti binti Ali, S.Pd"), including requests and imports. Mixed-case names, initials and one- or two-letter nicknames stay as typed. For members already recorded in capitals, **Kelola keluarga → Impor & ekspor → Rapikan nama** lists the old and new spelling and changes them all in one step.
- **Cari hubungan** asks one question, "Siapa yang ingin Anda ketahui?", and answers as soon as someone is picked, seen from the reference person (**Dilihat dari** on screen; **Ganti** changes them). The answer is a kinship term where one exists; otherwise the route is described through closer relatives ("Darma adalah leluhur dari Dewi, ipar Anda."). Blood comes before marriage, and guardianship is used only when nothing else connects two people. Blood relatives also see the ancestors they share.
- The route is drawn as a small tree. Straight stretches fold into "4 generasi", and routes too wide for the panel first show only the people the answer names. **Lihat penjelasan** lists every step.
- The same answer is on every profile, and **Lihat hubungannya** opens the drawing. Its address (`/?halaman=hubungan&dari=…&dengan=…`) survives a refresh and can be shared; opening it requires signing in. Recently viewed members are offered from ids kept in the browser.

The graph shows all connections by default. The reference person guides placement: their birth-family sibling group and close ancestors/descendants receive priority over competing branches. Changing the reference recalculates the layout; opening a profile or toggling connections keeps positions unchanged. **Hanya garis keluarga ini** in the **Opsi silsilah** menu limits the lines to the current person’s family. The same menu holds the minimap (off by default), step-by-step panning, image download, printing and the line legend. Every member remains available. Graph cards show age, or age at death; partial dates show age ranges.

All graph views use a fast deterministic layout that groups partners and family branches, including filtered views. React Flow renders cards near the viewport, and indexes avoid repeatedly scanning the whole dataset. Local checks include a 5,000-member fixture.

### Birth order and older/younger labels

Profiles have an optional **Anak ke-** number (1–30). It orders siblings, and decides who is
older, when birth dates are missing or do not settle it. It is included in proposals, JSON
import and export; older records without it stay as they are.

Relationship labels say who is older only when the records prove it: **Kakak/Adik** for
siblings and in-laws, and **Paman (adik ayah)** or **Bibi (kakak ibu)** for a parent's
siblings. Partial dates that overlap, or missing data, keep the neutral label.

## Family branches

Admins create a branch in **Kelola keluarga → Cabang keluarga → Tambah cabang**.
Give it an ancestor's surname or another family name, then select one founding
ancestor or a founding couple. Founders and descendants become members automatically
as parent relationships are added or removed. Adoption is included; guardian links
are excluded. Membership can overlap between branches.

**Sertakan pasangan saat ini** optionally includes current spouses of founders and
descendants. It starts unchecked. It does not include a spouse's separate ancestors
or children, and former partnerships do not add membership. Archived ancestors can
still connect their descendants to a branch.

Profiles show branch badges, and the graph's **Cabang keluarga** selector filters
members while keeping relationship calculations based on the complete family.
Search can still find everyone; selecting someone outside the current branch clears
the branch filter. Membership is derived automatically rather than edited in profiles.

JSON backups include the `branches` definitions (`id`, `name`, `founderIds`,
`includeSpouses`, `version`). Exported member `branchIds` are recomputed from these
founders and family relationships. Existing Supabase JSONB storage supports branches
without a schema migration or new environment variables.

## JSON import and export

Use **Kelola keluarga → Impor JSON**. Select a file up to **10 MB**, choose a mode, preview it, then apply it. Preview does not save changes. If the tree changes after preview, preview again before applying.

- **Tambahkan ke silsilah saat ini:** adds members and relationships. Existing member IDs cannot be reused. Relationships may reference existing or imported IDs.
- **Ganti seluruh silsilah:** replaces members and relationships, with an additional confirmation. Use this to restore an application export. Authentication settings, database accounts, and existing administrator history remain intact. Unlinked viewers whose selected member was removed choose another profile on their next visit. Assigned accounts need an admin to update their assignments if the assigned profiles are removed.

Format: `{ "people": [...], "parents": [...], "partners": [...] }`. Members require `id` and `name`; other profile fields are optional. Parent links require `parent` and `child`, and optionally `type` (`biological`, `adoptive`, `unspecified`, `guardian`). Partners require `a` and `b`, and optionally `former` and `married` (a wedding date). Dates may be a year, a month or a day; `dobApprox` and `dodApprox` mark guesses. Relationship IDs are generated if omitted. `branchIds` is ignored because branches are calculated from relationships. Download the example from the import panel or see [public/contoh-impor.json](public/contoh-impor.json).

The server validates dates, IDs, references, duplicate/self links, ancestry cycles, and photos. New parent links, including those added by a merge import, are also limited to two active biological parents per child and one non-guardian link per parent and child. Existing links that break these limits still load, and a full replacement restores them as recorded. Imports commit as one family revision. Limits: **5,000 resulting members**, **15,000 parent links**, and **15,000 partner links**. Profile photo uploads include a square crop preview with dragging, zoom, position sliders, and cancel/confirm controls. JPG/PNG/WebP data-URL photos are optimized as WebP; already optimized WebP photos retain their original bytes. Hosted imports upload photos to private Storage on apply, not during preview. Imported data cannot overwrite login settings, account roles, password hashes, or session state.

Use **Unduh salinan JSON** for a member/relationship/photo export. Stored photos are downloaded and embedded in the JSON, making it portable across projects; internal Storage references and expiring URLs are not a portable backup. Export fails visibly if any photo is missing or fails verification. It excludes account credentials, edit requests and session records. The existing 10 MB import-file limit still applies to photo-inclusive JSON backups. For a complete local backup, stop the application and back up the entire data directory, including SQLite files. For hosted recovery, back up both Supabase tables **and the `family-photos` bucket**, including photos referenced by edit-request history. JSON family import is not an account/database recovery backup.

## Production deployment

For Netlify or Vercel, use the Next.js integration and Node.js 22+:

1. Create a Supabase project and run [supabase/schema.sql](supabase/schema.sql), [supabase/photo-storage.sql](supabase/photo-storage.sql), [supabase/login-rate-limits.sql](supabase/login-rate-limits.sql), [supabase/device-sessions.sql](supabase/device-sessions.sql), then [supabase/account-recovery.sql](supabase/account-recovery.sql).
2. Configure `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` on the server. Never use `NEXT_PUBLIC_*` for the service key.
3. Set `SESSION_SECRET` (at least 32 characters), `ADMIN_USERNAME`, and `ADMIN_PASSWORD`.
4. Deploy with `npm run build`.
5. Sign in with the configured default admin, import/create members, then create family accounts.

A new production database starts empty. Missing credentials disable login; Netlify and Vercel require configured durable storage. Existing data is preserved. The schema script can upgrade the earlier table names without discarding records.

### Device invites and passkeys

Family members who would struggle with passwords can be set up per device. In
**Kelola keluarga → Akun**, create a family account (a password is optional), then
use the phone icon to create an invite link or QR code. Open it once on the
member's phone and tap the single button; the phone stays signed in. The member is
then offered fingerprint/face sign-in (a passkey).

- Invite links are single-use, expire after 3 days, and are stored only as hashes.
  The token is in the URL fragment, so it never reaches server logs or link previews.
- Personal devices stay signed in for up to 180 days and sign out after 30 days
  unused. Adding a passkey does not shorten this. Signing in with a passkey held on
  another phone, for example on a borrowed computer, lasts one week.
- Each device's token rotates daily, so a copied cookie stops working. Every device
  is listed with its last use and can be signed out on its own. Signing out on the
  device itself, or resetting the account's password, revokes it too.
- Someone who skipped the passkey offer can add one later under **Akun saya**. If the
  account has no password or passkey to confirm with, only that phone's own screen
  lock is accepted.
- **Undang banyak anggota** creates up to 30 passwordless accounts with invite links
  at once, one branch at a time.
- Administrator sessions last at most 12 hours.
- Admin accounts created in **Akun** can add a passkey from the fingerprint icon on
  their own row, then sign in with it. A passkey sign-in gives the same 12-hour
  browser session as a password, not a personal device. The admin set in the
  environment (`ADMIN_USERNAME`) has no stored account, so it cannot use passkeys.
  Changing an account's role or deactivating it removes its passkeys.
- **Akhiri semua sesi keluarga** at the bottom of **Akun** signs every family member out
  of every browser and device at once.

For an existing deployment, run [supabase/device-sessions.sql](supabase/device-sessions.sql)
before deploying this version. Passkeys are bound to the site's domain; behind a
proxy that rewrites the `Host` header, set `APP_ORIGIN` (e.g. `https://silsilah.example`).
Passkeys need a domain name and HTTPS (or `localhost`), not a bare IP address.

### Getting back in

Family members have three ways back in, listed under **Tidak bisa masuk?** on the
sign-in page. None needs a password.

- **Trusted helpers.** In an account's device panel, choose up to five relatives. A
  helper opens **Akun saya → Bantu keluarga masuk** and gets a link or QR code that
  works for 30 minutes on one phone. Helpers must confirm their own identity first and
  never see a password. Removing a helper cancels links they have not used.
- **Printed recovery code.** Created by the member under **Akun saya** or by an admin.
  It signs in one device, once, at `/masuk/pemulihan`. A new code replaces the old one,
  and only its hash is stored. Keep it on paper: whoever holds it can open the account.
- **An admin** can send a new invite.

New sign-ins appear as a notice on the account's other devices, where the owner can
sign out one they do not recognise. Invites, recoveries, password resets and account
changes are also listed in the admin history.

For an existing deployment, run [supabase/account-recovery.sql](supabase/account-recovery.sql)
after `device-sessions.sql` and **before deploying this version**.

### Shared login limits

For an existing deployment, run [supabase/login-rate-limits.sql](supabase/login-rate-limits.sql)
in Supabase SQL Editor **before deploying this version**. It adds a private counter
table and service-role-only functions without changing family data. No new service
or environment variables are needed. Until the migration is installed, or if the
counter database is unavailable, login returns `503` rather than bypassing limits.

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

### Private photo Storage

Run [supabase/photo-storage.sql](supabase/photo-storage.sql) in Supabase SQL Editor. It creates the private `family-photos` bucket and blocks direct `anon`/`authenticated` client access, including access through existing broad policies. Keep this bucket private. Existing server-only `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` variables are sufficient. New uploads and proposed profile photos use Storage automatically; photos embedded by older versions keep displaying.

Profile photos are at most 600×600; graph thumbnails are at most 160×160, generated with Sharp without relying on paid Storage image transformations. The snapshot stores only immutable content-addressed references such as `storage:profiles/<hash>.webp`. The application serves photos through authenticated, stable URLs. Image bytes are cached per server instance for up to ten minutes, bounded to 16 MiB and 512 entries, with concurrent downloads deduplicated. On Vercel, photos are also kept in its regional Runtime Cache for up to 30 days, so a restarted instance does not download them again; full-size photos are checked against their hash, and any cache failure falls back to Storage. Removing an unwanted photo from the bucket does not clear that copy: purge the Runtime Cache in the Vercel dashboard too. Browser responses use private caching for one day, Cookie variation, and immutable ETags; authorization and visibility are checked before every network response, including 304 responses. Already cached browser images can remain available for up to a day after revocation. This works with existing Storage objects regardless of their original cache-control setting; no re-upload or SQL change is needed.

Old and unreferenced objects are retained to protect review history and concurrent writers, including uploads whose database commit failed. No automatic deletion runs during replacement imports, photo removal, or request rejection. Include the bucket in backups; manual cleanup must preserve all current and historical references. If the bucket is missing or public, photo writes fail rather than embedding new hosted photos as a silent fallback.

For Vercel, `vercel.json` runs functions in Singapore (`sin1`), next to the Supabase project. Change it if the database lives in another region: distance between the two is added to every request.

For Netlify, import the Git repository. The checked-in `netlify.toml` sets `npm run build`, `.next`, and Node.js 22. Set credentials in the dashboard environment variables for both builds and functions, then deploy. Netlify automatically supplies its Next.js adapter; do not use static export or a catch-all SPA redirect. Keep production database credentials out of deploy previews.

For a local production container:

```bash
docker build --target production -t silsilah:production .
docker run --rm -p 127.0.0.1:3000:3000 --env-file .env \
  -v silsilah_production_data:/app/.data silsilah:production
```

Production runs as a non-root user. Set real credentials in `.env` before starting it.

## Verification

```bash
npm run format
npm run format:check
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
npm run build
```

Browser tests run on port 3100 using `.data/e2e`, independently of development data. They cover permissions, login identity, account roles/revocation, editing, import/restore, full-tree filtering, initial close-up/recentering, localization, themes, keyboard access, and mobile layouts.

## Implementation notes

Sessions use signed HttpOnly cookies, bcrypt password verification, origin checks, credential-version checks, global family-session revocation, and device-specific logout. Login throttling is shared through Supabase when hosted and SQLite locally. MFA/OAuth are not implemented. Photos and family APIs require authenticated access. Family JSON is private/no-store; stored photos use private, Cookie-scoped 60-second browser caching, while embedded/local photos use private/no-cache. Both authenticate every revalidation.

Hosted family data uses a single JSON snapshot with optimistic revision checks; local writes are serialized and atomic. Accounts use separate database records. Hosted photos use private Supabase Storage; embedded photos remain supported for local development and older data. Normalized family tables remain a possible next optimization for large snapshots. Hosted behavior is tested with simulated Storage operations; the configured deployment still needs a real upload/export smoke test.

Relationships without a kinship term are described through recorded relatives rather than guessed names. Video, arbitrary historical undo, and pedigree-route enumeration are not implemented. See [PLAN.md](PLAN.md) for the longer-term architecture and release checks.

## Profile and interface updates

- `/kelola` and `/permintaan` are separate admin pages. `/masuk` detects the account role; `/masuk/admin` redirects there.
- Profiles show the photo at the top of both the editor and details. Deceased members support an optional date of death, including partial historical dates; invalid, future, and definitely reversed dates are rejected. Profiles support multiple nicknames, a preferred nickname, gender, email, phone/WhatsApp, and social links. Education includes an optional level and optional start/end years and is shown newest first. Legacy education records remain readable.
- With a mouse, admins can drag a line from one graph member to another without moving either card or panning the canvas. Touch drags always pan; on a phone, add relationships from the profile instead. The relationship dialog shows both members, requires an explicit relationship choice, previews its direction, and closes after saving. Couples stay adjacent where grouping does not conflict with parent relationships. Children are centred below their parent or parent couple, keeping family branches together. Sibling groups and root branches order couples by the older partner’s birth date and other members by their own dates, with unknown dates last. Older partners are on the left; partnership lines use side handles.
- The main sidebar starts open on desktop and can be hidden using the header button, which retains the logo and wordmark while collapsed.
- Indonesian is the default language. Choosing English saves the choice in the `silsilah_locale` cookie for one year. Language and appearance preferences sit at the bottom of login and in the **Pengaturan** popover at the bottom of the sidebar; the identity picker stays focused on member selection.
- Light and dark themes use stronger text and metadata colors, visible control borders, solid selected navigation, and 3px keyboard focus outlines. `tests/e2e/theme-contrast.spec.ts` checks rendered text and placeholders at 4.5:1 and form borders/focus at 3:1 across the main desktop/mobile views, including system-dark appearance.
- Unsaved edits prompt before the X button, outside clicks, Escape, cancellation, or navigation. Required controls display an asterisk. Archiving a member or removing a relationship takes effect at once and offers **Urungkan** (undo). Discarding edits, deleting accounts or branches, and replacing the family tree ask first; refresh/tab-close warnings remain browser-controlled. API calls, image preparation, imports, and downloads show loading feedback; list and route loading use placeholders. Motion follows the reduced-motion preference.
- Snapshot reads are deduplicated within each server request, including authentication and data reads. Hosted snapshots are also reused across requests after checking the live database revision. Mutations always read fresh snapshots. This does not cache authentication across requests. The complete graph no longer reloads just because the target changes.

### Production performance

Snapshot-cache optimizations need no new environment variables or schema changes. Storage photos require the bucket setup described above:

- Each warm server instance keeps one normalized family snapshot. Reads query only `family_data.version` before reusing it; a changed revision reloads the snapshot, including updated revocations. Concurrent cold reads share one full download. Successful writes publish their committed snapshot locally; other instances detect the new revision on their next request. Database failures fail the request rather than serving an unchecked cached snapshot.
- Initial metadata and the pending-request count arrive with the server-rendered page, reusing its existing snapshot read. Changing the target does not reload metadata. Superseded graph/profile/metadata requests are aborted; full-tree paths do not trigger redundant graph fetches. Fallback relationship labels reuse one graph traversal per reference instead of rebuilding and searching the family graph for every member.
- Up to eight graph variants are cached per snapshot, including serialized JSON and relationship calculations. A new snapshot invalidates them automatically. These are internal server caches; authenticated pages and JSON responses are never put in a public CDN cache.
- Database-account validation and family reads run concurrently. Account credentials, roles and active status are still checked on every request. Supabase clients are reused, with framework fetch caching explicitly disabled for database checks.
- Embedded/local photos can return `304 Not Modified` after authentication. Stored photos use separate graph thumbnails, stable authenticated URLs and bounded byte caching, avoiding repeated Storage downloads and redirects.

Inspect an authenticated API request in browser developer tools → Network → response headers. `Server-Timing` reports `db_revision`, `db_snapshot` (only on full loads), `db_account` (database accounts), `graph`, and total `request`, in milliseconds. Compare initial requests and repeated requests, then repeat after editing a member. Warm unchanged reads should omit `db_snapshot`. These headers contain durations only.

The existing primary keys index family and account lookups; extra indexes do not solve large JSON transfers. Cold instances and writes still transfer the family JSON snapshot, but Storage photos do not contribute to its size. For persistent cold-load/write delays, the next structural change is separate member/relationship/request tables. If revision/account timings dominate, check the hosting-function region against the Supabase region. Server-instance caches are opportunistic and disappear on restart; no cross-instance TTL is used to delay revocation.

### UI components

Shared buttons, inputs, labels, select controls, checkboxes, cards, badges, loading
skeletons, dialogs and confirmations use [shadcn/ui](https://ui.shadcn.com/docs/components).
The checked-in components live in `src/components/ui`, with registry configuration
in `components.json`. `src/app/globals.css` maps Tailwind v4 utilities to the colours in
`src/app/styles/tokens.css`; the other files in `src/app/styles` hold the layout
styles by area. Text uses Atkinson Hyperlegible Next, bundled with the app.

Dates use the shadcn Calendar in a Popover with month/year selectors, alongside
DD/MM/YYYY text entry. Display dates use full month names in the selected language
(for example, `2 Januari 1941` or `2 January 1941`). Partial historical dates (MM/YYYY or YYYY) remain supported.
Photo cropping uses a shadcn Dialog and keyboard-accessible Sliders for zoom and
position, preserving the square preview and explicit apply/cancel actions.

Dialogs, popovers and the mobile sidebar use brief transitions. These respect the operating system's reduced-motion
preference.

Common in-laws and step-relatives have named relationships rather than arrow-only labels. Names follow the target member’s gender; nieces and nephews appear as **Keponakan perempuan / Keponakan laki-laki** in Indonesian and **Niece / Nephew** in English. Unknown gender retains a neutral label. Former partners and guardian links do not imply current in-law relationships, and affinity paths do not invent a generation level.

Children are centred on the midpoint of their parents using the actual child cards, rather than the width of child-and-spouse groups. Couples remain adjacent, including when the spouse is older than the child. Relationship labels include step-siblings, co-parents-in-law, grandparent/grandchild in-laws, great-aunts/uncles, great-nieces/nephews and cousins once/twice removed, with Indonesian and English translations. Short established names are preferred where unambiguous (for example, Putra/Putri and Ipar).

Photo cropping uses an adaptation of [Sujjeee’s shadcn image cropper](https://github.com/sujjeee/shadcn-image-cropper) with react-image-crop, square selection handles, keyboard position/zoom controls, localized labels, discard confirmation and 600×600 WebP output. The profile editor shares the member-details photo URL and uses a shadcn avatar fallback for failed image loads.

Member details show age, or age at death for deceased members. Partial dates produce age ranges; missing death dates do not produce a current age for deceased members. Graph cards include the death year when recorded. Detail photos are 144px, editor photos 96px, and graph portraits 38px. Graph cards are 172×172px, so two fit side by side on a phone, with 16px names. Graph spacing uses 24px between cards and at least 88px between generations, expanding for crowded connections, preserving couple adjacency and child centring.

Rows compact unused subtree reservations before and after ancestry alignment. Leaf units use the normal 24px gap; unrelated parent units allow up to half a card of breathing room, and sibling branches retain up to two card widths for asymmetric descendants. This preserves partners and node order without carrying large empty forest reservations into the displayed graph. Parental groups are balanced over both partners’ ancestry rather than following just one partner’s branch. Ancestors with incomplete records sit as close above their children as the recorded relationships allow, instead of remaining at the top of the tree across empty generations. Detours minimize total horizontal travel and reuse clear columns when their vertical spans do not overlap. Overlapping connections from different families use horizontal lanes spaced 20px apart; each row gap reserves separate arrival and departure lanes. Long connections also use separate departure lanes and detour trunks so unrelated families do not merge visually. Horizontal bends stay in the gap above the target row, including edges spanning multiple generations, so they do not cut through intermediate cards. Biological/adoptive/guardian semantics and highlighted relationship paths remain distinct.

Full-tree placement anchors ancestor units over the midpoint of their actual children. Competing spouse ancestry uses additional vertical rows when staying on one row would require a large sideways displacement. Immediate descendant widths are reserved during alignment; the final pass never independently compacts the children away from their ancestors.

### UI and performance audit

See [UI_UX_AUDIT.md](UI_UX_AUDIT.md) for the findings, fixes, coverage and local performance measurements. Run `npx playwright test --config playwright.audit.config.ts` for the desktop/mobile and light/dark screenshot walkthrough using only the isolated fictional demo. Run browser suites sequentially; they share port 3100. Performance regression tests are included in `npm test`.
