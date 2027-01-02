# Playing together

Everything that takes more than one of you. The numbers are the bot's own. A server can change its rates, so yours may pay a little more or less. Back to [the economy guide](../economy.md).

**On this page:** [Heists](#heists) · [Bounties](#bounties) · [The weekly goal](#the-weekly-goal) · [Town contracts](#town-contracts) · [The lottery](#the-lottery)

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

Placing one posts a **Wanted** message in the channel, and its **Open a raid** button does the same as `/bounty raid`.

### Bounties: what people ask

**There is a bounty on me. What do I do?** Buy a **Vault Lock** for 15,000. If a raid starts you are pinged, and pressing **Use a Vault Lock** in time stops it dead. A Guard pet makes a raid less likely to work.

**Who put it there?** The bot never says. It posts that you are wanted in the channel the bounty was placed in, and leaves the name out.

**How much can I lose?** At most 15% of your bank and wallet together, and never more than 3 times the bounty. It can happen once every day, win or lose. A raid that is called off does not count.

**Can I raid somebody I put a bounty on?** No. Somebody else has to.

**Why did a raid take nothing?** They had nothing in their bank or their wallet by then. The crew still shares the bounty.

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

## The weekly goal

The whole server works on one number. Everybody's fishing, hunting and scouting counts towards it, one for each trip, and when you get there, everybody who made at least 10 trips can claim a share.

`/quests goal` shows how far along you are, with the **Claim** button. The bot says so in chat when the goal is reached.

### The weekly goal: what people ask

**When does it start again?** Every Monday at midnight UTC. You can claim last week's share until the end of the week after.

**Do shifts count?** Not here. They count towards a [town contract](#town-contracts).

### The weekly goal: nerdy details

A share is 1,000 mesos, and the first one you claim also gives you the title Team Player. Each goal asks for 10% more than the server managed the week before, rounded up to the next ten, and never less than 100 trips.

**Worked example.** The server made 320 trips last week, so this week's goal is 360. A quiet week makes the next one easier.

## Town contracts

A town contract is a job for the whole server that lasts 3 days, such as catching fish and working shifts for a festival. You fill it by playing as you always do. There is nothing to sign up for.

Everybody who helped at least 3 times can claim a reward when it is done, and it is bigger the more of you there are. `/quests goal` shows it, under the weekly goal.

### Town contracts: what people ask

**Can I fill it by myself?** No. One person can add 25% of each part, so it takes at least four of you.

**What if we do not finish it?** Nobody loses anything, and the next one starts. If you did finish, you can claim until the end of the next contract.

**Why is there no contract here?** One opens once at least four people have played in the last two weeks.

**Can others see what I added?** No. The server sees totals, and your own part is shown only to you.

### Town contracts: nerdy details

| Town contract        | Asks for                                     | These two jobs count double |
| -------------------- | -------------------------------------------- | --------------------------- |
| The harbour festival | casts, shifts, scouting trips                | Ranger, Delivery Driver     |
| Mend the old lodge   | hunts, shifts, daily quests claimed          | Mechanic, Doctor            |
| Map the lost river   | scouting trips, shifts, casts                | Ranger, Programmer          |
| Market day           | shifts, daily quests claimed, scouting trips | Doctor, Delivery Driver     |

They take turns in that order. Everybody who helped gets 500 for each person who did, counting at least 4 and at most 15 of them, so 2,000 to 7,500, and 5 bait. If more people help after you claimed, you can claim the difference. Counting double takes 25 shifts in that job, and the limit stays the same.

Each part is 60% of what the server did in a usual 3 days over the last two weeks, rounded up to a multiple of four.

**Worked example.** The server cast 280 times in two weeks, which is 60 in 3 days. The contract asks for 36 casts, and one person can add 9 of them.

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
