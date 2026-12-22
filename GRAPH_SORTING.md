# Family graph sorting and placement

The graph uses a deterministic, reference-aware layout. Family structure takes priority over a simple left-to-right birth-date sort: partners stay together, sibling groups stay together where possible, and ancestors align above their descendants.

## Views

| View                 | URL                   | Shows                                                                                                                                                          |
| -------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Keluarga saya**    | none (the default)    | The focused person, their parents, partners, siblings and children, plus the other parent of each shown child. A partner's own ancestry stays hidden.          |
| **Satu cabang**      | `tampilan=cabang`     | A branch's founders and their descendants with partners, or the focused person's most distant ancestor when no branch is chosen. Partners' ancestry is hidden. |
| **Daftar**           | `tampilan=daftar`     | Everyone, one row each in a flat list: grouped by closeness to the reference person, by first letter, or by similar age.                                       |
| **Seluruh keluarga** | `tampilan=semua`      | Everyone, as a graph.                                                                                                                                          |
| **Tampilan lain**    | `tampilan=dekat` etc. | Close family, ancestors or descendants by number of generations.                                                                                               |

In the first two views a card with relatives left out carries a button such as “Orang tua Siti” or “3 anak”. The server sends only the counts. Each opened card adds an `buka=atas:<id>` or `buka=bawah:<id>` parameter (at most 60), so Back and shared links work. The pressed card stays in place, except for the shortest pan that brings the new relatives into view. `/api/keluarga` without a mode still returns everyone.

## Reference-person priority

The reference person guides placement when different branches compete for the same space. Priority is calculated using breadth-first searches through family links, without calculating every pair’s named relationship.

| Connection to the reference                                             | Placement weight |
| ----------------------------------------------------------------------- | ---------------: |
| Reference person                                                        |               64 |
| One parent/child link away                                              |               32 |
| Two parent/child links away, including siblings and grandparents        |               16 |
| Three parent/child links away                                           |                8 |
| Four parent/child links away                                            |                4 |
| Five parent/child links away                                            |                2 |
| Six or more parent/child links away                                     |                1 |
| No lineage path, but within three links including partners or guardians |                2 |
| Other members                                                           |                1 |

Lineage traversal includes biological, adoptive, and unspecified parent relationships; it excludes guardians. Each partner group receives the highest weight of its members. Weights influence alignment and space allocation; they do not hide members or globally sort everyone by distance.

## Partners and sibling groups

- Connected partners form a placement unit so their cards remain adjacent where possible. Both current and former partnerships participate.
- A couple is ordered relative to other units by its oldest partner’s recorded date of birth.
- Within a unit, members normally appear oldest first. A couple then reads man on the left, woman on the right: the whole unit flips when that puts more men to the left of their partners, so remarriage chains stay adjacent. Partners without a recorded gender, or of the same gender, keep birthday order. For a simple chain of remarriages, partnership order takes precedence so the shared partner sits between their partners.
- In a branching or cyclic partnership group, the member with the most partners sits centrally. Reference priority, then birthday and ID, break ties. With three or more partners, full adjacency is impossible; non-adjacent connections use lanes above the cards instead of crossing through them.
- A couple can belong to either partner’s birth-family sibling group. The layout chooses the parent family with the highest reference priority, then the largest sibling group, then birth-date order.
- **Within a sibling group, units are ordered by the actual sibling’s birthday, not their spouse’s birthday.** An unknown sibling birthday stays last even when their spouse has a known date.
- The reference person’s siblings through any recorded lineage parent form one cohort, including half-siblings from separate unpartnered parents and biological/adoptive sibling groups. This changes grouping only; it does not invent parent links. Guardians do not establish sibling relationships.
- Sibling units are kept together. A partner stays with their unit, so another sibling’s spouse can appear between two siblings’ cards.

## Birth-date ordering

Dates sort from oldest to youngest. The recorded position among siblings (“anak ke-2”) places a sibling without a date beside a dated one, and separates siblings who share a date; it never overrides two different dates. Other missing dates sort last, and member IDs break equal-date ties deterministically. Partial dates use `00` for missing month or day, so a year-only date sorts before more precise dates in that same year.

Birth dates establish the initial order and resolve ties. Nearby sibling cohorts retain birthday order on one row throughout final alignment: this applies when the owning parent unit has priority at least 16 (within two lineage links of the reference). It covers the reference’s siblings, children, grandchildren, and usually their parents’ sibling families. Where generation constraints conflict, parent-before-child still takes precedence.

