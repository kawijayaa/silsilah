# Silsilah

A private family tree for one extended Indonesian family, made to be easy for everyone from teenagers to grandparents. Relatives can find anyone, see how two people are related, and suggest corrections. A few admins look after the records.

The interface is in Indonesian, with English available, and works on phones and computers in light and dark mode.

![The family tree on a computer, centred on one member with parents, siblings, partner and children](docs/images/tree.png)

|                        Tree                        |                           List                            |                                How are we related?                                |
| :------------------------------------------------: | :-------------------------------------------------------: | :-------------------------------------------------------------------------------: |
| ![The tree on a phone](docs/images/phone-tree.png) | ![The family list on a phone](docs/images/phone-list.png) | ![The answer "first cousin" with a small drawing](docs/images/phone-relation.png) |

<sub>Everyone in these pictures is fictional.</sub>

## What it does

- **Family tree:** opens on your close family and grows as you tap. You can also see one branch, a list, or everyone.
- **How are we related?** Pick a relative and get the answer in plain words, such as _sepupu pertama_ or _paman (adik ayah)_, with a drawing of the route.
- **Birthdays:** see whose birthday is today and who is next, with the age they turn.
- **Suggestions:** relatives propose corrections and new members, and an admin approves them.
- **Easy sign-in:** open an invite link or QR code once and the phone stays signed in. Fingerprint, face and password sign-in work too.
- **Getting back in:** a trusted relative, a printed code or an admin can help, without a password.
- **Real family records:** adoption, guardians, remarriage, marriages within the family, and dates known only by year.
- **Admin tools:** accounts, family branches, change history, and JSON import and export.

## Try it

You need Node.js 22.13 or newer in the 22 series.

```bash
npm ci
npm run dev:demo
```

Open **http://localhost:3101**. This starts a fictional family of several hundred people, kept apart from any real data.

| Role   | Username   | Password      |
| ------ | ---------- | ------------- |
| Admin  | `admin`    | `admin12345`  |
| Family | `keluarga` | `keluarga123` |

These sign-ins only work in local development, never in production.

## Develop

```bash
npm run dev          # http://localhost:3000, a small sample family stored in .data
```

Or with Docker, which reloads as you edit:

```bash
docker compose up --build
```

- `docker compose down` keeps your data; adding `-v` **deletes it**.
- After pulling dependency changes, run `docker compose up -d --build`.
- `PORT=3001 docker compose up` uses another port.

To change settings, copy [.env.example](.env.example) to `.env.local`, or to `.env` for Docker. Set `DEMO_MODE=false` and your own credentials before entering real family records.

### Checks

```bash
npm run format:check
npm run typecheck
npm test                          # unit tests
npx playwright install chromium   # once
npm run test:e2e                  # browser tests
npm run test:e2e:demo             # browser tests on the demo family
npm run build
```

Run the browser suites one at a time, because they share port 3100.

### Where things are

| Folder           | Contents                                                            |
| ---------------- | ------------------------------------------------------------------- |
| `src/app`        | Pages, API routes and styles. Page and API addresses are Indonesian |
| `src/components` | Interface; the tree and its panels are in `family`                  |
| `src/lib`        | Family rules: relationships, tree layout, access, storage, wording  |
| `supabase`       | SQL scripts for the hosted database                                 |
| `tests`          | Unit tests, and browser tests in `e2e`                              |

Built with Next.js, React, TypeScript, Tailwind CSS and React Flow. Data is stored in Supabase when hosted, or in local files and SQLite otherwise.

## Deploy

The site runs on Vercel or Netlify with a Supabase project, or as a Docker container.

1. Create a Supabase project and run these in its SQL Editor, in order: [schema.sql](supabase/schema.sql), [photo-storage.sql](supabase/photo-storage.sql), [login-rate-limits.sql](supabase/login-rate-limits.sql), [device-sessions.sql](supabase/device-sessions.sql), [account-recovery.sql](supabase/account-recovery.sql).
2. Import this repository in your host and set these variables on the server:

   | Variable                           | Value                                               |
   | ---------------------------------- | --------------------------------------------------- |
   | `SUPABASE_URL`                     | Your project's address                              |
   | `SUPABASE_SERVICE_ROLE_KEY`        | Its service key. **Keep it secret**                 |
   | `SESSION_SECRET`                   | At least 32 characters, from `openssl rand -hex 32` |
   | `ADMIN_USERNAME`, `ADMIN_PASSWORD` | Your first admin sign-in                            |

3. On Vercel, set the region in [vercel.json](vercel.json) to match your Supabase region. It is Singapore (`sin1`) now. A mismatch slows down every request.
4. Deploy, sign in as the admin, add or import members, then create accounts under **Kelola keluarga → Akun**.

See [deployment](docs/deployment.md) for upgrades, Docker, backups and slow requests.

## Privacy

- Nothing in the family records is visible without signing in, and search engines are asked not to index the site.
- Only admins change records directly. Relatives' proposals wait for approval. An admin can turn on automatic approval, but corrections to someone else's profile are still reviewed.
- Children's contact details and schools are shown only to their parents or guardians, their own account and admins. **Other profile details, including photos and birth dates, are visible to every signed-in relative.**
- Photos are kept in private storage and are sent only after checking who is asking.

**Back up regularly:** download a copy from **Kelola keluarga → Impor & ekspor**. It includes members, relationships and photos, but not accounts. Keep that file private.

## More

- [User and admin guide](docs/guide.md): accounts, invites, suggestions, the tree, branches, import and export
- [Deployment and operations](docs/deployment.md): settings, upgrades, login limits, photos, backups, speed
- [Architecture](docs/architecture.md): how data, caching, layout and relationship names work

## Licence

[MIT](LICENSE). It covers the code, not anyone's family records.
