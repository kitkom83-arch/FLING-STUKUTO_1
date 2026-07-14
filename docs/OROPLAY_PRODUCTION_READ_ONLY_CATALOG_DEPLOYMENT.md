# OroPlay Production Read-Only Catalog Deployment

This service is limited to production catalog reads. It is not approved for game launch, player creation, deposit, withdrawal, RTP changes, betting, or transaction activity.

## Secret Boundary

- The production secret previously visible in a conversation image must be rotated through coordinated provider support before any runtime use.
- Do not create a replacement secret until the existing `pg77-api` service environment has been checked for the variable name only.
- Store the replacement only on the VPS in an owner-only environment file. Never place it in Git, PowerShell history, command lines, logs, screenshots, fixtures, or documentation.

## Separate Service Plan

- Use a separate PM2 process named `pg77-oroplay-catalog-readonly`.
- Use an unused port `4400` or `4401`, bind it to `127.0.0.1`, and access it only with an SSH local port forward.
- Keep `pg77-api` untouched: no restart, environment edit, or process replacement.
- Before deployment, confirm the selected port is unused and the environment file is owner-only.
- After deployment approval, verify the service only exposes catalog reads and never enables launch or money operations.
