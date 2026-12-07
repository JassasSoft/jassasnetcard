# Jassas Net Card — Product UX & Application Architecture Audit

**Audit date:** 2026-12-07  
**Repository:** `JassasSoft/jassasnetcard`  
**Audited ref:** `production`  
**Audited commit:** `e70fc64f734288fd775cbad35940c7fdce135cc8`  
**Scope:** Existing repository routes, page source, shared styling, Supabase integration, protected API handlers, and Vercel deployment metadata.  
**Status:** Initial source audit complete; runtime/mobile/accessibility/security verification remains pending.

## 1. Product direction

Jassas Net Card is a mobile-first MikroTik hotspot card-management SaaS. The experience should be organized around the operator's daily work:

1. Understand account balance, remaining card allowance, subscription and recent activity.
2. Create and design cards.
3. Save card batches and retrieve/reprint them without charging again.
4. Manage routers and network connectivity.
5. Manage customers, agents, subscriptions, billing and operational records.
6. Find help, onboarding and account settings.

The visual system should be a restrained royal-blue and gold identity, not a collection of unrelated gradients. Arabic RTL is the default; English must switch the document and component direction to LTR, not merely translate labels. The layout must prioritize narrow Android screens and support a calm light theme and a deep royal-blue dark theme.

## 2. Current repository inventory

### Existing user-facing routes
- `/` redirects to `/login`.
- `/login`, `/register`, `/forgot-password`, `/reset-password`.
- `/dashboard`.
- `/dashboard/print-cards`.
- `/dashboard/card-vault`.
- `/admin`.

### Existing server/API routes
- `/api/account/summary`.
- `/api/card-vault`.
- `/api/print-cards`.
- `/api/mikrotik`.
- `/auth/callback`.

### Shared infrastructure
- Next.js 16 App Router, React 19, TypeScript.
- Supabase browser/server clients and request proxy.
- Cairo is loaded in the root document, while the shared CSS and some page styles still declare other/system font stacks.
- PWA manifest, service worker and install prompt.
- A small Arabic/English translation dictionary exists, but it does not yet represent a complete application-wide locale system.

## 3. Evidence-based findings

### P0 — Security and financial integrity (preserve and verify before redesign)
- The Supabase authentication flow is real: login, registration, recovery and callback exchange use Supabase Auth.
- The request proxy contains a server-side administrator allowlist and protects `/admin`; the client-side `localStorage` check in the Admin page is redundant and must not be treated as authorization.
- The MikroTik API currently fails closed with HTTP 503 and an explicit message that operations are paused until identity and permissions are verified. Do not reactivate router commands as part of a visual redesign.
- Card batch creation is server-side and uses the `create_printed_cards_batch` RPC. The response checks saved card count and batch ID and reports whether a request was replayed, including the no-second-charge path.
- Card Vault queries are scoped to the authenticated user's UUID. The implementation uses a server-only Supabase client, so authorization and ownership scoping require focused regression tests.
- No redesign may bypass server-side authorization, RLS, RPC transactions, idempotency keys, balance deduction, immutable batch snapshots, QR generation, or restore/reprint paths.

### P1 — Navigation and product coverage
- The current Dashboard bottom navigation exposes only Home, Card Design/Printing, Card Vault and Logout.
- There are no current route files for customer management, agent management, subscription/billing management, rewards, router/device management screens, help center, academy/onboarding, settings, or operational activity logs.
- The Admin page presents tabs for subscriptions, devices and support, but the source renders placeholders for those areas.
- The product roadmap names several of these modules, but they must remain marked pending until actual routes, server behavior and tests exist.

### P1 — Admin trust and operational clarity
- Admin overview cards currently render hard-coded figures (150 users, 89 active, 234 devices); these are not live metrics and must not be presented as real business data.
- The Admin subscriptions and devices tabs are placeholders.
- The support panel includes an unverified email and a placeholder phone number. Do not expose these as real support channels.
- The client-side Admin `localStorage` redirect is redundant with the server-side proxy and should be removed when the page is rebuilt.

