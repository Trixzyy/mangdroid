# Economy simulation: results

54 people, 60 seeds, 180 days. Brackets hold the middle 80% of the servers. Made by `npm run sim:economy`; how it works and what it assumes is in [economy-simulation.md](economy-simulation.md).

## Money and who holds it

| Rules                                        | Supply, day 90        | Same seeds, against today | Top 10% hold     | Supply, day 180        | Same seeds, against today | Top 10% hold     |
| -------------------------------------------- | --------------------- | ------------------------- | ---------------- | ---------------------- | ------------------------- | ---------------- |
| Today's rules                                | 11.2M (4.9M to 18.9M) |                           | 62% (56% to 70%) | 48.8M (22.3M to 83.6M) |                           | 67% (54% to 83%) |
| Approved rules, Option C                     | 10.4M (4.0M to 15.5M) | -4% (-28% to +4%)         | 65% (57% to 75%) | 43.9M (20.9M to 72.4M) | -13% (-23% to -5%)        | 67% (53% to 80%) |
| Launch: approved rules and all four features | 9.8M (4.5M to 16.2M)  | +1% (-27% to +14%)        | 65% (56% to 73%) | 45.0M (21.1M to 73.3M) | -12% (-19% to -1%)        | 65% (54% to 79%) |
| Launch, with prestige Option A               | 10.0M (4.5M to 16.2M) | +1% (-27% to +13%)        | 65% (56% to 73%) | 45.0M (21.1M to 73.3M) | -12% (-20% to -2%)        | 66% (54% to 79%) |
| Launch without First steps                   | 9.9M (4.4M to 16.0M)  | -2% (-28% to +10%)        | 66% (57% to 74%) | 45.0M (21.0M to 72.4M) | -12% (-19% to -4%)        | 67% (53% to 79%) |
| Launch without Careers                       | 10.1M (4.5M to 16.9M) | -1% (-25% to +11%)        | 64% (56% to 72%) | 46.0M (21.2M to 73.9M) | -12% (-20% to -2%)        | 66% (53% to 80%) |
| Launch without facilities                    | 10.3M (4.5M to 16.4M) | +4% (-24% to +19%)        | 65% (55% to 72%) | 46.4M (21.7M to 75.1M) | -9% (-19% to 0%)          | 65% (53% to 78%) |
| Launch without contracts                     | 10.1M (4.6M to 15.7M) | -3% (-24% to +8%)         | 64% (57% to 72%) | 45.2M (20.5M to 72.1M) | -14% (-21% to -5%)        | 67% (54% to 80%) |

## The middle person in each group

| Rules                                        | Middle heavy, day 90 | Middle regular, day 90 | Middle occasional, day 90 | Middle heavy, day 180 | Middle regular, day 180 | Middle occasional, day 180 |
| -------------------------------------------- | -------------------- | ---------------------- | ------------------------- | --------------------- | ----------------------- | -------------------------- |
| Today's rules                                | 991,287              | 282,553                | 5,129                     | 5,671,841             | 1,497,322               | 13,139                     |
| Approved rules, Option C                     | 989,208              | 259,209                | 4,881                     | 4,860,136             | 1,377,053               | 12,300                     |
| Launch: approved rules and all four features | 1,006,896            | 262,409                | 6,093                     | 5,021,956             | 1,579,734               | 13,580                     |

## Prestige

| Rules                                        | Middle heavy player can prestige on day | Middle regular player | Prestiges on a server |
| -------------------------------------------- | --------------------------------------- | --------------------- | --------------------- |
| Today's rules                                | 68 (52 to 97)                           | 130 (97 to 180)       | 9 (3 to 18)           |
| Approved rules, Option C                     | 59 (44 to 84)                           | 114 (87 to 163)       | 12 (3 to 21)          |
| Launch: approved rules and all four features | 58 (44 to 84)                           | 113 (86 to 160)       | 11 (4 to 21)          |
| Launch, with prestige Option A               | 58 (44 to 84)                           | 113 (86 to 159)       | 11 (4 to 21)          |

