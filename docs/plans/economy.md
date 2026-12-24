# Stage 7: economy rebalance and new content

Status: **approved on 7 December 2026, with Alber's additions in §9, and built** in PRs #41 to #46. How the economy
works today is in [the economy guide](../economy.md).

## 1. The brief, checked against the code

Your numbers are right. Reading the code turned up six problems that matter more than the pet prices:

- **Fishing and hunting lose money every time.** The rod and the rifle are consumed on one use (`useItem` removes
  the item, then `USE_OUTCOMES` pays 100–900 or 250–1,800). Each rod therefore returns 500 for 2,500 on average,
  and each rifle 1,025 for 7,500. Nobody who reads the numbers would ever use either.
- **The Bank Upgrade does nothing.** It says "+50% bank capacity", but the bank has no capacity anywhere in the
  code. Using one spends it, pays 0 and prints a line.
- **Begging is the best income for an active player.** It pays 0–120 every 5 minutes, which comes to 720 an hour
  for someone spamming it. That beats every job but the Doctor, and beats daily by a wide margin.
- **Job levels never move.** `/work` adds 10% per `jobLevel`, but taking a job sets it to 1 and nothing raises it.
  The Laptop is the only thing to buy for work. It unlocks Programmer (+400 a shift over Delivery Driver), which
  pays back in about 13 shifts and is the one sensible purchase in the shop.
- **Passive income is the inflation engine.** Every property pays back in 8–14 days and then pays forever, with no
  upkeep and no limit on time away. Owning everything pays **9,650 an hour (231,600 a day)** whether the owner plays
  or not. It also ignores the server's pay rate.
- **A full heist crew is free money.** Success is `0.3 + 0.08 × crew` (capped at 75%) and a win pays 1.5–2.5×. Two
  players lose 8% on average, but five players win **+40% of the stake every 3 hours**, up to a 100,000 stake.

What `incomeBonus` does today: since #12, it is coins an hour paid into the bank while the pet is neither starving nor
miserable. Feeding sets hunger to 100 for the species' `feedCost`, and hunger falls 1 point an hour, so one feed buys
80 hours of income. The five pets with an `incomeBonus` of 0 are a pure cost. The Phoenix pays 80,000 per 3,000 feed.

Discord's 100 top-level commands are all used today (the loader counts 100), so anything new has to come from
folding commands together, not from adding to the list.

## 2. Research

Mechanics only. No names, text or art are taken from any of these.