### P1 — Card Studio complexity
- `app/dashboard/print-cards/page.tsx` is approximately 135 KB and contains a large amount of page logic and inline presentation.
- The existing feature set must be decomposed into clear stages without losing behavior: card category/mode, network and profile, number generation, validity/capacity, time/expiry, optional copy, typography/colors, shape/frame/decor, template library, card/paper dimensions, batch save and print.
- The agreed four persisted modes must remain backward compatible: `plain`, `luxury`, `three-color`, `colored`.
- Only rectangle and square card geometries are approved. Circle, triangle and rounded-only shape options must not return.
- Live preview, QR, PDF, saved snapshots, retry/replay, batch history and reprint must remain consistent. The known gap between separate preview and PDF markup trees requires a later single-renderer refactor and regression coverage.

### P2 — Design-system consistency and accessibility
- The global stylesheet begins with blue/purple/gold tokens, while authentication uses cyan/purple/gold gradients and other pages contain independent inline color values.
- The root document is fixed to Arabic/RTL. English needs a complete locale and direction mechanism.
- Cairo is loaded but the global CSS still declares a system font stack, so typography is not consistently applied.
- The viewport disables user scaling. Revisit this for accessibility; do not trade zoom support for visual fit.
- Mobile CSS forces large input/button font sizes globally with `!important`; controls should instead use component-level sizing and consistent touch targets.
- Shared focus states, contrast, reduced-motion behavior, semantic landmarks, form errors and screen-reader labels need a page-by-page audit.

### Supabase schema and policy review (2026-12-07)
- Connected project: `jassas-net-card` (`kxjmzluxsmbyvjlvznwd`), PostgreSQL 17.11.0.002, status `ACTIVE_HEALTHY`.
- Current public tables: `users`, `subscriptions`, `mikrotik_devices`, `printed_cards`, `transactions`, `printed_card_batches`, `card_design_templates`. RLS is enabled on all seven tables.
- The current `pg_policies` inspection returned four owner-scoped policies for `card_design_templates`; it returned no public-schema policies for the other six tables. Those tables therefore remain inaccessible through ordinary authenticated Data API requests under RLS. Existing server routes use the server-only Supabase secret client and must explicitly scope every query to the authenticated user's UUID.
- The Card Studio template policies use `auth.uid() = user_id` for SELECT/INSERT/DELETE and both `USING` and `WITH CHECK` for UPDATE.
- The five-argument `create_printed_cards_batch` RPC is SECURITY DEFINER, uses a restricted search_path, validates the version-1 snapshot, card count, username correspondence and snapshot size, delegates to the idempotent charge/save function, locks the batch row, and prevents changing a saved snapshot. EXECUTE is not granted to anon or authenticated roles. Keep this RPC behind the authenticated server route; never call it from the browser.
- Supabase Security Advisor currently reports one warning: leaked-password protection is disabled. This is an Auth configuration item, not a code patch; it remains pending an explicit settings change.
- At audit time the database reported one user and one subscription; the other listed operational tables were empty. These are point-in-time counts, not fixed product assumptions.

## 4. Target information architecture

### Public/authentication
- Login
- Create account
- Verify email / callback feedback
- Forgot password
- Reset password
- Legal/privacy information (only after real content is approved)

### Main application
- Dashboard / overview
- Card Studio
- Card Vault / saved batches
- Customers
- Agents and roles
- Subscriptions and card allowance / balance
- MikroTik routers and connection status
- Activity and audit logs
- Rewards (only when its ledger and transaction rules are implemented)
- Help Center and Academy
- Settings, language, theme and account

### Administration
- Server-authorized admin overview with live, sourced metrics only
- Customers and account status
- Subscription and payment review
- Router/device operations with audited server authorization
- Support and operational health
- Admin audit trail

Every navigation destination must resolve to a real page or be explicitly marked unavailable; no fake metric, placeholder support contact or decorative nonfunctional action.

## 5. Unified design-system specification

### Brand and color
- Primary: deep royal navy/blue for structure and trust.
- Accent: warm metallic gold for emphasis and premium actions.
- Light surfaces: cool off-white / pale blue-grey with clear surface elevation.
- Dark surfaces: deep blue-black with readable elevated panels.
- Status colors: semantic success, warning, danger and informational tones; never use gold as a substitute for status.
- Gradients are reserved for hero/brand moments and selected premium card styles, not every panel.

