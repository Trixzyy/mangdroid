# What was decided when merging Testify

Each release of Testify merged into mangdroid, and what was kept, taken or combined. Read it before the next merge, and
follow it unless Testify has changed the reason. It holds only what the owner decided or approved.

## 2.11.2, 2 January 2027

Testify 2.5.5 to 2.9.2 had been ported by hand (`docs/plans/testify-commits.md`), so 2.9.2 was first recorded as merged
with nothing changed, and 2.11.2 was then merged on top, clash by clash.

- Pay for `/work`, `/beg` and the daily reward: combined, because Testify saves the pay and the cooldown in one update and
  mangdroid names the source of every payment. Both now happen in the same update, with the same amounts. Files:
  `src/database/repositories/economyRepository.ts`, `src/commands/economy/`, `src/lib/economy/economyActions.util.ts`.
- Shop, robbing and the lottery: keep ours, because mangdroid's are larger and already safe. One fix was taken: two
  people editing role prices on the dashboard at once. Files: `dashboard/src/features/economy/`.
- `/balance`: keep ours, because it is the style every other reply follows.
- Moderator applications: keep ours, because Testify has none.
- Database indexes: keep ours, and nothing is dropped as the bot starts. Files: `src/database/`.
- Audit log: combined. Testify's channel for each group or event, its buttons and its one renderer came in; mangdroid's
  ignored channels, its copies of deleted pictures and its event for bulk deletions stayed. Files:
  `src/lib/moderation/audit*.ts`, `shared/src/auditLog.ts`, `dashboard/src/features/audit-log/`.
- The honeypot: left out, with its command, its dashboard page and its collection, because the owner did not want it.
- The casino: left out, as before. See `docs/conventions/decisions/casino.md`.
- Testify's own website pages, its sitemap and its search engine pings: left out, because they advertise Testify.
- The audit trail in the owner console, with the reason kept for each refusal: left out, because mangdroid has its own
  records of what was done.
- Ban commands: take theirs for one fix. A failed member lookup was read as "they have left", which skipped the rank
  check. Files: `src/lib/moderation/`.
