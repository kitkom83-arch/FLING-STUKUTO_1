# OroPlay Phase 1 WIP Backup Handoff

## Checkpoint status

- Status: **WIP backup checkpoint**
- Production status: **NO-GO**
- Repository: `kitkom83-arch/FLING-STUKUTO_1`
- Baseline commit: `c0cf1a68917bf6ebcf054024b5987626df9fc275`
- Branch: `kitkom83-arch-oroplay-safety-correction`
- Safety implementation commit: `cbfc4f8fe1dc0f737012cf1a32f879ead7b44212`
- Source-of-truth plan: `plan/production-full-launch-v1.md`
- Plan source SHA-256: `845ce6ce3ca791f470a6b9c0b7be4e92ba09822eb06c38377f43b4c048f7cbe2`
- Plan repository SHA-256: `845ce6ce3ca791f470a6b9c0b7be4e92ba09822eb06c38377f43b4c048f7cbe2`
- Plan copy status: byte-for-byte equal; retains `status: In progress` and Production `NO-GO`

The implementation changes and offline evidence described below are present. This document does not declare Phase 1 accepted or production-ready. Formal independent acceptance and the separately approved PostgreSQL gate remain pending.

## Branch contents

The safety implementation commit changes these files:

- `plan/production-full-launch-v1.md`
- `prisma/migrations/20260719000000_oro4_transfer_persistence/migration.sql`
- `prisma/migrations/20260721000000_oroplay_forward_unique_bindings/migration.sql`
- `prisma/migrations/20260721010000_oroplay_attempt_provider_order_no_enforcement/migration.sql`
- `prisma/schema.prisma`
- `src/db-safety-tests/oroplayTransferPersistencePlan.js`
- `src/db-safety-tests/oroplayTransferPersistenceRehearsal.js`
- `src/game-provider-oroplay/oroplayProductionComposition.js`
- `src/local-smoke-tests/oroplayRuntimeWiring.test.js`
- `src/local-smoke-tests/oroplayTransferPersistenceSmoke.test.js`
- `src/services/oroplayReconciliation.service.js`
- `src/services/oroplayTransferClaim.service.js`

This backup checkpoint additionally adds:

- `plan/oroplay-phase1-handoff.md`

## Completed implementation work

1. Added locked stale `dispatch_started` recovery that transitions an expired attempt to durable reconciliation state without invoking provider mutation transport.
2. Wired production reconciliation to perform stale recovery before authoritative provider inquiry.
3. Preserved the irreversible dispatch boundary: only `claimed` may cross to `dispatch_started`, and an expired lease does not authorize redispatch.
4. Restored the original issued bytes of `20260719000000_oro4_transfer_persistence/migration.sql`.
5. Left issued migration `20260720000000_oroplay_attempt_provider_order_no/migration.sql` unchanged.
6. Added forward-only migrations for displaced unique bindings and deterministic legacy `providerOrderNo` backfill/enforcement.
7. Updated the Prisma schema so `OroplayTransferAttempt.providerOrderNo` is required after the forward migration sequence.
8. Added offline regressions for crash-after-mutation, stale lease recovery, restart recovery, no second mutation, concurrent recovery, canonical identity durability, exact two-decimal values, migration history, backfill shape, and disconnected rehearsal behavior.
9. Copied the complete source-of-truth production plan into the repository without changing its bytes.

## Work not accepted or not executed

1. Phase 1 has not received formal independent reviewer sign-off against the complete baseline-to-checkpoint range. A final read-only staged review reported no significant issue, but it is not recorded here as formal gate authority.
2. PostgreSQL Gate 2 has not been executed. No fresh migration, upgrade migration, real constraint inspection, concurrent database run, restart run, or reset/cleanup proof exists.
3. Existing environments have not been inventoried for migration checksums. An environment that applied the previously altered historical migration may require explicit migration-history remediation.
4. No external provider inquiry or certification was performed. Authoritative inquiry behavior remains subject to separately approved provider certification.
5. No deployment, merge, production configuration, real-money run, or production gate was performed.
6. All downstream capabilities and gates in `plan/production-full-launch-v1.md` remain incomplete.

## Three HIGH findings and current disposition

### HIGH-1: crash after provider mutation can strand `dispatch_started`

Implementation disposition: addressed in code and offline regression coverage, pending formal acceptance and database proof.

- Durable `dispatch_started` is treated as the irreversible mutation boundary.
- Timeout, crash, restart, stale lease, or ambiguous transport outcome must never authorize another mutation for the same attempt.
- Expired `dispatch_started` recovery uses durable locks, keeps the user guard active, and moves the attempt to `unknown_outcome`.
- Recovery performs no provider mutation.
- Reconciliation proceeds through authoritative provider inquiry using the original durable provider identity.

### HIGH-2: issued migration history was rewritten

Implementation disposition: addressed in the branch, pending environment checksum inventory.

- `20260719000000_oro4_transfer_persistence/migration.sql` is restored to its original issued content.
- Required unique indexes are introduced in a new forward-only migration.
- Issued migrations must not be edited, reordered, deleted, or replaced.

### HIGH-3: legacy attempts lack deterministic `providerOrderNo`

Implementation disposition: addressed in forward SQL and offline assertions, pending PostgreSQL upgrade proof.

- A forward migration deterministically derives canonical identity from durable attempt intent.
- Exact two-decimal amount text is part of identity derivation.
- The migration explicitly rejects invalid, colliding, noncanonical, and unbackfillable rows.
- Uniqueness and non-null semantics are enforced only after validation and backfill.

## Required invariants

