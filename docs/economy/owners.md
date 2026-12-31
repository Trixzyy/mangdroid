# For server owners

What you can change about the economy in your server. Back to [the economy guide](../economy.md).

**On this page:** [Rates](#rates) · [Switches and limits](#switches-and-limits) · [Everything else you can run](#everything-else-you-can-run)

You do not have to set anything up. The economy works from the moment the bot joins, on the numbers in this guide. If you want it faster, slower, kinder or meaner, open `/economy settings` or the **Economy settings** page on the dashboard. Both need **Manage Server**.

## Rates

Each one goes from 25% to 300% of the bot's own numbers.

| Rate           | What it changes                                                                |
| -------------- | ------------------------------------------------------------------------------ |
| Pay            | `/daily`, `/work` and `/beg`                                                   |
| Cooldowns      | Every wait. Lower is faster                                                    |
| Passive income | What houses, businesses and the rarest pets pay each hour                      |
| Gathering      | What fishing, hunting and scouting pay                                         |
| Pet strength   | Everything a pet does, including in a heist                                    |
| Quests         | What first steps, quests, achievements, the weekly goal and town contracts pay |
| XP             | What a message earns towards a level. It has nothing to do with mesos          |

**Worked example.** Set **Pay** to 150% and a Doctor's shift goes from 1,500 to 2,250. Set **Cooldowns** to 50% as well and they can work every 1 hour, 30 minutes instead of every 3 hours, so together that is three times the money. Prices never change, so go gently and change one thing at a time.

## Switches and limits

- **Robbing** off stops `/rob`, and bounties with it.
- **Bounties** off stops only bounties.
- **New accounts start with** sets what a newcomer gets. It is 500 unless you change it, and only counts for accounts opened from then on.
- **New accounts can send** sets how much somebody can `/transfer` a day in their first week, so that a second account is a poor way to feed a first one. It is 100,000 unless you change it, and 0 means no limit.

## Everything else you can run

| Command               | What it is for                                                              | Who can                                                            |
| --------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `/economy server`     | How much money there is, who has the most, and how the weekly goal is going | Everybody                                                          |
| `/economy shop-role`  | Sell a role in the shop                                                     | Manage Roles                                                       |
| `/lottery setup`      | Start a lottery                                                             | Manage Server. Administrator for a starting pot above 50,000 mesos |
| `/treasure configure` | Hide mesos in chat                                                          | Manage Server. Administrator for drops above 5,000 mesos           |
| `/give currency`      | Give a member mesos                                                         | Administrator                                                      |
| `/give prize`         | Give a member a title, a colour, a pet or an item                           | Administrator                                                      |
| `/reset user`         | Wipe one member's economy                                                   | Administrator                                                      |
| `/reset server`       | Wipe everybody's. There is no way back                                      | Administrator                                                      |