## Contracts, kits and facilities at launch

- Contracts filled: 100% (95% to 100%). People who add something: 18 (15 to 19). Paid each time: 11 (9 to 13).
- A Mechanic's kits save 664 (387 to 861) mesos of tools for each day they play, and 1,800 on the best day seen.
- Most repairs on one tool: 100% of its uses when new.
- Mesos spent on facilities: 1.2M (0.4M to 2.5M).

## Robbery, daily quests and First steps

- Attempts refused because the target was robbed less than an hour before: 3% (2% to 4%).
- Days with a daily quest finished on which all three were: 8% (4% to 16%).
- People who finished at least one First step: 28 (19 to 36). All of these, by step: claim the daily 28, work a shift 28, take a job 28, fish five times 12, sell a catch 25, finish a daily quest 12, bank 1,000 28, ten shifts 19.

## Coffee break: one shift in any 24 hours, up to 30, then 60 minutes early

An extra shift is counted at 3,000 mesos, a level 10 Doctor's, so these are the shortest paybacks: a lower job takes longer. The shifts a day and the share of days played are measured. When people come by is assumed, which is why several habits are shown.

| Who                                                      | Plays on | Shifts, day played | Extra shifts, day played (1, 2) | Mesos, **day played** (1, 2) | Mesos, **calendar day** (1, 2) | Pays back in **calendar days** (1, then 2) |
| -------------------------------------------------------- | -------- | ------------------ | ------------------------------- | ---------------------------- | ------------------------------ | ------------------------------------------ |
| Heavy, as in the model (14 h, half come back on purpose) | 86%      | 2.61               | +0.130, +0.224                  | 390, 671                     | 339, 582                       | 44, 123                                    |
| Heavy, short day (10 h)                                  | 86%      | 2.62               | +0.162, +0.278                  | 486, 833                     | 421, 722                       | 36, 100                                    |
| Heavy, only drops by                                     | 86%      | 2.62               | +0.160, +0.275                  | 480, 824                     | 416, 714                       | 36, 101                                    |
| Heavy, returns 15 min after each wait                    | 86%      | 2.60               | +0.126, +0.226                  | 378, 679                     | 328, 588                       | 46, 115                                    |
| Heavy, almost on the dot, 18 h                           | 86%      | 2.58               | +0.088, +0.175                  | 264, 526                     | 229, 456                       | 66, 132                                    |
| Regular, as in the model (11 h)                          | 80%      | 1.25               | +0.054, +0.100                  | 162, 301                     | 131, 243                       | 115, 267                                   |
| Occasional, as in the model (6 h)                        | 17%      | 0.33               | +0.005, +0.014                  | 15, 42                       | 2, 7                           | 6,000, 6,667                               |

## Where the money comes from at launch

| Source           | A day played, heavy |
| ---------------- | ------------------- |
| property         | 26,581              |
| work             | 8,132               |
| gathering        | 3,012               |
| heists won       | 1,689               |
| quests           | 567                 |
| daily            | 329                 |
| contracts        | 294                 |
| all three quests | 35                  |
| first steps      | 5                   |
| begging          | 2                   |
| pets             | -230                |
| facilities       | -625                |
| tools            | -848                |
| fines            | -1,307              |
| heists lost      | -1,704              |

| Source           | A day played, regular |
| ---------------- | --------------------- |
| property         | 10,727                |
| work             | 3,480                 |
| heists won       | 871                   |
| contracts        | 132                   |
| gathering        | 120                   |
| daily            | 105                   |
| quests           | 40                    |
| first steps      | 6                     |
| begging          | 3                     |
| all three quests | 0                     |
| tools            | -145                  |
| pets             | -247                  |
| fines            | -395                  |
| facilities       | -402                  |
| heists lost      | -858                  |
