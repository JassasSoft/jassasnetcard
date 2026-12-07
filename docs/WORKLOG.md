# Jassas Net Card — Engineering Work Log

Last updated: 2026-12-07 (first substantial redesign wave)

## 2026-12-07 — Initial full-product audit
- Audited the GitHub repository tree on the canonical `production` branch; latest implementation commit at this update: `474ac58598715158fac3cef7f02385d18a7533d2`.
- Expanded the route inventory from the original 9 user-facing pages to 15: added customer billing, MikroTik inventory, account settings, Help Center, Admin customer/agent directory and Admin finance ledger, with matching authenticated APIs.
- Inspected Supabase authentication flows and request proxy. The proxy has a server-side admin UUID allowlist; the Admin page's localStorage check is redundant, not the authoritative security boundary.
- Inspected Card Vault ownership scoping and the print batch API's RPC response checks, including replay/no-second-charge semantics.
- Confirmed MikroTik API is intentionally fail-closed with HTTP 503. Do not re-enable commands until secure server-side credentials, authorization, validation and audit logging are implemented.
- Found misleading hard-coded Admin metrics, placeholder subscriptions/devices/support tabs and unverified support contact details.
- Dashboard now links to Card Studio, Card Vault, billing, MikroTik inventory, settings and Help Center. Admin now links to customer/agent directory and finance ledger. Rewards, Academy and activity/audit logs remain unimplemented.
- Recorded the complete findings, target information architecture, design-system specification, implementation phases and release gates in `docs/PRODUCT_UX_AUDIT_2026-12-07.md`.
- Reviewed Vercel deployment records: recent Git deployments from `production` used `target: null` and the `git-production` preview alias. No manual production deployment or promotion was initiated.

### Additional Supabase audit and first implementation pass
- Inspected the connected Supabase project schema, RLS flags, public policies, migrations and Security Advisor.
- Confirmed seven public tables have RLS enabled. The policy listing showed owner policies only on `card_design_templates`; all other table access must remain through server-only routes with explicit authenticated-user scoping.
- Confirmed the five-argument card-batch RPC validates the version-1 snapshot and card/usernames, delegates idempotent charging, locks the saved batch, and rejects snapshot replacement. Its execute privilege is not granted to anon/authenticated roles.
- Recorded one Supabase Auth warning: leaked-password protection is disabled. No Auth settings were changed.
- Updated shared design tokens to a royal-blue/gold palette, made Cairo the global typeface, removed the global 18px mobile form override, and restored browser pinch-zoom by removing the viewport scale lock.
- Applied the shared visual skin to authentication, customer Dashboard, Card Vault and Admin while preserving their existing data flows.
- Replaced the Admin demo metrics and placeholder panels with a server-authorized aggregate endpoint and a live dashboard. The endpoint checks the authenticated user's UUID against `ADMIN_USER_IDS`, uses the server-only Supabase client, and returns counts only (no customer PII). The MikroTik integration remains explicitly marked paused.
- Vercel preview build for Admin skin commit `958e2f661f898d1c207423c10ccfb2a5e0265fad` completed with state `READY` at `https://jassasnetcard-6p37ztlig-jassas-soft-pro.vercel.app` (preview target, not public production). Build logs confirmed optimized compilation, TypeScript, static page generation and build tracing. Android visual verification and authenticated Admin API runtime verification remain pending.

### Current execution status
- [x] Repository and route inventory.
- [x] Initial product UX/architecture audit and Supabase schema/RLS review.
- [x] Shared design tokens, Cairo typography, auth visual refresh, focus-visible baseline and mobile zoom support.
- [x] Dashboard, Card Vault and Admin visual system rollout.
- [x] Card Studio category correction: normal cards strictly black-and-white; color cards have an independent system; template library moved directly below preview; duplicate mode controls removed.
- [x] New real customer pages: billing/transactions, read-only MikroTik inventory, profile settings and Help Center.
- [x] New real Admin pages: customer/agent directory and read-only finance ledger.
- [x] Server APIs use authenticated ownership scoping or admin allowlist; password hashes are not returned.
- [x] Currency labels in the translation dictionary corrected from EGP to SDG.
- [ ] Complete English translations and actual LTR runtime switching.
- [ ] Agent create/edit and role mutation (no separate agent table exists).
- [ ] Admin payment approval/subscription mutation workflows.
- [ ] Secure MikroTik device onboarding and RouterOS operations; POST intentionally remains 503.
- [ ] Rewards, Academy/onboarding and audit/activity logs.
- [ ] Card Studio componentization and single-source preview/PDF renderer.
- [ ] Authenticated runtime, Android visual, print/PDF, accessibility and security regression checks.

