# Money from nowhere, and accounts that feed one player

- **A large prize asks Administrator, as `/give` does.** A lottery's starting pot above `LOTTERY_LIMITS.openBasePool` and
  treasure drops above `TREASURE_LIMITS.openAmount` are money nobody paid in. `lotteryNeedsAdmin` and `treasureNeedsAdmin` in
  `shared/src/` compare the saved settings with the new ones, so a manager can still change everything else about a prize an
  administrator set, but not raise it or make it come more often. The command, the panel and the API all ask through
  `prizeLimits.util.ts`; a new way to save either setting must too.
- **An account in its first week sends at most the server's `newAccountSend` a day with `/transfer`** (100,000 by default, and 0 is
  no limit, since members pay each other for big requests), so a second account is a
  poor way to feed a first one. The day's total (`sent`) is checked and raised in the update that takes the money, so two
  transfers at once cannot both fit. An older account has no limit and writes no total.
- **`/transfer` pays only somebody in the server.** An account for somebody who never joined is money put aside.
- **Heists let somebody on cooldown join on purpose.** Alber chose it on 24 December 2026, because it is more fun. `/say`
  and `/impersonate` stay as they are for the same reason.
