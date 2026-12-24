# Architecture and implementation notes

For people changing the code. See also the [README](../README.md), the [guide](guide.md) and [deployment](deployment.md).

- [Data and sessions](#data-and-sessions)
- [Caching](#caching)
- [Interface behaviour](#interface-behaviour)
- [Components, layout and relationship names](#components-layout-and-relationship-names)
- [The fictional demo family](#the-fictional-demo-family)
- [Tests](#tests)
- [Audits and plans](#audits-and-plans)

## Data and sessions

Local accounts live in **SQLite** (`accounts.sqlite`); family records live in `family.json`. Hosted accounts live in the private Supabase `family_users` table, alongside the versioned `family_data` table. Native data is in `.data`; Compose uses `/var/lib/silsilah` in its named volume.

Sessions use signed HttpOnly cookies, bcrypt password verification, origin checks, credential-version checks, global family-session revocation, and device-specific logout. Login throttling is shared through Supabase when hosted and SQLite locally. MFA/OAuth are not implemented. Photos and family APIs require authenticated access. Family JSON is private/no-store; stored photos use private, Cookie-scoped browser caching for one day, while embedded/local photos use private/no-cache. Both authenticate every revalidation.

Hosted family data uses a single JSON snapshot with optimistic revision checks; local writes are serialized and atomic. Accounts use separate database records. Hosted photos use private Supabase Storage; embedded photos remain supported for local development and older data. Normalized family tables remain a possible next optimization for large snapshots. Hosted behavior is tested with simulated Storage operations; the configured deployment still needs a real upload/export smoke test.

Relationships without a kinship term are described through recorded relatives rather than guessed names. Video, arbitrary historical undo, and pedigree-route enumeration are not implemented. See [PLAN.md](../PLAN.md) for the longer-term architecture and release checks.

## Caching

Snapshot-cache optimizations need no new environment variables or schema changes. Storage photos require the bucket setup described above:

- Each warm server instance keeps one normalized family snapshot. Reads query only `family_data.version` before reusing it; a changed revision reloads the snapshot, including updated revocations. Concurrent cold reads share one full download. Successful writes publish their committed snapshot locally; other instances detect the new revision on their next request. Database failures fail the request rather than serving an unchecked cached snapshot.
- Initial metadata and the pending-request count arrive with the server-rendered page, reusing its existing snapshot read. Changing the target does not reload metadata. Superseded graph/profile/metadata requests are aborted; full-tree paths do not trigger redundant graph fetches. Fallback relationship labels reuse one graph traversal per reference instead of rebuilding and searching the family graph for every member.
- Up to eight graph variants are cached per snapshot, including serialized JSON and relationship calculations. A new snapshot invalidates them automatically. These are internal server caches; authenticated pages and JSON responses are never put in a public CDN cache.
- Database-account validation and family reads run concurrently. Account credentials, roles and active status are still checked on every request. Supabase clients are reused, with framework fetch caching explicitly disabled for database checks.
- Embedded/local photos can return `304 Not Modified` after authentication. Stored photos use separate graph thumbnails, stable authenticated URLs and bounded byte caching, avoiding repeated Storage downloads and redirects.

## Interface behaviour

- `/kelola` and `/permintaan` are separate admin pages. `/masuk` detects the account role; `/masuk/admin` redirects there.
- Profiles show the photo at the top of both the editor and details. Deceased members support an optional date of death, including partial historical dates; invalid, future, and definitely reversed dates are rejected. Profiles support multiple nicknames, a preferred nickname, gender, email, phone/WhatsApp, and social links. Education includes an optional level and optional start/end years and is shown newest first. Legacy education records remain readable.
- With a mouse, admins can drag a line from one graph member to another without moving either card or panning the canvas. Touch drags always pan; on a phone, add relationships from the profile instead. The relationship dialog shows both members, requires an explicit relationship choice, previews its direction, and closes after saving. Couples stay adjacent where grouping does not conflict with parent relationships. Children are centred below their parent or parent couple, keeping family branches together. Sibling groups and root branches order couples by the older partner’s birth date and other members by their own dates, with unknown dates last. Older partners are on the left; partnership lines use side handles.
- The main sidebar starts open on desktop and can be hidden using the header button, which retains the logo and wordmark while collapsed.
- Indonesian is the default language. Choosing English saves the choice in the `silsilah_locale` cookie for one year. Language and appearance preferences sit at the bottom of login and in the **Pengaturan** popover at the bottom of the sidebar; the identity picker stays focused on member selection.
- Light and dark themes use stronger text and metadata colors, visible control borders, solid selected navigation, and 3px keyboard focus outlines. `tests/e2e/theme-contrast.spec.ts` checks rendered text and placeholders at 4.5:1 and form borders/focus at 3:1 across the main desktop/mobile views, including system-dark appearance.
- Unsaved edits prompt before the X button, outside clicks, Escape, cancellation, or navigation. Required controls display an asterisk. Archiving a member or removing a relationship takes effect at once and offers **Urungkan** (undo). Discarding edits, deleting accounts or branches, and replacing the family tree ask first; refresh/tab-close warnings remain browser-controlled. API calls, image preparation, imports, and downloads show loading feedback; list and route loading use placeholders. Motion follows the reduced-motion preference.
- Snapshot reads are deduplicated within each server request, including authentication and data reads. Hosted snapshots are also reused across requests after checking the live database revision. Mutations always read fresh snapshots. This does not cache authentication across requests. The complete graph no longer reloads just because the target changes.

## Components, layout and relationship names

Shared buttons, inputs, labels, select controls, checkboxes, cards, badges, loading
skeletons, dialogs and confirmations use [shadcn/ui](https://ui.shadcn.com/docs/components).
The checked-in components live in `src/components/ui`, with registry configuration
in `components.json`. `src/app/globals.css` maps Tailwind v4 utilities to the colours in
`src/app/styles/tokens.css`; the other files in `src/app/styles` hold the layout
styles by area. Text uses Plus Jakarta Sans, bundled with the app.

Dates use the shadcn Calendar in a Popover with month/year selectors, alongside
DD/MM/YYYY text entry. Display dates use full month names in the selected language
(for example, `2 Januari 1941` or `2 January 1941`). Partial historical dates (MM/YYYY or YYYY) remain supported.
Photo cropping uses a shadcn Dialog and keyboard-accessible Sliders for zoom and
position, preserving the square preview and explicit apply/cancel actions.

Motion is brief (150–250 ms) and only used where it explains a change: cards slide to their new places when relatives are
opened or closed, the zoom and pan buttons glide, the profile panel and phone sidebar move from their edge, and buttons
give slightly when pressed. Loading indicators appear after 150 ms, so quick answers do not flash. All of it respects the
operating system's reduced-motion preference.

Common in-laws and step-relatives have named relationships rather than arrow-only labels. Names follow the target member’s gender; nieces and nephews appear as **Keponakan perempuan / Keponakan laki-laki** in Indonesian and **Niece / Nephew** in English. Unknown gender retains a neutral label. Former partners and guardian links do not imply current in-law relationships, and affinity paths do not invent a generation level.

Children are centred on the midpoint of their parents using the actual child cards, rather than the width of child-and-spouse groups. Couples remain adjacent, including when the spouse is older than the child. Relationship labels include step-siblings, co-parents-in-law, grandparent/grandchild in-laws, great-aunts/uncles, great-nieces/nephews and cousins once/twice removed, with Indonesian and English translations. Short established names are preferred where unambiguous (for example, Putra/Putri and Ipar).

Photo cropping is built on react-image-crop, inspired by [Sujjeee’s shadcn image cropper](https://github.com/sujjeee/shadcn-image-cropper), with square selection handles, keyboard position/zoom controls, localized labels, discard confirmation and 600×600 WebP output. The profile editor shares the member-details photo URL and uses a shadcn avatar fallback for failed image loads.

Member details show age, or age at death for deceased members. Partial dates produce age ranges; missing death dates do not produce a current age for deceased members. Graph cards include the death year when recorded. Detail photos are 144px, editor photos 96px, and graph portraits 38px. Graph cards are 172×172px, so two fit side by side on a phone, with 16px names. Graph spacing uses 24px between cards and at least 88px between generations, expanding for crowded connections, preserving couple adjacency and child centring.

Rows compact unused subtree reservations before and after ancestry alignment. Leaf units use the normal 24px gap; unrelated parent units allow up to half a card of breathing room, and sibling branches retain up to two card widths for asymmetric descendants. This preserves partners and node order without carrying large empty forest reservations into the displayed graph. Parental groups are balanced over both partners’ ancestry rather than following just one partner’s branch. Ancestors with incomplete records sit as close above their children as the recorded relationships allow, instead of remaining at the top of the tree across empty generations. Detours minimize total horizontal travel and reuse clear columns when their vertical spans do not overlap. Overlapping connections from different families use horizontal lanes spaced 20px apart; each row gap reserves separate arrival and departure lanes. Long connections also use separate departure lanes and detour trunks so unrelated families do not merge visually. Horizontal bends stay in the gap above the target row, including edges spanning multiple generations, so they do not cut through intermediate cards. Biological/adoptive/guardian semantics and highlighted relationship paths remain distinct.

Full-tree placement anchors ancestor units over the midpoint of their actual children. Competing spouse ancestry uses additional vertical rows when staying on one row would require a large sideways displacement. Immediate descendant widths are reserved during alignment; the final pass never independently compacts the children away from their ancestors.

## The fictional demo family

Run `npm run dev:demo` and open **http://localhost:3101**. This uses **hundreds of entirely fictional members** across nine branches, illustrated synthetic portraits, five generated generations plus the existing deep ancestry example, cross-branch marriages, remarriage, adoption, guardianship, partial dates, death years, and long names. Both partners have their own ancestry, including unequal recorded depths, to reproduce difficult graph layouts.

Use `admin` / `admin12345` or `keluarga` / `keluarga123`. The command forces Supabase credentials to empty values, uses a separate session cookie and stores edits in `.data/synthetic-demo-v2/`. Existing local data and hosted data are not read or overwritten. Restarting preserves demo edits. Production never seeds this fixture, even if the internal demo flag is accidentally set. Synthetic contact emails use the reserved `example.invalid` domain. No production data or external portrait service is used.

Every partnered member has parents and grandparents, except the explicitly recorded oldest boundary ancestors. This includes the original seed spouses, branch founders, and the remarried spouse. The updated fixture uses a new local directory so existing demo edits are preserved.

For the same isolated fixture in Docker:

```bash
docker compose -f compose.yaml -f compose.demo.yaml up -d --build
```

Open **http://localhost:3000** with the demo credentials above. The overlay uses its own named data volume and disables hosted database access. Return to the normal configuration with `docker compose up -d`; both data volumes are retained.

Run `npm run test:e2e:demo` to exercise the realistic fixture in a separate automated test store.

Copy [.env.example](../.env.example) to `.env` for Compose or `.env.local` for native development. Set `DEMO_MODE=false` and private credentials when using real family records. Production ignores demo authentication and requires configured credentials.

## Tests

Browser tests run on port 3100 using `.data/e2e`, independently of development data. They cover permissions, login identity, account roles/revocation, editing, import/restore, full-tree filtering, initial close-up/recentering, localization, themes, keyboard access, and mobile layouts.

## Audits and plans

See [UI_UX_AUDIT.md](../UI_UX_AUDIT.md) for the findings, fixes, coverage and local performance measurements. Run `npx playwright test --config playwright.audit.config.ts` for the desktop/mobile and light/dark screenshot walkthrough using only the isolated fictional demo. Run browser suites sequentially; they share port 3100. Performance regression tests are included in `npm test`.

- [GRAPH_SORTING.md](../GRAPH_SORTING.md): how the tree is sorted and placed
- [USER_TESTING_AUDIT.md](USER_TESTING_AUDIT.md): what was changed after user testing
- [PLAN.md](../PLAN.md): the original plan; parts of it are out of date
