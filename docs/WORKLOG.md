# Jassas Net Card — Engineering Work Log

Last updated: 2026-11-28 (canonical production workflow and complete Studio page replacement)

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

## Confirmed Card Studio design direction
Mobile-first Arabic RTL Studio: compact back header, live card preview docked near the top, settings below, and section navigation that scrolls to the selected setting.

The four approved design modes, in this exact order and wording:
1. **كروت عادي** — clean and practical; no ornamental decoration or design colors. Simple separators and neutral text containers are allowed.
2. **كروت عادي فاخر** — premium frames, borders, shapes, separators and icons using restrained luxury colors, not a multicolor palette.
3. **كروت ملونه** — coordinated 3–4 color gradient with the decorative capabilities of the luxury mode.
4. **كروت ملونه فخمه** — full creative mode with selectable palettes, optional image background, frames, icons, shapes and effects.

Existing persisted style IDs remain backward compatible:
- `plain` → كروت عادي
- `luxury` → كروت عادي فاخر
- `three-color` → كروت ملونه
- `colored` → كروت ملونه فخمه

Do not rename persisted IDs without a migration. Existing print snapshots use version 1 and must continue to restore.

## Verified GitHub workflow
- ChatGPT GitHub connection is installed for `JassasSoft/jassasnetcard`.
- `production` is the approved canonical working branch for page updates.
- Repository default branch may still be `main`; do not switch the GitHub default branch or alter Vercel branch settings without explicit approval.
- Routine page updates are committed directly to `production` after complete-file inspection.

## Latest implementation on production
Updated `app/dashboard/print-cards/page.tsx`:
- Replaced the old ambiguous style buttons with four clearly named mode cards and descriptions.
- Plain mode now uses neutral colors and readable dark text, a flat frame, no watermark, and no decorative effects or focus glow.
- The full-color luxury mode now offers a local image background upload, with the same background helper used by live preview and PDF.
- Uploaded images are validated, resized/compressed to JPEG, and capped at 135 KB before being included in a saved batch template.
- Image data is stored once in the version-1 snapshot template (not duplicated in settings), restored with strict data-URL validation and a 200,000-character ceiling, and used by both live preview and PDF rendering.
- Existing persisted style identifiers, QR generation, server card creation, idempotency, batch restore and reprint flows remain in place.
- No database schema or API route was changed.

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
- The complete Card Studio page and its supporting typography/layout styles are now being consolidated on `production`.
- The server API route remains unchanged.
- Old version-1 snapshots without a background image remain valid; image is optional.
- Do not claim TypeScript, build, visual, or print tests have passed until run locally.

## Current status
- GitHub connector: **DONE — repository access verified**.
- Canonical production workflow: **APPROVED — direct page replacements, no side branches**.
- Four-mode selector: **IMPLEMENTED — pending local verification**.
- Plain-mode neutral rendering and contrast fixes for both light modes: **IMPLEMENTED — pending visual verification**.
- Full-color image background upload and snapshot restore: **IMPLEMENTED — pending mobile/PDF verification**.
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


## 2026-12-01 — Shared card renderer branch
- Created isolated branch `studio-unified-card-renderer` from `production`; no changes were made to `production`.
- Extracted the printable card HTML into one asynchronous `renderCardMarkup` function. Both the live preview and print/PDF export now call this same renderer, including QR generation, selected shape ratio, card effects, text styling, background image, and card content.
- Replaced the independently maintained React preview markup with the shared rendered markup and removed the obsolete preview-only renderer to prevent visual drift.
- Preserved the existing print-window workflow, batch save request, idempotency key, snapshot, and retry path.
- Validation is pending: run `git diff --check`, `npx tsc --noEmit`, and `npm run build` on the branch, then inspect rectangle/square previews and printed output on Android. No merge to `production` was performed.


## 2026-12-01 — Vertical studio flow and safe pre-charge preview
- Created isolated branch `studio-vertical-preview-flow` from `studio-unified-card-renderer`; production remains untouched.
- Removed the horizontal section stepper (identity/numbers/validity tabs and previous/next strip). The editor remains a vertical settings flow, while the two workspace modes (design and print) remain available.
- Removed the always-visible inline card preview. Added an explicit `معاينة التصميم` action in the workspace, available while working in design or print mode, opening a dedicated preview dialog that uses the shared `renderCardMarkup` renderer.
- Changed generated-batch flow: generating cards now opens a batch preview first. It renders up to six cards from the first sheet/page with their actual usernames and QR codes. The user must proceed to a separate final-confirmation step before `confirmAndPrint` can POST the batch to `/api/print-cards`; the existing idempotency key and save/print retry flow are retained.
- Added responsive dialog styles and vertical-flow styling. Validation pending: run `git diff --check`, `npx tsc --noEmit`, and `npm run build`, then verify preview dialogs and batch confirmation on Android. No production merge or customer deployment was performed.

