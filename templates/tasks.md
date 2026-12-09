# Tasks — NNN-short-name

Written after the approval. Status is **not** kept here; it lives in the ledger.
- **Standard lane:** 1–3 vertical slices, each a working piece end to end (e.g. data → API → screen),
  built by one implementer and committed once.
- **High-risk lane:** the smallest pieces that can be built and checked on their own, each verified.

| Task | What | Depends on | Parallel | Files | Criteria | Check (command → expected) | Tier |
|---|---|---|---|---|---|---|---|
| T01 | … | — | no | `src/…` | AC1.1 | `npm test -- login` → 3 passed | mid |

- **Parallel:** `yes` only when the settings say `parallel: true` and the task touches no file another
  open task touches.
- **Tier:** `mid` for implementer work; the master picks the model from the project settings.