Remote sibling cohorts may follow their descendants’ horizontal anchors to avoid long connections. Strict birthday ordering is therefore not guaranteed across the whole graph. With no valid reference, placement still groups siblings and partners, but does not apply the nearby-family ordering constraint.

## Generations and vertical space

Parents are placed above children. Siblings are assigned the same generation where the family structure permits, even when their spouses have different amounts of recorded ancestry.

If sibling equality conflicts with inter-generation relationships, the layout preserves parent-before-child ordering. Guardians influence placement only when the child has no recorded lineage parent in the displayed graph and the guardian link would not create a placement cycle.

Each generation occupies a single row. Competing family groups move sideways rather than onto extra rows, because a line into a stacked row has to pass the cards above it.

Sibling equality is a preference, not a rule. After ranks are assigned, a family block (a unit plus the relatives that only lead into it) moves up or down a row whenever that removes more parent lines that pass a row of cards than it adds; each skipped row per drawn line costs four times as much as one sibling sitting on a different row from another. Parents always stay above their children.

Two parents of one child are placed side by side like a couple even when no partnership is recorded between them.

## Compact alignment and connections

The layout reserves space for immediate descendants, compacts unused space, and repeatedly aligns family blocks. Ancestors are anchored over the midpoint of their actual children, with both partners’ ancestry considered. Sibling blocks are aligned as a whole rather than moving each card independently.

When ancestry is wider than the row of children below it, ancestors spread sideways and connect with longer horizontal runs in the gap between rows. The layout avoids independently compacting children after ancestor alignment, which could move them far away from their parents.

Cards are **172 × 172 px**, with a **24 px** horizontal gap, so two fit side by side on a 390 px phone, and at least **88 px** between rows. Crowded connections increase vertical spacing to reserve readable routing lanes. Parents of one family on the same row first join below their cards into a single stem, centered between them, which then descends to the children's bus. When a child's column is within 60 px of that middle, the stem moves onto it and drops straight, so no line takes a short sideways step above a card. Couples whose joining segments do not overlap share a lane so rows stay compact; guardians and partners separated across rows keep their own lines, which leave and reach the cards beside the middle so they never run along a family's line. Where arrival buses overlap, they stack in the order that makes fewer lines cross another family's bus: a bus whose children lie inside a neighbour's span goes above it, and a bus whose stem starts inside a neighbour's span goes below it. Parent arrival buses sit above non-adjacent partnership and same-row care lanes, with space reserved for both. A long connection that detours around intermediate cards reserves its arrival bus from the detour column, so it never shares a lane segment with an unrelated family. If cycle handling separates partners onto different rows, their connection uses the same obstacle-aware routing as a long parent connection. Care links that cannot influence placement can also route upward or above their row without changing lineage or card order. This aims to keep connections short and traceable; it is a heuristic, not a guarantee of globally shortest lines or zero crossings.

Lines are drawn from the same planned points the routing audit checks: every stretch is level or upright.

## Interaction and stability

All connections share one neutral colour. Adoption, care, and partnership dash patterns and labels identify relationship types. Selecting a profile draws that person's family in the link colour and thicker; a traced relationship uses the reference colour and is thicker still, so neither depends on colour alone. Strokes keep their screen width (2, 3.5 and 4.5 px) at every zoom.

When both partners already have a place under their own parents and the lines would close a loop, as in a cousin marriage, the couple is drawn once and the other partner gets a second card in their own family's place, or beside their partner. Both cards say **Juga tampil di tempat lain** and jump to each other. Every relationship is still drawn exactly once.

A marriage between two otherwise separate families can also put one partner far from their own parents, with a line running across the whole tree. When a line runs more than about ten cards sideways, the layout is tried again with a second card for that partner, and the card is kept only if long lines across the whole tree become clearly shorter. The person the tree is seen from always keeps the card beside their partner. Nobody gets more than two cards, and larger trees get fewer attempts so that opening them stays quick.

Changing the reference person recalculates placement and recenters the graph. Opening a member profile or toggling visible family connections keeps existing positions. Layout spacing is calculated using all parent connections in the loaded graph, so the connection toggle does not trigger another layout.

All members supplied to the layout receive positions, including disconnected branches. Filtering changes the graph supplied to the layout. The reference card’s horizontal position is normalized to zero; viewport centering is handled separately.

If combining partners would create an ancestry cycle, only partnership components participating in the cycle fall back to individual placement units. Unaffected couples remain together. If a valid generation order still cannot be established (for example, malformed cyclic lineage data), the layout falls back to one birthday-ordered horizontal row, with the reference still at horizontal zero, rather than failing to render. The import validator separately rejects cyclic lineage.

