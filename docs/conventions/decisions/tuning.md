# A server tunes its economy and XP by rates, never by rewriting the numbers

`/economy settings`, the **Economy settings** screen and two rows on the Levelling page change one record, `servertuning`:
a pay rate, a pace rate for the economy's cooldowns (`atPace`), a passive income rate, a gather rate for fishing, hunting and scouting, a pet strength for every pet effect (`petEffects`), a quest rate for quests and achievements, the starting wallet, what a new account can send a day, whether
`/rob` works, whether bounties do, an XP rate and the XP cooldown. Five things about it are load-bearing:

- **The bot's own numbers stay the source; a server only scales them.** A rate is a percentage from `TUNING_RATES`
  and `atRate` applies it, never below one where there was anything to scale, so `/daily`'s streak, a job's pay and a
  boost role's multiplier all keep working on top. `DEFAULT_TUNING` must equal `ECONOMY` and `LEVELLING`, which
  `tuning.test.ts` pins, so a server that tuned nothing plays by the numbers the help articles quote.
- **It is read on every message that earns XP, so it is cached** like the prefix and replaced on every write, and a
  stored value no list offers reads as the default (`tuningOf`), so a hand-edited record cannot hand out 1,000% XP.
- **The economy's rules are pure functions in `rewards.util.ts`**, and `simulation.test.ts` runs 500 players for 90
  days through them with a seeded random source, failing on runaway money growth, a richest 1% holding half of it, or
  a casual player who cannot buy the first property within a month. A change to pay or odds is checked there first.
- **An account from before the rebalance is converted on read** (`convertAccount`, guarded by `economyVersion`): each
  Bank Upgrade is refunded into the bank and the job level catches up with shifts worked, in one update.
- **It asks Manage Server, not Administrator.** It changes rates for everybody rather than one member's balance or
  level, which is what `/give` and the member page's money and level controls ask Administrator for.