### Typography
- Cairo as the primary Arabic typeface, with a robust system fallback.
- Clear scale for page title, section title, body, helper text, numeric KPI and compact metadata.
- Numeric card codes and identifiers use stable LTR isolation where required.

### Components
- App shell with compact top bar, contextual back action and consistent mobile bottom navigation.
- Page header, cards, metric tiles, segmented controls, tabs, search/filter, data list/table, status chip, dialog/sheet, empty/loading/error states, form field, confirmation and toast.
- One icon language using consistent inline SVG geometry and stroke weight.
- Consistent focus-visible, disabled, pressed and loading states.
- Minimum 44px touch targets; keyboard and screen-reader support.

### Responsive behavior
- Mobile-first single-column flow; no desktop assumptions in core tasks.
- Tablet/desktop may expand into two-column workspaces and denser tables.
- Preserve content order and RTL/LTR semantics across breakpoints.
- Respect reduced motion and system theme preference; persist explicit user theme choice.

## 6. Implementation plan and gates

### Phase 0 — Audit and guardrails (current)
- [x] Inspect repository tree and current production commit.
- [x] Inventory routes and primary server APIs.
- [x] Inspect authentication, Admin authorization, card batch RPC path and MikroTik fail-closed behavior.
- [x] Record initial UX and architecture audit.
- [ ] Run full local TypeScript/build/lint and Android visual checks; these cannot be inferred from GitHub source inspection.

### Phase 1 — Shared foundation
- Establish one token system, typography, icon primitives, buttons, fields, cards, navigation and light/dark theme.
- Add a real locale/direction mechanism before claiming English LTR support.
- Verify auth and dashboard visual behavior without changing Supabase flows.

### Phase 2 — Core daily workflows
- Redesign Dashboard.
- Redesign Card Vault and saved-batch details.
- Refactor Card Studio in bounded sections, retaining the current server API and snapshot compatibility.
- Verify create, charge, replay, restore, QR, PDF and reprint.

### Phase 3 — Missing business modules
- Define data contracts and RLS policies before building Customers, Agents, Subscriptions, Billing and Activity Log screens.
- Build real MikroTik device onboarding and commands only after secure server-side credential storage, role checks, input validation, audit logging and device tests.
- Do not invent data or expose unsupported payment/support channels.

### Phase 4 — Admin, help and onboarding
- Replace static admin metrics with server-sourced metrics and explicit loading/empty/error states.
- Implement Academy, Help Center and Settings from real content and persistent preferences.
- Implement Rewards only after the immutable ledger and idempotent awarding rules are ready.

### Phase 5 — Quality and release gate
- TypeScript, ESLint, production build.
- Auth/role/RLS/API regression tests.
- Financial idempotency and no-double-charge tests.
- Card snapshot restore, QR/PDF parity, batch history and reprint tests.
- Android viewport, keyboard, touch-target, RTL/LTR, dark/light and accessibility checks.
- Preview verification before any public production promotion.

## 7. Release and safety constraints

- Work on the canonical `production` branch only; do not create side branches.
- GitHub commits on this linked branch have recently produced Vercel deployments whose target is `null` and whose alias is the `git-production` preview hostname. Treat these as preview builds, not proof of public production promotion.
- Do not manually create a production deployment, promote a deployment, change domains, or alter Vercel production settings without explicit user approval.
- A successful source edit or preview build is not the same as verified runtime behavior.
- Do not mark a feature DONE until its implementation and relevant tests are evidenced.

## 8. Immediate next implementation tasks

1. Establish the shared visual foundation and apply it to authentication and Dashboard without changing auth/data behavior.
2. Replace the Admin page's misleading static UI with a server-sourced, role-aware experience; retain the existing proxy allowlist and keep MikroTik fail-closed.
3. Map and implement missing product routes only after checking existing database schema and RLS; do not invent schema or fake data.
4. Break the Studio redesign into testable modules while retaining its current API and snapshot contract.
