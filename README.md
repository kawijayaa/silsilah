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

Compose mounts source for hot reload and keeps dependencies, build output, and data in separate named volumes. `docker compose down` preserves data; `docker compose down -v` deletes it. On dependency changes, run `docker compose run --rm app npm ci`. Set `PORT=3001` to change the local port.

Copy [.env.example](.env.example) to `.env` for Compose or `.env.local` for native development. Set `DEMO_MODE=false` and private credentials when using real family records. Production ignores demo authentication and requires configured credentials.

## Accounts and roles

There are exactly two roles:

- **family:** browse all active members, profiles, and relationships.
- **admin:** edit members and relationships; import/export family data; manage stored accounts and access.

Use **Kelola keluarga → Akun** to create accounts, assign roles, set a default member, reset passwords, or disable accounts. Passwords are stored as bcrypt hashes (cost 12) and are never returned to the browser. Changing a role, password, or active status invalidates that account’s existing sessions. Family users cannot manage accounts or write family records.

The default admin comes from `ADMIN_USERNAME` and `ADMIN_PASSWORD`. It remains available independently of stored accounts and cannot be modified in the application. Optional `FAMILY_USERNAME` / `FAMILY_PASSWORD` retain shared family access. Stored usernames cannot reuse either environment-managed username.

After family login, select your member profile as the default graph target and relationship reference. Stored accounts remember that selection in the database; the current session also keeps it in a signed HttpOnly cookie. Selecting a member personalizes browsing and does not change permissions.

Local accounts live in **SQLite** (`accounts.sqlite`); family records live in `family.json`. Hosted accounts live in the private Supabase `family_users` table, alongside the versioned `family_data` table. Native data is in `.data`; Compose uses `/var/lib/silsilah` in its named volume.

## Profile edit requests

Family users can open their own selected profile and choose **Ajukan perubahan profil**. Changes stay pending until an admin reviews **Permintaan profil** and approves or rejects them. The review displays the original and proposed values, including photos. Users can see the request status on their profile; only one request may be pending per profile.

Approval applies only changed fields and increments the profile version. If the profile was edited, archived, or replaced after submission, the admin must reject the request and ask for a new one. Replacing the tree through JSON import rejects pending requests. Requests and review history live in the existing private family snapshot, so no additional Supabase migration is needed.

“Own profile” means the identity selected at login. This is family-selected identity, not verified identity; shared credentials and the identity picker do not prove ownership. Admin review remains required for every requested change.

## Using the graph

- **Everyone is included by default**, including disconnected branches. The initial viewport is a close-up centered on your target member, not a full-tree overview.
- Changing the target or reference recenters the graph. Resizing the window or opening a tool panel preserves the center and zoom.
- Use **Jangkauan generasi** and close-family/ancestor/descendant views to reduce the branch. Filtered branches have a 120-member limit; full-family mode includes all active records.
- **Sesuaikan tampilan** shows the overview; **Kembali ke acuan** restores the close-up.
- Search matches names, nicknames, partial names, and unordered name tokens across the whole family. The directory provides a paginated alternative.
- Profiles include name, nickname, DOB, residence, education, occupation, photos, expertise, interests, and an optional biography. Dates display as DD/MM/YYYY, with a calendar picker in the editor. Historical dates can be entered as MM/YYYY or YYYY. Storage and JSON import/export retain ISO dates (YYYY-MM-DD, YYYY-MM, or YYYY).
- Relationship lookup provides a name, generation level, and highlighted path. Generation is genealogical position, independent of age.

Large trees use a fast deterministic layout that groups partners and family branches. Filtered views use ELK in a worker. React Flow renders cards near the viewport, and indexes avoid repeatedly scanning the whole dataset. Local checks include a 5,000-member fixture.

## JSON import and export

Use **Kelola keluarga → Impor JSON**. Select a file up to **10 MB**, choose a mode, preview it, then apply it. Preview does not save changes. If the tree changes after preview, preview again before applying.

- **Tambahkan ke silsilah saat ini:** adds members and relationships. Existing member IDs cannot be reused. Relationships may reference existing or imported IDs.
- **Ganti seluruh silsilah:** replaces members and relationships, with an additional confirmation. Use this to restore an application export. Authentication settings, database accounts, and existing administrator history remain intact. Viewers whose selected member was removed choose another profile on their next visit.

Format: `{ "people": [...], "parents": [...], "partners": [...] }`. Members require `id` and `name`; other profile fields are optional. Parent links require `parent` and `child`, and optionally `type` (`biological`, `adoptive`, `unspecified`, `guardian`). Partners require `a` and `b`, and optionally `former`. Relationship IDs are generated if omitted. Download the example from the import panel or see [public/contoh-impor.json](public/contoh-impor.json).

The server validates dates, IDs, references, duplicate/self links, ancestry cycles, and photos. Imports commit as one family revision. Limits: **5,000 resulting members**, **15,000 parent links**, and **15,000 partner links**. Profile photo uploads include a square crop preview with dragging, zoom, position sliders, and cancel/confirm controls. JPG/PNG/WebP data-URL photos are resized and re-encoded as WebP. Imported data cannot overwrite login settings, account roles, password hashes, or session state.

Use **Unduh salinan JSON** for a member/relationship/photo export. It excludes account credentials and session records. For a complete local backup, stop the application and back up the entire data directory, including SQLite files. For hosted recovery, back up both Supabase tables. JSON family import is not an account/database recovery backup.

## Production deployment

For Netlify or Vercel, use the Next.js integration and Node.js 22+:

1. Create a Supabase project and run [supabase/schema.sql](supabase/schema.sql).
2. Configure `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` on the server. Never use `NEXT_PUBLIC_*` for the service key.
3. Set `SESSION_SECRET` (at least 32 characters), `ADMIN_USERNAME`, and `ADMIN_PASSWORD`. Optionally configure the shared family login.
4. Deploy with `npm run build`.
5. Sign in with the configured default admin, import/create members, then create family accounts.

A new production database starts empty. Missing credentials disable login; Netlify and Vercel require configured durable storage. Existing data is preserved. The schema script can upgrade the earlier table names without discarding records.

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

Sessions use signed HttpOnly cookies, bcrypt password verification, origin checks, credential-version checks, global family-session revocation, and device-specific logout. Login throttling is currently per server process; shared distributed throttling and MFA/OAuth are not implemented. Photos and family APIs require authenticated access and return no-store responses.

Hosted family data uses a single JSON snapshot with optimistic revision checks; local writes are serialized and atomic. Accounts use separate database records. Snapshot reads include stored photos, so a larger media collection will benefit from private object storage and normalized family tables. Hosted Supabase behavior still requires verification against the configured deployment.

Complex relationships use recorded paths rather than guessed names. Video, arbitrary historical undo, and pedigree-route enumeration are not implemented. See [PLAN.md](PLAN.md) for the longer-term architecture and release checks.
