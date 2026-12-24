# 💰 The economy

What changed in the Stage 7 rebalance, in plain words first and then every number. Set it in your server with
`/economy settings` or on the dashboard.

## The short version

### For players

- **Nobody lost anything.** Every balance, item, pet and property was kept. Bank Upgrades, which never did
  anything, were refunded at 10,000 each into your bank.
- **Fishing and hunting finally pay.** Rods and rifles wear out over many uses instead of breaking on the first,
  catches go into a bag, and you sell them when you like. `/gather fish`, `/gather hunt`, `/gather scout`,
  `/gather bag` and `/gather sell`.
- **Scouting is new.** No tool needed: pick one of three places and see what turns up, sometimes a Padlock or bait.
- **Jobs level up.** Every 10 shifts raise your job level, up to
  10, and each level adds 10% to your pay.
- **Begging is for getting started.** It stops paying once your wallet and bank pass 25,000.
- **Pets earn their keep.** A well-kept pet adds to your work, gathering and scouting pay, rarer pets bring
  perks, the rarest pay an allowance, and every pet helps your heist crew. A pet you neglect fades out gradually.
- **Pets have furry names now.** Same pets underneath, so nothing you own changed. The list is below.
- **Properties pay while you play.** Houses and businesses pay for a day after your last economy command, then
  wait for you to come back. Their hourly rates are lower and they sell back for
  60% of the price, or the whole price for 30 days after the
  update if you bought before it.
- **Heists are fairer.** Still the best thing to do together, but a full crew no longer prints money.
- **Quests.** `/quests` gives you 3 quests a day, 17
  achievements to earn, and prestige: trade your money and properties for a boost that lasts for good.
- **Bounties.** Put money on a rich member with `/bounty place`, then raid their bank with a crew using
  `/bounty raid`. A Vault Lock from the shop stops a raid if the target presses it in time.
- **The casino is gone.** Any stake it was still holding was paid back.
- **Moved commands.** `/deposit` and `/withdraw` are now `/bank deposit` and `/bank withdraw`, and
  `/cooldowns` is `/economy cooldowns`. The old prefix forms still work.

### For server owners

`/economy settings` and the dashboard's **Economy settings** page now scale more than pay. Each rate goes from a
quarter to three times the bot's own numbers, and a server that changes nothing plays by the numbers below:

- **Pay**: `/daily`, `/work` and `/beg`.
- **Cooldowns**: how long every economy cooldown lasts.
- **Passive income**: houses, businesses and pet allowances.
- **Gathering**: fishing, hunting and scouting.
- **Pet strength**: every pet boost, perk, heist bonus and allowance.
- **Quests**: what quests and achievements pay.
- **Bounties**: a switch of its own, on by default. Bounties are off whenever robbing is.

## The nerd view

Every number on this page is read from the code by
`npm run docs:economy`, so it is what the bot does today.

### Cooldowns

| Command                | Cooldown   |
| ---------------------- | ---------- |
| `/daily`               | 1 day      |
| `/work`                | 3 hours    |
| `/rob`                 | 1 hour     |
| `/heist` (each member) | 3 hours    |
| `/beg`                 | 10 minutes |
| `/gather fish`         | 15 minutes |
| `/gather hunt`         | 30 minutes |
| `/gather scout`        | 20 minutes |

### Pay

| Source      | Pays                                         |
| ----------- | -------------------------------------------- |
| New account | 500 in the wallet                            |
| `/daily`    | 250 + 50 a streak day, up to 30 days (1,750) |
| `/beg`      | 10–100, nothing at 25,000 net worth or more  |
| `/rob`      | 40% to succeed; caught, you pay a 15% fine   |

### Jobs

Pay rises 10% a level. One level per 10 shifts, up to 10.

| Job                | Needs  | Level 0 | Level 10 |
| ------------------ | ------ | ------: | -------: |
| 💰 Cashier         | —      |     250 |      500 |
| 🚚 Delivery Driver | —      |     400 |      800 |
| 💻 Programmer      | Laptop |     800 |    1,600 |
| 👨‍⚕️ Doctor          | Laptop |   1,500 |    3,000 |

