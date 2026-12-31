# The economy guide

How to earn mesos, keep them and spend them. Every number in this guide is read from the bot itself, so it is what the bot does today.

**On this page:** [Start here](#start-here) · [Every topic](#every-topic) · [Questions and answers](#questions-and-answers) · [Nerdy details](#nerdy-details)

## Start here

Everything runs on **mesos**, and every server has its own economy. This is all you need for your first day, and `/quests first-steps` gives you a small reward for each part of it:

1. **Type `/daily`.** It opens your account with 500 mesos and pays your first daily on top. Come back every day and it pays more.
2. **Get a job.** Open `/shop`, choose **Jobs** and take Delivery Driver. It is free. Then `/work` every 3 hours.
3. **Look around.** `/gather scout` needs no tools and pays a little each time.
4. **Keep it safe.** `/bank deposit all` puts your mesos where robbers cannot reach.
5. **Claim your quests.** `/quests` has a few small jobs a day that pay extra.

**What to save for**, in order:

1. A Laptop (5,000), which lets you become a Programmer and earn 800 a shift, then a Doctor on 1,500 once you have worked 10 shifts.
2. A Fishing Rod (2,500), for something to do between shifts.
3. Any pet. It adds to nearly everything you earn.
4. A Small Apartment (25,000), which pays you every hour.

Not sure what you can do right now? `/economy cooldowns` lists it, and `/economy stats` shows how you are doing.

## Every topic

- **[Daily and jobs](economy/earning.md)**: [daily and begging](economy/earning.md#daily-and-begging), [jobs](economy/earning.md#jobs), [repairing tools](economy/earning.md#repairing-tools)
- **[Bank, property and shop](economy/spending.md)**: [bank and robbing](economy/spending.md#bank-and-robbing), [property](economy/spending.md#property), [the shop](economy/spending.md#the-shop), [titles and colours](economy/spending.md#titles-and-colours)
- **[Fishing, hunting and scouting](economy/gathering.md)**: [fishing](economy/gathering.md#fishing), [hunting](economy/gathering.md#hunting), [scouting](economy/gathering.md#scouting), [luck](economy/gathering.md#luck)
- **[Pets](economy/pets.md)**: [what a pet does](economy/pets.md#what-a-pet-does), [looking after your pet](economy/pets.md#looking-after-your-pet), [pet trips](economy/pets.md#pet-trips)
- **[Playing together](economy/together.md)**: [heists](economy/together.md#heists), [bounties](economy/together.md#bounties), [the weekly goal](economy/together.md#the-weekly-goal), [town contracts](economy/together.md#town-contracts), [the lottery](economy/together.md#the-lottery)
- **[Quests and prestige](economy/goals.md)**: [first steps](economy/goals.md#first-steps), [daily quests](economy/goals.md#daily-quests), [achievements](economy/goals.md#achievements), [prestige](economy/goals.md#prestige)
- **[For server owners](economy/owners.md)**: [rates](economy/owners.md#rates), [switches and limits](economy/owners.md#switches-and-limits), [everything else you can run](economy/owners.md#everything-else-you-can-run)

Each topic starts in plain words, then answers what people ask, and ends with **nerdy details**: the exact odds, the sums and a worked example. Skip those if numbers are not your thing.

## Questions and answers

**What should I buy first?** A Laptop, because it more than doubles what a shift pays. The [jobs](economy/earning.md#jobs) topic has the sums.

**Can I lose money in the bank?** Not your own, to a robber. A [bounty raid](economy/together.md#bounties) reaches a rich member's bank, and somebody you robbed can take their money back from yours.

**Why did my pet stop helping?** It is hungry or bored. Feed it and walk it and it helps again straight away. See [pets](economy/pets.md#looking-after-your-pet).

**Is a bigger crew always better?** Yes. Two people win a heist 44% of the time and five win 65%. See [heists](economy/together.md#heists).

**Why has my hourly income stopped?** You have been away for 1 day. Use any economy command and it starts again. See [property](economy/spending.md#property).

**Somebody robbed me. Can I get it back?** You have one try. Press **Get it back** on the message that told you. See [bank and robbing](economy/spending.md#bank-and-robbing).

**My rod is nearly broken. Do I have to buy a new one?** Not if somebody repairs it. A Mechanic's repair kit gives it more casts. See [repairing tools](economy/earning.md#repairing-tools).

**Do my mesos work in other servers?** No. Each server has its own economy, and you start fresh in each.

**Can I give mesos to a friend?** Yes, with `/transfer`. It comes out of your wallet, and nothing is taken off it. In its first week, an account can send 100,000 mesos a day, unless your server changed that.

**Is there gambling?** No. There are no casino games. The lottery is the nearest thing, and it only runs if your server sets it up.

**Can I start again from nothing?** `/economy delete` closes your account, after showing you what you would lose. If you want something for it, [prestige](economy/goals.md#prestige) instead.

## Nerdy details

### How long everything takes

| Command         | Wait       |
| --------------- | ---------- |
| `/daily`        | 1 day      |
| `/work`         | 3 hours    |
| `/rob`          | 1 hour     |
| `/heist`        | 3 hours    |
| `/beg`          | 10 minutes |
| `/gather fish`  | 15 minutes |
| `/gather hunt`  | 30 minutes |
| `/gather scout` | 20 minutes |

### What pays best

On average, with no pet, no prestige and the cost of wearing out a tool taken off. An hour means doing it every single time it is ready.

| What you do                | Each time | Every      | An hour |
| -------------------------- | --------: | ---------- | ------: |
| Beg                        |        55 | 10 minutes |     330 |
| Scout                      |        55 | 20 minutes |     165 |
| Fish with a Carbon Rod     |       152 | 15 minutes |     610 |
| Fish with a Fishing Rod    |        85 | 15 minutes |     340 |
| Hunt with a Hunting Rifle  |       181 | 30 minutes |     362 |
| Work as a Doctor, level 0  |     1,500 | 3 hours    |     500 |
| Work as a Doctor, level 10 |     3,000 | 3 hours    |   1,000 |

A pet can add up to 30% to all of these but begging, and prestige up to 50%.
