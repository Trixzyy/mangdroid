# Economy simulation: results

54 people, 60 seeds, 180 days. Brackets hold the middle 80% of the servers. Made by `npm run sim:economy`; how it works and what it assumes is in [economy-simulation.md](economy-simulation.md).

## Money and who holds it

| Rules                                        | Supply, day 90        | Same seeds, against today | Top 10% hold     | Supply, day 180        | Same seeds, against today | Top 10% hold     |
| -------------------------------------------- | --------------------- | ------------------------- | ---------------- | ---------------------- | ------------------------- | ---------------- |
| Today's rules                                | 11.1M (4.9M to 19.0M) |                           | 62% (56% to 70%) | 48.3M (23.2M to 82.7M) |                           | 66% (54% to 82%) |
| Approved rules, Option C                     | 9.9M (4.2M to 15.7M)  | -6% (-26% to +3%)         | 64% (55% to 74%) | 43.6M (20.4M to 73.0M) | -12% (-22% to -7%)        | 67% (54% to 82%) |
| Launch: approved rules and all four features | 10.4M (4.7M to 15.8M) | -1% (-22% to +12%)        | 64% (56% to 74%) | 44.7M (20.7M to 73.0M) | -12% (-19% to -4%)        | 66% (54% to 81%) |
| Launch, with the Coffee break instead        | 10.0M (4.5M to 15.9M) | -1% (-22% to +13%)        | 65% (56% to 74%) | 45.5M (20.8M to 73.5M) | -11% (-18% to -3%)        | 66% (53% to 81%) |
| Launch, with prestige Option A               | 10.3M (4.7M to 16.2M) | -1% (-22% to +12%)        | 64% (56% to 73%) | 46.0M (20.7M to 73.9M) | -12% (-19% to -3%)        | 66% (54% to 82%) |
| Launch without First steps                   | 10.3M (4.4M to 15.7M) | -5% (-22% to +10%)        | 64% (56% to 73%) | 44.6M (20.7M to 71.8M) | -13% (-20% to -4%)        | 67% (54% to 81%) |
| Launch without Careers                       | 9.9M (4.5M to 16.5M)  | -1% (-26% to +10%)        | 64% (55% to 74%) | 46.3M (20.8M to 73.6M) | -12% (-21% to -4%)        | 66% (54% to 81%) |
| Launch without facilities                    | 10.2M (4.4M to 16.0M) | +2% (-21% to +17%)        | 65% (55% to 73%) | 46.8M (20.9M to 75.5M) | -9% (-17% to +1%)         | 66% (53% to 80%) |
| Launch without contracts                     | 10.2M (4.5M to 15.8M) | -4% (-23% to +7%)         | 63% (56% to 71%) | 44.2M (20.5M to 71.1M) | -14% (-21% to -7%)        | 67% (54% to 82%) |

## The middle person in each group

| Rules                                        | Middle heavy, day 90 | Middle regular, day 90 | Middle occasional, day 90 | Middle heavy, day 180 | Middle regular, day 180 | Middle occasional, day 180 |
| -------------------------------------------- | -------------------- | ---------------------- | ------------------------- | --------------------- | ----------------------- | -------------------------- |
| Today's rules                                | 1,032,487            | 277,784                | 5,463                     | 5,813,434             | 1,521,436               | 13,313                     |
| Approved rules, Option C                     | 1,022,928            | 256,108                | 4,827                     | 5,019,861             | 1,436,122               | 11,327                     |
| Launch: approved rules and all four features | 991,837              | 275,138                | 5,954                     | 5,008,471             | 1,507,778               | 12,896                     |
| Launch, with the Coffee break instead        | 1,006,031            | 275,651                | 5,808                     | 5,021,888             | 1,528,152               | 12,783                     |

## Prestige

| Rules                                        | Middle heavy player can prestige on day | Middle regular player   | Prestiges on a server |
| -------------------------------------------- | --------------------------------------- | ----------------------- | --------------------- |
| Today's rules                                | 68 (52 to 96)                           | 128 (99 to not reached) | 9 (3 to 18)           |
| Approved rules, Option C                     | 59 (45 to 84)                           | 114 (85 to 165)         | 12 (3 to 21)          |
| Launch: approved rules and all four features | 58 (44 to 84)                           | 115 (87 to 159)         | 12 (4 to 22)          |
| Launch, with prestige Option A               | 58 (44 to 84)                           | 115 (87 to 159)         | 12 (4 to 22)          |

