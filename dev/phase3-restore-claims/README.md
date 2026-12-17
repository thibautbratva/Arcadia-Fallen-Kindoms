# Restore claim registry (SQLite rehearsal only)

Run node test.mjs --synthetic-rehearsal. This opens a private disposable database and one fresh Node process, never Minecraft.

- register accepts trusted lineage/manifest metadata only. An external verifier and exclusive dispatcher must supply it; this module does not inspect a world or prove who published it.
- reserve commits under BEGIN IMMEDIATE with FULL synchronous SQLite before returning a one-time permit. Target generations advance globally within this database; a consumed checkpoint cannot be issued again on another slot or after restart. A new checkpoint must state the last accepted target as its source.
- Only a fresh non-null reserve result authorizes one launch attempt. A RESERVED claim whose owner died, or an explicitly UNCERTAIN claim, is held permanently and must not be re-issued. Operators require external reconciliation. settle ACCEPTED assumes a verified process/start receipt from caller; no liveness or end-of-game check is implied. Slot occupancy of ACCEPTED matches still belongs to the scheduler; this DAO is not a full scheduler.
- Retain the original DB and WAL, and keep it outside public/production paths until review and wiring. Never recreate the DB to clear an uncertain claim. Local tests do not attest power-loss behavior, distributed coordination or real JVM restart.