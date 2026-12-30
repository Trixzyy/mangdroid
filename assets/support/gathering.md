---
id: gathering
title: Fishing, hunting and scouting
topic: community
keywords: gather, fish, fishing, hunt, hunting, scout, scouting, rod, rifle, carbon rod, bag, sell, catch, bait, loot, rarity, luck, lucky, smoothie, golden mango, collection, catch log, record fish, spot, spots, pond, river, pier, sea, boat, boat ticket
questions: How do I fish? | How do I hunt? | How do I sell what I caught? | What does scouting do? | Why did my rod break? | What does luck do? | How do I see my collection? | Where can I fish?
commands: gather, shop, inventory
related: earning-money, shop
---
`/gather` is a way to earn between shifts. What you catch goes into your bag, and you sell it when you like.

### Fishing and hunting
- `/gather fish` casts a line, then you wait {fact:cooldown.fish}. It needs a rod from `/shop`.
- `/gather hunt` goes hunting, then you wait {fact:cooldown.hunt}. It needs a Hunting Rifle.
- Your inventory has a **Cast** or **Hunt** button beside each tool, which does the same.

### Where to fish
`/gather spots` shows four places: the pier, the pond, the river and the deep sea. Pick one and you stay there until you pick another. `/gather fish` takes the place as an option too.
- They all pay about the same. What differs is the fish, and some bite only in the morning, the evening or at night. Everybody has the same clock, and the screen shows when the next part of the day starts in your own time.
- The deep sea needs a **boat ticket**: {fact:spots.ticket} mesos for a day. When it runs out you are back at the pier.
- The new fish are in a collection of their own, the Angler's collection. Finish it for the title Master Angler.

### Tools wear out
A Fishing Rod lasts {fact:gather.rodUses} casts, a Carbon Rod {fact:gather.carbonUses} and a Hunting Rifle {fact:gather.rifleUses} hunts. Your inventory shows how many uses the one in hand has left. With both rods, the Carbon Rod is used first, and it catches rarer fish.

### What you can catch
Every catch is junk, common, uncommon, rare, epic or legendary, and rarer ones sell for more. A Golden Koi or a White Stag is worth many ordinary catches.

### Selling
- `/gather bag` shows what you have, with **Sell** beside each kind and **Sell all** at the foot.
- `/gather sell` sells everything at once.
- The bag holds {fact:gather.bagStacks} kinds of catch. If it is full, a new catch sells on the spot.

### Luck
Luck makes uncommon and better catches likelier when you fish or hunt. It does nothing for work, the daily, robbing, bounties or the lottery, and it never counts for more than {fact:luck.cap}.
- A **Mango Smoothie** from `/shop` costs {fact:luck.smoothiePrice} and adds {fact:luck.smoothie} luck to your next {fact:luck.smoothieUses} casts or hunts. Press **Use** in `/inventory`.
- Finished sets in your collection add up to {fact:luck.collection} luck for good.

### Your collection
`/gather collection` shows which of the {fact:gather.catches} catches you have found, your record size of each and what is missing.

### Scouting
`/gather scout` needs no tool, and you wait {fact:cooldown.scout} between trips. Pick one of the places it offers: a safe one pays a little every time, a wild one pays more or nothing. Once in a very long while there is one more place on the list. Go and see. Sometimes you find a Padlock, or {fact:gather.baitPerFind} bait. Bait keeps junk off your next casts.

> **Tip:** A server's managers can raise or lower what gathering pays with `/economy settings`.

The odds of every catch, and how much luck changes them, are in the [economy guide](/docs/economy-gathering#fishing).