### Verification limitations
- GitHub source inspection is not a substitute for running the app.
- No TypeScript, ESLint, production build, real-device, browser accessibility or print-dialog test was run in this audit session.
- No live database mutations, card generation, balance deductions, MikroTik commands or production promotions were performed.

### Exact next tasks
1. Establish shared design tokens, typography, icon primitives and theme behavior.
2. Apply the foundation to auth and Dashboard while preserving Supabase behavior.
3. Replace misleading Admin metrics/placeholders with server-backed states; retain server-side admin allowlist and fail-closed MikroTik API.
4. Inspect database schema and RLS before creating new customer, agent, subscription, activity, help and settings modules.
5. Refactor Card Studio in testable sections without changing its RPC/snapshot contract.
6. Run all local checks from Android Termux and visually verify preview deployments before any public production promotion.

---

## Canonical project identity
- Product: Jassas Net Card / جساس نت كرت
- Brand: JASSAS SOFT PRO
- Repository: JassasSoft/jassasnetcard
- Production branch: `production`
- Canonical working branch: `production` (single working branch)
- Public app: https://jassasnetcard.vercel.app

## Continuity rule
This is the durable handoff point across ChatGPT Project chats, regular chats, and GitHub work sessions. Before continuing, read this file, `docs/PROJECT_ROADMAP.md`, `AGENTS.md`, and the latest target files on `production`. Update this log after each meaningful work session with completed work, verification, risks, and the exact next task.

GitHub is the source of truth for code. ChatGPT Project instructions and sources hold working context. Never assume a chat transcript is the only record of project state.

## User-approved working constraints
- User works from Android only; provide precise, copy-ready Termux steps when local testing is needed.
- Inspect before editing. Preserve existing work and data.
- `production` is the only working branch; do not create side branches for routine page updates.
- After reviewing the complete current page, replace the target page file with one complete, coherent implementation rather than accumulating scattered patches.
- Preserve existing behavior and shared styles; update supporting files only when required.
- Do not manually deploy or change Vercel settings without explicit approval.
- Preserve Supabase authentication, card creation, balance charging, idempotency, QR, PDF, batch history, restore, and reprint.
- No mock actions or fake success states.
- Do not merge or deploy without explicit approval.
- Report exactly what changed and what has or has not been tested.

## Current Card Studio design contract (supersedes earlier wording)
Mobile-first Arabic RTL Studio: compact back header, live card preview at the top, horizontal workspace/section navigation, then the Jassas template library and grouped controls. The template library is placed directly beneath the preview/navigation, not buried at the bottom of the settings list.

The four template categories:
1. **كروت عادي — مبسط**: pure white/black/greyscale only, economical and readable.
2. **كروت عادي — فاخر**: still strictly white/black/greyscale; premium frames, borders, Arabic ornaments and monochrome embossed/shadow effects. Gold, blue or any colored accent is not allowed in either normal-card category.
3. **كروت ملونة — مبسط**: independent coordinated color palettes and practical layouts.
4. **كروت ملونة — فاخر**: full color creative mode with selectable palettes, optional image background, frames and effects.

New template categories are persisted as `plain-simple`, `plain-luxury`, `color-simple`, and `color-luxury`. Both normal categories map to `cardStyle: plain`; color-simple maps to `three-color`; color-luxury maps to `colored`. The legacy `luxury` style remains accepted for older version-1 snapshots and must not be removed without a migration.

Do not break saved template records, the 12-template limit, version-1 print snapshots, idempotency, batch restore or no-second-charge reprint behavior.

## Verified GitHub workflow
- ChatGPT GitHub connection is installed for `JassasSoft/jassasnetcard`.
- `production` is the approved canonical working branch for page updates.
- Repository default branch may still be `main`; do not switch the GitHub default branch or alter Vercel branch settings without explicit approval.
- Routine page updates are committed directly to `production` after complete-file inspection.

## Previous Studio implementation baseline (superseded by 2026-12-07 redesign wave)
Updated `app/dashboard/print-cards/page.tsx`:
- Replaced the old ambiguous style buttons with four clearly named mode cards and descriptions.
- Historical note: the earlier plain mode was neutral/flat. The 2026-12-07 redesign now enforces pure monochrome across both simple and luxury normal-card categories.
- Full-color mode retains optional local image-background support through the existing shared background helper; the new category selection does not add image backgrounds to normal cards.
- Uploaded images are validated and compressed for card rendering. The custom template JSON snapshot does not currently persist the uploaded image field; do not claim image assets are included in saved personal templates.
- Print batch snapshots and custom saved-template JSON have different size/shape constraints; confirm the exact image field on restore/reprint before modifying the snapshot contract.
- Existing persisted style identifiers, QR generation, server card creation, idempotency, batch restore and reprint flows remain in place.
- This historical baseline did not change schema/API. The 2026-12-07 wave later added account/admin APIs while preserving the print-card RPC contract.

