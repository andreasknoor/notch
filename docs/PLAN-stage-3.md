# Plan for stage 3: sync

Basis: `SPEC.md` (sections 4, 5, 5a). Decided on 8 Dec 2026: send automatically at most every
2 hours; key with 80 bits; change counter in Upstash Redis.

## Scope
Generate a key, connect (text, QR, link), `POST /api/sync` and `DELETE /api/sync`, Neon schema,
outbox, merge via HLC, renew key, end sync.

## Interpretations
- Accounts are only created when sync is turned on (`create`). A mistyped key creates nothing.
- After a failure the next automatic attempt happens after 15 minutes at the earliest.
- Very large data sets are transferred in blocks of 5000 (several requests on the first upload).
- The response only leaves out what the same request has just sent.
- Account limits are checked via counters in Redis (no aggregation in Postgres); a single
  block can exceed the limit.
- Language and appearance are synced too (entity `settings`).
- Sample data of the dev server is never transferred.

## Open
- Cleaning up inactive accounts (spec 5a, rule 9): not implemented while it is not defined after how
  long an account counts as inactive. Devices that only learn "nothing new" do not touch `last_seen_at`.
- ~~No protection against mass creation of accounts~~ → added on 8 Dec 2026 (see spec, section 4).
  Not covered: deliberately filling up Neon storage through self-created accounts.
