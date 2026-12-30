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

## Three kinds of wealth, each booked by itself

A member's wealth is **liquid** (wallet and bank), **held** (what the bot keeps for them) or **property** (a house and
businesses at the price paid). Items, pets, looks and roles are spent money, not wealth. The money day has a set of lines
for each: `sources`, `held` and `property`. The sum of the three hides mistakes that cancel out, so nothing compares only
the sum.

- **Held money lives in five places**: a heist (`crew × stake + gear`), a bounty (its pot, its raid's pot and stakes), a
  lottery's pool, Mango's Stash, and the `owed` notes on an account or on any of these. Each carries `waiting`, `flushing` and `unwritten`
  like an account does (`bookFields`) and books in the update that changes what it holds: `heldAs` beside an `$inc`,
  `rebooked` for a pipeline that takes out whatever is there. `HELD` in `moneyHeld.util.ts` says what each one holds.
- **A source of kind `held` or `moved` has two sides.** A stake is booked as leaving the wallet and as entering the heist,
  under the same name with the opposite sign. What changes held money and no balance is in `HELD_ONLY_SOURCES`: a lost
  stake, a fee, a rounding, a lottery's starting pool, a catch Mango took.
- **New money at a draw is the starting pool only.** The rest was tickets. A draw nobody entered books only a change of
  the starting pool.
- **A record that held money is deleted only when it is empty and its totals are written** (`deleteHeist`,
  `refundAndDrop`, `deleteLottery`, `purgeStash`), like an account. A deleted lottery stays as `closing`, which nothing but
  the writer sees. What is still in there then has nobody to go back to and is booked `held-closed`.
- **A stake is taken before the heist or raid it is for opens**, with a note of it (see below). The other way round, a stop
  in between handed back a stake nobody had paid.
- **Property is booked at what it counts for, not at what is paid for it.** Selling a house takes its whole value off
  property and adds the smaller refund to liquid, and the difference is what was lost. A business stores its price as
  `value`; one bought before that counts at its shop price, so changing a shop price moves the property of older owners and
  shows as unreconciled on that day.

## Once a day it is checked against what is really there

`takeEconomySnapshots` closes each day soon after midnight UTC: it counts every record and stores the three figures on
that day, with what does not match. For each kind, **the last figure, plus what was booked since, plus `unreconciled`, is
the new figure exactly**. The count is the authority. A difference is written down with its amount and logged, never
corrected and never given a source: it is a balance edited in the database, or a bug. The first count has nothing to be
compared with, so it is where a server's books start.

- **`undelivered` is money that left one side and never arrived on the other**: both sides of every held and moved source,
  added up since the last count. It is looked at a few times before it is believed, since a stake is briefly between two
  records. Below zero means that more arrived than left.
- **It can be read while the bot runs** because of the batches below. What a record holds, less what it still has waiting,
  changes only when a batch is on its day, and that changes the day's `mark`. So the days are read before and after the
  records, and a reading between two different marks is thrown away. It runs in the `economy-totals` job, so the writer is
  never at work beside it.
- **Only the day is stored**, with no time and nobody named. Days the bot was away for are covered by the next count, whose
  `since` says from when.
- **The dashboard shows these records and never adds to them**: [money.md](../dashboard/money.md).

## A batch is added once, whatever happens

The waiting day of an account, or of anything else that holds money, moves into `flushing` under a random number, is added
to the money day and then to the activity day, and is cleared from the record. MongoDB may be a single server, so there are no transactions to lean on. Four rules
make it exact, and **none of them is about time**, so an outage of a month is the same as one of a second:

1. A day adds a batch's sums and puts its number in `applied` in one update.
2. The record lets go of the batch only after both days have it.
3. The number leaves `applied` only once no record holds the batch (`finishBatch`, or `forgetFinishedBatches` for one a
   crash left). Numbers are random and used once, so one that nobody holds is never held again.
4. A writer reads the day first, then checks the record still holds the batch, then writes only if the day's `mark` is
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

## A payout is owed until it has arrived

Everything a game pays goes the same way as a transfer: the money becomes an `owed` note **on the record that held it, in
the update that takes it off** the crew, the pot, the pool or the stash (`owing`, then `payOut`). There is no separate
list of payouts, because MongoDB may be a single server without transactions, and an update of one record is the only
thing that cannot stop halfway. So before that update the game still has the money and can be settled again, and after it
the note is what brings the writer back.

- **A payout is taken and written down together or not at all.** `payCrew`, `settleGear`, `payRaider`, `payDefender`,
  `payRaidPoster`, `payFromStash`, `recordDraw` and `refundRetiredCasino` are the only ways a game pays a wallet.
  Never take money off a record and call `adjustWallet` after it. The update asks for what makes a second one
  impossible, such as the member still being in the crew.
- **The record goes on holding it.** `HELD` counts notes, so nothing is booked until the note is cleared, and a day that
  ends in between shows the money as held. What a win adds on top is new money, so it is only in the note's `parts`.
- **Nobody else pays it.** A payout that is late is not a payout that failed: handing it over with `/give currency` pays
  it twice.
- **A record that owes something is never deleted** (`NOTHING_WAITING`), and never in the way either. A heist that is
  over is `done`, and the next one takes its place on the same record. A bounty that ended drops its target's id. A
  deleted lottery's prizes stay with the lottery set up after it.
- **An account that goes away clears what it was paid first** (`acknowledgePayouts`). Its `settled` ids are the only proof
  that a payout arrived, and without them the same one would be paid into the account opened next.
- **Somebody without an account gets one**, as with any payment. **Somebody whose data is deleted does not**: their
  payouts end as `held-closed` through the same `returning` step as a transfer's, which a sleeping worker cannot undo.
- **One that keeps failing is put off for longer each time**, up to a day, and holds up nobody else's. From the tenth try
  it is logged as an error with its id, amount and source and no member. It is never given up: it arrives by itself once
  the account is mended. Waiting is only about how often it is tried. Nothing about being paid once depends on time.

## Money on its way into a game is in there or back

A stake, gear, a ticket, a bounty and a raid's loot go the other way with the same notes. `placeMoney` is the only way in:

1. The debit leaves an `owed` note on the account in the same update, with `placing` saying what it is for. The account
   goes on holding the money, so nothing is missing from the count.
2. The game takes it in with the note's id in its `settled`, in the update that adds the stake, the ticket or the loot.
3. The note is cleared, and only then does the game forget the id.

A game that refuses, because it is full, over or already has gear, has the note given back: `recall` marks it
`returning`, changes the game's `mark`, and the game's `settled` then says for good whether it had been taken in. If it
had, nothing goes back. If not, `refund` puts it in the purse it came from under the `-back` source of its kind.

- **After a stop the writer does not finish a join, it gives the money back** unless the game already has it. Joining asks
  things only whoever pressed the button knew, and a raid or a heist may be over by then. It waits a minute first
  (`PLACING_MS`), so that it does not give up on somebody who is still at it. That is a courtesy and no more: a writer that
  comes too early gives the money back and the join is refused.
- **What Mango takes is the exception.** The stash refuses nothing, so `takeWalletShare` and `takeCatches` leave a note that
  the writer finishes. A catch counts as `stash-catch` from the moment it leaves the bag.
- **A game takes money in only on a record that was read** (`Accepting`): the same `_id`, the same `mark`, and never by an
  upsert, since a record that is only being made has nothing a recall could change. So `makeHeistPlace` and `openBounty`
  make an empty one first, which the writer clears away when nothing goes in. `only` adds what makes it the same game,
  such as a heist's `startsAt`: the next heist uses the same record.
- **A ticket is for one lottery at one price** (`sameLottery`). `takeIn` tries again when the record changed, so without
  it a ticket bought for a deleted lottery went into the one set up after it. `generation` is new whenever a lottery is
  set up, also on the record of a deleted one (`startAgain`), and editing a lottery keeps it. One from before the field
  has none, which only a ticket read from it matches.
- **A line is booked once.** The game books the source as it takes the money in, and clearing the note takes the account's
  own line off again, count and all.
- **Never debit under a held source and write the game's record after it.** `moneyPaths.test.ts` fails on a `debitWallet` or
  `debitBank` that tries.
- **Selling a catch needs no note**: `sellCatches` takes the stack and pays for it in one update of the one account.
- **A won raid that was cut short is called off before anything is refunded** (`callOffUnshared`), so its loot cannot land
  among the refunds, where it would be left over. It goes back to the bank.
- **`OWED_LIMIT` counts here too.** An account with that many notes puts nothing in, and is told why. A game with that many
  ids still to forget refuses, and the money goes back.
- **Nothing of it stays.** The note and the id are gone within the same press, or a minute after a stop. The note is on the
  account of whoever paid, and names a bounty by its record's id, never by its target.

### Nobody is paid from an old copy

Delete my data takes a person off every record. A draw, a refund or a raid that read the record before that and writes
after it would put them back, owe them and open an account for them. So **the update that writes a payout asks the
record itself who is still on it**, and never copies names from what was read:

- `payCrew`, `settleGear`, `payRaider`, `payDefender`, `payRaidPoster` and a bounty's refunds match only while the member
  is still there. `claimRaid` moves the posters from the record as it is. `refundRetiredCasino` owes only who still has a
  seat.
- **`recordDraw` looks each winner's entry up again**, by who and when they entered, so somebody who came back since is
  not paid for the ticket that was deleted. A winner who is gone is neither owed nor named, in the history or in the
  announcement. Their prize is booked `held-closed`, as a payout on its way to them would be, and is not shared out: the
  others get what they were drawn for.
- **A draw is recorded only by whoever claimed it last** (`drawing`), once. A copy from before the lottery was claimed
  again, or deleted and set up anew, changes nothing.
- **Deleting takes the entry first and the name in the history second**, and both of a bounty's lists of posters in one
  update, so nothing can move a name to where the deletion has already been.
- **An account that is going away recalls what it put into a game first**, so a join that was asleep cannot put its owner
  back into a crew. The deletion ends the bounties on a person again once their account is gone, since
  `placeBounty` looks for the account after the bounty is there.
- **An account opened for a payout is looked at once more** (`openedFor`): if the payout ended before the account was
  there, the account goes again. A find in the stash opens none at all (`onlyIfOpen`), since whoever is out scouting has
  one. Nothing remembers that somebody was erased, because that would be a record of them.

### A record has room for a thousand of them

A payout nobody can receive stays, and a record can hold 16 MB, past which MongoDB refuses every change to it: a ticket
would be paid for and not sold. So with `OWED_LIMIT` payouts waiting on one record (under half a megabyte), nothing that
would add to them is started: no draw is claimed, the stash gives nothing, and no new heist or raid opens. Tickets and
the pot stay as they are, and the draw follows once there is room. **Never drop a payout to make room.** What was already
under way may go a little over, by one crew or one draw. A collection of its own for payouts would have no such limit,
but taking the money and writing the payout would then be two writes, which a single server cannot do as one.

## An account that goes away

`closeAccount`, `deleteAccount`, `resetGuild` and Delete my data empty the balance and the property into `account-closed` and set `shut`
to `closing` in one update, after which no change matches it. `finishClosing` then finishes its payments, writes its
totals and deletes it, only while nothing waits on it. A crash leaves it `closing`: the job finishes it, and so does
whoever needs the account next. Never delete an account any other way, or its last sums are lost.

The day records stay when an account is deleted, and when the bot leaves a server, as the accounts do.

## Shutting a server's economy

The rules a maintenance script has to follow. `npm run economy:reset` is the one that exists: [economy-reset.md](economy-reset.md).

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
