# PROJECT PLAN

## Project Overview
- Static Backoffice Demo (frontend-only)
- Core files: `index.html`, `style.css`, `app.js`, `README.md`
- Purpose: mock workflow for backoffice operations while waiting for real API/backend integration

## Current Status
- Promotion form + calculator + preview flow implemented in mock mode
- Promotion game picker now writes `gameSelection` and `resolvedGames` back into promotion form/record state
- Validator, right-side check panel, preview, and calculator are aligned to the same promotion game selection source
- Modal stack behavior and unsaved-change guard are active in current frontend flow
- Bank mock flow has started for deposit/withdraw statement and bank management pages
- Deposit mock flow has started for ledger deposit list and add-deposit modal flow
- Withdraw mock flow has started for ledger withdraw list and capital top-up flow
- Wallet / Ledger / Audit Log mock has started
- Some deposit / withdraw / bank-account / capital-topup actions are now connected to central ledger and audit mock state
- Reward Inbox / pending reward mock has started for free-credit, bonus, and referral claim flow
- Some credit / bonus / referral actions are now routed through pending reward state before member claim
- Code Center / Redeem Code mock has started
- Code Center currently supports mock frontend-only flow for free-credit, diamond, lucky box, coupon, challenge code, turn-increase, and turn-reduce code campaigns
- Member Reward Wallet has started for coupon inbox / reward inbox / box inventory / diamond wallet / challenge mission center
- Deposit / Withdraw / Bank mock flow has started to use the same central wallet / ledger / audit state
- System Deposit / Withdraw Settings mock has started and now acts as a central source for cashflow rules
- Dashboard / Reports have started reading from real mock state instead of hardcoded summary numbers, with the main Dashboard restored on top of the existing front-page structure
- There is still no real API, no real database, no real bank connection, and no real payment gateway

## Phase Roadmap
- Phase 1: Stabilize promotion workflow and modal behavior (completed in mock scope)
- Phase 2: Consolidate game selection state and validation consistency (in progress)
- Phase 3: Improve cross-module consistency and prepare API-ready contract mapping
- Phase 4: Integrate real API/backend (pending, out of current scope)

## Module Checklist
- [x] Promotion form (mock)
- [x] Promotion calculator / preview (mock)
- [x] Promotion game picker (mock)
- [x] Modal stack + child modal return flow
- [x] Bank pages mock scaffold
- [x] Deposit ledger mock scaffold
- [x] Withdraw ledger mock scaffold
- Wallet Ledger mock: 🟡
- Audit Log mock: 🟡
- Code Center / Redeem Code mock: 🟢
- Member Reward Wallet mock: 🟡
- Deposit / Withdraw / Bank mock: 🟡
- Real backend/database: ⬜
- Game API: ⏳
- [ ] API contract wiring
- [ ] Backend persistence

## Mock / Waiting API
- All current logic is frontend-only mock state
- No real API calls, no backend persistence, no database integration
- No real bank integration and no payment gateway integration
- Code Center is frontend-only mock and is not connected to a real redeem API
- Member Reward Wallet / Reward Inbox / Coupon / Box Inventory / Diamond Wallet are frontend-only mock
- Deposit / Withdraw / Bank / Withdraw Validation are frontend-only mock
- System Deposit / Withdraw Settings are frontend-only mock
- Dashboard / Reports are frontend-only mock and export is still mock-only
- Game/provider/category data are mock data in `app.js`
- Validation and calculation are mock logic pending backend rules
- Challenge reward payout is still mock and is only marked as pending withdraw in frontend state
- Promotion selector in Code Center reads from the current promotion mock list in `ตั้งค่า > ตั้งค่าโปรโมชั่น`
- There is still no real API, backend, database, bank API, or game API connection for cashflow state

## Next Tasks
- Link ledger entries to activity / reward modules more broadly
- Add mock admin permission / RBAC layer
- Prepare real database schema and backend contract mapping for wallet / ledger / audit log
- Continue stabilizing cross-module handlers against the large `app.js` event stack
- Continue stabilizing code-based turn increase / turn reduce / challenge-code flow in `สร้างโค้ด`
- Keep member reward wallet mock aligned with Code Center without changing the validated Code Center flow unnecessarily
- Keep deposit / withdraw / bank mock aligned with wallet / ledger / audit helpers so later API wiring can replace the same contract
- Keep dashboard / report helpers aligned with the same finance state so API wiring can swap the source later without changing page flow