Current source blob SHA:
- `app/dashboard/print-cards/page.tsx`: `143503e3341492a3fb3d1df8ce922487e7e90eab`

Unchanged during this work:
- `app/globals.css`
- `app/api/print-cards/route.ts`

## Latest follow-up — 2026-12-01
Updated `app/globals.css` on `production`:
- Removed the obsolete active-step CSS that hid every settings group except the selected tab.
- Removed the conditional visibility rules for the template library and batch history.
- Kept the horizontal section navigation and anchor-based scrolling; settings now remain in one continuous vertical flow.
- Preserved the existing live preview sizing/sticky rules and the card rendering code.
- CSS-only change; no database, API, billing, snapshot or print logic changed.

Verification performed through GitHub read-back:
- The obsolete visibility block is absent.
- No `display:none !important` rules remain in the stylesheet.
- Full local TypeScript/build and Android visual verification are still pending; do not mark this change fully tested until those checks are run.

## Important implementation limitations / open risks
- Live preview and PDF still have separate markup trees. Palette, text styling and background-image logic are shared, but full single-source rendering is not yet complete.
- Only rectangle and square card shapes are supported; circle, rounded and triangle are retired.
- The new image background path has not yet been exercised in a real mobile browser or print dialog.
- The Card Studio remains a large monolithic client page with inline styles; modular component extraction and a single normalized preview/PDF renderer are still pending.
- The server API route remains unchanged.
- Old version-1 snapshots without a background image remain valid; image is optional.
- Do not claim TypeScript, build, visual, or print tests have passed until run locally.

## Current status
- GitHub connector: **DONE — repository access verified**.
- Canonical production workflow: **APPROVED — direct page replacements, no side branch**.
- Four-category template selector and top-positioned library: **IMPLEMENTED — pending Android verification**.
- Strict black-and-white rendering for both normal-card categories: **IMPLEMENTED — pending Android/PDF verification**.
- Full-color image background in live preview/PDF: **existing behavior retained — custom-template image persistence remains pending**.
- Preview/PDF single-source rendering: **PENDING**.
- Rectangle and square shape support: **IMPLEMENTED — pending visual verification**.
- TypeScript/build/mobile/print verification: **PENDING**.
- Pull request and merge: **NOT STARTED**.

## Exact next tasks
1. Sync `production` to Termux without resetting or overwriting the user's local working tree.
2. Run `git status --short` and `git diff --check`.
3. Run `npx tsc --noEmit` and `npm run build`.
4. Test the two category entry screen, four design modes, rectangle and square, preview, image background and PDF on Android.
5. Verify batch save, balance charging, idempotent retry, history, restore and reprint using safe test conditions; never use real customer balance without approval.
6. Keep all future page work on `production`; no side branch, merge or manual deployment.


## 2026-12-07 — Full-product redesign wave 1
- Directly updated the real application on `production`; no side branch and no demo/test route was created.
- Corrected Card Studio's normal-card contract: both simple and luxury normal templates now render strictly white/black/greyscale; color templates remain separate. Luxury monochrome effects use black/grey 3D and shadow treatments.
- Moved the existing database-backed template library directly below the preview/workspace navigation and removed the duplicate design-mode selector. Saved templates still use the existing `card_design_templates` table and 12-template cap.
- Refreshed authentication pages and the shared app shell with royal blue/gold styling, Cairo and matching light/dark surfaces.
- Added authenticated owner-scoped APIs and pages for billing, profile settings and MikroTik device inventory. MikroTik read-only GET is available; POST still fails closed with 503.
- Added Admin allowlisted APIs/pages for customer/agent directory and subscription/payment ledger. Both are read-only. `users.role` is the only current role source; there is no dedicated agents table.
- Added Help Center and Dashboard navigation links to all new real pages.
- Corrected English/Arabic translation dictionary currency labels to SDG.
- Vercel preview build for commit `fc81103f1af5accd857355582749e2f69242e307` compiled and passed TypeScript, page data collection and static generation. The latest implementation commit `474ac58598715158fac3cef7f02385d18a7533d2` completed Vercel optimized compilation, TypeScript, page-data collection and 19 static page generations, and reached deployment state `READY` as a preview.
- No manual production promotion, customer data mutation, card charge, device command or database schema migration was performed.
- Android visual review and authenticated runtime/print tests remain pending.

- Extracted the active application redesign layer into `app/styles/design-system.css`, imported after `app/globals.css`; this separates new styles from the legacy base stylesheet.
- Tightened Admin finance user lookup to the IDs referenced by the latest 200 financial rows.
- Cleared stale template selection on category changes and made each of the four category effects deterministic.
- Final preview deployment: `https://jassasnetcard-km9rb24ac-jassas-soft-pro.vercel.app` (READY, target preview; no public production promotion).
