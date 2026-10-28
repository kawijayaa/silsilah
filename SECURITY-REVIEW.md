# Family-data access review

Reviewed 2026-10-26 against baseline commit `125014286a7889184a4e5d8c3f154c9153ffbdd2`.

## Conclusion and scope

No direct unauthenticated tree-read or family-to-administrator privilege escalation
was established in the reviewed application handlers. Two confirmed weaknesses make
password guessing a concern. A cookie configuration issue and development defaults
also require deployment checks. This is a source review and isolated local test,
not evidence that the public deployment is secure or has been compromised.

Deployment clarification: the owner uses Vercel with its standard proxy and has
verified that the deployed session cookie has Secure set.
[Vercel documents](https://vercel.com/docs/headers/request-headers#x-forwarded-for)
that it overwrites incoming `X-Forwarded-For` values to prevent spoofing. Therefore
the locally reproduced header-rotation bypass is not an established attack against
this deployment. Development-mode exposure is not a finding against a normal Vercel
production build. The generic cookie Secure concern is not an observed issue on
this deployment.

Remediation prepared: the in-process limiter has been replaced with atomic shared
Supabase counters for IP and normalized account budgets. Attempts are reserved
before password verification; a successful login releases only its own reservation.
Local storage uses transactional SQLite and survives restarts. Vercel uses its
edge-set client IP header; unavailable counters fail closed. **Apply
`supabase/login-rate-limits.sql` before deploying**; this review did not change the
live database or deployment. The original findings below describe the audited
baseline, not the prepared implementation.

Follow-up remediation (2026-10-29): production now rejects a shared family password
shorter than 10 characters and refuses the published demo credentials for either
role (finding 2). Production session cookies always set `Secure`, independent of the
upstream protocol (finding 3). Existing deployments with a weak `FAMILY_PASSWORD`
must set a stronger one before upgrading, or the server will refuse to start.

Tests use synthetic records, an isolated data directory, and test credentials.
No live deployment, actual family records, environment secrets, or live Supabase
permissions were accessed. Application behavior in browser tests uses the existing
development-mode Playwright server; production configuration was tested separately.

## Confirmed findings

### 1. Login throttling can be bypassed through forwarding headers — medium

Location: `src/app/api/auth/route.ts:35-40`, module-level `failures` map.

The limiter keys requests on the first `X-Forwarded-For` value. An incoming request
can supply a fresh value to obtain another ten guesses. Reproduction: ten incorrect
passwords with one synthetic IP returned 401; the next returned 429; changing only
the forwarding header returned 401 again, meaning the next guess was processed.
The map also resets on process restart and is not shared among deployment instances.

Impact: attackers can evade the application's password-guessing limit. A correct
password is still required; this does not directly bypass password verification.
Header-based exploitation on the public deployment depends on whether its trusted
proxy overwrites or preserves client-supplied values. Distributed/resettable counters
remain a concern even when the proxy replaces the header.

Remediation: enforce a durable, shared limiter using a deployment-verified client
address plus a normalized account identifier; add bounded global abuse controls.
Trust forwarding headers only behind an explicitly configured proxy that replaces
them. Do not rely on an in-process map as the sole production control.

### 2. Shared family credentials have no production minimum strength — medium

Location: `src/lib/auth.ts:27-38`.

Production rejects short administrator passwords but accepts a configured shared
family password of `x`. A unit reproduction confirms this configuration is accepted
with demo mode disabled. This is conditional on a weak password being configured;
the review did not inspect the deployed password.

Impact: guessing the shared family password grants access to active tree records,
full profiles, and photos. Combined with finding 1, weak shared credentials are a
plausible route from an anonymous visitor to sensitive data.

Remediation: enforce a strong production password policy for every credential path,
reject documented demo credentials, and prefer individually revocable accounts.
Rotate any weak/shared credentials already distributed. Rotation must invalidate
existing sessions, as the existing access-rotation endpoint does.

## Conditional deployment risks

### 3. Session cookies may omit Secure behind TLS termination — medium, conditional

Location: `src/app/api/auth/route.ts:116-121` and `175-181`.

Cookie security depends on `req.nextUrl.protocol === 'https:'`. If the host constructs
that URL from an HTTP upstream connection, successful login and identity changes
issue a session cookie without `Secure`, even when the browser uses HTTPS. Source
review establishes the condition; this was not reproduced against the deployed host.
The repository also does not configure HSTS, though a hosting provider may add it.

Impact requires an HTTP request or another interception opportunity: the session
cookie could be exposed and replayed to read the tree.

Remediation: require Secure cookies in production, enforce HTTPS at the edge, and
check actual login and identity-change Set-Cookie headers on the public deployment.
Do not trust an arbitrary incoming forwarding header as proof of secure transport.

### 4. Development defaults must never be exposed with real data — high if exposed

Location: `src/lib/auth.ts:15-30`, `compose.yaml`, and the `dev` package script.

Development/demo mode supplies public, predictable administrator and family
credentials and a fixed signing secret. Exposing that mode with real records permits
access using the default credentials when they have not been overridden. Production
explicitly disables these fallbacks and fails closed on missing configuration.
Compose binds to localhost by default, so the checked-in Compose port mapping alone
does not establish public exposure. A tunnel or reverse proxy could expose it.

Remediation: deploy the production build/runtime with a unique random session secret
and strong credentials. Keep development/demo servers limited to synthetic records.
Verify the actual public runtime and proxy setup; these were not available to review.

## Authorization policy that may surprise an administrator

Member assignments restrict identity selection and profile-change requests, not
read access. Any active family account can retrieve any active person's complete
profile through `/api/family?kind=profile&id=...`, search across the family, and view
the active tree and photos. Hiding the export endpoint does not prevent a family
account from collecting profiles individually.

This is explicit current behavior, also covered by the existing assigned-account
browser tests. If an account should see only assigned people or a branch, the current
authorization policy does not meet that requirement. Such a restriction must cover
graph, search, metadata, relationships, profiles, photos, and server-rendered data.

## Dependency advisory assessment

`npm audit --omit=dev` flags Next.js 16.3.8 and Zod 4.6.5. Reviewed the advisory
conditions rather than treating every package alert as an exploitable data leak:

- [Next image-optimization RCE](https://github.com/advisories/GHSA-2464-fhr4-w9xw):
  the maintainer's workaround requires Sharp >=0.35.5. `npm ls next sharp` confirms
  Next resolves the installed Sharp 0.35.5. Verify deployment uses the same lockfile.
- [Next cache-function RCE](https://github.com/advisories/GHSA-673q-mjm6-r5xr):
  requires a `use cache` function returning multiple typed arrays; no `use cache`
  directives were found in application code.
- [Next Server Action DoS](https://github.com/advisories/GHSA-p3m5-59mp-jv5r):
  requires a Server Action; no `use server` directives were found.
- [Zod memory exhaustion](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5):
  an availability advisory, not a demonstrated confidentiality bypass. Reviewed
  schema-validation endpoints authenticate before parsing their schemas.

Upgrade Next to a supported patched release (audit suggested 16.4.3) and Zod to
at least 4.6.6, then rebuild and test. No dependency versions were changed during
this audit, and no destructive RCE/DoS probes were run.

## Controls checked and remaining limits

- Anonymous and malformed-session requests receive 401 for all family read kinds,
  photo reads (including conditional-cache requests), accounts, migration status,
  and profile requests. Protected pages redirect before rendering family props;
  streaming redirects may carry HTTP 200 plus a redirect payload.
- Family accounts receive 403 for administrator export/archive/account reads and
  administrator mutation routes. Assigned identities and edit requests are scoped;
  deleting an account invalidates its existing session.
- Session signatures, expiry, account state/version, global family epoch, and
  individual revocations are checked server-side. No middleware-only auth boundary
  was found. Family graph and photo caches are reached after authentication.
- Checked-in SQL enables RLS and revokes client access to family tables. Photo
  setup creates a private bucket and restrictive storage policy; application code
  refuses a public photo bucket. Deployed grants, policies, existing public copies,
  storage URLs, CDN behavior, logs, backups, and past leaks remain unverified.
- Public assets and repository deployment files were reviewed for obvious family
  snapshot exposure. No direct snapshot-serving route was found. A custom data
  directory must remain outside `public` and other web-served directories.

Reproduce local checks:

```sh
npm run test:e2e -- tests/e2e/security-access.spec.ts tests/e2e/account-access.spec.ts
npm test -- tests/security-config.test.ts tests/production.test.ts --maxWorkers=2
npm run typecheck
```

The test labeled `audit reproduction` in `tests/security-config.test.ts`
characterizes the unresolved weak-password configuration finding. The former
forwarding-header reproduction is now a regression test expecting lockout and a
Retry-After header. Additional limiter tests cover concurrency, restart persistence,
expiration, success reservations, trusted Vercel headers, and unavailable storage.
