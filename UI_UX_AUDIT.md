# Application audit — 6 October 2026

This audit uses isolated fictional family data. It does not read the deployed family database or change the deployed site. The objective is to remove reproducible functional, usability, design and performance defects; passing these checks does not prove the absence of all bugs.

## Fixes

| Area              | Finding                                                                                                                               | Change                                                                                                                                                                                                                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Graph connections | Toggling connection visibility rebuilt layout and routing, moved members and recentered the viewport.                                 | Geometry now depends on family topology and dates. Visibility updates reuse positions and routes. Browser checks assert that the layout version, member positions and viewport remain unchanged.                                                                                                                                             |
| Graph routing     | Dense ancestry generated and sorted enormous lists of possible detour coordinates.                                                    | Search the first available lane at each obstacle boundary and compare those candidates. Preserve obstacle avoidance and separation of unrelated trunks.                                                                                                                                                                                      |
| Family metadata   | Each branch repeatedly scanned the full member list for its count and starting member.                                                | Index people and accumulate active memberships in one pass. Archived founders remain visible; archived members remain excluded from active counts and targets.                                                                                                                                                                               |
| Account editing   | Saving before the linked member finished loading could remove the assignment.                                                         | Preserve the saved member ID until the administrator explicitly changes it. Cancel superseded profile lookups and show loading/error states. Untouched archived assignments can be preserved while disabling an account, or explicitly removed even when the profile is unavailable. Disable stale edit actions during account-list refresh. |
| Search            | Previous results remained selectable during the next search's debounce interval.                                                      | Clear obsolete results immediately and abort superseded requests.                                                                                                                                                                                                                                                                            |
| Keyboard search   | Escape could dismiss a surrounding editor, and Enter could select a hidden result after Escape.                                       | Escape dismisses an open result list first; Enter selects only visible results. Active-descendant references apply only to existing, visible options.                                                                                                                                                                                        |
| Mobile navigation | Offscreen navigation remained available to keyboard and assistive technology.                                                         | Closed navigation is inert and hidden from accessibility APIs. Add a visible close button and restore focus to the menu trigger. Desktop sidebar hiding remains reversible.                                                                                                                                                                  |
| JSON import       | A file could be selected before its client handler was ready; an asynchronous mode-change confirmation read the mutable event target. | Disable upload until hydration completes; capture the requested import mode before confirmation.                                                                                                                                                                                                                                             |
| List recovery     | Account, request, photo-status and archive failures lacked consistent retry paths. Archive errors could resemble an empty list.       | Add retry actions and clear recovered errors. Show archive errors in the archive card. Ignore superseded request responses.                                                                                                                                                                                                                  |
| Request cards     | On narrow screens the status badge compressed names into a few characters per line.                                                   | Give the avatar, identity and status explicit mobile grid positions. Test identity width.                                                                                                                                                                                                                                                    |
| Page context      | Requests and relationship tools retained the family-tree header title; request pages had duplicated titles.                           | Show the current page's title in the workspace header and retain a separate back link on request details.                                                                                                                                                                                                                                    |
| Photos            | Failed images left broken-image placeholders.                                                                                         | Fall back to member initials; a changed image reference/version can load again.                                                                                                                                                                                                                                                              |
| Shared design     | Global button rules overrode component colors; several surfaces had untinted borders; secondary text was faint.                       | Restore shadcn foreground colors, themed borders and more legible light-theme text. Remove duplicate button focus-ring styling.                                                                                                                                                                                                              |
| Error pages       | Unknown routes and unhandled page errors used generic framework presentation.                                                         | Add localized, themed recovery pages with navigation and retry actions. Follow this repository's Next.js `retry()` convention.                                                                                                                                                                                                               |

## Coverage

The visual walkthrough covers Indonesian, light/dark themes, desktop (1600×1000) and mobile (390×844), with screenshots and document-overflow assertions at each step. Existing functional tests additionally exercise English and reduced motion.