### Tools and catches

Expected value is one use before the server's gathering rate. Bait leaves junk out.

| Tool          |  Price | Uses | Per use | Per use with bait | Pays back after |
| ------------- | -----: | ---: | ------: | ----------------: | --------------- |
| Carbon Rod    | 12,000 |  200 |     212 |               235 | 57 uses         |
| Fishing Rod   |  2,500 |   60 |     127 |               167 | 20 uses         |
| Hunting Rifle |  7,500 |   40 |     369 |               430 | 21 uses         |

**Fishing Rod**

| Catch         | Rarity    | Chance | Sells for |
| ------------- | --------- | -----: | --------: |
| 🥾 Old Boot   | junk      |    15% |         5 |
| 🥫 Tin Can    | junk      |    10% |         8 |
| 🐟 Sardine    | common    |    30% |        60 |
| 🐟 Mackerel   | common    |    20% |        90 |
| 🐠 Salmon     | uncommon  |    12% |       150 |
| 🐡 Tuna       | rare      |     8% |       350 |
| 🗡️ Swordfish  | epic      |     4% |       700 |
| ✨ Golden Koi | legendary |     1% |     1,500 |

**Carbon Rod**

| Catch         | Rarity    | Chance | Sells for |
| ------------- | --------- | -----: | --------: |
| 🥾 Old Boot   | junk      |     5% |         5 |
| 🥫 Tin Can    | junk      |     5% |         8 |
| 🐟 Sardine    | common    |    25% |        60 |
| 🐟 Mackerel   | common    |    22% |        90 |
| 🐠 Salmon     | uncommon  |    18% |       150 |
| 🐡 Tuna       | rare      |    14% |       350 |
| 🗡️ Swordfish  | epic      |     8% |       700 |
| ✨ Golden Koi | legendary |     3% |     1,500 |

**Hunting Rifle**

| Catch            | Rarity    | Chance | Sells for |
| ---------------- | --------- | -----: | --------: |
| 🦴 Broken Antler | junk      |    15% |        20 |
| 🐇 Rabbit        | common    |    30% |       180 |
| 🐦 Pheasant      | common    |    20% |       250 |
| 🐗 Wild Boar     | uncommon  |    15% |       450 |
| 🦌 Deer          | rare      |    12% |       700 |
| 🫎 Elk           | epic      |     6% |     1,000 |
| 🤍 White Stag    | legendary |     2% |     2,500 |

### Scouting

Every risk pays about the same on average; a wilder place swings further.

| Risk   | Places                          | Average mesos |
| ------ | ------------------------------- | ------------: |
| safe   | the park, the market square     |            55 |
| steady | the riverbank, a dusty attic    |            60 |
| wild   | the old pier, an abandoned mine |            60 |

### Properties

Passive income lands for 1 day after the owner's last economy command. A sale returns 60%.

| Property           |     Price | Per hour | Pays back in | Sells back for |
| ------------------ | --------: | -------: | -----------: | -------------: |
| 🏢 Small Apartment |    25,000 |       60 |    17.4 days |         15,000 |
| 🏡 Suburban House  |    75,000 |      160 |    19.5 days |         45,000 |
| 🏖️ Beach House     |   150,000 |      300 |    20.8 days |         90,000 |
| 🏰 Mansion         |   500,000 |      900 |    23.1 days |        300,000 |
| ☕ Coffee Shop     |    50,000 |      110 |    18.9 days |         30,000 |
| 🍽️ Restaurant      |   150,000 |      300 |    20.8 days |         90,000 |
| 🛒 Supermarket     |   300,000 |      550 |    22.7 days |        180,000 |
| 📱 Tech Company    | 1,000,000 |    1,700 |    24.5 days |        600,000 |

### Pets

A pet gives its whole effect at 80 care and nothing at 20, in a straight line between. Care is the lower of happiness and fullness, which fall 2 points an hour.

