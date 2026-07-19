---
goal: PG77 Production V1 Full-Scope Launch
version: 2.0
date_created: 2026-07-19
last_updated: 2026-07-19
owner: PG77 Owner-Operator
status: 'In progress'
tags: [production, fintech, oroplay, rewards, identity, backoffice, compliance, rollout]
---

# Introduction

![Status: In progress](https://img.shields.io/badge/status-In%20progress-yellow)

แผนนี้เป็น source of truth เดียวสำหรับนำ `kitkom83-arch/FLING-STUKUTO_1` ไปสู่ PG77 Production V1 ที่เปิดใช้งานทั่วไปได้จริงในประเทศไทย ระบบจะไม่ถือว่าเสร็จจนกว่า Member, Admin/Backoffice, ฝากถอนอัตโนมัติ, immutable ledger, OroPlay, Promotions, Lucky Wheel, Code Center, Reward Wallet, SMS OTP, LINE, Telegram, password reset, remarketing consent, monitoring, security, compliance และ operations จะผ่านครบทุก gate

สถานะปัจจุบัน: **NO-GO**. Independent review ของ `796ac6523434e59d9b6830a953d9fd44256bfd51` → `1331a4daa7b4483b130532537d490df68777ae12` → `c0cf1a68917bf6ebcf054024b5987626df9fc275` ให้ผล FAIL จาก 3 HIGH findings: crash หลัง provider mutation อาจทิ้ง attempt ที่ `dispatch_started`; migration ที่ออกแล้วถูกแก้ย้อนหลัง; และ existing attempts ไม่มี deterministic `providerOrderNo` backfill

ลำดับบังคับ: `แก้ 3 HIGH → re-review PASS → disposable PostgreSQL G2 → complete capabilities → provider certification → staging/security/compliance/operations → closed beta → capped production → GA`

## 1. Requirements & Constraints

- **REQ-001**: GA ต้องรวมทุก capability ใน Introduction; ห้ามประกาศ complete ด้วย reduced MVP
- **REQ-002**: เงินใช้ fixed decimal สองตำแหน่ง ห้ามผ่าน binary floating-point `Number`
- **REQ-003**: Financial transition ต้อง atomic, idempotent, append-only และ reconcile จาก provider → PG77 transaction → ledger ได้
- **REQ-004**: Ambiguous provider mutation ห้าม retry อัตโนมัติ; ต้อง reuse canonical identity และ resolve ด้วย authoritative inquiry
- **REQ-005**: Issued migrations เป็น immutable history; schema correction ใช้ forward-only migration ใหม่
- **REQ-006**: Member/Admin blueprint ทุกเมนู field action status setting และ permission ต้องเป็น `IMPLEMENTED_AND_TESTED`; production ห้าม mock/dead action
- **REQ-007**: บัญชีหลัก unique ต่อ `siteId + phone_e164`; LINE/Telegram เป็น linked identities ของบัญชีเดิม
- **REQ-008**: Password reset ใช้ one-time short-lived token และ revoke sessions หลัง reset
- **REQ-009**: Remarketing consent แยก channel/purpose พร้อม opt-out, suppression และ audit
- **REQ-010**: Closed beta เป็นจุดแรกที่ใช้เงินจริง; ก่อนหน้านั้นใช้ fixture, sandbox หรือ seeded staging เท่านั้น
- **SEC-001**: Production fail closed เมื่อ persistence, governance, signature, identity, permission, kill switch หรือ reconciliation ไม่พร้อม
- **SEC-002**: ห้าม log token, password, Client Secret, OTP, full bank account, full phone, raw provider payload หรือ PII ที่ไม่จำเป็น
- **SEC-003**: Admin financial/reward/provider writes ต้องมี RBAC, recent MFA, reason, audit, maker-checker และ self-approval denial
- **SEC-004**: Callbacks ต้องตรวจ signature, timestamp, replay, idempotency, provider identity และ schema ก่อนเปลี่ยนการเงิน
- **CON-001**: แก้/ทดสอบเฉพาะ isolated project session; primary checkout เป็น read-only
- **CON-002**: ก่อน implementation lane ใหม่ต้องแจ้งผู้ใช้เปลี่ยน model และรอคำยืนยัน
- **CON-003**: Active lanes ไม่เกิน 3; schema/migration/financial files มี owner เดียว
- **CON-004**: DB, migration, paid SMS, external callbacks, provider traffic, VPS, deployment และเงินจริงต้องมี approval แยก
- **CON-005**: ใช้ Node `v22.23.1`, Prisma `6.19.3`, PostgreSQL `16`; ห้าม `npx` ดาวน์โหลด tooling
- **GUD-001**: ทุก gate เก็บ repository, branch, commit, config version, tests, evidence, approver, timestamps และ rollback target
- **GUD-002**: Gate fail ต้องหยุด downstream และแยก code/environment/provider/compliance failure
- **PAT-001**: ใช้ explicit state machine, DB transaction, unique constraints, durable lease, immutable evidence และ authoritative reconciliation

### Mandatory gate contract

| Gate | Entry | Exit | Stop immediately | Rollback evidence | Authority |
|---|---|---|---|---|---|
| `GATE-A` OroPlay correction | Review FAIL พร้อม 3 HIGH | Tests + Prisma ผ่าน; independent review มี 0 HIGH/CRITICAL | external access, migration rewrite, unsafe retry, unrecoverable stale state | baseline/correction commits, diff, tests | Owner starts lane; reviewer grants PASS |
| `GATE-B` PostgreSQL G2 | GATE-A PASS | Fresh/upgrade migration, concurrency, restart, reconciliation ผ่าน; duplicate=0; drift=THB 0.00 | checksum mismatch, orphan attempt, duplicate effect, missing recovery | DB snapshot, migration log, reset and cleanup proof | Owner explicitly approves DB execution |
| `GATE-C` Capability | GATE-B PASS | ทุก scoped capability implemented/tested; production mock=0; blueprint gap=0 | missing backend, permission bypass, unsafe money state | release commit, API matrix, schema/test report | Product owner + technical reviewer |
| `GATE-D` Provider | GATE-C PASS | Signed contracts, inquiry, reconciliation, kill switch ผ่าน; unknown outcome=0 | invalid signing, ambiguity retry, secret leak, kill-switch failure | provider evidence, IDs, balances, reconciliation | Owner approves each external run |
| `GATE-E` Staging | GATE-D PASS | E2E, security, performance, resilience, restore, incident drills ผ่าน | HIGH/CRITICAL, restore failure, isolation failure | release, backup, restore report, dashboards | Technical + operations sign-off |
| `GATE-F` Compliance | GATE-E PASS | PDPA, KYC/AML, provider, accounting/tax approvals recorded | missing lawful basis/control or accounting mismatch | signed checklists, data/retention/accounting maps | Accountable approvers |
| `GATE-G` Closed beta | GATE-F PASS | 20 allowlisted users, 7 days, drift=0, unknown=0, Sev-1/2=0 | duplicate movement, any unexplained drift, SLA breach, alert/kill failure | backup, release/config IDs, daily reconciliation | Owner activates and continues daily |
| `GATE-H` Capped production | GATE-G PASS | ≤100 users, 14 days, 5xx<0.5%, API P95≤500ms; financial criteria remain zero | threshold breach 15m, fraud/capacity/reconciliation failure | prior release, flags, PITR, traffic rollback | Owner approves each cap increase |
| `GATE-I` GA | GATE-H PASS | Public access; 30-day heightened monitoring; all features supported | unresolved HIGH/CRITICAL, expired certification, rollback unavailable | GA tag, evidence manifest, rollback release | Final written owner Go decision |

## 2. Implementation Steps

### Implementation Phase 1 — Correct three HIGH findings

- GOAL-001: Make OroPlay mutation crash-safe, preserve migration history and recover existing attempts.

| Task | Description | Completed | Date |
|---|---|---|---|
| TASK-001 | Create isolated correction session from `c0cf1a68917bf6ebcf054024b5987626df9fc275`; record repo, branch, HEAD, status. | | |
| TASK-002 | Update `src/game-provider-oroplay/oroplayGovernedTransferDispatch.js`, `src/services/oroplayTransferClaim.service.js`, `src/services/oroplayReconciliation.service.js` so expired stale `dispatch_started` becomes reconcilable after crash/restart and no second mutation occurs before authoritative resolution. | | |
| TASK-003 | Restore original `prisma/migrations/20260719000000_oro4_transfer_persistence/migration.sql`; add a new forward-only migration for missing compound indexes/constraints. | | |
| TASK-004 | Add a new forward migration that deterministically backfills `providerOrderNo`, verifies uniqueness, then enforces non-null/unique requirements without rewriting applied history. | | |
| TASK-005 | Extend `src/local-smoke-tests/oroplayRuntimeWiring.test.js` and `oroplayTransferPersistenceSmoke.test.js` for crash-after-mutation, persistence failure, stale lease, restart, legacy backfill and no-second-mutation. | | |
| TASK-006 | Run Node 22 syntax, targeted suites, repository-local Prisma format/validate/generate and diff checks; commit only scoped files. | | |
| TASK-007 | Run fresh independent read-only full-range review; GATE-A requires 0 HIGH/CRITICAL. | | |

### Implementation Phase 2 — Disposable PostgreSQL Gate 2

- GOAL-002: Prove migrations, concurrency, restart durability and reconciliation on disposable PostgreSQL 16.

| Task | Description | Completed | Date |
|---|---|---|---|
| TASK-008 | Prepare execution manifest with masked target, migrations, reset, snapshot, stop and cleanup procedures; obtain explicit approval. | | |
| TASK-009 | Apply migrations to empty DB and upgrade seeded pre-correction DB containing claimed, `dispatch_started`, `unknown_outcome` and legacy NULL identities. | | |
| TASK-010 | Execute parallel claim, duplicate callback, lease expiry, restart, persistence failure and reconciliation tests; assert one financial effect and one canonical identity. | | |
| TASK-011 | Verify checksums, forward history, FKs, indexes, backfill, constraints and reset reproducibility. | | |
| TASK-012 | Export sanitized evidence, destroy disposable resources and prove cleanup; pass GATE-B. | | |

### Implementation Phase 3 — Member and identity

- GOAL-003: Complete account access, recovery, linked identities and channel consent.

| Task | Description | Completed | Date |
|---|---|---|---|
| TASK-013 | Reconcile Member blueprint against routes/controllers/services/schema/UI; produce zero-gap field/action/API matrix. | | |
| TASK-014 | Implement SMS OTP in `src/services/otp.service.js` plus auth routes/controller and forward migration; hashed challenge, expiry, attempt limit, replay guard, per-site flag. | | |
| TASK-015 | Implement LINE OIDC and Telegram OIDC/PKCE or approved Bot linking in `src/services/lineIdentity.service.js` and `telegramIdentity.service.js`; validate state/nonce/issuer/audience/replay server-side. | | |
| TASK-016 | Implement `src/services/passwordReset.service.js` with hashed one-time token, expiry, single use, audit and session revocation. | | |
| TASK-017 | Implement `src/services/marketingConsent.service.js` with channel/purpose consent, opt-out, suppression and audit; linking never implies consent. | | |
| TASK-018 | Add offline/sandbox tests for limits, replay, collisions, reset, revocation and suppression. | | |

### Implementation Phase 4 — Automated money and ledger

- GOAL-004: Complete automated THB deposits/withdrawals with zero duplicate movement.

| Task | Description | Completed | Date |
|---|---|---|---|
| TASK-019 | Finalize states `created → pending_provider → confirmed | failed | expired | reversed` in existing money services/schema. | | |
| TASK-020 | Implement signed provider request/callback adapters with idempotency, unique provider transaction, replay guard, schema and durable receipt. | | |
| TASK-021 | Enforce beneficiary verification, cooling period, limits, risk, maker-checker, kill switch and atomic wallet/ledger/settlement. | | |
| TASK-022 | Implement provider ↔ PG77 transaction ↔ ledger reconciliation queue and operator resolution without direct balance edits. | | |
| TASK-023 | Pass concurrency, duplicate/late callback, timeout, reversal, retry-storm and accounting-equation tests with drift THB 0.00. | | |

### Implementation Phase 5 — OroPlay certification

- GOAL-005: Complete read-only through controlled Balance Transfer operations.

| Task | Description | Completed | Date |
|---|---|---|---|
| TASK-024 | Harden `OroplayProductionReadOnlyCatalogAdapter.js` and Level-1 runner to approved read-only allowlist, strict schema/bounds and sanitized evidence. | | |
| TASK-025 | Rework `OroplayControlledLaunchCheckAdapter.js` to verify game, user, approval, API allowlist, cumulative limit and kill switch before network. | | |
| TASK-026 | Dry-run L2 create/deposit≤THB10, L3 deposit/withdraw≤THB20, L4 launch/history/withdraw-all with certification loss≤THB100. | | |
| TASK-027 | Execute separately approved external levels; promotion requires reconciliation complete and unknown outcome=0. | | |

### Implementation Phase 6 — Rewards

- GOAL-006: Complete Promotions, Lucky Wheel, Code Center and Reward Wallet.

| Task | Description | Completed | Date |
|---|---|---|---|
| TASK-028 | Connect promotion eligibility, periods, claim/turnover limits and unique claim to Reward Wallet. | | |
| TASK-029 | Implement backend-authoritative wheel with atomic stock, probability snapshot, daily limit, idempotency and immutable evidence. | | |
| TASK-030 | Implement Code Center unique code, validity, member/campaign limits and atomic issuance. | | |
| TASK-031 | Apply ledger, reconciliation, reporting and dual control to real-value rewards. | | |
| TASK-032 | Pass race, replay, stock, expiry, permission, audit and Member/Admin reward parity tests. | | |

### Implementation Phase 7 — Backoffice and blueprint parity

- GOAL-007: Ensure every operational UI surface has governed backend behavior.

| Task | Description | Completed | Date |
|---|---|---|---|
| TASK-033 | Inventory every Admin menu/filter/field/action/modal/status/setting and map permission/API/service/schema/audit/test. | | |
| TASK-034 | Implement remaining member, money, bank, reward, provider, reconciliation, risk, consent and report operations under `/api/admin/...`. | | |
| TASK-035 | Complete RBAC negative matrix, recent MFA, reason, maker-checker, site isolation and immutable audit. | | |
| TASK-036 | Remove/fail-close every production mock, orphan menu and ungoverned action; pass GATE-C with blueprint gap=0. | | |

### Implementation Phase 8 — Integrated staging

- GOAL-008: Prove the complete system under realistic journeys, load and failures.

| Task | Description | Completed | Date |
|---|---|---|---|
| TASK-037 | Build immutable staging release and deploy to isolated staging DB/secrets/storage/queues/provider sandbox after approval. | | |
| TASK-038 | Run browser E2E for registration through deposit, rewards, OroPlay, withdrawal and all Admin approval/reconciliation flows. | | |
| TASK-039 | Run IDOR, privilege, MFA, session, CSRF/CORS, injection, replay, secret/PII and dependency security tests; accept 0 HIGH/CRITICAL. | | |
| TASK-040 | Load 100 concurrent users for 60m; non-provider P95≤500ms, P99≤1000ms, 5xx<0.5%. | | |
| TASK-041 | Run outage, restart, backlog, retry storm, kill switch, restore, rollback and incident drills; RPO≤15m, RTO≤60m. | | |

### Implementation Phase 9 — Compliance, infrastructure and operations

- GOAL-009: Establish authority and operational safety for public real-money traffic.

| Task | Description | Completed | Date |
|---|---|---|---|
| TASK-042 | Complete PDPA data map, lawful basis, notice, consent, DSR, retention/deletion and breach-response sign-off. | | |
| TASK-043 | Complete KYC/AML, sanctions, suspicious activity, financial limits and responsible-gaming controls. | | |
| TASK-044 | Complete provider certification and accounting/tax mapping; reconcile wallet, ledger, settlement and reward liability. | | |
| TASK-045 | Provision isolated production network/PostgreSQL/roles/secrets/backups/monitoring/domain/TLS only after explicit approval. | | |
| TASK-046 | Verify alerts for auth, money, provider, unknown outcome, drift, backlog, latency, 5xx, capacity and backup; assign incident owners. | | |
| TASK-047 | Produce signed GATE-E/GATE-F Go/No-Go evidence; any unresolved item means NO-GO. | | |

### Implementation Phase 10 — Rollout

- GOAL-010: Introduce real traffic gradually with immediate stop and rollback.

| Task | Description | Completed | Date |
|---|---|---|---|
| TASK-048 | Closed beta: ≤20 users, member deposits≤THB1,000/day, aggregate exposure≤THB20,000; reconcile daily for 7 days. | | |
| TASK-049 | Capped production: ≤100 users and aggregate exposure≤THB100,000; run 14 days under GATE-H thresholds. | | |
| TASK-050 | GA: immutable tag/evidence, final written Go, public access, retained kill switches and 30-day heightened monitoring. | | |

## 3. Alternatives

- **ALT-001**: Reduced MVP launch — rejected because owner requires all scoped features before GA
- **ALT-002**: PostgreSQL G2 before review PASS — rejected because HIGH findings can strand or duplicate financial effects
- **ALT-003**: Rewrite old migrations — rejected because it breaks migration history/checksums
- **ALT-004**: Retry ambiguous mutations — rejected because first mutation may have succeeded
- **ALT-005**: Immediate full launch — rejected because real-world financial/operational evidence requires staged exposure

## 4. Dependencies

- **DEP-001**: TASK-001–007 complete before PostgreSQL execution
- **DEP-002**: TASK-008–012 require explicit disposable DB approval and GATE-B PASS
- **DEP-003**: External SMS/LINE/Telegram/provider calls require approved sandbox credentials, callback URLs and execution approval
- **DEP-004**: Automated money requires approved Thai payment/payout provider signing, settlement reports and sandbox
- **DEP-005**: Production requires approved cost, domain, network, DB, secrets, backup and migration plans
- **DEP-006**: Closed beta requires application, provider, staging, security, resilience, compliance, accounting and operations PASS

## 5. Files

- **FILE-001**: `src/game-provider-oroplay/oroplayGovernedTransferDispatch.js` — crash-safe dispatch
- **FILE-002**: `src/services/oroplayTransferClaim.service.js` — claim, lease and stale recovery
- **FILE-003**: `src/services/oroplayReconciliation.service.js` — authoritative resolution
- **FILE-004**: `prisma/schema.prisma` and new forward-only migrations
- **FILE-005**: OroPlay runtime/persistence smoke tests
- **FILE-006**: Auth routes/controller plus new OTP, social identity, password reset and consent services
- **FILE-007**: Existing deposit, withdrawal, wallet, ledger, callback and reconciliation services
- **FILE-008**: OroPlay read-only and controlled adapters
- **FILE-009**: Promotions, wheel, code and Reward Wallet services/tests
- **FILE-010**: Admin routes/controllers/services/UI and permission tests
- **FILE-011**: Deployment, monitoring, backup, restore and incident artifacts after approval

## 6. Testing

- **TEST-001**: OroPlay crash/stale/restart/persistence/no-second-mutation regressions
- **TEST-002**: Fresh/upgrade PostgreSQL migration, backfill, constraint, concurrency and restart
- **TEST-003**: OTP/social/reset/session/consent/suppression
- **TEST-004**: Deposit/withdraw callback, idempotency, reversal, concurrency and ledger equation
- **TEST-005**: OroPlay contract, allowlist, level policy, unknown outcome and reconciliation
- **TEST-006**: Reward stock/limit/race/replay/audit
- **TEST-007**: Blueprint parity and RBAC negative matrix
- **TEST-008**: Full browser E2E
- **TEST-009**: Security, dependency, secret and PII scans
- **TEST-010**: Load, outage, restore, rollback, kill switch and incident drills
- **TEST-011**: Beta/production daily financial reconciliation

## 7. Risks & Assumptions

- **RISK-001**: Provider may lack authoritative final-state inquiry; mutation stays disabled until fail-closed policy is accepted
- **RISK-002**: Existing environments may have divergent migration checksums; inventory before upgrade is mandatory
- **RISK-003**: Solo owner/operator reduces segregation of duties; low caps, persisted approval, immutable evidence and external sign-offs compensate
- **RISK-004**: Provider contracts/pricing/availability may change; certification and kill switches must be renewable
- **RISK-005**: Missing legal/accounting approval blocks real-money launch
- **ASSUMPTION-001**: Production V1 currency is THB; timezone is `Asia/Bangkok`
- **ASSUMPTION-002**: Node 22.23.1, Prisma 6.19.3 and PostgreSQL 16 remain approved
- **ASSUMPTION-003**: Rollout caps are maximums; reducing is allowed, increasing requires new approval

## 8. Related Specifications / Further Reading

- Evidence commits: `796ac6523434e59d9b6830a953d9fd44256bfd51`, `1331a4daa7b4483b130532537d490df68777ae12`, `c0cf1a68917bf6ebcf054024b5987626df9fc275`
- Repository: `kitkom83-arch/FLING-STUKUTO_1`
- Independent review: FAIL with three HIGH findings recorded in checkpoint history
- Historical VPS/Azure notes remain evidence only and grant no execution authority