- Extended the generated-batch preview with pagination: up to six cards per preview group, with previous/next navigation across the entire generated batch before final confirmation.

## 2026-12-02 — JASSAS SIGNATURE application-wide experience (preview branch)
- Created isolated branch `app-signature-redesign` from the reviewed `studio-vertical-preview-flow` baseline; production remains untouched and no deployment was triggered.
- Inspected the existing nine-page Canva source `Jassas Net Card Blueprint` (login/register, dashboard, card studio, tools, components, accessibility) and the separate app identity board. The nine-page blueprint remains the visual source; it was not overwritten.
- Added a shared responsive informational/legal page shell with Jassas branding, theme toggle, back navigation, mobile-first layout, and consistent footer links.
- Added Arabic routes: `/about`, `/privacy`, `/terms`, `/help`, `/academy`, `/mikrotik`, and `/rewards`.
- Added links to About, Privacy, Terms and Help on login, registration, password recovery and reset screens; added Academy, Help, About, Privacy, Terms, MikroTik and Rewards links to the dashboard.
- Improved auth mobile sizing and keyboard accessibility; restored browser zoom by changing viewport maximumScale to 5 and userScalable to true.
- Kept authentication and business APIs unchanged. MikroTik page accurately states direct commands are paused (the API currently returns 503). Rewards page accurately states the points ledger is not yet enabled and does not display mock balances.
- Figma connection currently reports a View seat; no editable Figma source URL/file key was available in the project context. Canva source was inspected and preserved; no claim is made that a Figma file was edited.
- Validation still pending: fetch branch in Termux, run `git diff --check`, `npx tsc --noEmit`, `npm run build`, and verify routes on Android. No production merge or deployment performed.

- Replaced the legacy `/admin` localStorage-only demo and hard-coded metrics with a server-rendered admin overview. Access now requires an authenticated Supabase user and a server-side `public.users.role = 'admin'` lookup; displayed metrics are live database counts. MikroTik command controls remain unavailable while the API returns 503.
- Read-only Supabase security review found RLS enabled but no policies on the six public tables (`users`, `subscriptions`, `mikrotik_devices`, `printed_cards`, `printed_card_batches`, `transactions`), plus leaked-password protection disabled. No database policies or Auth settings were changed in this UI branch. This is a release-blocking security workstream before enabling client-side table access or MikroTik administration.

- Latest preview branch head: `c10f69a59ee54f7fa433b472f1fd6542a243465e`.
- Vercel Preview build for that exact commit completed successfully: Next.js 16.4.6, optimized webpack compilation, TypeScript, static generation (20/20), and build traces. Preview deployment is READY.
- Added the complete dashboard light-theme overrides; the dark theme remains the royal-blue variant.
- Still pending: local Termux `git diff --check`/typecheck/build confirmation, Android visual and interaction testing, PDF/print verification, legal wording review, and remediation of the Supabase security findings. Production remains untouched.


## 2026-12-06 — Consolidated brand, PWA and Card Studio performance pass
Work was committed directly to the existing `app-signature-redesign` branch. No files were deleted and no production merge or deployment was triggered.

Implemented:
- Replaced the PWA install banner's inline cyan/purple styling with an accessible, branded install component. Added typed install-prompt handling, duplicate-install guard, install completion handling, and responsive actions.
- Updated the root layout metadata, Arabic application naming, viewport theme color, body class and service-worker registration formatting. Preserved browser zoom and service-worker update behavior.
- Added a shared JASSAS royal-blue/gold design token layer and aligned authentication, dashboard accents, informational pages, focus states, mobile interaction behavior and reduced-motion handling.
- Added responsive styling for the PWA installation prompt and large-batch print progress.
- Changed the card-count field to keep keystroke edits in a lightweight draft and commit the validated value on blur. This avoids rerendering the complete card preview/QR renderer for every digit typed.
- Changed PDF card rendering to yield to the browser every 20 cards and show progress, reducing long uninterrupted main-thread work during large batches.
- Preserved the existing batch snapshot, idempotency, save/charge and print retry pathways; no database/API or MikroTik behavior was changed in this pass.

Verification and release state:
- GitHub read-back confirms the updated files and commits are saved on `app-signature-redesign`.
- Latest local Android TypeScript/build results supplied by the user were from before this pass; they do not validate these new commits.
- Local `git diff --check`, `npx tsc --noEmit`, `npm run build`, Android keyboard/input tests, 1–10,000 card stress tests, PDF/print tests and visual review remain pending.
- No production deployment, branch merge or Vercel release was performed. Existing Vercel Preview readiness for an older commit does not verify the current branch head.
- MikroTik setup/reconfiguration remains a separate gated workstream. Do not enable destructive reconfiguration without explicit approval, verified backup, rollback path and a clear network-disruption warning.
