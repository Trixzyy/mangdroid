# Daily and jobs

The everyday ways to get mesos. The numbers are the bot's own. A server can change its rates, so yours may pay a little more or less. Back to [the economy guide](../economy.md).

**On this page:** [Daily and begging](#daily-and-begging) · [Jobs](#jobs) · [Repairing tools](#repairing-tools)

## Daily and begging

`/daily` is free money, once every day. It pays a little more each day you come back, up to 30 days in a row.

`/beg` is for when you have nothing at all. It pays small change every 10 minutes, and stops once you have 25,000 mesos altogether.

Some servers also turn on **treasure**: now and then, a message in chat turns out to have mesos under it. There is nothing to press. It goes straight into the wallet of whoever sent it.

### Daily and begging: what people ask

**Do I lose my streak if I miss a day?** Only if you leave it for 2 days or more since your last claim. Then it starts again from day 1.

**Why did begging stop paying?** Your wallet and bank together passed 25,000. You are too rich to beg. Well done.

### Daily and begging: nerdy details

The daily pays 250, plus 50 for each day of the streak. Day 1 pays 300, day 7 pays 600, and day 30 and every day after it pays 1,750. A full 30 days comes to 30,750.

Begging pays anything from 10 to 100, so 55 on average.

Treasure is set by each server. Out of the box it turns up every 15 to 50 messages, never twice within 5 minutes, and holds 10 to 500 mesos.

## Jobs

`/work` pays for one shift, and you can work again after 3 hours. Without a job you do odd jobs, so take a real one from the **Jobs** section of `/shop`. Jobs are free to take.

Your job level goes up as you work, every 10 shifts, and each level adds 10% to your pay.

Some jobs bring a small **task** with a shift: choose a road, find a bug or match a remedy. Your pay is yours either way. The task only adds to it, and it waits ten minutes.

### Jobs: what people ask

**Which job should I take?** Delivery Driver, straight away, since it needs nothing. Then buy a Laptop and become a Programmer, and a Doctor once you have worked 10 shifts in any job. The Laptop costs 5,000, and a Doctor's better pay earns that back in 5 shifts.

**Do I lose my level if I change job?** No. Your level is yours, whichever job you do.

**How often can I change jobs?** Once a day. The shifts you have done in a job stay counted when you leave it.

**What if I miss a task, or get it wrong?** You keep your pay and only miss the extra.

**Does the laptop wear out?** No. Buy it once and keep it.

### Jobs: nerdy details

| Job                | Needs                                          | A shift at level 0 |  At level 10 |
| ------------------ | ---------------------------------------------- | -----------------: | -----------: |
| Odd jobs           | Nothing                                        |         150 to 600 | 300 to 1,200 |
| 🚚 Delivery Driver | Nothing                                        |                400 |          800 |
| 💻 Programmer      | Laptop                                         |                800 |        1,600 |
| 🏕️ Ranger          | A fishing rod or a hunting rifle and 10 shifts |              1,250 |        2,500 |
| 🔧 Mechanic        | 10 shifts                                      |              1,300 |        2,600 |
| 👨‍⚕️ Doctor          | Laptop and 10 shifts                           |              1,500 |        3,000 |

One level for every 10 shifts, up to level 10. A pet's boost and any prestige are added together, then put on top.

| Job             | Its task                       | What it adds to the shift                     |
| --------------- | ------------------------------ | --------------------------------------------- |
| Delivery Driver | Choose a road                  | 15% for sure, 40% half of the time, or 2 bait |
| Programmer      | Find the wrong line            | 75% if you are right                          |
| Ranger          | Choose the river or the forest | 2 fish, or 1 animal                           |
| Mechanic        | Nothing to answer at first     | A [repair kit](#repairing-tools)              |
| Doctor          | Match a remedy                 | 10% if you are right                          |

After 25 shifts in a job, half of its tasks are of a second kind, worth about the same. A Mechanic is then asked what is wrong, for 2 bait.

| Job             | Title at 10 shifts    | Title at 25 shifts   | Title at 50 shifts     |
| --------------- | --------------------- | -------------------- | ---------------------- |
| Delivery Driver | Learner Driver        | Road Regular         | Shortcut Expert        |
| Programmer      | Bug Spotter           | Keeper of Semicolons | Works on My Machine    |
| Ranger          | Trail Finder          | River Warden         | Friend of the Forest   |
| Mechanic        | Spare Parts Collector | Duct Tape Artist     | It Just Needed a Kick  |
| Doctor          | Good Bedside Manner   | Second Opinion       | Head of Mango Medicine |

**Worked example.** A level 5 Doctor earns 1,500 and 750 for the level, which is 2,250. A well-kept Husky adds 16% and one prestige adds 5%, so the shift pays **2,722**.

## Repairing tools

Rods and rifles wear out, and a **repair kit** gives them more life. A kit comes with every shift as a **Mechanic**, and there is no other way to get one.

`/gather repair` uses a kit on your own tool. Add somebody's name and it uses it on theirs.

### Repairing tools: what people ask

**I am not a Mechanic. Can I get my rod repaired?** Yes. Ask somebody who is. They do not need to be a Mechanic any more to use the kits they hold.

**How many kits can I hold?** Three. Use one before your next shift, or that shift brings none.

**Can I sell a kit?** No. A kit cannot be sold or given away, only used.

### Repairing tools: nerdy details

| Tool          | Lasts | A kit gives back | Kits it can take |
| ------------- | ----: | ---------------: | ---------------: |
| Carbon Rod    |   200 |               10 |               20 |
| Fishing Rod   |    60 |               10 |                6 |
| Hunting Rifle |    40 |                3 |               13 |

Everybody's tools can be repaired once a day, whoever does it. A tool has to be worn enough to take the whole kit, and a Starter Rod is too simple to repair.

**Worked example.** A Fishing Rod lasts 60 casts. With every kit it can take, it lasts 120, which is a second rod you did not have to buy.
