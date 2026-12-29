# The economy simulation

Fifty-four made-up people play the economy for half a year, and every set of rules meets the same people on the same
days. It is how the numbers in the economy plan are made. The results are in
[economy-simulation-results.md](economy-simulation-results.md).

## Running it

```sh
npm run sim:economy                                                       # 60 seeds, 180 days, about half a minute
npm run sim:economy -- --seeds 5 --days 90                                # a quick look
npm run sim:economy -- --write docs/plans/economy-simulation-results.md   # what the committed results came from
```

It opens no database and starts no bot. The same code and seeds always give the same tables, on every machine. The seeds
are 1 to 60. Changing a payout in `src/` changes the results, so compare runs of one commit with each other.

`npm run check` never runs the 60 seeds. `tests/scripts/economySimulation.test.ts` runs a few short ones that check the
machinery: every meso is accounted for, the same seed gives the same answer, and the limits hold.

## Where each number comes from

| File in `scripts/economySimulation/` | Holds                                                                                                                  |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `people.ts`                          | `POPULATION`, **measured** from 18 to 28 December 2026 as group totals, and `ASSUMED`, the ranges each seed draws from |
| `schedule.ts`                        | When people come by. The windows are **assumed**; the number of visits is **fitted** to the measured shifts            |
| `rules.ts`                           | The sets of rules, and every number that is planned but not built                                                      |
| `contracts.ts`                       | What counts towards a contract, the quarter limit, and who is paid                                                     |
| `simulate.ts`                        | One server, a day at a time. Shifts, catches, robberies, heists and prices come from the bot's own functions in `src/` |

Telemetry gives the hours of the day `/work` is used, but never one person's own times, so the gaps between a person's
visits are not measured. The Coffee Shop table therefore repeats itself for several habits.

## Reading it honestly

- 54 people is a small server, so one of them deciding to prestige moves the total. Read the range, then the comparison
  against today on the same seeds, and the single value last.
- Each person, day and purpose has its own random stream. An extra shift under one rule does not change tomorrow's catch.
- It cannot say what is fun, or whether people play more because of a new feature. Everybody behaves as in December.
- Moderators' gifts, the lottery, treasure drops, bounties, achievements, the weekly goal and titles are not simulated.

When a planned part is built, make `rules.ts` read the real number and delete the written one.
