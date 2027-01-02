# A new start for one server's economy

`npm run economy:reset -- --server ID` only looks: it lists what a reset of that one server would delete and what stays.
`--run` does it, `--undo FILE` takes it back. `scripts/resetEconomy.ts` asks the questions and keeps the order,
`economyResetRepository.ts` does each step. `/reset server` stays for staff and is not this: it leaves games and the lottery alone.

- **For a stopped bot only.** The lock covers accounts and not the games ([money-record.md](money-record.md)). So it refuses
  while the bot runs on this machine, then waits until a heartbeat from any other copy would have come.
- **One server, typed in full, twice.** There is no default and no "all servers".
- **The order is what makes a stop harmless.** Lock, write what is waiting, save every record to `backups/`, put the file's name
  in the lock, delete, book one closing entry, check, unlock. While the lock names no file nothing has been deleted, so it
  starts over. Once it does, a second run carries on with that file and never saves over it. The economy stays shut until it is done.
- **The closing entry is worked out, not remembered**: it books whatever the count is off by, so booking twice is impossible.
  What was already off before the reset is kept in the saved file and stays off, or a mistake would be hidden in it.
- **It proves it touched nobody else.** The other servers' records have the same fingerprint before and after, or the economy
  stays shut.
- **The opening week.** The last step before the economy opens writes `economyopenings`: when it opened, and who had an account,
  read from the saved file. Opening an account then gives **Old Money** to whoever was here before and **Day One** to anybody in the
  first 7 days (`OPENING`). They are stored on the account, are worth nothing, and are given at no other time. `/balance` offers
  them until any title is worn. Delete my data takes somebody off the list, and an undo removes it.
- **Team Player, Stash Finder and Uninvited Guest come back.** `titlesToKeep` reads who had them, or had earned them and not been given them, from the
  saved file into `keptTitles`. An account opened later gets them with the opening titles. `--titles FILE` does only that part for a
  reset from before this, for accounts that are open again too. It only adds, so the bot may be running. Every other title goes.
- **No refunds.** Paying anybody would open the accounts again.
- **What stays**: tuning, roles for sale, roles members bought, treasure settings, the lottery's price, channel and schedule,
  levels, moderation, and the past money days and hourly totals, which name nobody. The dashboard shows none of them from
  before `openedAt`.
- **A new collection of the economy goes into `RESET_COLLECTIONS`.** `resetEconomy.test.ts` fails when one is missing.
- **The saved file holds members' data**, and an undo brings back somebody who used Delete my data since. Both are said at the end.