## Change Log
- 2026-05-01: Created central project planning file `PROJECT_PLAN.md` at root project level
- 2026-05-01: Initialized roadmap/checklist/status for static mock workflow tracking
- 2026-05-01: Consolidated promotion game selection persistence through `gameSelection` and `resolvedGames`
- 2026-05-01: Updated promotion validator/check panel/preview/calculator to read from the same game-selection source
- 2026-05-01: Started bank mock flow for deposit statement, withdraw statement, manage accounts, and SMS statement pages
- 2026-05-01: Started ledger deposit mock flow with central summary state and manual add-deposit modal
- 2026-05-01: Started ledger withdraw mock flow with approve/cancel/detail actions and capital top-up modal
- 2026-05-01: Started Wallet / Ledger / Audit Log mock page under `รายการเดินบัญชี > จัดการเครดิต`
- 2026-05-01: Added central wallet summary, ledger entries, and audit log mock state
- 2026-05-01: Linked add-deposit, approve-withdraw, add-deposit-account, cancel-withdraw, and capital-topup flows to ledger/audit mock entries
- 2026-05-01: Confirmed current scope still has no real API, no real database, no real bank connection, and no real payment gateway
- 2026-05-01: Switched free-credit, bonus, and referral mock flow from direct credit to Reward Inbox / pending reward flow
- 2026-05-01: Added member-side mock claim flow with promo/turnover blocking and reward claim audit trail
- 2026-05-01: Added note that code-based turnover adjustment will move to `สร้างโค้ด` in the next phase
- 2026-05-01: Added Reward Inbox section into member detail page for direct reward claim/cancel testing
- 2026-05-01: Added member claim mock flow and shortcut button to jump to reward section in member detail
- 2026-05-01: Added `ดูสมาชิก` action from reward inbox table to open member detail directly
- 2026-05-01: Added Code Center / Redeem Code mock page with campaign list, generated code table, and redeem log
- 2026-05-01: Linked member code redeem mock flow to pendingRewards / ledgerEntries / auditLogs
- 2026-05-01: Added customer-group eligibility into Code Center campaign form and redeem validation
- 2026-05-01: Refined Code Center reward types to free-credit / diamond / coupon / lucky-box / challenge-code / turnover-discount
- 2026-05-01: Split redeem flow so diamond enters wallet immediately while other code rewards go to Reward Inbox first
- 2026-05-01: Added challenge-code pending reward / claim flow and localStorage persistence for key mock finance state
- 2026-05-01: Added Code Center game selection for free-credit using the same picker model as promotion configuration
- 2026-05-01: Added direct wallet/inventory flow for diamond and lucky box code redemption
- 2026-05-01: Linked challenge code to multiple eligible promotions and blocked usage after bet started
- 2026-05-01: Added frontend-only mock mission completion and pending-withdraw challenge reward state
- 2026-05-01: Added turn-increase / turn-reduce code flow to Reward Inbox before claim
- 2026-05-01: Switched Code Center promotion selector to current promotion mock rows from `ตั้งค่า > ตั้งค่าโปรโมชั่น`
- 2026-05-01: Added pre-bet validation for turn-increase / turn-reduce / challenge code against active promotion match
- 2026-05-01: Started Member Reward Wallet center in member detail for credit / diamond / coupon / reward inbox / box inventory / challenge mission / reward history
- 2026-05-01: Added shared helper flow for reward display status, claim/cancel reward, and lucky-box open action
- 2026-05-01: Confirmed Member Reward Wallet remains frontend-only mock without API/backend/database or real-money integration
- 2026-05-01: Started Deposit / Withdraw / Bank mock center using central `depositRequests / withdrawRequests / bankAccounts / memberWallets / ledgerEntries / auditLogs`
- 2026-05-01: Added withdraw validation helpers and member-side mock withdraw control/history
- 2026-05-01: Connected `ตั้งค่า > ตั้งค่าระบบ` to central `systemDepositSettings / systemWithdrawSettings` mock state with localStorage persistence
- 2026-05-01: Switched `canWithdraw` to read min/max/enabled flags from withdraw settings mock instead of hardcoded values
- 2026-05-01: Switched deposit method selection/validation to read from deposit settings mock instead of hardcoded channel options
- 2026-05-01: Confirmed deposit / withdraw / bank flow still has no real bank API, no database, and no game API integration
- 2026-05-01: Restored the original Dashboard front-page structure and inserted dynamic summary/latest sections from real mock state such as depositRequests, withdrawRequests, memberWallets, ledgerEntries, auditLogs, pendingRewards, and codeCenter
- 2026-05-01: Added a hotfix restore pass for route/render mappings after Dashboard/Reports overrides affected existing page renderers and caused real pages to fall back to static placeholder

## Latest Status
- Code Center now stores `gameSelection / resolvedGames` for free-credit campaigns and pending rewards
- Diamond code redeems now enter wallet immediately and lucky box code redeems now enter member box inventory immediately
- Turn increase / turn reduce code now redeem into pending rewards first, require a matching active promotion from the current promotion mock list, and are blocked once betting has started
- Challenge code now requires eligible promotions from the current promotion mock list, can only be applied after receiving a matching promotion, and is blocked once betting has started
- Member detail now exposes a central mock reward wallet covering coupon inbox, reward inbox, diamond wallet, lucky-box inventory, challenge missions, and reward history
- Member detail now also exposes cash wallet / active promotion / turnover / withdraw-check controls and deposit-withdraw history
- Withdraw validation mock now checks balance, active promotion, turnover, pending rewards, bank verification, min/max per request, and daily withdraw limit
- Withdraw validation now also reads `withdrawEnabled / webWithdrawEnabled / minWithdraw / maxWithdrawPerTime / maxWithdrawPerDay` from settings mock
- Deposit method availability and min/max validation now read from settings mock in `ตั้งค่า > ตั้งค่าระบบ`
- Dashboard now keeps the original front-page layout while exposing real mock summaries, and reports expose real mock summaries for deposit-withdraw, wallet-credit, reward-code, and audit modules
- Route/render hotfix now restores the original page renderer map for existing modules and keeps dynamic Dashboard/Report summary only in places that do not replace prior working pages
- Current implementation is still frontend-only mock
- There is still no real API
- There is still no real database
- There is still no real bank API
- There is still no real game API integration
- There is still no real withdraw integration
