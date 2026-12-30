# Prestige gives up everything that can be saved up

The Prestige tab of `/quests` is in `questScreen.util.ts`, the rules in `quests.util.ts`, and `prestigeAccount` makes the
trade.

- **What counts is wallet, bank, house and businesses**, at the price paid. `netWorthOf` shows it and `prestigeAccount`
  checks the same sum in the update that takes it, through `PROPERTY`. A test compares the two on odd accounts. Items,
  pets, looks, facilities and money held in a heist, raid or pot do not count.
- **The bag and today's quest progress go too.** Kept, they could be saved up and paid at the higher rate. The
  confirmation says so when there is something to sell or claim first.
- **Nothing else restarts**: no cooldown, no streak, no transfer limit. `tests/database/prestige.test.ts` names every field
  of an account as given up or kept, and fails when a new one is in neither list.
- **The 5% a level reaches shifts, the daily, gathering, houses, businesses, daily quests and their bonus**, and nothing
  else: not the weekly goal, achievements, a pet's allowance, begging, heists, robbing or the plantation.
- **Property and quests use `prestiged`**, which no pet adds to. Shifts and catches use `boosted`, where the pet's share and
  the prestige are added together.
- **Bounties keep their own measure**, `targetWorthOf`, without businesses, so nobody became a target by this change.