## Edge cases and limits

| Case                                                  | Placement behavior                                                                                                                                                                                        |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Biological, adoptive, unspecified parents             | Equal lineage treatment; all recorded parent families remain above children. Multiple parent sets do not discard secondary parents.                                                                       |
| Guardians                                             | Used for placement only without displayed lineage parents and when adding the link preserves an acyclic placement graph. Multiple guardians and wards are supported. A care link cannot flatten ancestry. |
| Half-siblings, adoption, absent partnerships          | The reference’s immediate sibling circle remains one cohort across their lineage parents, regardless of partnership records.                                                                              |
| Former/current partners, remarriage chains            | Both statuses participate in placement; simple chains keep every recorded partner pair adjacent. Status remains visible on the connection.                                                                |
| Branching/cyclic partnerships                         | Central hub placement shortens connections; extra lanes expose non-adjacent links. Arbitrary partnership networks cannot always make every pair adjacent.                                                 |
| Cousin marriage, shared ancestors, pedigree collapse  | A partner whose lines would close a loop gets a marked second card. All lineage constraints participate in ranking; partnership contraction cycles are handled locally.                                   |
| Unequal ancestry depth, inter-generation partnerships | Sibling rank equality is attempted first; conflicting rank equality yields to valid parent-before-child ordering.                                                                                         |
| Missing/partial/equal birthdays                       | Partial-date keys and stable member IDs resolve ties; unknown dates follow known dates within their sibling cohort.                                                                                       |
| Filtered, disconnected, empty graphs                  | Every supplied member receives a position. Missing endpoints are ignored. Missing references use the unweighted layout.                                                                                   |
| Record reordering                                     | Reversing people, parent records, partnership records, or partnership endpoint orientation preserves geometry (apart from negligible floating-point rounding).                                            |

These are placement rules, not definitions of kinship. Dense families can still require long links, wide rows, and panning; a large interlinked branch that sits a generation off can still leave a line passing one row. Gender, deceased status, and relationship labels do not change sorting.

## Implementation

- [graph-layout.ts](src/lib/graph-layout.ts): partner units, sibling cohorts, date ordering, generation ranks, alignment, and spacing.
- [graph-priority.ts](src/lib/graph-priority.ts): reference-distance weights.
- [graph-lanes.ts](src/lib/graph-lanes.ts): parent/partner connection lanes and required vertical space.
- [tree-view.ts](src/lib/tree-view.ts): who each view shows, opened cards, and hidden-relative counts.
- [repeat-partners.ts](src/lib/repeat-partners.ts): second cards for partners who married within the family.
- [shorten-lines.ts](src/lib/shorten-lines.ts): second cards for partners far from their own parents.
- [birth-order.ts](src/lib/birth-order.ts): the oldest-first order, from dates and sibling positions.
- [parent-routes.ts](src/lib/parent-routes.ts): obstacle-aware routes for long parent links and partners separated by cycle handling.
- [FamilyGraph.tsx](src/components/FamilyGraph.tsx): layout updates, graph rendering, and viewport behavior.
- [reference-layout.test.ts](tests/reference-layout.test.ts): relationship types and counts, half-siblings, adoption, guardians, remarriage chains and networks, shared ancestry, local cycle recovery, 1,500-deep ancestry, deterministic input permutations, 30 generated complex trees, and the 5,000-member performance budget.
- [parent-routes.test.ts](tests/parent-routes.test.ts): separation of partnership/parent lanes, cross-generation partner detours, and same-row/upward care links.
- [tree-view.test.ts](tests/tree-view.test.ts), [repeat-partners.test.ts](tests/repeat-partners.test.ts), [shorten-lines.test.ts](tests/shorten-lines.test.ts), [birth-order.test.ts](tests/birth-order.test.ts): view contents and counts, no lost or doubled relationships, and a consistent sibling order.
- [demo.spec.ts](tests/e2e/demo.spec.ts): rendered complex-family connections avoid card interiors; reference switching and connection toggles preserve the expected layout lifecycle.

`orderByBirthDate` is a separate exported helper that sorts rows while grouping partners. The main graph uses `layoutFullTree`, whose family-aware alignment rules are described above.

Verification: `npm test -- --maxWorkers=2`, `npm run typecheck`, and `npm run test:e2e:demo`. A bounded worker count keeps the existing wall-clock performance assertions meaningful on shared machines; the default fully parallel suite can exceed the 500 ms layout threshold even with the committed baseline implementation.
