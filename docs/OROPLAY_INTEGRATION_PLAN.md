# OroPlay Integration Plan

Status: planning and local mock only.

This document defines a safe future work sequence. It does not confirm provider state or authorize any runtime, financial, deployment, or external-network action.

## Interpretation and status

- When documentation differs, use the more restrictive safety interpretation.
- Phase names, checkboxes, and smoke-test names are not runtime authorization.
- Historical operational details are intentionally excluded; sanitized evidence remains in the approved private system.
- The current repository scope is documentation, local mocks, static verification, and fail-closed behavior only.

## Phase sequence

| Phase | Goal | Permitted scope | Exit boundary |
| --- | --- | --- | --- |
| ORO-0 | Documentation and status alignment. | Docs/static only. | Redaction and safety boundaries reviewed; no runtime change. |
| ORO-1 | Mock Seamless Wallet contract. | Local in-memory helpers and static contract tests only. | Auth, balance, duplicate, and sanitization behavior verified without external traffic or mutation. |
| ORO-2 | Callback design and fail-closed boundary. | Route design, mock payload validation, and disabled/fail-closed stubs only. | No live callback processing, aliases, wallet mutation, or database write. |
| ORO-3 | Runtime decision simulation and adapter planning. | Mock state and intent objects only. | Idempotency, reconciliation, and no-mutation guards verified locally. |
| ORO-4 | Outbound-service design. | Sanitized request/response mapping documentation only. | No credentials, provider calls, launch URLs, or member-facing credential endpoint. |
| ORO-5 | Admin read-only status design. | Static/read-only design only. | No write controls, secret display, or provider traffic. |
| ORO-6 | Future staging review. | Not in scope until separately approved. | Security, callback, rollback, reconciliation, and operational requirements approved first. |
| ORO-7 | Future live certification review. | Not in scope until separately approved. | Separate written authorization and complete certification evidence required. |

## Non-negotiable safety boundary

The following remain forbidden unless a separate written authorization explicitly approves them:

- External provider traffic or runtime activation.
- Production database use, deployment, migration, credential provisioning, or allowlisting.
- Real-money wallet, payout, deposit, withdrawal, gameplay, or provider mutation.
- Callback wallet or ledger mutation.
- Storage or display of credentials, tokens, passwords, private endpoints, account identifiers, full launch URLs, or secret-like operational material.

## Future approval requirements

Before any scope beyond local mock/static work can be considered, the responsible reviewer must provide dated, human-confirmed evidence for:

- the intended integration mode and callback contract;
- member mapping, wallet source of truth, idempotency, ledger boundary, audit, reconciliation, and compensation policy;
- security, rollback, monitoring, and operational ownership; and
- the exact authorization for the proposed environment and action.

Until then, all runtime behavior must remain fail-closed.