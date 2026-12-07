# Jassas Net Card — Project Roadmap

Last updated: 2026-12-07

## Current product audit
- Full initial repository and UX audit: [docs/PRODUCT_UX_AUDIT_2026-12-07.md](./PRODUCT_UX_AUDIT_2026-12-07.md)
- Latest source update: `474ac58598715158fac3cef7f02385d18a7533d2`
- Current phase: Phase 0 audit completed; first shared-design and real-module implementation wave is in place. Visual/runtime verification and several business modules remain pending.
- Verified current state: Admin overview is server-backed; customer/agent directory and finance ledger are read-only; billing, profile settings, Help Center and read-only MikroTik inventory routes now exist. MikroTik command POST remains fail-closed with 503. There is no separate agent table.
- Do not mark unimplemented roadmap modules as done.

## Project identity
- Product: Jassas Net Card / جساس نت كرت
- Service brand: JASSAS SOFT PRO
- Repository: JassasSoft/jassasnetcard
- Production branch: production
- Canonical working branch: production (single working branch; no side branches for page updates)
- Stack: Next.js 16, React 19, Supabase, MikroTik RouterOS
- Primary interface: Arabic RTL, with English LTR option
- Light theme: calm, cool, readable colors
- Dark theme: royal blue

## Working rules
- Preserve existing working features and uncommitted changes.
- For an approved page update, inspect the complete current page and replace that page file with one complete, coherent implementation; avoid accumulating scattered patches.
- Keep each page release coherent and self-contained; update shared styles only when required by the page implementation.
- Do not add dependencies unless there is a clear need.
- Back up important files before editing.
- Keep final project backups outside the repository.
- Verify changes with git status, git diff --check, TypeScript and production build.
- Apply user-approved code updates directly to production; do not create side branches or manually trigger deployments without explicit approval.

## Approved product features

### 1. Shared design system
- Consistent visual identity, typography, spacing and component styles.
- Unified lightweight icon system.
- Responsive Arabic RTL and English LTR layouts.
- Calm light theme and royal-blue dark theme.
- Smooth, lightweight transitions and accessible controls.
- Clear loading, empty, success and error states.
- Fast performance on mid-range Android devices.

### 2. Navigation and customer experience
- Dashboard
- Card Design and Printing
- Jassas Card Vault
- MikroTik
- Jassas Rewards
- Jassas Academy
- Help Center
- About
- Keep logout and account actions accessible.
- Provide clear back navigation.

### 3. Jassas Academy and onboarding
- First-login welcome tour, shown after successful authentication.
- Six tour stations: Dashboard, Card Design, Card Vault, MikroTik, Rewards, Support.
- Start, skip, next, previous and resume controls.
- Save tour progress and completion persistently.
- Reopen the tour from Help Center.
- Tutorials, FAQs, search and contextual page explanations.
- Optional screenshots and videos.

### 4. About and Help Center
- Brand story, mission and product features.
- JASSAS SOFT PRO services.
- Support channels and contact details after verification.
- Privacy, terms, version and release notes.

### 5. Jassas Rewards
- Award points only after successful server-confirmed card creation.
- Printing and reprinting do not earn points.
- Reward cards must not generate additional points.
- Rewards: free cards, discounts and additional services.
- Use a secure, immutable points ledger and idempotent transactions.
- Keep reward cards in a separate wallet from paid subscription balance.
- Suggested reward tiers remain proposals until explicitly approved.

### 6. Jassas Card Vault
- Generate and save cards without immediate printing.
- Charge card balance once, at successful creation.
- Print or reprint saved cards without another balance charge.
- Support single-card and batch printing.
- Search and filter by card number, status and date.
- Display QR and card number for customer delivery.
- Track creation, printing, delivery and usage separately.
- Proposed states: available, reserved, delivered, used, expired.
- Keep print logs and reprint reasons.
- Do not treat card creation time as actual print time.

### 7. Card Design and Print Studio
- Nine approved sections:
  1. Network identity and profile
  2. Card number generation
  3. Duration and capacity
  4. Time and expiry
  5. Optional text
  6. Fonts and colors
  7. Shapes, borders and decorations
  8. Templates and design styles
  9. Card size, layout and printing