- **Dank Memer pets** ([pet basics](https://dankmemer.lol/tutorials/pet-basics)). Care actions (feed, wash, play,
  walk) raise one bond stat. A well-kept pet brings items, shows up during other commands and earns levels. Neglect
  costs levels and eventually makes it sick. The useful idea is that **a pet's benefit grows with care** and
  neglect takes it away gradually, not all at once.
- **Dank Memer fishing** ([fishing tutorial](https://dankmemer.lol/tutorial/complete-fishing-tutorial)). Catches go
  into a bucket and are sold later. Tools lose durability per catch, and bait improves what is caught. **Catches
  you sell, plus tools that wear out over many uses**, are what make a tool an investment, not a scratch card.
- **OwO** ([animals and rarities](https://shapes.inc/fandom/owo-bot/animals),
  [overview](https://blog.communityone.io/owo-discord-bot-deepdive/)). Hunting fills a collection by rarity tier,
  and duplicates are sold. Collection is a reason to keep playing that does not print money.
- **UnbelievaBoat** ([role income](https://faq.unbelievaboat.com/income-sources/role-income/)). Owners configure
  income themselves. **Missed payouts do not stack**: somebody away for a week gets one payout, not a week's worth.
- **Sinks and faucets** ([1kx on virtual economies](https://medium.com/1kxnetwork/sinks-faucets-lessons-on-designing-effective-virtual-game-economies-c8daf6b88d05),
  [Android developers on currency sources and sinks](https://android-developers.googleblog.com/2015/10/virtual-currency-sources-and-sinks.html)).
  Money created has to roughly match money removed. Sinks work when they feel worth paying, and taxes on idle
  wealth bite the rich without touching newcomers.

## 3. Your two questions, with my answers

You asked to be asked these before the design. You also said earlier that the economy is my call, so these are
recommendations for you to approve or change.

- **Reset or convert existing data: convert.** Nobody loses their balance, items, pet or properties. The brief says
  never to break existing data, and a reset punishes exactly the people who played most. A server that wants a
  clean start already has `/reset server`. The details are in §6.
- **Grindy or casual: in between, and each server picks.** Out of the box, a player who checks in twice a day can
  buy their first property in about two weeks, and an active player in about two days. A server can make it faster
  or slower with one setting (§5).

## 4. The numbers

### Income per day, before and after

An **active** player is online 8 hours and uses every cooldown in that time. A **casual** player checks in twice a
day. The heist row assumes a four-person crew, a 5,000 stake and two heists a day. The casino row assumes ten 1,000
bets at the games' 95% return. Tool rows are after the cost of wear.

| Source                        |   Active now |             Active proposed | Casual now | Casual proposed |
| ----------------------------- | -----------: | --------------------------: | ---------: | --------------: |
| Daily (30-day streak / 7-day) |        1,750 |                       1,750 |        600 |             600 |
| Work, Cashier (3 / 2 shifts)  |          825 |                         825 |        550 |             550 |
| Work, Doctor at level 10      |        4,950 |                       9,000 |          — |               — |
| Beg                           |        5,760 | 2,640 (under 25k net worth) |        120 |             110 |
| Fish                          |       −2,000 |                       2,500 |          — |             160 |
| Hunt                          |       −6,475 |                       2,600 |          — |               — |
| Scout (new)                   |            — |                       1,440 |          — |             120 |
| Heist                         |       +2,400 |                        −140 |          — |               — |
| Casino                        |         −500 |                        −500 |          — |               — |
| **Early game, Cashier**       | **≈ 1,760**ⁱ |                **≈ 11,100** |  **1,270** |       **1,540** |

ⁱ Today an active player who fishes and hunts makes less than one who only begs. Without the tools, the same player
makes about 10,200 a day, almost all of it from begging.

A pet then adds 3–30% to work, fishing, hunting and scouting while it is looked after (§5.3).

### Every purchase and its payback

| Purchase           | Price       | Now                            | Proposed                                      |
| ------------------ | ----------- | ------------------------------ | --------------------------------------------- |
| Fishing Rod        | 2,500       | Returns 500 once (**loss**)    | 60 casts at ~120 each, pays back in ~21 casts |
| Hunting Rifle      | 7,500       | Returns 1,025 once (**loss**)  | 40 hunts at ~350 each, pays back in ~21 hunts |
| Carbon Rod (new)   | 12,000      | —                              | 200 casts, better catches                     |
| Laptop             | 5,000       | Unlocks Programmer, ~13 shifts | Unchanged                                     |
| Padlock            | 1,000       | Blocks one robbery             | Unchanged                                     |
| Bank Upgrade       | 10,000      | Does nothing (**loss**)        | Removed and refunded (§6)                     |
| Small Apartment    | 25,000      | 100/h, 10 days                 | 60/h, 17 days                                 |
| Suburban House     | 75,000      | 250/h, 12.5 days               | 160/h, 19.5 days                              |
| Beach House        | 150,000     | 500/h, 12.5 days               | 300/h, 21 days                                |
| Mansion            | 500,000     | 1,500/h, 14 days               | 900/h, 23 days                                |
| Coffee Shop        | 50,000      | 200/h, 10 days                 | 110/h, 19 days                                |
| Restaurant         | 150,000     | 750/h, 8 days                  | 300/h, 21 days                                |
| Supermarket        | 300,000     | 1,200/h, 10 days               | 550/h, 23 days                                |
| Tech Company       | 1,000,000   | 5,000/h, 8 days                | 1,700/h, 24.5 days                            |
| Hamster … Goldfish | 1,000–2,000 | Earn 0, cost food (**loss**)   | +3% boost, food ~15 a day                     |
| Phoenix            | 1,000,000   | 1,000/h, 42 days               | +30% boost, 300/h allowance                   |

Owning everything pays at most **3,860 an hour** (down from 9,650), and only while the owner plays (§5.4).

## 5. Recommendation

### 5.1 Fix what is broken

- **Begging** pays 10–100 every 10 minutes, and nothing once wallet plus bank pass 25,000. It stays a lifeline for
  new players without beating work.
- **Job levels grow.** One level per 10 shifts worked, up to level 10 (+100% pay, as the code already intends).
  Existing players start at the level their `worked` counter has already earned.
- **Heist** success becomes `0.3 + 0.07 × crew` (capped at 65%), and a win pays 1.3–2.1×. A five-person crew ends up
  about +10%: worth organising, but no longer a printer.
- **The Bank Upgrade** leaves the shop. Every one owned is refunded at its full 10,000.

### 5.2 Fishing, hunting and scouting

These sit under a new **`/gather`** command, with `fish`, `hunt`, `scout`, `bag` and `sell` subcommands.

- **Tools wear out.** The rod lasts 60 casts and the rifle 40 hunts, shown on the inventory row. The Carbon Rod
  (12,000, 200 casts) catches rarer fish. Fishing has a 15-minute cooldown, hunting 30 minutes and scouting 20.
- **Loot tables with rarities.** Junk, common, uncommon, rare, epic and legendary, each with its own weight and sell
  price. Catches go into a **bag** of up to 50 stacks and are sold with **Sell all** or one at a time. The tables
  are pure data with the roll passed in, like the casino's, so the tests can compute each tool's expected return
  and pin it.
- **Scouting needs no tool.** It offers three places as buttons and pays a little, sometimes with an item: a padlock,
  pet treats, or bait for the next cast.

### 5.3 Pets that matter, in proportion to care

- Every pet gives a **boost** to work, fishing, hunting and scouting payouts: 3% for the cheapest up to 30% for the
  Phoenix, rising with price. Each rarity also adds one **perk**:
  - Common: none.
  - Uncommon: _finder_, an extra catch now and then.
  - Rare: _guard_, a share of each robbery blocked.
  - Epic: _swift_, gathering cooldowns 10% shorter.
  - Legendary: _lucky_, a better daily.
- **The effect follows care.** Care is the lower of hunger and happiness. The effect is full at 80 or more, falls in
  a straight line, and reaches nothing at 20, so neglect fades the effect gradually instead of cutting it off.
  Hunger and happiness fall 2 points an hour (they fall 1 today), so a pet wants attention about once a day.
- **Feeding costs a fixed share of what the pet returns.** Food for a day costs around a tenth of a casual player's
  gain from that pet's boost, so no pet is ever a loss for someone who looks after it.
- **Pets help a heist.** Each crew member's pet adds to the crew's chance of success while it is looked after:
  half a percentage point for a common pet, up to 3 points for a legendary, scaled by care like the boost. The total
  is capped at 70%, so a full crew of happy legendaries wins about +19% of the stake: still worth getting everyone
  together, but no longer free money.
- **Epic and legendary pets keep a small allowance** of 100–300 coins an hour, counted as passive income, so nobody
  who bought a Phoenix for its income loses all of it.

### 5.4 Passive income with brakes

- Lower rates, as in the table: payback in 17–25 days instead of 8–14.
- **Pays only while you play.** Income lands for up to 24 hours after your last economy command, then waits until
  you are back. A week away earns one day, the same idea as UnbelievaBoat's missed payouts.
- **Properties can be sold back** for 60% of their price, which is a sink and gives players a way out of a bad
  purchase.
- **Passive income follows a server rate of its own** (below), so a server that pays double can still keep its
  passive income in check.

### 5.5 What server owners can change

Four new rows on `/economy settings` and the dashboard's Economy settings screen, each a percentage from the
existing `TUNING_RATES`. The defaults reproduce the tables above:

| Setting      | What it scales                           | Default |
| ------------ | ---------------------------------------- | ------: |
| Pace         | Every economy cooldown (lower is faster) |    100% |
| Passive rate | Houses, businesses and pet allowances    |    100% |
| Gather rate  | Fishing, hunting and scouting payouts    |    100% |
| Pet strength | The size of every pet boost and perk     |    100% |

The existing pay rate, starting wallet and robbing switch stay as they are.

### 5.6 New things to do

| Idea                           | Verdict   | Why                                                                                                                           |
| ------------------------------ | --------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Scout (search-style mini-game) | **Build** | Family-friendly, a choice instead of a coin flip, and a home for item drops                                                   |
| Daily quests and achievements  | **Build** | Three small tasks a day plus one-off milestones. Gives casual players goals without much new money                            |
| Prestige                       | **Build** | Give up your money and properties for a permanent +5% and a badge, up to 10 times. The strongest sink for the richest players |
| Crime-style command            | Skip      | `/rob` and `/heist` cover it, and it does not fit a family-friendly bot                                                       |
| Crafting                       | Later     | Bait and treats from scouting give most of the value. Full recipes are a content project                                      |
| Trading or a marketplace       | Later     | Alt-account farming and scams need moderation tools first. `/transfer` covers gifts                                           |
| Bounties                       | **Build** | Asked for by Alber. Designed so a crew can take a share of a bank without picking on new players (§9.2)                       |
| Seasonal events                | Later     | Needs someone to write content each season. The loot tables leave room for it                                                 |

**Making room under 100 commands.** Removing the casino (§9.4) frees one place. `/deposit` and `/withdraw` become
`/bank deposit` and `/bank withdraw`, and `/cooldowns` becomes `/economy-info cooldowns`, which frees two more. The
prefix forms (`t?deposit`, `t?dep`, `t?withdraw`, `t?cooldowns`) keep working as aliases. The three places go to
**`/gather`**, **`/quests`** (today's quests, achievements and prestige) and **`/bounty`**. The balance panel's Deposit
and Withdraw buttons stay where they are.

### 5.7 Inflation controls, all together

- **Faucets** are capped: the beg wealth line, the passive 24-hour window, heist EV near zero for small crews, and
  quests that pay modestly.
- **Sinks**: tool wear, pet food, property buy-back at 60%, prestige, the casino's edge, robbery fines and the heist's
  losing side.
- **A simulation test** runs 500 simulated players for 90 days through the real reward functions with a seeded
  random source: 20% active, 50% casual and 30% who stop playing. It fails if:
  - the total money supply grows more than a set percentage a day after day 30;
  - the richest 1% hold more than half of all money;
  - the median casual player cannot afford the Small Apartment by day 30;
  - any single source exceeds its share in the tables above.

## 6. Converting existing data

Nothing is deleted. Each account is converted the first time it is read after the update, in one place, guarded by
an `economyVersion` field. That follows the repository's rule of migrating on read with a test per field.

- **Rods and rifles** in an inventory become tools at full durability. A stack of three is three tools' worth of uses.
- **Bank Upgrades** are removed and 10,000 each is paid into the bank, with a one-line note the next time the player
  opens their balance.
- **Job level** is set from the shifts already worked (one level per 10, up to 10).
- **Properties** are kept at their new rates. For 30 days after the update, they can be sold back at **100%** of the
  price paid, so anyone who bought for the old returns can get their money out.
- **Pets** keep their species, name, hunger and happiness, and gain their boost and perk at once.
- **Balances** are untouched.

## 7. Tradeoffs

- **The richest players earn less passively.** That is the point, and the 30-day full buy-back is the fair way
  out. Without it, everyone with a Tech Company out-earns active play by about ten times, for ever.
- **A 24-hour passive window rewards checking in.** Someone away for a week misses six days. That is gentler than
  missing all of it, and it is what stops dormant fortunes from growing.
- **Moving three commands** changes how people type `/deposit`, `/withdraw` and `/cooldowns` (the prefix forms keep
  working). `/help` and the help articles will point to the new names.
- **More to tune means more to get wrong.** The simulation test and each tool's pinned expected return are there so
  a later change to a number shows what it does.

## 8. Build plan

Each step is its own PR, stacked in order. The branch numbers moved on while it was built, so each step names the
branch it landed on:

1. **feature-24: rebalance** (#42).
   - New constants and the four tuning settings (Discord panel, dashboard and API).
   - The beg wealth line, job levels and heist odds.
   - Property rates, the 24-hour window and sell-back.
   - The Bank Upgrade refund and the convert-on-read migration.
   - The simulation test.
2. **feature-25: gathering** (#43).
   - Durable tools, loot tables, the bag and selling.
   - `/gather fish | hunt | scout | bag | sell`.
   - The `/bank` and `/economy-info cooldowns` moves.
   - Help articles.
3. **feature-26: pets** (#44). Boosts and perks scaled by care, the new decay, allowances, and the pet panel showing what
   the pet is doing for you.
4. **feature-27: goals** (#45). `/quests` with daily quests, achievements and prestige, and the dashboard showing a
   member's prestige and achievements.
5. **feature-28: bounties** (#46). `/bounty`, the Vault Lock and the raid crew (§9.2).
6. **feature-23: the casino removed** (#41, §9.4). It went first, to free the command places.

The furry pet names (§9.3) landed with feature-26, and the changes post (§9.5) was `docs/economy.md`, generated by
`npm run docs:economy`.

Every step ships with tests, per-server settings where it adds behaviour, and dashboard text in all eight languages.

## 9. Alber's additions

Added after approval, from Alber's reply on 7 December 2026.

### 9.1 Pets boost heists

See §5.3: each crew member's well-kept pet adds to the success chance, capped at 70%.

### 9.2 Bounties

A bounty lets players team up against one rich player's **bank**, which `/rob` never touches.

- **Placing one.** `/bounty place @member amount` takes the amount from the poster's wallet at once (at least 5,000).
  More bounties on the same person add to the same pot. `/bounty list` shows who is wanted and for how much. The
  member is told by direct message, and the poster stays anonymous.
- **Who can be targeted.** Only members worth at least 50,000, so new players are never a target, and nobody more
  than once in 24 hours. Posters cannot target themselves, and they cannot join the raid on their own bounty.
- **The raid.** `/bounty raid @member` opens a crew like a heist: 2–5 people for 60 seconds. The target is pinged
  and has those 60 seconds to use a **Vault Lock**.
- **Odds.** Success is 35% plus 8 points per crew member, plus the crew's pets, minus the target's guard pet, capped
  at 75%.
- **A win** takes 5–10% of the target's bank, capped at 3 times the bounty, split equally. The crew also share the
  bounty pot.
- **A loss** costs each raider 10% of their wallet, paid to the target. The pot goes back to the posters, less a 10%
  fee that disappears, so bounties are a sink.
- **Protection.** The **Vault Lock** (shop, 15,000) blocks one raid outright when used inside the warning window.
  The guard pet perk also lowers the crew's chance. A member can hold at most two Vault Locks.
- **Server control.** Bounties follow the server's existing robbing switch, plus a switch of their own (on by
  default) on `/economy settings` and the dashboard. The bounty, the raid and the pay-outs are all atomic, like
  heist stakes.

### 9.3 Furry pet names

The ids stay the same, so every stored pet keeps working. Only the name, emoji and description change. A pet still
called its old species name (the stored name was never changed) takes the new one. A pet its owner renamed keeps
its name.

| Rarity    | Was                                           | Becomes                                                       |
| --------- | --------------------------------------------- | ------------------------------------------------------------- |
| Common    | Hamster, Goldfish, Guinea Pig, Budgie, Turtle | Fennec 🦊, Bunny 🐰, Raccoon 🦝, Otter 🦦, Red Panda 🐼       |
| Uncommon  | Rabbit, Ferret, Cockatiel, Hedgehog, Gecko    | Fox 🦊, Skunk 🦨, Deer 🦌, Hyena 🐾, Kobold 🦎                |
| Rare      | Cat, Dog, Parrot, Snake, Fox                  | Lynx 🐈, Husky 🐕, Gryphon 🦅, Naga 🐍, Kitsune 🦊            |
| Epic      | Monkey, Penguin, Panda, Koala, Wolf           | Sergal 🦈, Avali 🐦, Snow Leopard 🐆, Wyvern 🐲, Dire Wolf 🐺 |
| Legendary | Lion, Tiger, Dragon, Unicorn, Phoenix         | Lion 🦁, Protogen 🤖, Dragon 🐉, Kirin 🦄, Phoenix 🔥         |

Protogen, Sergal and Avali are open species, which anyone may use. Closed species, whose creators control who uses
them (Synths and Dutch Angel Dragons, for example), are left out on purpose.

### 9.4 The casino goes

The casino is switched off in production and will not be used, so it is removed entirely: `/casino`, its buttons,
`src/lib/casino`, its animations, its dashboard screen, its help articles, its privacy lines and its feature entry.

- **Money first.** Before the code goes, a one-off step at start-up refunds every stake still held in an open hand
  or roulette round. Without it, those stakes would vanish.
- **Collections left in place.** The four collections (`casinohands`, `casinostats`, `casinosettings` and
  `rouletterounds`) are left alone, not dropped. `npm run db:wipe` lists them for anyone who wants them gone.
- **The model barely moves.** The casino was a small sink (its 3–6% edge), and the bounty fee and tool wear more
  than replace it.

### 9.5 A changes post

When Stage 7 is built, a page in `docs/` (and so on the website's docs) presents the changes two ways:

- **A plain summary** of what is new and what changed for players and server owners.
- **A nerd view** with every number: each command's payouts and cooldowns, each tool's uses and expected return,
  each pet's boost, perk and food cost, each property's income and payback, the heist and bounty odds, and every
  server setting with what it scales.

The tables are generated from the constants by a script, so the page cannot drift from the code.
