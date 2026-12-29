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
visits are not measured. The Coffee break table therefore repeats itself for several habits.

## How the approved rules are modelled

Nothing here is measured. It is what the model does with the rules.

- **Coffee break.** One shift in any 24 hours may start up to 30, then 60 minutes early. The 24 hours run from the last
  early shift and the next wait from the shift that was really worked. Only the owner of the shop gains.
- **Paying back** is counted in calendar days, the ones a person stays away included. What an extra shift pays is a
  level 10 Doctor's, and the second level is counted on what it adds to the first.
- **Daily quests.** Each of the three is finished with the same chance, set so the average is the measured one. Finishing
  all three adds 500. How often people really finish all three has not been measured. A quest pays the pool's average.
- **First steps.** The eight milestones, each once: the daily, a shift, taking a job (a starter rod with 15 casts), five
  casts (3 bait), selling a catch, a daily quest (a Padlock), 1,000 in the bank and ten shifts. Assumed: people take a job
  before their first shift, sell a catch at once, and bank 1,000 as soon as they have it. The starter rod is used when no
  other rod is left. A Padlock stops the next attempt, as it does in the bot.
- **Robbery.** Every attempt has a minute. It is drawn within the robber's window, with an hour between one robber's
  attempts, and all are played in order. One that takes money protects the target for exactly 60 minutes. An attempt on
  somebody protected is given up, and the robber does not pick another target.

## Reading it honestly

- 54 people is a small server, so one of them deciding to prestige moves the total. Read the range, then the comparison
  against today on the same seeds, and the single value last.
- Each person, day and purpose has its own random stream. An extra shift under one rule does not change tomorrow's catch.
- It cannot say what is fun, or whether people play more because of a new feature. Everybody behaves as in December.
- Moderators' gifts, the lottery, treasure drops, bounties, achievements, the weekly goal titles and a pet guarding
  against robbery are not simulated.

When a planned part is built, make `rules.ts` read the real number and delete the written one.
