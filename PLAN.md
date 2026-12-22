# Silsilah — Website Implementation Plan

Planning date: 5 October 2026. Status: production implementation plan with a working application. See [README.md](README.md) for implemented features, local/Docker setup, credentials, verification, and explicit POC boundaries. The application uses stored family/admin accounts, a protected environment-configured administrator, and a versioned family snapshot store; Supabase Auth, normalized production tables, and the remaining release gates below are follow-up work.

### Accepted implementation refinements

- The interactive graph is the main workspace; search, profiles, directory, relationship comparison, and admin tools open around it without replacing the graph.
- Default graph scope includes every active member, including disconnected branches. Start zoomed in on the target person, with a full-tree overview control. A maximum-generation filter and bounded branch views remain available. Recenter whenever the target person changes.
- After shared family login, ask each viewer to choose their member profile. Keep that choice in the signed session as their default graph target and relationship reference. Self-identification does not change read permissions.
- Indonesian remains the default; English is selectable. Keep interface labels, relationship terminology, dates, and accessibility labels localized without translating family-entered names or biographies.
- System, light, and dark appearance are selectable and remembered independently per browser. Respect reduced-motion preferences when recentering.
- Admin JSON import supports additive merge and full-tree replacement, a server-validated preview, revision conflict detection, atomic commit, photo validation, and audit logging. Preserve authentication configuration and current admin history when restoring an export. The import is bounded to 10 MB / 5,000 people / 15,000 links per type; evolve limits with the normalized production store.

## 1. Product goal and scope

Build a private website in Indonesian by default, with English as an additional language, exclusively for the owner’s own extended family. Relatives access it through a shared family login; administrators have separate individual accounts. Family members can explore an interactive family graph, read member profiles, and understand how two people are related. Authorized administrators maintain the data through guided forms. The website must remain usable for seniors and work comfortably with hundreds of people on ordinary phones.

Initial assumptions:

- Exactly one extended family, with multiple branches and possibly disconnected groups. Use a single-family data model; multi-family hosting, tenant isolation, and a family-registration flow are outside scope.
- Support a large extended family reaching great-great-great-grandparents and beyond. Do not impose a fixed generation limit. Use 1,000 people as a baseline and 5,000 people / approximately 15,000 relationship records across 10–15 generations as an initial growth-test target, not a claimed user count or a hard data limit.
- Most relatives read; the owner and optionally one or two trusted relatives administer the tree. Test around five simultaneous readers initially; hundreds of people in the tree does not imply hundreds of website users.
- Ordinary relatives share one viewer credential set, with independent browser sessions. Only administrators need individual accounts. People in the graph remain separate from authentication identities.
- All users of the shared family login and authorized administrators can see the ordinary family dataset. More granular branch or person visibility is deferred; sensitive information is excluded by default.
- The application is for personal, noncommercial use and should operate within free service allowances. Free hosting does not promise uninterrupted availability.
- This plan is written in English for implementation; all user-facing interface text, errors, accessibility labels, help, and authentication copy must be in Indonesian.

### Requirement-to-delivery map

| Requirement | Planned delivery | Release evidence |
| --- | --- | --- |
| View tree and every member | Interactive graph, member profile, searchable directory | Every active person is reachable through search and directory, including disconnected people |
| Admin editing | Guided member and relationship forms, archive/restore, audit trail | Viewer write attempts fail at API and database boundaries |
| Large multigenerational family | Bounded graph views, server-side search and kinship traversal, worker layout | Checks on 1,000- and 5,000-person datasets, including 10–15 generations |
| Graph is the main interface | `/silsilah` is the signed-in landing page | Pan, zoom, branch expansion, selection, and recentering work on touch and keyboard |
| Fast member lookup | Always-visible name/nickname search covering the entire tree; ranked, disambiguated results with profile/tree actions | Warm response p95 under 500 ms on 5,000 people; ordinary search visibly resolves within 1 second on the target network |
| Member profile fields | Name, nickname, DOB, residency, education, occupation, photo, expertise/interests; tentative video | Admin round-trip and reader display checks preserve optional and historical values |
| Relative generation level | Select any member as reference; show above/same/below generation with named relationship | Parent/child, collateral, reversed-reference, and multiple-path fixtures pass |
| Find and name relationships | Two-person selector, deterministic kinship engine, explained path | Directional Indonesian labels pass a reference fixture suite |
| Indonesian + English | Central bilingual message catalog and locale-aware formatting; Indonesian default | Principal flows work in both languages; member-entered content stays unchanged |
| Senior usability | Large controls, readable text, simple navigation, list alternative | Representative seniors complete core tasks without coaching |
| Private access | Shared viewer credentials, separate individual admin auth, server authorization, RLS, private media | Anonymous/revoked access fails; shared viewers cannot edit or manage accounts; credential rotation invalidates old access |
| Free deployment | Vercel Hobby + Supabase Free, no mandatory paid API | Fresh deployment and restore rehearsals documented |

### Release scope

The first release includes access management, graph browsing, directory and the requested profile fields, relationship search and relative generation levels, administrative editing, private portraits, audit history, and an operator backup/restore procedure. The relationship engine and secure access are core release requirements, not later enhancements.

Public registration, public profiles, public sharing, multi-family hosting, billing, and customer onboarding are outside this family-only product. Defer GEDCOM import, bulk CSV import, printable wall charts, live collaborative editing, messaging, facial recognition, and AI-generated relationship answers. Prefer deterministic, testable genealogy logic and avoid sending family information to third-party AI services.

## 2. Roles and access lifecycle

Use two application roles: **viewer** and **administrator**. The owner is the initial administrator and hosting-account operator, not a third application role. A trusted relative can be added as another administrator if needed.

| Capability | Anonymous / unapproved / revoked | Viewer | Administrator |
| --- | --- | --- | --- |
| See generic sign-in/help page | Yes | Yes | Yes |
| Read graph, directory, profiles, relationships | No | Yes | Yes |
| Modify people, links, portraits; archive/restore | No | No | Yes |
| Review editing history | No | No | Yes |
| Rotate shared credentials, revoke viewer sessions, and manage individual admins | No | No | Yes |
| Export family data | No | No | Yes |

Never allow the last active administrator to remove or demote themselves. Hosting credentials and disaster recovery remain with the owner unless deliberately entrusted to a relative. An application administrator never receives database-superuser credentials.

### Sign-in decision (confirmed requirement)

> **Superseded in December 2026.** Each relative now has an individual account linked to their profile. People who share one phone may use a household account for up to five members. See the README for the current sign-in and recovery flow; the text below records the original plan.

**Regular family members use one shared viewer login. Administrators use separate individual authentication.** The viewer page presents `Nama pengguna keluarga` and `Kata sandi`, with a show-password control and an optional `Ingat saya di perangkat pribadi` choice. There is no per-relative registration, email verification, Google requirement, or viewer approval list. The owner shares the credentials through the family’s existing communication channel.

Use a dedicated Supabase Auth identity for shared read-only access. The server maps the family-facing username to that identity’s operator-controlled email address; family members do not need that email. Supabase manages password verification. Do not embed the shared password in source code, a public environment variable, or client JavaScript.

