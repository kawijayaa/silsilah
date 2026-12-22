# User and admin guide

How the site behaves for relatives and for the people who run it. Labels are given in Indonesian, the default language. See also the [README](../README.md), [deployment](deployment.md) and [architecture](architecture.md).

- [Accounts and roles](#accounts-and-roles)
- [Signing in without a password](#signing-in-without-a-password)
- [Getting back in](#getting-back-in)
- [Proposing changes](#proposing-changes)
- [Using the tree](#using-the-tree)
- [Family branches](#family-branches)
- [Import, export and backups](#import-export-and-backups)

## Accounts and roles

There are exactly two roles:

- **family:** browse all active members, profiles, and relationships.
- **admin:** edit members and relationships; import/export family data; manage stored accounts and access.

Use **Kelola keluarga → Akun** to create accounts, assign roles and members, reset passwords, or disable and delete accounts. Passwords are stored as bcrypt hashes (cost 12) and are never returned to the browser. Changing a role, password, active status, or member assignments invalidates that account’s existing sessions. Resetting a password also signs out the account’s personal devices; its passkeys stay registered. Family users cannot manage accounts or write family records.

The default admin comes from `ADMIN_USERNAME` and `ADMIN_PASSWORD`. It remains available independently of stored accounts and cannot be modified in the application. There is no shared family login: each family member uses a personal account created in **Kelola keluarga → Akun**, with a password, a device invite or a passkey. `FAMILY_USERNAME` / `FAMILY_PASSWORD` are no longer read. Stored usernames cannot reuse the environment admin's username. Local demo builds create a sample `keluarga` family account on its first sign-in.

Every family account is linked to at least one member. An account for one person opens that profile automatically. A **household account** is linked to up to five people who share one phone; they choose who is using it, proposals record that choice, and fingerprint sign-in is not offered. The choice is self-declared, so do not use a household account for people with their own phones. Accounts created before this rule without a member still work, but can only look until an admin links them; **Akun** marks them **Belum ditautkan**.

Admins can assign one or multiple members, remove assignments, and delete database accounts. A family account with one assigned member skips identity selection; multiple assignments limit the chooser to those members. The full family tree and profiles remain readable, while requests from assigned accounts apply directly to their own profiles and count as suggestions on anyone else's. Unlinked accounts can only look. Environment accounts and the currently signed-in admin cannot be deleted. Changing assignments revokes existing sessions; deleting an account prevents further requests immediately.

## Signing in without a password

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

## Getting back in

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

## Proposing changes

Family users can open an assigned profile and choose **Ajukan perubahan profil**. Changes stay pending until an admin opens the **Permintaan** page at `/permintaan` and approves or rejects them with a reason. Pending requests appear as a sidebar badge. The list shows compact summaries. Each request has an admin-only detail page at `/permintaan/[id]`, with review actions and profile-style comparisons. An arrow connects original and proposed values, including education, tags, contacts, and photos. On smaller screens, comparison values stack vertically. Users see a compact history of their three latest requests (with an option to show all), status, changed field names, and any rejection reason on their profile. Submission feedback appears inside the profile dialog, above its blur layer, with theme-aware contrast; an account cannot ask to change the same field of a profile twice while the first request is pending.

On anyone else's profile, linked accounts see **Ada yang salah?**, which sends a correction with an optional note on how they know. Suggestions never touch contact details and always wait for review, even while automatic approval is on. Reviewers can choose **Perbaiki dulu** to correct the values and approve in one step.

Family users can also ask to add relatives on the **Permintaan saya** page at `/usulan`, reached from the sidebar or from **Ajukan anggota baru** on a profile, which fills in that person. The form asks for the relationship, name, gender and birth date first; the photo and everything else are under **Tambah detail lain**. Coming from a profile opens it with that person already chosen. A sibling is recorded as a child of the same parents. **Kirim & tambah lagi** keeps the form open for the next person, and a member who is still waiting for review can be chosen as a relative, so a wife and her children can be sent together; they are reviewed in that order. A new child can name both parents at once, in this form and in the admin **Tambah anak** form; the second parent is suggested when the first has exactly one current partner. Likely duplicates appear while the name is typed, ignoring titles (H., Drs.) and common spellings (Achmad/Ahmad). **Ini orangnya** links the recorded member instead of adding a second one. The same page lists the user's proposals with status and any rejection reason. The member and relationship are created together only when an admin approves the request on `/permintaan`. Admins can turn on **Setujui permintaan secara otomatis** at the top of `/permintaan`; while it is on, profile changes and new-member proposals are applied as soon as they are sent (marked as approved automatically in the audit log), and requests already waiting still need a manual review. Proposals are visible only to their author and admins, each account may hold up to 20 pending, and the same name cannot be proposed twice for the same relationship while one is pending.

Approval applies only changed fields and increments the profile version. Edits to other fields made in the meantime are kept. If the same field changed, the admin corrects the request first; if the profile was archived or replaced, the admin must reject it. Replacing the tree through JSON import rejects pending requests. Requests and review history live in the existing private family snapshot, so no additional Supabase migration is needed.

Members can keep their own contact details from other relatives (**Sembunyikan kontak dari kerabat lain**). Children's contact details and schools are visible only to their parents, guardians, their own account and admins. Unlinked accounts cannot send requests. A phone that signed in long ago can still send requests, but they always wait for review: **Setujui permintaan secara otomatis** only applies to people who confirmed their identity in the last 15 minutes.

A child's email, phone and social links are shown only to admins, the child's own account, and accounts linked to a parent or guardian. A member counts as a child while their recorded birth date makes them, or could make them, under 18; members without a birth date are not treated as children.

## Using the tree

- The tree opens on **Keluarga saya**: your target member with parents, partners, siblings and children, at a readable size. Cards with relatives left out carry a button such as “Orang tua Siti” or “3 anak”; **Ringkas lagi** puts them all away.
- **Satu cabang** shows one founding couple and their descendants, **Daftar** a flat list with a section menu and a filter that also takes words such as "sepupu", sorted by closeness, name, or similar age (**Usia sebaya**, living members within a chosen number of years), and **Seluruh keluarga** everyone, including disconnected branches.
- Changing the target or reference recenters the graph. Resizing the window or opening a tool panel preserves the center and zoom.
- **Tampilan lain**, the last button in the same bar, holds the close-family/ancestor/descendant views and takes the name of the one in use, with **Jumlah generasi**. These have a 120-member limit; the whole-family view includes all active records.
- Someone who married within the family, or whose own parents are drawn far away, can have a second card, marked **Juga tampil di tempat lain**; pressing the mark goes to the other card.
- **Sesuaikan tampilan** fits every loaded member, including cards outside the current viewport; **Kembali ke [nama]** restores the close-up.
- Search matches names, nicknames, partial names, and unordered name tokens across the whole family. Search is the single entry point for finding members.
- Profiles include name, nickname, DOB, residence, education, occupation, photos, expertise, interests, and an optional biography. Dates display with full month names in the selected language, with DD/MM/YYYY entry and a calendar picker in the editor. Historical dates can be entered as MM/YYYY or YYYY. Storage and JSON import/export retain ISO dates (YYYY-MM-DD, YYYY-MM, or YYYY).
- Names and nicknames typed entirely in capitals are saved in ordinary capitalisation ("HJ. SITI BINTI ALI, S.PD" becomes "Hj. Siti binti Ali, S.Pd"), including requests and imports. Mixed-case names, initials and one- or two-letter nicknames stay as typed. For members already recorded in capitals, **Kelola keluarga → Impor & ekspor → Rapikan nama** lists the old and new spelling and changes them all in one step.
- **Cari hubungan** asks one question, "Siapa yang ingin Anda ketahui?", and answers as soon as someone is picked, seen from the reference person (**Dilihat dari** on screen; **Ganti** changes them). The answer is a kinship term where one exists; otherwise the route is described through closer relatives ("Darma adalah leluhur dari Dewi, ipar Anda."). Blood comes before marriage, and guardianship is used only when nothing else connects two people. Blood relatives also see the ancestors they share.
- **Ulang tahun** (`/ulang-tahun`) lists living members by their next birthday, starting today, with their relationship to the signed-in member and the age they turn. It can be filtered by name or relationship. Members with only a year, a month and year, or an estimated birth date are not listed; their number is shown at the end. Someone born on 29 February is listed on 28 February in ordinary years. Dates follow Jakarta time.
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

## Import, export and backups

Use **Kelola keluarga → Impor & ekspor**. Select a file up to **10 MB**, choose a mode, preview it, then apply it. Preview does not save changes. If the tree changes after preview, preview again before applying.

- **Tambahkan ke silsilah saat ini:** adds members and relationships. Existing member IDs cannot be reused. Relationships may reference existing or imported IDs.
- **Ganti seluruh silsilah:** replaces members and relationships, with an additional confirmation. Use this to restore an application export. Authentication settings, database accounts, and existing administrator history remain intact. Unlinked viewers whose selected member was removed choose another profile on their next visit. Assigned accounts need an admin to update their assignments if the assigned profiles are removed.

Format: `{ "people": [...], "parents": [...], "partners": [...] }`. Members require `id` and `name`; other profile fields are optional. Parent links require `parent` and `child`, and optionally `type` (`biological`, `adoptive`, `unspecified`, `guardian`). Partners require `a` and `b`, and optionally `former` and `married` (a wedding date). Dates may be a year, a month or a day; `dobApprox` and `dodApprox` mark guesses. Relationship IDs are generated if omitted. `branchIds` is ignored because branches are calculated from relationships. Download the example from the import panel or see [public/contoh-impor.json](../public/contoh-impor.json).

The server validates dates, IDs, references, duplicate/self links, ancestry cycles, and photos. New parent links, including those added by a merge import, are also limited to two active biological parents per child and one non-guardian link per parent and child. Existing links that break these limits still load, and a full replacement restores them as recorded. Imports commit as one family revision. Limits: **5,000 resulting members**, **15,000 parent links**, and **15,000 partner links**. Profile photo uploads include a square crop preview with dragging, zoom, position sliders, and cancel/confirm controls. JPG/PNG/WebP data-URL photos are optimized as WebP; already optimized WebP photos retain their original bytes. Hosted imports upload photos to private Storage on apply, not during preview. Imported data cannot overwrite login settings, account roles, password hashes, or session state.

Use **Unduh salinan JSON** for a member/relationship/photo export. Stored photos are downloaded and embedded in the JSON, making it portable across projects; internal Storage references and expiring URLs are not a portable backup. Export fails visibly if any photo is missing or fails verification. It excludes account credentials, edit requests and session records. The existing 10 MB import-file limit still applies to photo-inclusive JSON backups. For a complete local backup, stop the application and back up the entire data directory, including SQLite files. For hosted recovery, back up both Supabase tables **and the `family-photos` bucket**, including photos referenced by edit-request history. JSON family import is not an account/database recovery backup.