| Pet             | Was        | Rarity    |     Price | Boost | Food | Allowance/h | Heist       | Perks                          |
| --------------- | ---------- | --------- | --------: | ----: | ---: | ----------: | ----------- | ------------------------------ |
| 🦊 Fennec       | Hamster    | Common    |     1,000 |    3% |   25 |           — | +0.5 points | —                              |
| 🐰 Bunny        | Goldfish   | Common    |     1,500 |    5% |   25 |           — | +0.5 points | —                              |
| 🦝 Raccoon      | Guinea Pig | Common    |     2,000 |    6% |   25 |           — | +0.5 points | —                              |
| 🦦 Otter        | Budgie     | Common    |     3,000 |    7% |   25 |           — | +0.5 points | —                              |
| 🐼 Red Panda    | Turtle     | Common    |     5,000 |    9% |   27 |           — | +0.5 points | —                              |
| 🦊 Fox          | Rabbit     | Uncommon  |     7,500 |   11% |   33 |           — | +1 points   | Finder                         |
| 🦨 Skunk        | Ferret     | Uncommon  |     9,000 |   12% |   36 |           — | +1 points   | Finder                         |
| 🦌 Deer         | Cockatiel  | Uncommon  |    10,000 |   12% |   36 |           — | +1 points   | Finder                         |
| 👽 Bob          | Hedgehog   | Uncommon  |    12,000 |   13% |   39 |           — | +1 points   | Finder                         |
| 🦎 Kobold       | Gecko      | Uncommon  |    15,000 |   14% |   42 |           — | +1 points   | Finder                         |
| 🐈 Lynx         | Cat        | Rare      |    20,000 |   15% |   45 |           — | +1.5 points | Finder, Guard                  |
| 🐕 Husky        | Dog        | Rare      |    25,000 |   16% |   48 |           — | +1.5 points | Finder, Guard                  |
| 🦅 Gryphon      | Parrot     | Rare      |    30,000 |   16% |   48 |           — | +1.5 points | Finder, Guard                  |
| 🐍 Naga         | Snake      | Rare      |    40,000 |   17% |   51 |           — | +1.5 points | Finder, Guard                  |
| 🦊 Kitsune      | Fox        | Rare      |    50,000 |   18% |   54 |           — | +1.5 points | Finder, Guard                  |
| 🦈 Sergal       | Monkey     | Epic      |    75,000 |   20% |   60 |         100 | +2 points   | Finder, Guard, Swift           |
| 🐦 Avali        | Penguin    | Epic      |    90,000 |   21% |   63 |         125 | +2 points   | Finder, Guard, Swift           |
| 🐆 Snow Leopard | Panda      | Epic      |   100,000 |   21% |   63 |         150 | +2 points   | Finder, Guard, Swift           |
| 🐲 Wyvern       | Koala      | Epic      |   120,000 |   22% |   66 |         175 | +2 points   | Finder, Guard, Swift           |
| 🐺 Dire Wolf    | Wolf       | Epic      |   150,000 |   23% |   69 |         200 | +2 points   | Finder, Guard, Swift           |
| 🦁 Lion         | Lion       | Legendary |   200,000 |   24% |   72 |         200 | +3 points   | Finder, Guard, Swift, Generous |
| 🤖 Protogen     | Tiger      | Legendary |   300,000 |   25% |   75 |         225 | +3 points   | Finder, Guard, Swift, Generous |
| 🐉 Dragon       | Dragon     | Legendary |   500,000 |   27% |   81 |         250 | +3 points   | Finder, Guard, Swift, Generous |
| 🦄 Kirin        | Unicorn    | Legendary |   750,000 |   29% |   87 |         275 | +3 points   | Finder, Guard, Swift, Generous |
| 🔥 Phoenix      | Phoenix    | Legendary | 1,000,000 |   30% |   90 |         300 | +3 points   | Finder, Guard, Swift, Generous |