Administrators use `/masuk/admin`, initially with Google sign-in through Supabase Auth and an administrator-only allowlist of verified identities. Individual email/password admin login can be supported if needed. Never promote the shared viewer identity into an administrator; an admin must authenticate with their individual identity even when already viewing through the family login. Public admin registration is disabled. Unknown admin identities receive `Akses belum diberikan` without family details.

Session and access rules:

1. Bootstrap the first individual administrator and dedicated shared viewer identity through a documented operator procedure. Keep roles in protected records, never client-editable metadata.
2. Allow simultaneous viewer sessions on different devices. `Keluar` ends the current browser session only; it must not sign out the rest of the family. An admin-only `Keluar dari semua perangkat keluarga` action handles global viewer revocation.
3. Check active membership and session validity on every protected request and database/storage operation. Use a narrowly scoped database helper to validate the token’s session ID against provider session state; avoid granting clients access to auth tables. Revoked sessions must not regain access with an unexpired JWT. Supabase documents session IDs and the distinction between session revocation and JWT lifetime. [Supabase sessions](https://supabase.com/docs/guides/auth/sessions)
4. Route viewer authentication, token refresh, data access, and media access through the application server. Keep provider tokens in secure HttpOnly cookies with no browser Supabase auth client; browser JavaScript calls same-origin application handlers. Implement and test server-controlled refresh/cookie handling explicitly. Viewer routes expose no password/email change, provider-account deletion, identity linking, global sign-out, or account-recovery operation; these are administrator-controlled.
5. Provide an admin action to rotate shared credentials and invalidate all existing viewer sessions. Fail closed during rotation: disable viewer membership, update credentials and revoke provider sessions, then re-enable access only after success. Record the event without logging the password. If a step fails, leave viewer access disabled with an admin retry action. Verify old tokens and the old password both fail afterward.
6. A viewer who forgets the password sees `Minta kata sandi kepada pengelola keluarga`. There is no viewer self-service reset, which would change the login for everyone. Optional admin password recovery needs a configured delivery or operator recovery process; do not assume default email delivery is production-ready. [Supabase SMTP documentation](https://supabase.com/docs/guides/auth/auth-smtp)
7. Recommend MFA for individual administrators and document recovery. Do not require MFA for the shared family login.
8. Use secure cookie attributes and server-enforced session-expiry rules. Choosing not to remember a device uses a browser-session cookie; persistent access is an explicit choice. Do not rely on paid provider session-lifetime controls for the free deployment. Apply CSRF/origin checks to login, logout, and other state-changing handlers.
9. Keep generation reference, viewport, and any selected “my person” in per-browser/session UI state. Never associate one person or shared preference with the viewer identity: relatives using the same credentials must be able to choose different references concurrently. Admin accounts can retain their optional linked person.
10. On logout or authorization failure, clear protected UI and in-memory data. All shared-login viewers have the same read access. Individual viewer attribution and individual-relative revocation are not available; removing access to someone who knows the password requires rotating it and redistributing it to the remaining relatives. Administrative edits remain attributable to individual admins.

## 3. Information architecture and user experience

### Routes

| Route | Purpose |
| --- | --- |
| `/masuk` | Shared family username/password sign-in and help |
| `/masuk/admin` | Separate individual administrator sign-in |
| `/silsilah` | Main interactive graph |
| `/anggota` | Searchable, accessible family directory |
| `/anggota/[id]` | Member profile with direct relatives |
| `/hubungan` | Select two people and explain their relationship |
| `/kelola` | Administrative tasks and recent changes |
| `/kelola/akses` | Shared credential rotation, global viewer sign-out, and individual admin access |
| `/kelola/riwayat` | Administrative audit history |
| `/bantuan` | Short Indonesian instructions; private family-specific help requires login |

Opaque IDs may appear in protected URLs; names and personal details must not appear in public metadata or social previews. Deep links must authenticate before returning data. Redirect targets are restricted to safe local paths.

### Main graph experience

- Desktop: a simple top bar with `Silsilah Keluarga`, `Cari anggota keluarga`, `Cari Hubungan`, and `Bantuan`; graph in the main area; selected profile in a side panel.
- Mobile: search and primary actions remain visible; the profile opens as an accessible full-screen panel with a clear return action. Preserve graph position when returning.
- Start centered on the reference chosen in this browser session, otherwise an individually signed-in admin’s linked person or the administrator-selected starting person. Display parents, partners, siblings, and children within a bounded neighborhood, initially around 30–80 cards.
- Provide `Tampilkan leluhur`, `Tampilkan keturunan`, `Tampilkan keluarga dekat`, branch collapse/expand controls with hidden counts, and `Kembali ke awal`.
- Provide explicit zoom buttons, directional pan controls, and `Sesuaikan tampilan`. Pinch and drag are additional controls, not requirements.
- Search selection centers the person and expands enough context to avoid an isolated card. Show a location announcement for assistive technology.
- Offer `Ringkasan keluarga` as a branch summary with counts and entry points. Expand an individual branch on demand; do not require thousands of cards to be rendered at once. An optional full-card overview is available only for datasets that pass measured rendering limits.
- Keep the selected generation reference visible as `Acuan: [nama]`, with `Ganti acuan`. Opening another profile or focusing its branch does not silently change the reference.
- Cards show name, optional portrait, optional birth/death years, and a concise generation label relative to the selected reference when known. Do not encode gender, living status, or relationship type using color alone.
- Different line patterns and a text legend distinguish parenthood, partnership, and adoption. Former partnerships are explicitly labeled.
- Selecting a card opens a profile; it does not edit data. Dragging a card must never create or change kinship. Admins edit through forms.
- Keep stable positions after selection and local expansion where possible. Confirm disruptive recentering instead of unexpectedly zooming far away.

### Deep ancestry and large branches

- Provide `Leluhur`, `Keturunan`, and `Keluarga dekat` modes, with a simple `Tampilkan generasi sebelumnya` or `Tampilkan generasi berikutnya` action. Initial display depth is a readability setting, not a limit on stored ancestry.
- Let a user focus any ancestor and explore that ancestor’s descendants, including branches far outside the initial view. Preserve a `Kembali ke [nama]` action and navigation history so seniors can return without retracing many links.
- Show a textual lineage from the reference person to the selected ancestor alongside the graph. Support jumping to each intermediate person and opening long paths in manageable sections.
- Count generations relative to the selected person: parent = 1 step upward, grandparent = 2, great-grandparent = 3, great-great-grandparent = 4, and great-great-great-grandparent = 5. Do not assign one permanent generation number to each person; shared ancestors may be reachable at different depths.
- Use familiar Indonesian terms where reviewed, such as `kakek/nenek` and `buyut`. For distant ancestors, show an unambiguous explanation such as `leluhur 5 generasi di atas Siti`, with the parent-to-parent path. Regional terms can be added later without changing stored relationships.
- Different branches may be much deeper than others. Missing parents end only the currently known branch; show `Orang tua belum dicatat`, not a claim that no earlier ancestors exist.
- When an ancestor appears through multiple family lines, preserve one person record and explain the multiple paths. Do not duplicate the person to make a visually perfect tree.
- Avoid calculating branch size by counting traversal paths: shared ancestors and descendants must be counted by unique person ID. Label counts as known/recorded members, not the total historical family.

### Directory and member profiles

Search names and aliases without requiring a surname or Western first/last-name structure. Normalize case and whitespace, support partial matches, and sort with Indonesian locale rules. Do not make guessed fuzzy matches the only result. For duplicate names, show minimal disambiguation such as known parent or birth year.

#### Fast member lookup (required)

- Keep `Cari nama atau nama panggilan…` visible at the top of the main graph and directory on both phone and desktop. Browsing thousands of cards must never be necessary to locate a known person.
- Search the entire active family dataset, including unexpanded branches and disconnected people. Include full name, nickname, and aliases; do not limit matches to the current graph view or generation reference.
- Begin matching after a short typing pause (approximately 200 ms); Enter or the search button submits immediately. Allow short Indonesian names, including a single-character exact name; bound broad results with pagination instead of requiring a long query.
- Rank exact full-name/nickname matches first, then name-token prefixes, then substring matches. Normalize case and repeated whitespace while retaining original spelling in results. Support multiword queries without requiring a surname or exact word order.
- Show the first 10–20 matches in a simple accessible list with photo/initials, full name, nickname, and a small amount of distinguishing context such as recorded birth year, city of residence, or parent name. Identical names remain separate records; do not guess which person the user means.
- Selecting a result opens its profile; provide an explicit `Lihat di silsilah` action that loads the required neighborhood and centers the person. Keep the current generation reference unless the user chooses `Jadikan acuan`.
- Reuse this same whole-tree search in the two-person relationship selector, generation-reference picker, and admin relationship forms. Clearly indicate which selection is being changed.
- Support keyboard selection, screen-reader result announcements, large touch targets, a clear-search button, `Mencari…`, `Tidak ditemukan`, and a retry state. A network failure must not look like zero matches.
- Cancel or discard outdated responses when the query changes so a slow earlier request cannot replace newer results. Clear cached results on logout and invalidate them after relevant profile edits.
- Use a normalized indexed search projection for name/nickname/aliases. Verify prefix and substring query plans against realistic 5,000-person data and choose an appropriate database text-search index during implementation. Avoid downloading all profiles, issuing one profile query per result, or filtering only a paginated client subset.
- Bound query length, result count, and request frequency. Return only the result fields needed for selection. Run authenticated searches using private no-store responses; do not expose search queries or result names in public analytics/logs.
- Initial target: warm server response p95 under 500 ms and visible useful results within 1 second of the last keystroke under the documented phone/network test profile, including typing debounce. Measure cold starts separately. Test rapid typing, repeated names, nickname-only queries, multiword names, no match, and ancestors never previously loaded.

Each member profile supports the following requested fields. Only name is required to create a record; incomplete records must remain possible for distant ancestors.

| Field | Indonesian label | Planned representation and behavior |
| --- | --- | --- |
| Name | `Nama lengkap` | Required display name; preserve Indonesian naming conventions without requiring a surname |
| Nickname | `Nama panggilan` | Optional nickname shown alongside the full name and included in name search; additional historical aliases remain supported |
| DOB | `Tanggal lahir` | Optional exact date, year/month, year only, or approximate range; preserve precision and show unknown explicitly |
| Current residency | `Domisili saat ini` | Optional locality/city, province/region, and country; city/region-level entry is the initial default, without requiring a street address or GPS location |
| Education background | `Riwayat pendidikan` | Optional ordered entries with institution, level/qualification, field of study, and optional years/status; allow a short note when historical details are incomplete |
| Occupation | `Pekerjaan` | Optional free text supporting employment, self-employment, student, homemaker, retired, or historical occupation; optional organization and explanatory note |
| Photo | `Foto` | Optional primary portrait with accessible description and private delivery; initials/placeholder when absent |
| Video (tentative) | `Video` | Optional later enhancement, subject to a storage/bandwidth decision; photo support ships first |
| Expertise/interests | `Keahlian dan minat` | Separate optional lists of expertise and interests, with editable free-text tags and an optional note; no mandatory taxonomy |

Below these fields, show parents, partners, children, derived siblings, optional biography, and recorded death information where applicable. Relative names link to profiles and graph focus. Include `Lihat di silsilah`, `Jadikan acuan`, and `Cari hubungan dengan…` actions. Keep detailed education, residency, and occupation out of graph cards to preserve readability.

Unknown information is `Belum diketahui`, never a guessed date, gender, parent, or relationship. Allow every requested field except name to remain empty, and preserve all entered values through edits, exports, and restoration. For a deceased person, mark current residency as not applicable; an optional last-known residence must be explicitly labeled `Domisili terakhir`. Do not relabel historical residence as current. Occupation and education may describe historical facts. Identity numbers and unrelated contact details are outside the requested fields.

Use the same family-only access rules for these fields and media. Everyone with the shared family login and authorized admins can read them under the current visibility model; the editing form should make that audience clear. Updates remain administrator-managed, consistent with the existing roles.


### Senior-friendly design standards

- Default body text approximately 18–20 CSS pixels, generous spacing, plain Indonesian, and visible text labels beside important icons.
- Aim for 48 × 48 CSS pixel primary touch targets, clear spacing between destructive and ordinary actions, and persistent visible focus.
- Support browser zoom to 200%, text enlargement, narrow screens, high contrast, and reduced motion. The graph may pan horizontally, but controls and text panels must reflow.
- Target WCAG 2.2 AA. Test keyboard navigation and screen readers manually in addition to automated checks.
- Use a clear heading structure and predictable tab order. Escape closes dialogs; focus returns to the trigger. Announce errors and result counts.
- Provide a complete list/profile route for browsing and a textual relationship result so canvas-like navigation is never the only path.
- Do not use hover-only controls, double-click requirements, timed reading steps, automatic carousels, or icon-only warnings.
- Use inline form errors such as `Nama lengkap perlu diisi`; preserve entered data when validation fails. Show `Menyimpan…`, `Perubahan tersimpan`, and an actionable retry state.
- Before destructive actions, state the person's name and consequences in Indonesian. Keep `Batal` readily available.
- Format dates using `id-ID`; store date-only values without timezone shifts. Do not assume all Indonesian users share one timezone for audit timestamps.
- Run usability sessions with at least three representative seniors: sign in, find a person, open a profile, return to the graph, and compare two people. Target at least 80% task completion without intervention, then fix recurring confusion.

## 4. Technical architecture

### Proposed stack

| Layer | Choice | Rationale |
| --- | --- | --- |
| Application | Next.js with TypeScript | One deployable application for pages, authenticated handlers, and admin flows |
| UI | React, CSS/Tailwind, accessible component primitives | Consistent large controls with explicit keyboard behavior |
| Graph | React Flow (`@xyflow/react`) | Custom member cards and interactive viewport |
| Layout | ELK.js in a Web Worker | Layered graph layout without blocking interaction |
| Validation | Shared Zod schemas plus database constraints | Useful form feedback and authoritative integrity checks |
| Database | Supabase PostgreSQL | Relational integrity, transactions, recursive graph queries, row-level security |
| Authentication/media | Supabase Auth and private Storage | Managed identity and access-controlled portraits |
| Hosting | Vercel Hobby | Free personal deployment with HTTPS and server handlers |
| Tests | Vitest, React Testing Library, Playwright, axe, database policy tests | Algorithm, interaction, accessibility, and authorization coverage |

Select maintained stable versions at implementation time, pin dependencies and commit the lockfile. No paid graph plugin, graph database, Redis, always-running worker, or AI service is required.

React Flow does not itself solve genealogical layout. Validate the layout adapter early: ELK supports general graph layouts, but partner alignment and complex families still require application logic. [React Flow layout guidance](https://reactflow.dev/learn/layouting/layouting)

### Request and data flow

```text
Browser: Indonesian UI + graph rendering + layout worker
    |
    | HTTPS, authenticated session
    v
Next.js: session verification, authorization, validation, bounded requests
    |
    | user-scoped database access / narrowly scoped mutation functions
    v
Supabase: Auth + PostgreSQL/RLS + private Storage
```

- Serve family pages and responses dynamically with private, no-store behavior. Never statically generate family data or cache it in a shared CDN entry.
- Use Supabase for identity/password verification, with application-server-owned cookie and refresh handling. The client-side graph uses same-origin protected handlers and does not receive provider tokens. Validate this server-mediated architecture early, including admin OAuth callbacks and concurrent refreshes.
- Use the signed-in user's database identity for ordinary reads and writes so RLS applies. Keep service-role credentials server-only and limit their use to explicitly authorized identity administration or operator recovery.
- Return a minimal graph projection: IDs, display names, thumbnail references, limited date labels, and typed edges. Fetch biography and profile detail on demand.
- Fetch bounded graph neighborhoods around the selected person, initially 30–80 cards and capped around 150 per response. Return continuation tokens, expansion boundaries, and the tree revision; never silently truncate relatives. Provide cursor-paginated server search and directory endpoints covering the entire tree, independently of loaded graph nodes.
- Run relationship search in an authenticated server endpoint against the complete active topology in a consistent database snapshot, independently of what the browser has loaded. For the 5,000-person target, a bounded server-side topology read is the initial approach; profile it before considering database-side traversal for larger trees. Keep only fetched graph neighborhoods and results in browser memory, not localStorage or a persistent offline cache.
- Use conditional revalidation based on family revision within the authenticated application. Refresh on tab focus or after a mutation; realtime subscriptions are unnecessary for release one.

Suggested modules:

```text
src/app/                 routes, protected layouts, handlers
src/components/          accessible common controls
src/features/tree/       graph projection, layout worker, viewport
src/features/people/     directory, profiles, member forms
src/features/kinship/    pure traversal and Indonesian relationship formatter
src/features/access/     membership and role workflows
src/lib/server/          authentication and authorized data access
src/messages/id.ts       application-owned Indonesian strings
supabase/migrations/     schema, constraints, RLS, mutation functions
tests/fixtures/          synthetic family graphs and expected relationships
tests/e2e/               reader, administrator, access, accessibility flows
```

## 5. Data model and integrity

Treat a family as a graph, not a binary tree. People can have multiple partnerships, biological and adoptive parents, half-siblings, and shared ancestors through multiple routes.

| Entity | Main fields and rules |
| --- | --- |
| `tree_settings` | Single settings row: display name, starting person, monotonic revision |
| `memberships` | Unique auth user ID, viewer/admin role, active/revoked status, account kind (`shared_viewer` or `individual_admin`); optional linked person for admins only; prevent shared identity promotion |
| `allowed_accounts` | Individual admin allowlist only: unique normalized verified identity, active/revoked status, optional associated auth user; admin-only access |
| `viewer_access` | Singleton configuration linking family username to shared auth user ID, enabled status, rotation metadata; no plaintext password; admin-only |
| `people` | UUID, full name, nickname, aliases, optional gender, birth/death components, precision, optional approximate ranges and source notes, living/deceased/unknown status, residency locality/region/country and current/last-known marker, occupation/organization/note, expertise and interest lists/notes, biography, version, archive metadata |
| `education_entries` | Person ID, institution, level/qualification, field of study, optional start/end years and status, note, display order |
| `parent_child` | Parent ID, child ID, type (`biological`, `adoptive`, `guardian`, `unspecified`), optional notes, source and evidence status; unique typed directed edge |
| `partnerships` | Canonical ordered pair of person IDs, type (`married`, `partner`, `unspecified`), current/former/unknown status |
| `partnership_events` | Partnership ID, optional start/end date with precision and event type; supports repeated unions without duplicating people |
| `media` | Person ID, media kind (photo; video reserved), primary-portrait flag, private object key, MIME type, dimensions, size, accessible description, optional duration/caption reference, uploader, creation time |
| `audit_events` | Actor, action, entity IDs, restricted before/after data, timestamp, request ID |

For older generations, allow a name with no exact dates, approximate year/range information, aliases, and a source note such as a relative’s recollection or a family document. Add optional source and evidence status (`documented`, `reported`, `uncertain`) to parent links and historical assertions; these describe the evidence, not the person. Preserve conflicting accounts in notes for administrator review rather than silently treating both as confirmed parentage. Distinguish “not recorded” from “not applicable.” Relationship results must disclose uncertain links along their witness paths.

Do not require gender, marriage, or two known parents to represent a child. Parenthood is independent of partnership; being a partner does not automatically mean being a parent. Guardian links do not imply biological ancestry. Do not auto-create unknown spouses or parents. Sibling, cousin, grandparent, and in-law labels are derived rather than separately stored.

Integrity rules:

- Require a nonempty display name; bound all text fields, tag counts, and education entries. Normalize tags for comparison without discarding user spelling. Render profile text as escaped plain text. Validate known education year ordering and real calendar dates; reject future DOB values, while keeping legitimate incomplete historical dates. Include education rows in transactional edits, archive behavior, RLS, audit, exports, and backups.
- Use foreign keys for all person and relationship references. The database contains one family tree; every read still requires a valid shared-viewer or individual-admin session.
- Reject self-parenting, self-partnerships, duplicate typed links, and parentage cycles. Check lineage cycles across biological, adoptive, and unspecified parenthood; validate guardian loops separately without using them as ancestry.
- Enforce cycle checks inside the write transaction. Serialize relationship mutations per family with a transaction-scoped lock, then check again, preventing concurrent individually valid edits from forming a cycle.
- Do not impose a rigid two-parent constraint. Flag unusual biological parent counts and implausible ages for review; uncertain historical data should not be silently rewritten.
- Reject a known death before a known birth when the recorded precision makes this certain. Preserve partial dates without inventing 1 January.
- Use `version` for optimistic concurrency. A stale form returns a conflict with a review/reload action; never silently overwrites another admin's edit.
- Index parent and child lookups, partnership endpoints, active memberships, and normalized names. Optimize only after measuring realistic datasets.
- Archive people by default. Exclude archived people and incident edges from ordinary graph/search results, preserve them for restoration, and warn which branches will be disconnected. Revalidate links on restore.
- Reserve permanent deletion for an administrator process with explicit consequences, media cleanup, and documented backup retention implications.

## 6. Genealogical graph layout

1. Build a rendering projection from canonical people and typed relationships. Never persist layout helpers as actual people.
2. Add invisible union/junction nodes only for appropriate shared parent or partnership groups. Show a single known parent directly; never invent a second parent.
3. Use lineage edges to suggest top-to-bottom generations. Route partnership and guardian links separately so they cannot create ancestry cycles.
4. Treat partner alignment as a preference, not an invariant: different-generation partners and repeated ancestry can make a tidy row impossible.
5. Keep one canonical identity per person. If a particularly tangled view requires a visual reference copy, label it as a reference, use the same profile ID, and never count it as a new person.
6. Lay out disconnected components separately and expose them through directory/search and a branch selector.
7. Apply incremental layout where feasible; run expensive layout in a worker, cancel stale jobs, and keep the last usable view while computing.
8. Highlight selected relationship paths and temporarily reveal required nodes, even when their branches were collapsed.

Prototype acceptance fixtures: single parent, three partnerships, half-siblings, adoption, disconnected branch, cousin marriage/shared ancestors, and an ancestor reachable through more than one line. Also include a 15-generation chain, a 50-generation stress chain, a large descendant branch, and uneven branch depths. If a fixture is unreadable, improve focused views before attempting a giant all-family canvas.

## 7. Relationship search and Indonesian naming

### Contract and presentation

The question is always directional: **“Apa hubungan B dengan A?”** Person A is the reference; the result names person B. Example: when A is Siti and B is Siti's mother's brother, show `Budi adalah paman Siti.` Swapping A and B must recompute the label.

Return structured data: person IDs, relative-generation result, relationship category, Indonesian label, ordered person/edge path, lineage types, shared ancestors where applicable, alternative supported relationships, family revision, and any uncertainty or bounded-search notice. Show the sentence, a readable sequence such as `Siti → ibu → saudara laki-laki ibu → Budi`, and the highlighted graph path.

### Relative generation level (confirmed requirement)

The user means **generation level**, not the number of relationship links. Let any active member become the reference through `Jadikan acuan` or a searchable `Ganti acuan` control. Default to this browser session’s selected person where available, otherwise an individually signed-in admin’s linked person or the configured starting person. Never infer the identity of a relative from the shared viewer account. Keep the reference while browsing/searching; changing it is an explicit action and never edits family data.

Use reference level **0**, positive values for generations above the reference, and negative values below. Prefer plain Indonesian phrases over bare signed numbers in the UI:

| Person B relative to reference A | Internal level | Display |
| --- | --- | --- |
| A themselves | 0 | `Orang acuan` |
| Parent | +1 | `1 generasi di atas [A]` |
| Grandparent | +2 | `2 generasi di atas [A]` |
| Great-great-great-grandparent | +5 | `5 generasi di atas [A]` |
| Sibling | 0 | `Segenerasi dengan [A]` |
| First cousin, with equal ancestor distances | 0 | `Segenerasi dengan [A]` |
| Parent’s sibling | +1 | `1 generasi di atas [A]` |
| Child | -1 | `1 generasi di bawah [A]` |
| Grandchild | -2 | `2 generasi di bawah [A]` |
| Sibling’s child | -1 | `1 generasi di bawah [A]` |

Show the relationship name alongside the generation label: `Budi adalah paman Siti — 1 generasi di atas Siti`. Generation is genealogical position, independent of age, DOB, social standing, and card coordinates. An uncle can be younger than a nephew; cousins of very different ages can be in the same generation.

Calculation and ambiguity rules:

1. For a supported lineage path from A to B, count child-to-parent movement as +1 and parent-to-child movement as -1. For a shared ancestor with distances `dA` and `dB`, the relative level is `dA - dB`. A five-step ancestor path produces +5; reversing that same path produces -5.
2. Keep biological, adoptive, and unspecified parenthood explanations distinguishable, with uncertainty labels where needed. Guardianship alone does not establish a generation level.
3. A partnership is not proof that two people occupy the same genealogical generation. For affinity-only connections, show `Melalui pasangan` and leave lineage level undetermined; the named relationship and path remain visible. If a supported ancestry relationship also exists, derive the level from that lineage. Do not enforce zero-level partner edges across the whole graph.
4. Repeated ancestry can give the same person different valid levels relative to A. Return supported alternatives with their witness paths and label `Lebih dari satu tingkat generasi`, rather than selecting one permanent rank. If exploration is bounded, say the displayed levels are those found so far, not an exhaustive set.
5. Disconnected people or insufficient lineage data produce `Tingkat generasi belum dapat ditentukan`, never a default zero. Unknown and ambiguous states must be visually distinct from `Segenerasi`.
6. Derive levels from the same complete-topology kinship engine as relationship naming. Do not persist a global generation field on a person or derive it from the currently expanded graph. Changing reference recomputes the result; topology edits invalidate it using the tree revision.
7. Return a generation result with reference/target IDs, status (`reference`, `determined`, `multiple`, `unknown`), path-specific signed offsets, basis, witness paths, and completeness/uncertainty metadata. Batch level requests for the bounded set of displayed cards; avoid a separate network request per card. Reuse ancestor indexes within a request and bound witness exploration. Benchmark generation annotations against the 5,000-person fixture without requiring all-pairs preprocessing.
8. Show the level in the member panel and relationship result as well as graph cards. An optional grouping by relative generation may aid browsing, but graph row placement must not misrepresent ambiguous people as having one unquestionable level.

Acceptance checks: selecting a new reference updates all visible labels consistently; simply opening a profile does not change it; parent/child offsets reverse sign; same-generation cousins remain level 0 despite multiple links between them; age never affects the result; adoption and uncertainty are labeled; spouse/guardian-only links do not invent a lineage level; repeated ancestors expose multiple supported offsets; and unloaded branches do not alter the computed answer.

### Algorithm

1. Validate two active visible people in the family tree. Handle identical selection as `Orang yang sama`.
2. Build adjacency indexes for biological/unspecified parenthood, adoptive parenthood, guardianship, and partnerships; do not conflate their semantics.
3. Check direct parent/child and partner relationships. Evaluate directed ancestor distances using breadth-first traversal with visited sets; retain deterministic witness paths.
4. For collateral blood relationships, intersect ancestor maps, remove redundant older common ancestors when a nearer shared ancestor explains the same branch, and classify by distances `dA` and `dB` from the two people to a shared ancestor.
5. If one person is the ancestor, derive parent/grandparent/great-grandparent labels by distance, then use explicit generation-distance wording for deeper ancestors and descendants. Preserve alternative witness distances when repeated ancestry supports different relationships. If both distances are 1, inspect known parent sets for sibling labels. With one distance 1 and the other 2, derive aunt/uncle or niece/nephew according to direction. Larger unequal distances use explicit generation wording where everyday terms are ambiguous.
6. If both distances are at least 2, cousin degree is `min(dA, dB) - 1`; generation difference is `abs(dA - dB)`. Use `sepupu pertama`, `sepupu kedua`, and `berbeda satu generasi` with an explanatory sentence instead of forcing an unfamiliar single term.
7. Evaluate adoptive routes separately and explicitly label them `melalui hubungan adopsi`. Use ordinary guardian descriptions without claiming descent. Unspecified parenthood produces `jenis hubungan orang tua belum dicatat` where it affects the conclusion.
8. Evaluate recognized partnership compositions for `mertua`, `menantu`, `ipar`, and step-relations only when recorded link types/status support the term. A parent's partner is described as `pasangan orang tua` unless the appropriate step-family interpretation is supported. Former unions remain explicit, e.g. `mantan pasangan`.
9. Separately compute a shortest connection with BFS over eligible typed edges. A shortest social connection is not necessarily the most useful kinship classification. Prefer an explained blood/adoptive classification, and include a shorter partnership route when relevant.
10. For a complicated affinity route without a reliable conventional term, return the exact typed chain, e.g. `anak dari sepupu pasangan`, rather than guessing or claiming a blood relationship.
11. For disconnected people, show `Belum ditemukan hubungan berdasarkan data keluarga yang tersedia`.

Use gendered terms only when known: `ayah/ibu`, `kakek/nenek`, `paman/bibi`. Otherwise use neutral phrases such as `orang tua`, `orang tua dari orang tua`, or `saudara orang tua`. Use `kakak/adik` only when date precision proves relative age; otherwise use `saudara`.

Only claim `saudara kandung` or a specific half-sibling relationship when the recorded biological parent information supports that conclusion. A shared recorded parent plus missing other parents yields `saudara melalui orang tua yang sama; data orang tua lainnya belum lengkap`. Do not infer spouses' gender or family structure from their roles.

Retain multiple explanations when the data supports multiple kinds of relationship. Collapse a shared ancestral couple into one cousin explanation where appropriate. Rank deterministically by direct relationship, supported lineage closeness, then affinity; describe alternatives without pretending one path is unique.

### Complexity and correctness limits

Ancestor traversal and shortest connection search should be `O(V + E)` over the complete active graph available to the server, not the browser’s visible neighborhood. If caching is introduced, key it by tree revision, check authorization before use, and bound its memory; avoid retaining all-pairs ancestor maps. Do not enumerate every simple path: pedigree collapse can cause combinatorial growth. Keep bounded witness paths and up to three distinct explanations; if additional exploration is capped, disclose that additional paths may exist. Never interpret a time/depth cap as proof of no relationship.

Test both directions for: self, parents, children, grandparents, great-grandparents, siblings with complete/incomplete parent data, half-siblings, uncle/aunt, niece/nephew, first/second cousins, cousins across generations, partners, former partners, in-laws, step/adoptive relationships, guardians, unknown gender, uncertain age, disconnected people, repeated ancestors, and multiple valid routes. Have Indonesian-speaking family representatives review the wording before release.

## 8. Administrative workflows

### Add or edit a person

1. Search existing names first; show potential duplicates without preventing legitimate identical names.
2. Open a form with `Identitas` (name, nickname, DOB), `Domisili dan pekerjaan`, `Pendidikan`, `Keahlian dan minat`, and `Foto` sections. Require only name; collapse optional sections when helpful. Support adding/reordering/removing education entries and expertise/interest tags with labeled controls. Preserve all sections after validation failures.
3. Add relationships by selecting existing people or explicitly creating a new person. Label direction in a complete sentence, e.g. `Siti adalah orang tua dari Budi`.
4. Preview the proposed connections and any integrity warnings.
5. Save the person/relationship change, audit event, and family revision atomically. Show success only after commit.
6. Refresh the affected profile/graph while preserving viewport context.

Separate person details from relationship editing. Explain that removing a link does not delete either person. Provide archive/restore, clear impact previews, and unsaved-change warnings. General historical undo is deferred; restoration and ordinary corrective edits are audited new operations.

For failures: prevent repeated clicks while saving; use an idempotency key for multi-record creation; preserve form values; distinguish validation, lost access, concurrent edit, and service outage errors. A retry must not create duplicate people.

Portrait uploads accept bounded JPEG/PNG/WebP files, validate actual content, strip metadata and resize server-side, and reject SVG or executable formats. Use generated object keys, a small original/thumbnail size budget, and private access. Storage and SQL are not one transaction: stage uploads, finalize the metadata reference after validation, and clean orphaned objects through a documented maintenance task.

### Tentative video support

Keep video out of the required first-release scope because the request is tentative. Reserve the media model so it can be added without changing person identities or relationship data. Before enabling uploads, decide an explicit per-file size/duration limit and total storage budget, validate actual format/content, support authenticated playback and seeking, and include files in backup/cleanup procedures. Use click-to-play with standard controls, a poster image, and captions or a transcript; never autoplay sound or load video on graph cards. Avoid public or unlisted video links as the default privacy mechanism. Do not add a mandatory paid transcoding service; choose a compatible bounded upload format if the feature is enabled. For budgeting, 100 clips at 10 MB each would occupy approximately 1 GB before any portraits or backups.

## 9. Privacy and security implementation

- Apply deny-by-default RLS to settings, people, education, membership, viewer-access configuration, admin allowlist, relationship, media metadata, and audit tables. Anonymous access has no family-data policies. Membership helpers must avoid recursive policies and privilege escalation.
- Restrict database mutation entrypoints to authorized functions where needed to guarantee atomic audit/version changes and graph validation. If a function uses elevated privileges, pin its search path, limit grants, validate `auth.uid()` and role internally, and test hostile direct calls.
- Apply corresponding private Storage policies; unguessable object names alone are insufficient. Ordinary users must not create signed URLs through a bypassing service endpoint.
- Prefer authenticated media delivery. If short-lived signed URLs are used, keep a maximum lifetime such as 60 seconds and document that already-issued URLs remain usable until expiry. Avoid public image optimization caches for private portraits.
- Authorize all server handlers, actions, exports, and media requests. A protected layout or hidden button alone is not access control. Supabase documents RLS as the data-layer control. [Supabase RLS documentation](https://supabase.com/docs/guides/database/postgres/row-level-security)
- Protect cookie-authenticated mutations against CSRF using the framework's supported protections and explicit origin checks where necessary. Restrict OAuth redirect URLs and sanitize post-login redirects.
- Apply bounded payloads, upload limits, and rate limits to sign-in, access management, privileged actions, and expensive requests. Do not rely on process-local counters across serverless instances; use provider controls or atomic database-backed counters with expiry.
- Use HTTPS, secure cookie attributes appropriate to the auth flow, CSP, clickjacking protection, and a restrictive referrer policy. Never put secrets in `NEXT_PUBLIC_*` variables.
- Add `noindex` and restrictive robots rules as secondary measures. Authentication is what protects data.
- Keep logs free of biographies, portraits, names in query strings, passwords, session tokens, and full request bodies. Log action, status, timing, opaque request IDs, and minimal diagnostic context.
- Do not add advertising, session replay, or third-party tracking to private pages. Keep application audit data accessible only to authorized administrators and define retention.
- Use synthetic seed data in development/CI/previews. Never connect arbitrary preview deployments to production family data.
- Document who can request a correction/removal and how operators handle it. Exports and backups inherit the dataset's privacy requirements; encrypt and restrict them.

## 10. Performance targets and measurement

These are initial acceptance targets to validate, not promises based solely on library choice.

| Scenario | Target and method |
| --- | --- |
| Initial usable focused graph | Within 3 seconds on a representative mid-range Android phone under a documented 4G-like profile, warm service |
| Whole-tree name search | p95 warm server response under 500 ms at 5,000 people; useful visible results within 1 second of the last keystroke on the documented test network, including debounce |
| Relationship calculation | p95 computation under 250 ms at 1,000 people / 3,000 links and under 1 second at 5,000 people / 15,000 links; also measure database-read and end-to-end latency |
| Focused layout | Under 500 ms for up to 100 visible cards on target hardware |
| Branch overview layout | Under 2 seconds in worker for a bounded summary; remain responsive and allow cancellation |
| Pan/zoom | Aim for at least 30 fps on a 100-card focused view |
| Focused graph response | Aim below 250 KB compressed for up to 150 cards and associated links, excluding portraits |
| Ordinary reader load | Exercise five concurrent readers with synthetic data; record response times and errors |

Use memoized node components, stable callbacks, narrow state subscriptions, simplified zoomed-out rendering, and collapsed branches. Profile before adding more complexity. These choices follow React Flow's performance guidance. [React Flow performance](https://reactflow.dev/learn/advanced-use/performance)

Lazy-load graph code and portrait thumbnails. Batch graph retrieval, avoid profile-per-card queries, debounce search input where appropriate, and do not rerun layout on every selection or keystroke. Record cold-start and paused-service behavior separately from warm benchmarks. If full overview fails targets, reduce visual detail and preserve whole-tree search and relationship correctness.

## 11. Free-tier deployment and operations

### Hosting decision and limitations

Use Vercel Hobby for the application and Supabase Free for Auth, PostgreSQL, and private media. Use the supplied hosting domain to avoid mandatory domain costs. Vercel Hobby is limited to personal, noncommercial use; quota exhaustion can suspend functionality until its allowance resets. Recheck eligibility and limits before launch. [Vercel Hobby documentation](https://vercel.com/docs/plans/hobby)

At planning time, Supabase Free lists a 500 MB database and 1 GB storage allowance. Budget modestly: 1,000 portraits averaging 150 KB plus 20 KB thumbnails occupy approximately 170 MB, before retained versions or other files. At 5,000 portraits the same estimate becomes approximately 850 MB, leaving little room for growth within that allowance. Portraits remain optional, especially for distant ancestors; retain only optimized images and monitor storage before bulk uploads. Database history, indexes, and backups must also be accounted for. Check bandwidth, authentication, and project allowances on the live pricing page before deployment rather than treating today's terms as permanent. [Supabase pricing](https://supabase.com/pricing)

Supabase may pause free projects after a seven-day low-activity period. Show a generic Indonesian service-unavailable message, retain no private fallback snapshot, and give operators a resume checklist. Do not use artificial keep-alive traffic as the reliability plan. If the family requires guaranteed always-on access, reevaluate the free-only constraint. [Supabase project pausing](https://supabase.com/docs/guides/platform/free-project-pausing)

### Deployment procedure

1. Create a private source repository; establish lint, type-check, test, and build commands.
2. Run Supabase locally for development with synthetic fixtures. Track all schema/RLS changes as migrations.
3. Create the production Supabase project in a suitable region for expected users; choose the application region with database latency in mind where supported.
4. Apply migrations and verify RLS/storage rules before importing real family information.
5. Configure the shared viewer auth identity and server-side username mapping, individual admin Auth providers, exact callback URLs, sign-up restrictions, and admin recovery. Verify shared viewers cannot use provider account-management endpoints through exposed application handlers.
6. Bootstrap the owner as the first administrator, configure optional admin MFA, and verify account recovery.
7. Configure server-only secrets and public-safe service identifiers in Vercel environment settings. Include placeholder names, never real secrets, in `.env.example`.
8. Deploy using a repository/account arrangement supported by the current free plan. Preview builds use local/staging synthetic data or remain disconnected.
9. Run anonymous, shared-viewer, individual-admin, revoked-session, shared-password rotation, current-device logout, private-media, Indonesian-copy, and mobile smoke tests on the deployed URL.
10. Import initial data through validated operations; validate cycles, duplicates, and relationship references before opening access.
11. Record ownership, provider dashboards, recovery contacts, quota checks, and restore steps in an operator runbook.

### Backup, recovery, and maintenance

- Do not assume managed automatic backups or point-in-time recovery are included in a free plan.
- For this occasionally edited family tree, create an encrypted backup after each substantial editing session and before migrations or bulk work. Document that edits since the latest backup may be lost. Add a daily automated backup only if editing becomes frequent; it is not a launch dependency.
- Back up database data/schema and private objects with a manifest, schema version, counts, and hashes. An application JSON export alone is not a complete disaster recovery backup.
- Document Auth recovery separately: family records and memberships must be reconciled with supported individual admin identity restoration and shared-viewer reprovisioning procedures. Never back up plaintext credentials.
- Keep the latest five encrypted backups outside the production account, subject to agreed deletion rules. The owner controls decryption keys and may designate a trusted recovery relative.
- Rehearse restoration into an isolated environment, including login, memberships, graph integrity, and portraits. Recovery is performed by the owner when available; no formal service-level commitment is required.
- Use backward-compatible migrations where possible. Application rollback must remain compatible with the deployed schema; do not assume reverting a deployment reverses database migrations.
- Review provider usage monthly and before importing many portraits. Take action around 70% of a quota: remove orphaned media, reduce image sizes, review retention and query traffic, or explicitly approve a hosting change.
- Keep dependency/security updates, backup status, and access review on a short monthly checklist. Never log or publish real family data to monitor availability.

## 12. Implementation phases and release gates

Implement in dependency order. Each phase has a reviewable output and an exit condition; effort estimates should follow the initial graph/auth prototypes rather than inventing a calendar now.

| Phase | Work | Exit condition |
| --- | --- | --- |
| 0 — Validate assumptions | Review sign-in with seniors; choose initial dataset conventions; prototype complex layout and Indonesian kinship fixtures | Auth approach is usable; difficult families can be represented; initial terminology reviewed |
| 1 — Foundation and access | Scaffold application; Indonesian UI primitives; migrations; Auth; membership/RLS/storage rules; synthetic fixtures; CI | Anonymous/revoked sessions cannot read data; shared-viewer privilege escalation fails; independent device sessions and credential rotation pass |
| 2 — Reader experience | Minimal topology endpoint; graph adapter/worker; fast whole-tree name/nickname lookup; directory; requested profile fields; responsive controls and accessible list navigation | Bounded browsing of a 5,000-person tree works on phone and keyboard; distant and disconnected members remain discoverable |
| 3 — Relationship engine | Traversal/classification module; directional formatter; relative-generation selector/annotations; result paths; graph highlights; ambiguity handling | Kinship and generation fixtures pass in both directions; changing the reference updates labels; hidden branches do not change answers |
| 4 — Administration | Profile/education/tag and link forms; validation; atomic writes; concurrency; archive/restore; portraits; audit; access management | Authorized edits succeed; viewers fail; concurrent edits cannot create cycles or silently overwrite |
| 5 — Hardening and recovery | 1,000- and 5,000-person benchmarks with deep ancestry; accessibility; senior sessions; abuse controls; backup and restore rehearsal | Performance targets met or documented corrective work completed; critical usability/security defects closed |
| 6 — Private launch | Production setup; fresh deployment rehearsal; operator guide; validated initial data; small invited pilot | Production smoke tests pass, backup exists, recovery owner ready, pilot feedback resolved |

Suggested first implementation slice: one individual admin, two browser sessions using the shared viewer credentials, five synthetic people, protected reads, one atomic parent-link edit, a small graph, and one relationship result. This validates the entire architecture before expanding functionality.

## 13. Verification strategy

### Automated checks

- Search tests: exact name/nickname ranking, case/whitespace normalization, token prefixes, substrings, multiword queries, short names, duplicate-name disambiguation, pagination, hidden/disconnected ancestors, stale-response suppression, accessible selection, logout clearing, edit invalidation, and measured 5,000-person latency. Verify identical lookup behavior in profile, relationship, generation-reference, and admin selectors.
- Profile tests: save/read/edit all requested fields; nickname lookup; blank historical records; partial DOB; multiple education entries; residency updates; deceased-person residence labeling; expertise/interest tags; missing portrait; unauthorized profile/media access; export/restore round-trip. Video tests are added only if the optional feature is enabled.
- Generation tests: reference/self, parent +1, child -1, grandparent +2, distant ancestor +5, sibling/cousin 0, uncle +1, niece/nephew -1, reversal, missing DOB, counterintuitive ages, multiple ancestor distances, and unknown lineage through partnership/guardianship. Check all displayed cards agree with profile and relationship results for the same reference/revision.
- Unit tests: pure kinship engine, Indonesian formatting, partial-date comparisons, graph projection, duplicate normalization, and visible-neighborhood selection.
- Large-tree tests: find a distant ancestor who was never loaded in the browser, navigate a five-step and a fifteen-step ancestor chain, expand a broad descendant branch without exceeding the card budget, and verify kinship answers remain identical with different branches collapsed. Use a 50-generation stress chain to detect accidental recursion/depth limits.
- Property/invariant tests: reversing a parent query yields child; equivalent input ordering produces deterministic results; adding a disconnected component does not change an existing relationship; invalid cycles are rejected; all returned witness edges exist.
- Database integration tests: anonymous/shared-viewer/individual-admin matrix; foreign-key integrity; admin allowlist binding; shared identity cannot be promoted; revocation with existing token; function grants; storage policies; audit atomicity; last-admin protection.
- Shared-access tests: two devices sign in with the same credentials; logout on one leaves the other working; each chooses a different generation reference without interference; shared viewer cannot edit profiles, change credentials, link identities, delete the auth account, or use admin routes. Admin rotation invalidates old passwords/tokens on all devices; interrupted rotation fails closed; new credentials restore access. Exercise concurrent token refresh and individual admin sign-in from a viewer session.
- Concurrency tests: simultaneous opposing parent-edge additions, stale profile edits, repeated create requests, failed media finalization, and failed transactions leave no partial family changes.
- End-to-end tests: sign in, search duplicate names, open profile, expand/collapse, compare people and swap direction, change generation reference without editing the tree, add child/partner, archive/restore, revoke access, sign out, and reopen a protected deep link.
- Security regressions: direct API/database attempts bypassing UI, HTML/script in biography, unsafe redirect, forged cross-origin write, oversize upload, and family data appearing in cache/public metadata.
- Accessibility automation plus screenshot checks at narrow widths and enlarged text. Do not equate an automated accessibility pass with senior usability.
- Build, lint, type checking, migration replay, and fresh install run in CI using synthetic data only.

### Manual release checks

- Indonesian-speaking review of all principal flows, provider handoffs, error states, and unusual relationship labels.
- Screen-reader and keyboard testing; Android Chrome and iOS Safari touch checks; representative desktop browser checks.
- Senior task sessions described above, including recovery/help and returning from a profile to the graph.
- Outage, session expiry during editing, slow network, empty family, missing portrait, no search results, incomplete parentage, and disconnected graph states.
- Restore rehearsal and production verification with a least-privileged account.

Release is blocked by any unauthorized data exposure, lineage integrity failure, incorrect core kinship fixture, unusable primary senior task, or untested recovery procedure.

## 14. Principal risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Dense graph overwhelms visitors | Focused branches, stable positions, simple overview, always-available directory |
| Indonesian kinship varies by region | Neutral standard Indonesian plus exact path; review terms with family; local vocabulary later |
| Missing information produces false certainty | Explicit unknowns and partial dates; qualify sibling and lineage claims |
| Login is too difficult for seniors | Simple shared username/password form, show-password control, optional remembered device, and owner help |
| Free backend pauses or reaches quota | Honest outage state, operator resume procedure, quota budget, portable backups |
| Client-side role checks are bypassed | Server checks plus RLS/function/storage policies and adversarial tests |
| Two admins corrupt a relationship | Transaction locks, cycle checks, optimistic versions, immutable audit records |
| Private data leaks through media/cache/logs | Private delivery, no-store responses, synthetic previews, minimal logging |
| The owner loses credentials | Protected recovery material, a restore rehearsal, and optionally a trusted recovery relative |
| Excessive feature scope delays launch | Ship core graph/access/kinship/admin flows first; defer imports, sharing, and collaboration |

## 15. Decisions to confirm before implementation

These are design checkpoints, not reasons to postpone this plan. Defaults above allow implementation preparation to proceed.

1. Which person/branch should open by default, how far back is the oldest known ancestor, and is the expected dataset closer to hundreds or several thousand people?
2. Which individual sign-in method should admins use? Default: Google. Normal family access is confirmed as a shared username/password.
3. Will the owner be the sole administrator, or should a trusted relative also edit and help with recovery?
4. Which profile details should be entered knowing that everyone with the shared family credentials can read them?
5. Are standard Indonesian relationship terms sufficient, or is a regional vocabulary needed?
6. Is existing data handwritten, in a spreadsheet, or in a genealogy format? Import is a separately scoped task unless required for launch.
7. Is video needed for the first release, and approximately how many clips would the family upload? Default: photos first, video optional later.
8. Are free-tier pauses and the operator backup responsibilities acceptable? If continuous availability is mandatory, hosting assumptions must change.

## 16. Definition of done

The initial release is complete when an approved senior family member can sign in, explore the graph, quickly find any active member by name or nickname across the entire tree, read their requested profile fields, select a reference person to see relative generation levels, and receive a correct, understandable relationship explanation between two people; administrators can safely maintain the dataset; unauthorized users cannot retrieve family data; the 1,000- and 5,000-person tests and deep-ancestry fixtures meet agreed targets; and the owner can deploy and restore the system from documented instructions within free-tier constraints.