| Page or component                 | Checks                                                                                                                                                                                                          |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/masuk`, legacy `/masuk/admin`   | Unified login, redirect, language choice, saved preferences, password controls, artwork/footer layout, authentication failures and environment-admin access.                                                    |
| `/masuk/siapa`                    | Identity selection, default target/reference persistence, loading/error feedback and logout.                                                                                                                    |
| `/` graph                         | Full family, close-family/depth/branch filters, return to reference, viewport preservation, fit all, minimap, long names, ages/death years, couple adjacency, ancestor/child centering, lanes and drag-to-link. |
| Relationship tools                | Pair selection and empty swap, named relations, cousin discovery, similar ages, pagination, reference changes and result navigation.                                                                            |
| Member sidebar/editor             | Profile fields, education levels/years/order, contacts, nickname preferences, partial/full dates, death date, required marks, photo upload/crop/existing-photo crop, archive/restore and dirty-form dismissal.  |
| `/kelola`                         | Branches/founders/spouse inclusion, accounts/roles/default member, JSON preview/apply/export, archived members and change history. Photo migration uses deterministic mocked Storage responses.                 |
| `/permintaan`, `/permintaan/[id]` | Pending indicators, filtering, concise list, detail comparison, approval/rejection/reason, submission feedback and recovery.                                                                                    |
| Settings/help/sidebar             | Preferences, active navigation, reversible sidebar, mobile close, keyboard access and reduced motion.                                                                                                           |
| Unknown routes and failures       | Both themes and viewport sizes for 404; page error boundary verified against framework docs, type checking and build. No live backend outage was injected into the page error boundary.                         |
| Shared primitives                 | Buttons, inputs/selects/textareas, labels/required markers, cards/badges, dialogs/confirmations, popovers/calendar, crop sliders, avatars, separators, skeletons and async activity indicators.                 |

## Performance findings

The realistic fixture includes 494 members, spouse ancestors, remarriages, adoption and cross-branch marriages. A second synthetic fixture exercises 5,000 members. These are local CPU measurements, not deployed network or database timings.

Before the detour optimization, routing the realistic fixture took approximately **792 ms**, compared with **25 ms** for layout and **2 ms** for graph JSON serialization. After the change, a full parallel unit-test run measured routing at approximately **41 ms**, around **19× faster**. Relationship labels took 71 ms; layout 30 ms; serialization 3 ms; a serialized graph-cache hit 0.03 ms. Measurements vary with machine load.

The 5,000-member fixture measured about 124 ms for layout, 22 ms for routing, 41 ms for labels, 42 ms for relative discovery and 7 ms for serialization. The realistic fixture is intentionally more intricate than the larger generated fixture, so member count alone does not predict routing cost. Regression budgets cover both.

Existing production caches were confirmed in the code:

- Request-scoped family reads avoid duplicate snapshot loads during authentication and page/API processing.
- Hosted snapshot caches verify the live database revision before reuse and coalesce concurrent cold loads. They do not cache authorization.
- Up to eight graph variants retain serialized responses per family snapshot; changing the snapshot invalidates them.
- Stored photo bytes use bounded server caching and authenticated private browser caching.

Graph JSON contains member summaries and relationships rather than embedded photo data. The tested fixtures produce roughly 0.33 MB and 1.85 MB of uncompressed graph JSON. Serialization was much cheaper than dense connection routing in these measurements.

No speculative SQL indexes or delayed-authentication cache were added. The current snapshot/account lookups already use primary keys. Production cold starts, database region latency, Storage latency and Supabase query timings still require deployment-specific measurement using the existing `Server-Timing` headers. Local success cannot establish deployed performance or free-tier capacity.

## Reproduce

```bash
npm run typecheck
npm test
npm run test:e2e
npm run test:e2e:demo
npx playwright test --config playwright.audit.config.ts
npm audit --omit=dev
npm run build
```

Browser suites reset only `.data/e2e`. All browser configurations explicitly disable Supabase credentials and hosted-provider flags, set isolated test credentials and run on port 3100. The audit and demo configurations use the extended fictional demo. Run browser configurations sequentially because they share that port and test store. Screenshots are written under `test-results/ui-audit`; local benchmark results are written to `/tmp/silsilah-performance.json`.

## Verification results

- Production build: passed after the final application change.
- Type checking and repository formatting: passed.
- Unit tests: 102 passed, including layout/routing budgets, snapshot/graph caching, metadata, dates, privacy and relationship rules.
- Functional browser suite: 34 passed in the full run; all six recovery scenarios passed after the final archived-account fix (35 distinct functional scenarios covered in total).
- Realistic-demo browser suite: three passed.
- Visual walkthrough: four passed, covering desktop/mobile and both themes, with no document overflow or graph movement on connection toggles. Nested cropper stacking is asserted.
- Production dependency audit: zero known vulnerabilities reported by `npm audit --omit=dev`.

The final date/account changes were rechecked with focused regressions after the full suite. Production deployment, live Supabase operations, non-Chromium browsers and real senior usability testing remain outside this local audit. No database migration or new production environment variable is required for these changes.
