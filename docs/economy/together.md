# Together and long-term

What to do with other people, and what to work towards. The numbers are the bot's own. A server can change its rates, so yours may pay a little more or less. Back to [the economy guide](../economy.md).

**On this page:** [Heists](#heists) · [Bounties](#bounties) · [Quests and the weekly goal](#quests-and-the-weekly-goal) · [Prestige](#prestige) · [The lottery](#the-lottery)

## Heists

A heist is a job for 2 to 5 people. Somebody runs `/heist` with a stake, and the others press **Join the crew** within 1 minute. Everybody puts in the same.

Win, and everybody gets their stake back with more on top. Lose, and every stake is gone. If the heist is called off, everybody gets their mesos back.

### Heists: what people ask

**Is a bigger crew always better?** Yes, up to 5. Every extra person adds 7 points to the odds, and nobody's winnings get smaller for sharing.

**Do our pets help?** Yes. Each looked-after pet in the crew adds a little, but never past 70% altogether. A hungry pet adds less.

**Should we buy gear?** If the crew is not at 70% already. One person pays for it and everybody gets the better odds, so take turns.

**Can I join two heists in a row?** Yes. Everybody in a finished heist waits 3 hours before _starting_ another, but you can always join somebody else's.

### Heists: nerdy details

The odds are 30%, plus 7 points for each person. A win pays each stake 1.3 to 2.1 times over, 1.7 on average.

| Crew | Chance | What a 1,000 stake is worth on average |
| ---- | -----: | -------------------------------------: |
| 2    |    44% |                                    748 |
| 3    |    51% |                                    867 |
| 4    |    58% |                                    986 |
| 5    |    65% |                                  1,105 |

So a crew needs a chance of about 58.8% before heists make mesos over time.

**Worked example.** Four of you raise a heist to 58%. Two well-kept Legendary pets add 3 points each, so 64%. If one of them has been left at 50%, it adds 1.5 points instead, so 62.5%. Pets can never take it past 70%.

**Gear** adds up to 3 points and costs 5% of all the stakes together. With 1,000 each, that crew of four pays 200 to go from 64% to 67%, which is worth about 204 to all of them together. A crew with room for less pays less, and one at the limit pays nothing.

| Pet       | Adds at its best | Adds at 50% |
| --------- | ---------------: | ----------: |
| Common    |       0.5 points |  0.3 points |
| Uncommon  |          1 point |  0.5 points |
| Rare      |       1.5 points |  0.8 points |
| Epic      |         2 points |     1 point |
| Legendary |         3 points |  1.5 points |

## Bounties

A bounty is a prize for raiding somebody rich. `/bounty place` puts your mesos on them, `/bounty list` shows who is wanted, and `/bounty raid` gets a crew together to go after what they have in their **bank and wallet**.

If the raid works, the crew shares what it takes and the bounty. If it fails, everything the crew put in goes to the person they tried to raid.

Nobody worth less than 50,000 can have a bounty on them, so new players are safe.

### Bounties: what people ask

**There is a bounty on me. What do I do?** Buy a **Vault Lock** for 15,000. If a raid starts you are pinged, and pressing **Use a Vault Lock** in time stops it dead. A Guard pet makes a raid less likely to work.

**Who put it there?** The bot never says. It posts that you are wanted in the channel the bounty was placed in, and leaves the name out.

**How much can I lose?** At most 15% of your bank and wallet together, and never more than 3 times the bounty. It can happen once every day, win or lose.

**Can I raid somebody I put a bounty on?** No. Somebody else has to.

### Bounties: nerdy details

| Rule                                    | Number                                                                 |
| --------------------------------------- | ---------------------------------------------------------------------- |
| The least a bounty can be               | 5,000                                                                  |
| Crew                                    | 2 to 5 people, with 1 minute to join                                   |
| What each of them puts in               | 10% of their wallet, at least 1,000                                    |
| The odds                                | 35%, plus 8 points each, at most 75%                                   |
| A Guard pet at its best                 | takes 10 points off the odds                                           |
| A win takes                             | 10% to 15% of the bank and wallet together, at most 3 times the bounty |
| Taken from the bounty when a raid fails | 10%, and the rest goes back to whoever put it up                       |
| Vault Locks you can hold                | 2                                                                      |

| Crew | Chance | Against a Guard pet |
| ---- | -----: | ------------------: |
| 2    |    51% |                 41% |
| 3    |    59% |                 49% |
| 4    |    67% |                 57% |
| 5    |    75% |                 65% |

Each raider's pet adds the same as it does in a [heist](#heists).

**Worked example.** There is 10,000 on somebody with 200,000 in the bank. A crew of three has a 59% chance. They win and take 25,000, which with the bounty is 11,666 each. A raider with 20,000 in their wallet had 2,000 at risk. Had they lost, the posters would have got 9,000 back.

Somebody with 1,000,000 in the bank could lose no more than 30,000 to that same bounty.

## Quests and the weekly goal

`/quests` gives you three small jobs a day, picked from things you can do. Finish one and press **Claim**. Claim all three for a bonus.

The **weekly goal** is for the whole server. Everybody's fishing, hunting and scouting counts towards one number, and when you get there, everybody who made at least 10 trips can claim a share.

A **town contract** is for the whole server too: a job of 3 days that you fill by playing as you always do. Everybody who helped at least 3 times can claim a reward when it is done.

There are 17 **achievements** too. They pay by themselves, once each.

New here? The **First steps** tab has eight small goals that show you round. Each pays by itself, once, and none of them runs out.

### Quests and the weekly goal: what people ask

**When do new quests come?** At midnight UTC. A quest you finished but did not claim by then is gone.

**Why did feeding my pet not count?** It was not hungry. Feeding and walking count once the bar is below 90%.

**When does the weekly goal start again?** Every Monday at midnight UTC. You can claim last week's share until the end of the week after.

### Quests and the weekly goal: nerdy details

| Quest                         | Pays |
| ----------------------------- | ---: |
| Work 2 shifts                 |  400 |
| Work 4 shifts                 |  700 |
| Collect your daily            |  250 |
| Go fishing 3 times            |  450 |
| Go fishing 6 times            |  700 |
| Go hunting 3 times            |  450 |
| Go scouting twice             |  350 |
| Go scouting 4 times           |  600 |
| Sell 10 catches from your bag |  450 |
| Feed your pet                 |  250 |
| Walk your pet                 |  250 |
| Take part in a heist          |  500 |
| **All of the day's quests**   |  500 |

The weekly goal pays 1,000 and the title Team Player. Each goal asks for 10% more than the server managed the week before, rounded up to the next ten, and never less than 100 trips.

**Worked example.** The server made 320 trips last week, so this week's goal is 360. A quiet week makes the next one easier.

| Town contract        | Asks for                                     | These two count double  |
| -------------------- | -------------------------------------------- | ----------------------- |
| The harbour festival | casts, shifts, scouting trips                | Ranger, Delivery Driver |
| Mend the old lodge   | hunts, shifts, daily quests claimed          | Mechanic, Doctor        |
| Map the lost river   | scouting trips, shifts, casts                | Ranger, Programmer      |
| Market day           | shifts, daily quests claimed, scouting trips | Doctor, Delivery Driver |

A contract lasts 3 days and pays 750 and 3 bait. Each part is 60% of what the server did in a usual 3 days over the last two weeks, and one person can fill 25% of it. Counting double takes 25 shifts in that job.

| First step                                   | Gives                       |
| -------------------------------------------- | --------------------------- |
| Claim your daily                             | 100 mesos                   |
| Work a shift                                 | 100 mesos                   |
| Take a job                                   | a Starter Rod with 15 casts |
| Go fishing 5 times                           | 3 bait                      |
| Sell what you caught                         | 150 mesos                   |
| Finish and claim a daily quest               | a Padlock                   |
| Have 1,000 mesos in the bank                 | 150 mesos                   |
| Work 10 shifts, then move up to a better job | 500 mesos                   |

The Starter Rod lasts 15 casts, catches what a Fishing Rod does, and cannot be bought or sold. Steps stay done after a prestige.

| Achievement   | For                         |            Pays |
| ------------- | --------------------------- | --------------: |
| Clocked in    | Work your first shift       |             250 |
| Hard worker   | Work 50 shifts              |           3,000 |
| Career        | Work 250 shifts             |          12,000 |
| Angler        | Go fishing 50 times         |           3,000 |
| Master angler | Go fishing 500 times        |          15,000 |
| Tracker       | Go hunting 50 times         |           3,000 |
| Big game      | Go hunting 500 times        |          15,000 |
| Explorer      | Go scouting 50 times        |           3,000 |
| Trader        | Sell 500 catches            |           5,000 |
| Good carer    | Feed your pet 30 times      |           3,000 |
| In the crew   | Pull off 5 heists           |           4,000 |
| Regular       | Reach a 7-day daily streak  |           2,000 |
| Devoted       | Reach a 30-day daily streak |          10,000 |
| Questing      | Finish 25 quests            |           5,000 |
| Quest master  | Finish 100 quests           |          20,000 |
| Fresh start   | Prestige for the first time | Bragging rights |
| Legend        | Prestige ten times          | Bragging rights |

## Prestige

Prestige is starting again on purpose. You give up your wallet, your bank, your house and your businesses. In return you earn more from work, the daily, gathering, houses, businesses and daily quests, for good, and get a star beside your name.

Your bag and your progress on today's quests go too, so sell your catches and claim your quests first.

You keep your pet, your items, your titles and colours, your collection, your job level and your achievements. Find it on the **Prestige** tab of `/quests`.

### Prestige: what people ask

**When should I do it?** When you have run out of things to buy. It cannot be undone, and the bot asks you twice.

**Should I spend first?** Yes. A pet, tools, titles and colours all stay with you, so spend whatever you have over what it costs.

### Prestige: nerdy details

What counts is your wallet, your bank and what your house and businesses cost, so there is no need to sell them first. Mesos in a heist, a raid or a bounty do not count, and come back by their own rules. You start again with 500 in your wallet. The weekly goal, achievements, a pet's allowance, begging, heists and robbing pay the same as before. Each prestige adds 5%, up to 10 times.

| Prestige |  You need | You then earn |
| -------: | --------: | ------------: |
|        1 |   500,000 |       5% more |
|        2 | 1,000,000 |      10% more |
|        3 | 1,500,000 |      15% more |
|        4 | 2,000,000 |      20% more |
|        5 | 2,500,000 |      25% more |
|        6 | 3,000,000 |      30% more |
|        7 | 3,500,000 |      35% more |
|        8 | 4,000,000 |      40% more |
|        9 | 4,500,000 |      45% more |
|       10 | 5,000,000 |      50% more |

## The lottery

If your server runs one, `/lottery info` shows the prize and when it is drawn, with buttons to buy tickets. Every ticket makes the prize bigger. When the time comes, a winner is drawn and paid straight away.

### The lottery: what people ask

**Do more tickets help?** Yes. Twice the tickets is twice the chance.

**What if nobody enters?** The prize rolls over to the next draw.

**Why is there no lottery here?** Somebody who manages the server has to start one, with `/lottery setup`.

### The lottery: nerdy details

Your chance is your tickets out of all the tickets sold. A server can draw up to 10 winners, who split the prize equally. Nobody can win twice in one draw.

Everything paid for tickets goes into the prize, so the bot keeps nothing. Only a starting prize set by the server adds new mesos.

**Worked example.** Tickets cost 100 and the server adds 1,000. 40 are sold, so the prize is 5,000. You hold 5, which is a 12.5% chance. You paid 500, and on average you get back 625.
