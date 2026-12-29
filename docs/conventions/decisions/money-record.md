# Every meso is booked, nobody is listed

Each server has two small records a day: `economymoneydays` adds up money by where it came from or went, and
`economyactivitydays` counts finished activities. There are no transaction rows anywhere and there must never be any:
nothing stored may show what one member did, when, or with whom. `src/config/moneySources.ts` is the one list of
sources and of activities.

## Changing a balance

- **A balance changes in one place and says why.** `adjustWallet`, `adjustBank`, `payWallet`, `debitWallet`, `debitBank`
  and `sendMoney` need a `MoneySource`, so a payment without one does not compile, and each source has one direction
  (`flow`), so a payment booked the wrong way round throws. A purchase or a claim that moves goods as well goes through
  `movedWith` in `economyRepository.ts`. Whatever does it, `booked()` puts the amount in the same `$inc` as the balance:
  the two can never be written apart.
- **A new way to earn or spend adds a line to `MONEY_SOURCES` and a path to `moneyPaths.test.ts`**, which fails on a
  source nobody tests. The same test runs every path, compares what was booked with what is in the accounts, and fails
  when another module reaches the `Economy` model or a repository writes a balance by hand.
- **What waits on an account is a sum, not a list.** `waiting.<day>.money.<source>` holds an amount and a count, and
  `waiting.<day>.did.<activity>` a count. The `economy-totals` job empties them every ten seconds. The day records have
  a string `_id` and no timestamps, because an ObjectId carries the moment it was made.
- **Activity is counted where deeds already are**: `recordDeed`, and `claimQuestReward` for a finished quest. A deed
  counts when `ACTIVITY_OF_DEED` lists it. `contract` is listed and not yet reported by anything.

Only what is in wallets and banks is booked. Money held by a heist, a bounty, the lottery or the stash shows as having
left (`held`), and what is lost there never comes back; the held total and the daily check against it are still to come.

## A batch is added once, whatever happens

An account's waiting day moves into `flushing` under a random number, is added to the money day and then to the activity
day, and is cleared from the account. MongoDB may be a single server, so there are no transactions to lean on. Four rules
make it exact, and **none of them is about time**, so an outage of a month is the same as one of a second:

1. A day adds a batch's sums and puts its number in `applied` in one update.
2. The account lets go of the batch only after both days have it.
3. The number leaves `applied` only once no account holds the batch (`finishBatch`, or `forgetFinishedBatches` for one a
   crash left). Numbers are random and used once, so one that nobody holds is never held again.
4. A writer reads the day first, then checks the account still holds the batch, then writes only if the day's `mark` is
   the one it read. Every write changes `mark`. So a worker that slept through all of the above is refused.

Dropping rule 4, or forgetting numbers by age, counts money twice. Both were tried and turn the tests red.

## Money between two members arrives once

`sendMoney` takes the money and leaves an `owed` note on the sender in one update, so from then on it arrives whatever
happens to the bot. `deliver` pays it in, with the note's id put in the receiver's `settled` in the same update, clears
the note, and only then forgets the id. It is the same proof as above: read the receiver, check the note is still owed,
write only if the receiver's `mark` is unchanged. **`settled` has no length limit and no expiry**; keeping the newest
twenty ids paid a note again once twenty others had arrived.

A note whose receiver is going away returns to its sender (`giveBack`): it is marked `returning`, the receiver's `mark`
is changed, and then the receiver's `settled` says for good whether it had arrived. In a locked server it waits, as a note
to the sender themselves, and is paid after the unlock.

Payouts from a heist, a bounty or the lottery are not notes. They are taken off that record before they are paid, so
they are never paid twice, but one can be lost if the bot dies between the two.

## An account that goes away

`closeAccount`, `deleteAccount`, `resetGuild` and Delete my data empty the balance into `account-closed` and set `shut`
to `closing` in one update, after which no change matches it. `finishClosing` then finishes its payments, writes its
totals and deletes it, only while nothing waits on it. A crash leaves it `closing`: the job finishes it, and so does
whoever needs the account next. Never delete an account any other way, or its last sums are lost.

The day records stay when an account is deleted, and when the bot leaves a server, as the accounts do.

## Shutting a server's economy

The rules a maintenance script has to follow. Nothing in the bot uses the lock yet.

- **`lockEconomy(guildId, reason)` takes the lock.** It writes a record in `economylocks`, then sets `shut: "locked"` on
  every account in the server. The record alone would not be enough: a change that read it a moment earlier would
  still land. The accounts are what stops it, because **every balance change asks for `shut: null` in its own update**
  (`OPEN`). When `lockEconomy` returns, no change to an account there can match any more, whenever it was started and in
  whichever process, so there is nothing to wait for. `unlockEconomy` reverses it, the record last.
- **A new account is made shut**, then the lock is read, then it is opened. Either the lock finds the account or the
  account finds the lock.
- **Everything goes through this**: commands, the dashboard, hourly income, payouts and the `economy-totals` job. A
  payout that takes money off another record first asks `refuseWhileLocked` before it takes it, and the lottery and
  the casino's refunds pass a locked server over. Delete my data still works there and pays nobody.
- **Deleting a server's economy is for a stopped bot only.** The lock covers accounts. It does not cover heists,
  bounties, lottery entries, the stash or the weekly goal, which a running bot could write again after they were
  deleted. No heartbeat closes that gap: a process can stop reporting and still wake up and write. So a script that
  deletes an economy requires every bot process to be stopped, takes the lock as a second safeguard, and leaves it in
  place until it is done, so that a bot started too early changes nothing.
- **A version from before this file knows nothing of the lock.** Every process running one must be stopped first, and
  none may be started until the maintenance is over.
