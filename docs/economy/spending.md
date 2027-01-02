# Bank, property and shop

How to keep your mesos safe, and what to spend them on. The numbers are the bot's own. A server can change its rates, so yours may pay a little more or less. Back to [the economy guide](../economy.md).

**On this page:** [Bank and robbing](#bank-and-robbing) · [Property](#property) · [The shop](#the-shop) · [Titles and colours](#titles-and-colours)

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

A Coffee Shop, a Supermarket, a Restaurant and a Tech Company can each be **improved** twice, on their own page in the shop. An improvement does not pay you. It makes something easier, such as starting a shift early.

### Property: what people ask

**Why has my income stopped?** You have not used an economy command for 1 day. Use any of them, such as `/daily`, and it carries on from the next hour.

**Should I buy a small one now or save for a big one?** Buy the small one. The cheaper ones earn their price back sooner, and what they pay helps you save.

**Are improvements worth it?** For most people, not as a way to get rich. The table below says who each one is for, and the shop says so too before you buy.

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

**Improving a business.** An improvement goes when you sell the business or take a prestige, and nothing comes back for it.

| Business        | First                                            |  Price | Then                                             |   Price | Worth it?                                                              |
| --------------- | ------------------------------------------------ | -----: | ------------------------------------------------ | ------: | ---------------------------------------------------------------------- |
| ☕ Coffee Shop  | Once a day, start a shift up to 30 minutes early | 15,000 | Once a day, start a shift up to 60 minutes early |  30,000 | Only if you work several times a day. Once a day, it gains you nothing |
| 🛒 Supermarket  | 10% off everything in the shop's Items           | 15,000 | 20% off everything in the shop's Items           |  30,000 | If you often buy tools                                                 |
| 🍽️ Restaurant   | Food for your pet at half price                  | 10,000 | Food for your pet, free                          |  20,000 | For convenience: it saves less than it costs                           |
| 📱 Tech Company | Swap one daily quest a day                       | 50,000 | Swap two daily quests a day                      | 100,000 | For convenience: it saves less than it costs                           |

**Worked example.** A Coffee Shop costs 50,000 and pays 110 an hour. Play once a day and it never stops, so it makes 2,640 a day. Sell it after 10 days and you have had 26,400 from it and get 30,000 back, 6,400 more than you paid.

## The shop

`/shop` opens on a front page, and the menu at the bottom takes you to each of its six parts. **View** shows what something does and costs, and the **Buy** button is there. It takes the price from your wallet, so if your money is in the bank, take it out first.

- **Items**: tools for fishing and hunting, locks, a laptop and a smoothie.
- **Property**: houses and businesses, which pay you every hour. See [Property](#property).
- **Jobs**: free. See [Jobs](earning.md#jobs).
- **Pets**: see [Pets](pets.md#what-a-pet-does).
- **Looks**: titles and colours, just for show. See [Titles and colours](#titles-and-colours).
- **Roles**: any roles your server sells.

What you own is in `/inventory`, with a **Use** button beside anything you can use.

### The shop: what people ask

**What should I buy first?** A Laptop, for the better job. Then a Fishing Rod, for something to do between shifts. Then a cheap pet or a Small Apartment.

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

You can carry 50 items. A pet that is rehomed gives back half its price.

## Titles and colours

A **title** is a few words beside your name, and a **colour** is the colour of your cards. Wear one of each, from **Looks** in `/shop`. They show on `/profile view`, `/economy stats`, your `/rank` card and the `/leaderboard`.

Some are for sale. The others have to be earned, and money cannot buy them.

### Titles and colours: what people ask

**Do they do anything?** No. They never change what you earn.

**Do I lose them?** No. They are yours to keep, also after a [prestige](goals.md#prestige). Put them on and take them off as you like.

**I have a custom role. Can my card match it?** Yes, once staff have chosen that role. Your `/rank` card and your place on the `/leaderboard` then show the role's own colours, a gradient included, and follow it when they change. With several chosen roles, your highest one counts.

**Which shows, my role's colours or my colour from the shop?** The one from the shop, while you wear it. Take it off under **Looks** in `/shop` to show your role's colours again. Titles work with both.

**How do I get Old Money or Day One?** They come only with a fresh start, when a server's whole economy begins again. **Old Money** goes to everybody who had an account before, when they come back. **Day One** goes to everybody who opens an account within 7 days of the start. After that week, Day One is never given again.

**Do they follow me to other servers?** No. What you own belongs to the server you got it in.

### Titles and colours: nerdy details

| For sale            | Kind   |   Price |
| ------------------- | ------ | ------: |
| Fruit Picker        | Title  |   2,500 |
| Snack Expert        | Title  |   7,500 |
| Professional Napper | Title  |  15,000 |
| Certified Fluffball | Title  |  40,000 |
| Big Spender         | Title  | 150,000 |
| Mango Royalty       | Title  | 750,000 |
| Leaf                | Colour |   5,000 |
| Lagoon              | Colour |  10,000 |
| Berry               | Colour |  20,000 |
| Dusk                | Colour |  35,000 |
| Ember               | Colour |  75,000 |
| Gilded              | Colour | 500,000 |

| Title you earn  | How                                                                    |
| --------------- | ---------------------------------------------------------------------- |
| Team Player     | Claim a share of a weekly goal in `/quests`                            |
| Stash Finder    | Go on 50 scouting trips, or dig up Mango's hidden stash on one of them |
| Fish Whisperer  | Finish the Fishing collection                                          |
| Trail Legend    | Finish the Hunting collection                                          |
| Master Angler   | Finish the Angler's collection                                         |
| Bin Inspector   | Finish the Junk collection                                             |
| Started Over    | Reach prestige 1                                                       |
| Ten Times Round | Reach prestige 10                                                      |

Every [job](earning.md#jobs) has three titles of its own as well.
