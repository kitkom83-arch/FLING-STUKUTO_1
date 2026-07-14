# OroPlay Documentation Index

This page is navigation only. It does not authorize provider calls, runtime activation, wallet or ledger mutation, production access, deployment, or real-money play.

## Source documents
- `OROPLAY_CURRENT_STATUS.md`: recorded context and safety boundary.
- `OROPLAY_INTEGRATION_PLAN.md`: scope and future gates.
- `OROPLAY_SEAMLESS_WALLET_CONTRACT.md`: callback contract and required guards.
- `OROPLAY_CALLBACK_*.md`: mock/design/fail-closed evidence only.

## Interpretation
1. When documents differ, use the more restrictive safety interpretation.
2. Phase labels and smoke-test names are not runtime authorization.
3. External traffic, financial actions, deployment, and wallet mutation require separate written approval.

## Redaction
Do not store credentials, tokens, passwords, private endpoints, account identifiers, allowlist data, or full launch URLs in repository content.

## Audit status
Documentation audit: 2026-07-15. Until a dated human confirmation reconciles status material, documentation alone authorizes no runtime activity.
