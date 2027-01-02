# The Live economy screen

`/guilds/:id/live-economy` shows what members hold at this moment, and how the total has grown. The
[Money screen](money.md) is the books: finished days, every source, nobody named. This one names members, so it is a
screen of its own in the access panel and a grant of Money does not open it.

- **It only reads.** `GET /api/guilds/:guildId/live-economy?window=day|week|month` is the whole API. An open page asks
  again every `LIVE_ECONOMY.refreshMs`.
- **A member's row is what `/balance` and `/leaderboard` already show anybody**: their money, property and job now. It never
  says what they had before, when they were paid or by what.
- **The growth line is the server's total and nothing else.** `economypulses` holds one figure an hour, every wallet and
  bank together, for `keepDays`. The source of a change is never stored beside it, and a server with fewer than
  `leastAccounts` accounts is neither counted nor drawn, because its total is nearly one member's balance.
- **Older points come from the daily counts**, so a server has a line before its first hourly count. A step nobody
  counted is `null`, and the line breaks there.
- **Earned and spent are finished days only**, for the reason in [money.md](money.md). `created` is earned and `destroyed`
  is spent, in wallets and in what the bot holds; a stake on its way to the bot and back is neither.
- **Pets are counted by kind.** The name an owner gave one is never sent.
- **Nothing from before a reset is shown**: the line starts at zero at `openedAt`, as the Money screen starts on that day.