- Card shapes: rectangle and square only. Do not reintroduce circle, rounded, or triangle shapes.
- Four template categories: كروت عادي مبسط، كروت عادي فاخر، كروت ملونة مبسطة، كروت ملونة فاخرة. Both normal categories map to the monochrome `plain` rendering; legacy `luxury` remains accepted only for older snapshots.
- Both normal-card categories (simple and luxury) are strictly white/black/greyscale. Luxury adds monochrome frames, ornaments and embossed/shadow effects only; no gold/blue or other colored accent. The separate colored categories use coordinated palettes, backgrounds, gradients and effects.
- Keep persisted style IDs backward compatible: plain, luxury, three-color and colored.
- Functional frames, borders, colors and typography.
- Save designs, templates, reset section, undo and redo.
- Show and hide card elements.
- Local autosave.
- Shared palette, text-style and background-image helpers for preview and PDF; finish a single normalized renderer so both outputs cannot drift.
- Preserve QR, Supabase saving, balance charging and print retry.
- Preserve existing uncommitted work in the print page and global CSS.

### 8. Security and reliability
- Server-side authentication and role authorization.
- Never trust localStorage for administrator permissions.
- Verify authorization on every privileged API.
- Validate inputs on the server.
- Prevent duplicate card creation and duplicate charging.
- Use transactional database operations.
- Protect MikroTik credentials and administrative operations.
- Handle concurrent requests and failures safely.
- Optimize rendering and network requests.
- Test mobile usability and accessibility.

## Implementation sequence
1. Preserve the current working tree and document the project.
2. Audit authentication, administrator roles and privileged APIs.
3. Establish shared design tokens, icons, navigation and theme behavior.
4. Build Academy, Help Center and About.
5. Implement first-login onboarding and saved progress.
6. Implement Rewards database logic and secure server APIs.
7. Implement Card Vault and storage-only card creation.
8. Complete the four Card Studio design modes, image backgrounds, true shape geometry, and single-source preview/PDF rendering.
9. Run full security, mobile, performance and production-build checks; merge only after review.

## Current production workflow
- `production` is the only canonical working branch.
- Page updates are delivered as complete replacements of the target page file, not a trail of isolated edits.
- Keep the working tree synchronized with `git switch production` and `git pull --ff-only origin production`.
- Preserve server APIs, Supabase transactions, balance charging, idempotency, QR, PDF, batch history, restore and reprint behavior.
- Do not create side branches for routine page updates.
- Linked Vercel deployment records inspected on 2026-12-07 were Git-sourced from `production`, had `target: null`, and used a `git-production` preview alias. Continue to avoid manual production promotion and verify each preview before release.

## Status convention
- APPROVED: product direction confirmed.
- PROPOSED: details still need approval.
- PENDING: not implemented or not verified.
- DONE: implemented and tested.


## Implementation update — 2026-12-07
- Shared design system applied to authentication, Dashboard, Card Vault, Card Studio and Admin: royal blue/gold, Cairo, light/dark surfaces, focus states and mobile zoom support.
- Card Studio now has two true systems: normal cards are black-and-white only (simple/luxury), colored cards use separate color palettes/backgrounds/effects. Template library moved beneath the preview and duplicate mode selector removed.
- Added real data-backed customer billing, profile settings, Help Center and read-only MikroTik inventory.
- Added allowlisted Admin customer/agent directory and subscription/payment ledger. These are read-only until secure mutation and audit workflows are designed.
- Remaining: complete English LTR integration, agent CRUD/role governance, payment approvals, secure RouterOS connection/command workflow, Rewards, Academy, activity logs, Studio renderer refactor, and full Android/print/runtime regression.
- No public production promotion was initiated.

- Shared brand layer is now isolated in `app/styles/design-system.css`, imported after legacy base styles.
- Latest verified Vercel preview for implementation commit `474ac58598715158fac3cef7f02385d18a7533d2` reached READY; public production was not promoted.