| Perk     | Does                                            | Size             |
| -------- | ----------------------------------------------- | ---------------- |
| Finder   | an extra catch now and then                     | 15%              |
| Guard    | stops part of every robbery                     | 25% of a robbery |
| Swift    | shorter fishing, hunting and scouting cooldowns | 10% shorter      |
| Generous | a bigger daily                                  | 25% more         |

### Heists

Each member puts in the same stake. A win pays 1.3–2.1× it back; pets add to the odds, up to 70%.

| Crew | Chance without pets |
| ---- | ------------------: |
| 2    |                 44% |
| 3    |                 51% |
| 4    |                 58% |
| 5    |                 65% |

### Bounties

| Rule                 | Value                                                      |
| -------------------- | ---------------------------------------------------------- |
| Least bounty         | 5,000                                                      |
| Target must be worth | 50,000                                                     |
| Raids on one member  | once every 1 day                                           |
| Crew                 | 2–5, 1 minute to join                                      |
| Stake each           | 10% of the wallet, at least 1,000                          |
| Win                  | 5%–10% of the bank, at most 3× the pot, plus the pot       |
| Loss                 | stakes to the target; the pot back to its posters less 10% |
| Guard pet            | takes 10% off the crew's chance                            |
| Vault Lock           | 15,000, hold up to 2                                       |

| Crew | Chance without pets |
| ---- | ------------------: |
| 2    |                 51% |
| 3    |                 59% |
| 4    |                 67% |
| 5    |                 75% |

### Quests

3 a day, picked from what you can do. Claiming all of them pays 500 more.

| Quest                         | Reward |
| ----------------------------- | -----: |
| Work 2 shifts                 |    400 |
| Work 4 shifts                 |    700 |
| Collect your daily            |    250 |
| Go fishing 3 times            |    450 |
| Go fishing 6 times            |    700 |
| Go hunting 3 times            |    450 |
| Go scouting twice             |    350 |
| Go scouting 4 times           |    600 |
| Sell 10 catches from your bag |    450 |
| Feed your pet                 |    250 |
| Walk your pet                 |    250 |
| Take part in a heist          |    500 |

| Achievement   | For                         | Reward |
| ------------- | --------------------------- | -----: |
| Clocked in    | Work your first shift       |    250 |
| Hard worker   | Work 50 shifts              |  3,000 |
| Career        | Work 250 shifts             | 12,000 |
| Angler        | Go fishing 50 times         |  3,000 |
| Master angler | Go fishing 500 times        | 15,000 |
| Tracker       | Go hunting 50 times         |  3,000 |
| Big game      | Go hunting 500 times        | 15,000 |
| Explorer      | Go scouting 50 times        |  3,000 |
| Trader        | Sell 500 catches            |  5,000 |
| Good carer    | Feed your pet 30 times      |  3,000 |
| In the crew   | Pull off 5 heists           |  4,000 |
| Regular       | Reach a 7-day daily streak  |  2,000 |
| Devoted       | Reach a 30-day daily streak | 10,000 |
| Questing      | Finish 25 quests            |  5,000 |
| Quest master  | Finish 100 quests           | 20,000 |
| Fresh start   | Prestige for the first time |      0 |
| Legend        | Prestige ten times          |      0 |

### Prestige

Each prestige adds 5% to work, the daily and gathering, up to 10 times. It resets your wallet, bank, house and businesses.

| Prestige | Net worth needed | Boost after |
| -------- | ---------------: | ----------: |
| 1        |          500,000 |          5% |
| 2        |        1,000,000 |         10% |
| 3        |        1,500,000 |         15% |
| 4        |        2,000,000 |         20% |
| 5        |        2,500,000 |         25% |
| 6        |        3,000,000 |         30% |
| 7        |        3,500,000 |         35% |
| 8        |        4,000,000 |         40% |
| 9        |        4,500,000 |         45% |
| 10       |        5,000,000 |         50% |

### Server rates

Each is one of 25%, 50%, 75%, 100%, 125%, 150%, 200%, 300%. A cooldown rate of 50% halves every wait.
