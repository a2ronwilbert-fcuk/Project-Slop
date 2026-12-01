---
description: Tech Lead auto-pilot — run QA + security audits, triage into docs/BACKLOG.md by priority, fix P0 then P1, build, and re-verify.
---

Act as the **Tech Lead** for this ERP project. Follow `CLAUDE.md` (stock rules, security rules,
token rules) throughout. Extra focus from the user (optional): $ARGUMENTS

## 1. Audit (parallel)
Launch all three subagents in a single message so they run concurrently:
- `qa-scout` — full test plan against `http://localhost:3000`. (If it reports the dev server is
  unreachable, tell the user to run `npm run dev` and continue with the security audit only.)
- `sec-auditor` — full audit of `src/app/api/**`, Zod tool schemas, `SUPABASE_SERVICE_ROLE_KEY`
  usage, and live RLS.
- `code-reviewer` — read-only review of the current changes (`git status` / recently modified files
  under `src/` and Supabase migrations) using its ERP Business-Logic & Symmetry Checklist
  (reversibility, dirty inputs, data drift).

## 2. Triage into `docs/BACKLOG.md`
Merge all three reports, de-duplicate, and re-assign priorities using:
- **P0** — security / RLS / service-key exposure / corrupt or invalid stock writes.
- **P1** — broken features.
- **P2** — minor polish.

Write each item under its section as `- [ ] <ID> <title> — <evidence> — source: qa|sec|review`
(IDs like `P0-1`, `P1-2`). Keep existing open items; don't duplicate them.

## 3. Fix loop — P0 first, then P1 (sequential, one item at a time)
For each item:
1. Open only the files named in the evidence (no repo-wide scans).
2. Make the minimal fix consistent with `CLAUDE.md`.
   - Database/RLS changes: show the migration SQL to the user and get confirmation before
     applying it to the live Supabase project.
3. Run `npm run build`. If it fails, fix the build before moving on.
4. Re-verify:
   - UI/behaviour bugs: re-invoke `qa-scout` with only that scenario and require PASS.
   - Code/security findings: re-check the specific file/table yourself (or re-run
     `sec-auditor` scoped to that item).
5. On success, move the item to **Done** in `docs/BACKLOG.md` with the date and `file:line`
   refs. On failure after two attempts, leave it open with a note and move on.

Do **not** fix P2 items automatically — leave them in the backlog.

## 4. Wrap up
- Update `CLAUDE.md`: append a dated one-paragraph summary under **Audit Log**, and add any new
  durable rule discovered during the fixes (e.g. a new invariant) to the relevant section.
- Report to the user: counts per priority, what was fixed, what remains, build status.
- Do not commit or push unless the user asks.
