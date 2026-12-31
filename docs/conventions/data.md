# Data layer

`src/database/models/*.schema.ts` define Mongoose schemas. `src/database/repositories/*.ts` hold every query.
**Commands and handlers use repositories, never models directly.**

Every balance change names its source and is booked in the same update, and money for another member goes through
`sendMoney`, never a debit followed by a credit: [money-record.md](decisions/money-record.md).

Rules:

1. **Money is atomic.** `$inc`, `findOneAndUpdate`, and `debitWallet()`, whose result you must check.
   Never read-modify-`save()` a balance — the original could duplicate money that way. A debit below zero would be
   a credit, so `debitWallet` and `debitBank` throw on a negative or non-finite amount before the query. A deposit
   or a withdrawal is one update that moves both sides, and the dashboard's take from a member (`changeMoney`) goes
   through the same conditional debits, so a balance spent since it was read is refused rather than overdrawn.
   **A cooldown or a one-of slot is claimed in the update that checks it**: `claimCooldown` for `/beg`, `/work` and
   `/rob`, `fillSlot` and `emptySlot` for a house or a pet, `addBusiness`, `updatePet` (which writes only while it is
   the same pet), a `$ne` guard on the push behind `addInventoryItem` and the lottery's `addEntry`, and a unique index
   on the one idea that holds its author's pause (`createIdea`), so two presses at once can neither pay twice, charge
   twice nor post twice.
2. **Pay and deliver in one update.** The shop's purchases and sales pass their price or refund to the same write that
   moves the goods (`fillSlot`, `emptySlot`, `addBusiness`, `removeBusiness`, `addInventoryItem`), so a restart cannot
   land between the two. Where the goods are not in the account, as a role on Discord is not, debit first and hand the
   price back if the delivery fails. A payout out of anything the bot holds is written on that record as owed in the update that takes it off, then
   paid from there: [money-record.md](decisions/money-record.md#a-payout-is-owed-until-it-has-arrived). Money the bot
   is to hold goes in through `placeMoney`, which gives it back when the game refuses it.
   **Closing an account leaves an `economyclosures` record**, because an account opened again must not be paid the
   starting money, an achievement or a quest twice. `getOrCreateAccount` is the one place that reads it. It is a member
   record, so it stays when the bot leaves; an administrator's reset and Delete my data remove it.
3. **`getOrCreate*` never returns null.** Use it when absence should mean "start them off"; use `find*` when
   absence is meaningful. **A screen that only shows an account uses `lookAtAccount`**, which writes nothing and answers
   zeros with `opened: false` for somebody who has none: looking must not open an account or pay the starting wallet, and
   nobody is refused for not having one. `startHint` is the one line such a screen adds, only on the reader's own.
4. **One collection per shape.** Two models sharing a collection with different shapes was the single worst
   finding in the audit of the original.
5. **A feature's settings have their own schema and repository, and leaving a server forgets them.** Each
   repository exports a `purge<Feature>(guildId)`, and `purgeGuild` in `guildRepository.ts` calls every one when
   the bot is removed. A new feature adds its purge there, and a test that writes its settings, calls
   `purgeGuild` and finds nothing left — `guildRepository.test.ts` does it for the smaller settings at once.
   **The levelling, ticket, verification, lottery and giveaway setup is kept on purpose**, with every member record
   and the economy's daily totals,
   so a server that adds the bot back finds its standings and the setup they hang on; the privacy notice promises
   exactly that (`legal.retentionL2`). Do not add them to `purgeGuild` without changing the notice with them.
   **A field that names a person is listed in `ERASURE`** in `accountRepository.ts`, saying what Delete my data does
   to it; the coverage test fails on a new one that is not (see
   [delete-my-data.md](decisions/delete-my-data.md)).
6. Use `mongodb-memory-server-core` (`tests/helpers/mongo.ts`) when the query itself is under test, and a mocked
   model when it is not.
7. **Mongoose applies defaults on write, not to documents already on disk.** A field added to a schema today does
   not appear on records written yesterday, however `required: true` it is — so the type the schema declares is a
   promise about new writes, not a description of what a `find()` returns. When you add a field, normalise on
   read and type the input for what can actually arrive: `normaliseSettings` in `src/lib/levelling/levelling.util.ts` does
   this, and its `StoredLevelSettings` marks the fields added later as optional. That function is also where the
   levelling system's old single `roleId`/`multiplier` pair is folded into the `boosts` array, so no other file
   knows the old shape existed. **Migrate on read, in one place, with a test per field.**
8. **A setting read on every message or command is cached in a `ReadCache`** (`src/database/readCache.util.ts`):
   the prefix, the blacklist, levelling, treasure, which channels count or hold a sticky, the word and link filters, music, tuning, toggles, raid, invites, mod mail, auto-responders, notices
   and away notes. A repository calls `set` or `forget` **after** its write, never before, and a read that a write
   overtook is answered but not kept, so a save can never be undone by a slow read putting the old value back.
   `isDuplicateKey` and `recordIn` (one record in one server) beside it are the other two helpers every repository
   shares.
9. **Start-up waits up to a minute for every index before it logs in** (`buildIndexes` in
   `src/database/indexes.util.ts`), because a unique index is what stops two first writes at once from making two
   records, and Mongoose says nothing when one fails. The wait has an end because a replica set with a member down
   finishes no index until it is back. An index that cannot be built is logged with its collection.