## Contracts, kits and facilities at launch

- Contracts filled: 100% (98% to 100%). People who add something: 18 (15 to 19). Paid each time: 11 (9 to 13).
- A Mechanic's kits save 662 (388 to 854) mesos of tools for each day they play, and 1,800 on the best day seen.
- Most repairs on one tool: 100% of its uses when new.
- Mesos spent on facilities: 1.3M (0.4M to 2.6M).

## Coffee Shop as approved: every wait 5%, then 10% shorter

| Who                                                      | Shifts a day | Extra shifts, level 1 | level 2 | Mesos a day, level 1 | level 2 | Days to pay back, 1 | 2      |
| -------------------------------------------------------- | ------------ | --------------------- | ------- | -------------------- | ------- | ------------------- | ------ |
| Heavy, as in the model (14 h, half come back on purpose) | 2.62         | +0.067                | +0.134  | 200                  | 402     | 87                  | 172    |
| Heavy, short day (10 h)                                  | 2.62         | +0.087                | +0.185  | 260                  | 554     | 67                  | 118    |
| Heavy, only drops by                                     | 2.62         | +0.065                | +0.131  | 194                  | 394     | 90                  | 174    |
| Heavy, returns 15 min after each wait                    | 2.62         | +0.093                | +0.194  | 279                  | 581     | 63                  | 116    |
| Heavy, almost on the dot, 18 h                           | 2.59         | +0.089                | +0.206  | 266                  | 617     | 66                  | 99     |
| Regular, as in the model (11 h)                          | 1.25         | +0.016                | +0.033  | 47                   | 100     | 399                 | 714    |
| Occasional, as in the model (6 h)                        | 0.33         | +0.001                | +0.003  | 3                    | 10      | 29,412              | 25,210 |

## Coffee break: one shift a day up to 30, then 60 minutes early

| Who                                                      | Shifts a day | Extra shifts, level 1 | level 2 | Mesos a day, level 1 | level 2 | Days to pay back, 1 | 2      |
| -------------------------------------------------------- | ------------ | --------------------- | ------- | -------------------- | ------- | ------------------- | ------ |
| Heavy, as in the model (14 h, half come back on purpose) | 2.62         | +0.153                | +0.266  | 459                  | 798     | 38                  | 103    |
| Heavy, short day (10 h)                                  | 2.62         | +0.190                | +0.332  | 569                  | 997     | 31                  | 82     |
| Heavy, only drops by                                     | 2.62         | +0.181                | +0.327  | 543                  | 981     | 32                  | 80     |
| Heavy, returns 15 min after each wait                    | 2.62         | +0.132                | +0.240  | 396                  | 720     | 44                  | 108    |
| Heavy, almost on the dot, 18 h                           | 2.59         | +0.091                | +0.187  | 272                  | 561     | 64                  | 121    |
| Regular, as in the model (11 h)                          | 1.25         | +0.057                | +0.110  | 172                  | 329     | 109                 | 239    |
| Occasional, as in the model (6 h)                        | 0.33         | +0.006                | +0.011  | 17                   | 33      | 5,190               | 11,029 |

## Where the money comes from at launch

| Source      | A day played, heavy |
| ----------- | ------------------- |
| property    | 26,110              |
| work        | 8,024               |
| gathering   | 3,008               |
| heists won  | 1,672               |
| quests      | 567                 |
| daily       | 329                 |
| contracts   | 291                 |
| first steps | 5                   |
| begging     | 2                   |
| pets        | -230                |
| facilities  | -636                |
| tools       | -850                |
| fines       | -1,325              |
| heists lost | -1,709              |

| Source      | A day played, regular |
| ----------- | --------------------- |
| property    | 10,423                |
| work        | 3,425                 |
| heists won  | 867                   |
| contracts   | 124                   |
| gathering   | 118                   |
| daily       | 105                   |
| quests      | 40                    |
| first steps | 6                     |
| begging     | 3                     |
| tools       | -147                  |
| pets        | -246                  |
| facilities  | -382                  |
| fines       | -397                  |
| heists lost | -859                  |