1. Provider mutation retry count is always zero.
2. Only a durable `claimed` attempt may enter `dispatch_started`.
3. `dispatch_started` is never reset to a redispatchable state.
4. Lease expiration enables reconciliation only, never provider mutation.
5. Stale recovery must hold the established durable lock order and must not release the active user guard.
6. Recovery and reconciliation must reuse the same canonical `providerOrderNo`.
7. Ambiguous or unavailable inquiry remains fail-closed in `unknown_outcome`.
8. Terminal resolution requires authoritative evidence and an allowed state transition.
9. Financial values remain exact two-decimal strings/decimals; JavaScript binary floating-point `Number` is rejected at money boundaries.
10. Issued migrations are immutable. Corrections are forward-only.
11. Persistence, governance, identity, signature, permission, kill-switch, or reconciliation unavailability denies mutation.
12. No in-memory production fallback, broad catch, silent failure, or unsafe type bypass may weaken these rules.

## Validation evidence at backup time

Environment:

- Node: `v22.23.1`
- Repository-local Prisma CLI: `6.19.3`
- Repository-local `@prisma/client`: `6.19.3`

Safe offline results:

- `node --test src/local-smoke-tests/oroplayRuntimeWiring.test.js src/local-smoke-tests/oroplayTransferPersistenceSmoke.test.js`: **38 passed, 0 failed**
- `node src/local-smoke-tests/oroplayTransferPersistenceContractSmoke.js`: **25 passed, 0 failed**
- `node src/local-smoke-tests/oroplayTransferPersistenceServiceSmoke.js`: **25 passed, 0 failed**
- `node src/db-safety-tests/oroplayTransferPersistencePlan.js`: **PASS, 16 cases; Gate 2 pending; no connection attempted**
- Repository-local `prisma validate`: **PASS**
- Repository-local `prisma generate`: **PASS**, generated client `6.19.3`

Prisma validation used a non-routable placeholder `DATABASE_URL` only in process memory because schema parsing requires the variable. Validation and generation did not connect to a database.

Not run:

- `src/db-safety-tests/oroplayTransferPersistenceDbSuite.js`
- Any database migration command
- Any external provider request
- Any deployment, paid service, or real-money operation

## Required acceptance gates

### Gate A: OroPlay correction

Current status: **pending formal acceptance**.

Required evidence:

1. Fresh read-only review of the complete baseline-to-checkpoint range.
2. Zero HIGH or CRITICAL findings.
3. Confirmation that issued migration bytes and forward-only correction order are correct.
4. Confirmation that every crash, timeout, stale lease, restart, and ambiguous outcome path permits no second mutation.
5. Offline test and Prisma results reproduced from a clean checkout.

### Gate B: disposable PostgreSQL 16

Current status: **not started; explicit approval required**.

Required evidence:

1. Approved disposable local PostgreSQL target and cleanup plan.
2. Fresh install and upgrade from seeded pre-correction states.
3. Legacy `claimed`, `dispatch_started`, and `unknown_outcome` backfill proof.
4. Constraint, index, checksum, concurrency, restart, reconciliation, and reset proof.
5. Duplicate financial effect count `0` and unexplained drift `THB 0.00`.
6. Sanitized evidence and confirmed resource destruction.

Production and every downstream gate remain **NO-GO** until the source-of-truth plan's required sequence is satisfied.

## Prohibited actions

Until separately and explicitly approved:

- Do not connect to or mutate any external database.
- Do not execute migrations against any database.
- Do not call OroPlay or any provider endpoint.
- Do not use credentials, tokens, secrets, or production configuration.
- Do not deploy, merge, or force-push.
- Do not perform paid-service or real-money actions.
- Do not mark migration history resolved without checksum and deployment evidence.
- Do not retry or redispatch an ambiguous provider mutation.

## Rollback and recovery notes

1. No runtime or migration was deployed by this checkpoint, so repository rollback is a Git operation only.
2. Do not revert the restored historical migration by editing it again. Any future schema correction must use another forward-only migration.
3. If an environment reports a migration checksum mismatch, stop. Inventory the applied migration content and checksum before selecting an approved remediation runbook.
4. Do not blindly mark an altered migration as applied or rolled back. Preserve database and migration-table evidence first.
5. If an attempt is `dispatch_started` or `unknown_outcome`, keep mutation disabled, preserve the guard and canonical identity, and resolve only through authoritative inquiry.
6. If authoritative inquiry is unavailable or ambiguous, leave the attempt unresolved and fail closed.
7. Any database rollback after Gate 2 starts must use the pre-approved disposable snapshot/reset procedure; never improvise a destructive production rollback.

## Deterministic next steps

1. Check out this branch and verify the local HEAD and remote branch SHA match.
2. Reproduce the safe offline tests and repository-local Prisma validation listed above.
3. Perform a fresh independent read-only review from baseline `c0cf1a68917bf6ebcf054024b5987626df9fc275` through the backup checkpoint.
4. If any HIGH or CRITICAL finding appears, stop, preserve evidence, and create a new correction commit without rewriting issued migrations.
5. If Gate A receives formal PASS, prepare a masked PostgreSQL Gate 2 execution manifest and request explicit disposable-database approval.
6. Only after approval, run fresh and upgrade migration scenarios on disposable PostgreSQL 16, including seeded legacy and crash/restart states.
7. Record checksums, constraints, backfill results, concurrency outcomes, reconciliation evidence, reset evidence, and cleanup proof.
8. Stop on any checksum mismatch, duplicate effect, orphan attempt, missing canonical identity, unexplained drift, or unrecoverable stale state.
9. Advance to later source-of-truth plan phases only after Gate B PASS. Production remains NO-GO until all subsequent gates pass and the owner issues a final written Go decision.
