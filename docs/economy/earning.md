# Earning and spending

The everyday part of the economy: how to get mesos, keep them, and what to spend them on. The numbers are the bot's own. A server can change its rates, so yours may pay a little more or less. Back to [the economy guide](../economy.md).

**On this page:** [Daily and begging](#daily-and-begging) · [Jobs](#jobs) · [Bank and robbing](#bank-and-robbing) · [Property](#property) · [The shop](#the-shop)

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

**Does the laptop wear out?** No. Buy it once and keep it.

### Jobs: nerdy details

| Job                | Needs                                          | A shift at level 0 |  At level 10 |
| ------------------ | ---------------------------------------------- | -----------------: | -----------: |
| Odd jobs           | Nothing                                        |         150 to 600 | 300 to 1,200 |
| 🚚 Delivery Driver | Nothing                                        |                400 |          800 |
| 💻 Programmer      | Laptop                                         |                800 |        1,600 |
| 🏕️ Ranger          | a fishing rod or a hunting rifle and 10 shifts |              1,250 |        2,500 |
| 🔧 Mechanic        | 10 shifts                                      |              1,300 |        2,600 |
| 👨‍⚕️ Doctor          | Laptop and 10 shifts                           |              1,500 |        3,000 |

One level for every 10 shifts, up to level 10. A pet's boost and any prestige are added together, then put on top.

| Job             | Its task                       | What it adds to the shift                     |
| --------------- | ------------------------------ | --------------------------------------------- |
| Delivery Driver | Choose a road                  | 15% for sure, 40% half of the time, or 2 bait |
| Programmer      | Find the wrong line            | 75% if you are right                          |
| Ranger          | Choose the river or the forest | 2 fish, or 1 animal                           |
| Mechanic        | Nothing to answer              | A repair kit                                  |
| Doctor          | Match a remedy                 | 10% if you are right                          |

After 25 shifts in a job, half of its tasks are of a second kind, worth about the same. 10, 25 and 50 shifts in a job each earn a title.

**Worked example.** A level 5 Doctor earns 1,500 and 750 for the level, which is 2,250. A well-kept Husky adds 16% and one prestige adds 5%, so the shift pays **2,722**.

## Bank and robbing

Your mesos are in two places. The **wallet** is what you spend from, and what robbers go for. The **bank** is where you keep the rest.

`/bank deposit all` puts everything away. `/bank withdraw` takes it out again. Both are free, and you can do them as often as you like.

`/rob` tries to take some of another member's wallet, once every hour. You choose how: a **Quick grab** that takes little and costs nothing, a **Normal** try, or **Go big** for about half of what they carry, with 1,000 of yours at risk. If you are robbed, you get one try at taking it back.

### Bank and robbing: what people ask

**Can I lose money in the bank?** Not your own money, to `/rob`. Two things can reach a bank: a [bounty raid](together.md#bounties), if you are rich enough for somebody to put a bounty on you, and somebody taking back exactly what you stole from them.

**How do I stop people robbing me?** Bank your mesos. If you like to carry them, buy a Padlock for 1,000: it stops one robbery, then breaks. A Guard pet stops part of every robbery.

**Somebody robbed me. What can I do?** Press **Get it back** on the message that told you. You have one try within 1 day, it works 60% of the time and failing costs nothing. Hiding the money in a bank does not help them, and they cannot answer it in turn.

**Which way of robbing is best?** **Quick grab** when you have a lot on you, since it never costs anything. **Normal** when your own wallet is almost empty, since a fine is a share of what you carry. **Go big** only pays off over time against somebody carrying more than about 8,000.

**Why can't I rob somebody?** They need at least 100 in their wallet. Some servers turn robbing off altogether.

### Bank and robbing: nerdy details

| Way        | Chance | Takes                      | If it fails              |
| ---------- | -----: | -------------------------- | ------------------------ |
| Quick grab |    55% | 1% to 8% of their wallet   | nothing                  |
| Normal     |    40% | 1% to 45% of their wallet  | up to 15% of your wallet |
| Go big     |    20% | 40% to 60% of their wallet | 1,000 from your wallet   |

A **Normal** robbery works **40%** of the time. This is everything that can happen in one:

| What happens       | Chance | Result                                       |
| ------------------ | -----: | -------------------------------------------- |
| A quick pickpocket |    18% | You take 5% to 15% of their wallet           |
| A clean getaway    |    16% | You take 15% to 30% of their wallet          |
| Jackpot            |     4% | You take 30% to 45% of their wallet          |
| Loose change       |     2% | You take 1% to 5% of their wallet            |
| Caught and fined   |    20% | You lose 15% of your wallet                  |
| They fight back    |    12% | You lose 10% of your wallet, and they get it |
| Chased by a dog    |     8% | You lose 8% of your wallet                   |
| You slip up        |    12% | Nothing happens                              |
| You drop it        |     8% | Nothing happens                              |

**Worked example.** You rob somebody the normal way who carries 5,000. When it works you take 17.4% on average, about 870. Over many tries that is 348 a try. The fines average 4.8% of your own wallet a try, so carrying more than about 7,190 yourself makes it a losing game.

A Guard pet at full care stops 25% of what would have been taken.

## Property

Houses and businesses pay you every hour, on the hour, straight into your bank. You can own one house, and one of each business. Buy them in `/shop`.

They pay while you are around. After 1 day without an economy command they stop and wait for you, and start again when you come back.

### Property: what people ask

**Why has my income stopped?** You have not used an economy command for 1 day. Use any of them, such as `/daily`, and it carries on from the next hour.

**Should I buy a small one now or save for a big one?** Buy the small one. The cheaper ones earn their price back sooner, and what they pay helps you save.

**Can I sell one?** Yes, for 60% of its price. You have to sell your house before you can move to a bigger one.

### Property: nerdy details

| Property           |     Price | An hour |  A day | Pays for itself in | Sells for |
| ------------------ | --------: | ------: | -----: | -----------------: | --------: |
| 🏢 Small Apartment |    25,000 |      60 |  1,440 |          17.4 days |    15,000 |
| 🏡 Suburban House  |    75,000 |     160 |  3,840 |          19.5 days |    45,000 |
| 🏖️ Beach House     |   150,000 |     300 |  7,200 |          20.8 days |    90,000 |
| 🏰 Mansion         |   500,000 |     700 | 16,800 |          29.8 days |   300,000 |
| ☕ Coffee Shop     |    50,000 |     110 |  2,640 |          18.9 days |    30,000 |
| 🍽️ Restaurant      |   150,000 |     300 |  7,200 |          20.8 days |    90,000 |
| 🛒 Supermarket     |   300,000 |     550 | 13,200 |          22.7 days |   180,000 |
| 📱 Tech Company    | 1,000,000 |   1,300 | 31,200 |          32.1 days |   600,000 |

**Improving a business.** Four businesses can be improved twice, on their page in the shop. An improvement goes when you sell the business or take a prestige, and nothing comes back for it.

| Business        | First                                            |  Price | Then                                             |   Price | Worth it?                                                              |
| --------------- | ------------------------------------------------ | -----: | ------------------------------------------------ | ------: | ---------------------------------------------------------------------- |
| ☕ Coffee Shop  | Once a day, start a shift up to 30 minutes early | 15,000 | Once a day, start a shift up to 60 minutes early |  30,000 | Only if you work several times a day. Once a day, it gains you nothing |
| 🛒 Supermarket  | 10% off everything in the shop's Items           | 15,000 | 20% off everything in the shop's Items           |  30,000 | If you often buy tools                                                 |
| 🍽️ Restaurant   | Food for your pet at half price                  | 10,000 | Food for your pet, free                          |  20,000 | For convenience: it saves less than it costs                           |
| 📱 Tech Company | Swap one daily quest a day                       | 50,000 | Swap two daily quests a day                      | 100,000 | For convenience: it saves less than it costs                           |

**Worked example.** A Coffee Shop costs 50,000 and pays 110 an hour. Play once a day and it never stops, so it makes 2,640 a day. Sell it after 10 days and you have had 26,400 from it and get 30,000 back, 6,400 more than you paid.

## The shop

`/shop` sells everything, and takes it from your wallet. If the money is in your bank, take it out first.

- **Items**: tools for fishing and hunting, locks, a laptop and a smoothie.
- **Houses** and **Businesses**: they pay you every hour. See [Property](#property).
- **Jobs**: free. See [Jobs](#jobs).
- **Pets**: see [Pets](gathering.md#pets).
- **Looks**: a title and a colour for your profile, just for show.
- **Roles**: any roles your server sells.

What you own is in `/inventory`, with a **Use** button beside anything you can use.

### The shop: what people ask

**What should I buy first?** A Laptop, for the better job. Then a Fishing Rod, for something to do between shifts. Then a cheap pet or a Small Apartment.

**Do titles and colours do anything?** No. They never change what you earn. Some titles cannot be bought at all.

**Can I sell things back?** Houses, businesses and pets, for part of what they cost. Not items, titles or colours.

### The shop: nerdy details

| Item              |  Price | What it does                                                                 |
| ----------------- | -----: | ---------------------------------------------------------------------------- |
| 🎣 Fishing Rod    |  2,500 | Lasts 60 casts with `/gather fish`                                           |
| 🎏 Carbon Rod     | 12,000 | Lasts 200 casts and catches rarer fish                                       |
| 💻 Laptop         |  5,000 | Needed to work as a Programmer or a Doctor                                   |
| 🏹 Hunting Rifle  |  7,500 | Lasts 40 hunts with `/gather hunt`                                           |
| 🔒 Padlock        |  1,000 | Protects your wallet from robberies (one-time use)                           |
| 🛡️ Vault Lock     | 15,000 | Blocks one bounty raid on your bank when you press it in time (hold up to 2) |
| 🥤 Mango Smoothie |    250 | +20 luck for your next 10 casts or hunts                                     |

| For show            | Kind  |   Price |
| ------------------- | ----- | ------: |
| Fruit Picker        | Title |   2,500 |
| Snack Expert        | Title |   7,500 |
| Professional Napper | Title |  15,000 |
| Certified Fluffball | Title |  40,000 |
| Big Spender         | Title | 150,000 |
| Mango Royalty       | Title | 750,000 |
| Leaf                | Style |   5,000 |
| Lagoon              | Style |  10,000 |
| Berry               | Style |  20,000 |
| Dusk                | Style |  35,000 |
| Ember               | Style |  75,000 |
| Gilded              | Style | 500,000 |

You can carry 50 items. A pet that is rehomed gives back half its price.
