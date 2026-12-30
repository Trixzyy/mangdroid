---
id: pets
title: Pets
topic: economy
keywords: pet, pets, adopt, feed pet, walk pet, rename pet, trip, postcard, rehome, pet shop, happiness, hunger, boost, perk, finder, guard, swift, generous, allowance, protogen, dragon, fennec, kitsune
questions: How do I get a pet? | How do I look after my pet? | What does my pet do? | How do I get rid of my pet? | Do pets help a heist? | How do pet trips work?
commands: pet
related: shop, gathering, earning-money
---
Adopt a pet from the **Pets** section of `/shop`, or browse them with `/pet shop`. There are 25, from a {fact:pets.cheapest} Fennec to a {fact:pets.dearest} Phoenix, in five rarities.

### What a pet does
- **A boost** to what `/work`, a catch from `/gather` and a scouting trip pay: {fact:pets.boostMin} for the cheapest pet, up to {fact:pets.boostMax} for the dearest.
- **A heist bonus**: every crew member's pet adds to the crew's odds, from {fact:pets.heistCommon} for a common pet to {fact:pets.heistLegendary} for a legendary. Even a perfect crew stays at {fact:pets.heistCap} at most.
- **Perks**, one more for each rarity above common, keeping the ones below:
- **Finder** (uncommon): a {fact:pets.finder} chance of a second catch.
- **Guard** (rare): stops {fact:pets.guard} of every robbery of your wallet.
- **Swift** (epic): fishing, hunting and scouting cooldowns {fact:pets.swift} shorter.
- **Generous** (legendary): a daily {fact:pets.generous} bigger.
- **An allowance**: epic and legendary pets pay up to {fact:pets.allowanceMax} an hour into your bank, counted as passive income.

`/pet view` shows exactly what yours is doing right now, with buttons to feed and walk it.

### Looking after it
Happiness and fullness each fall {fact:pets.decay} points an hour. A pet gives its whole effect while both are at {fact:pets.careFull} or more, less and less below that, and nothing at {fact:pets.careNone}.
- `/pet feed` fills it up. Food costs about a tenth of what the pet's boost earns a casual player in a day.
- `/pet walk` takes it out, which is free and fills its happiness.

### Trips
**Send on a trip** on its card, or `/pet trip`, sends it out for {fact:pets.tripAway}. It comes home with a postcard, and sometimes {fact:pets.tripBait} pieces of bait or something it caught on the way. It keeps helping you while it is out, it cannot get lost or hurt, and the postcard waits until you read it. It can leave again {fact:pets.tripEvery} after it last left.

### Other commands
- `/pet rename` gives it a name of your own.
- `/pet rehome` gives it up for half of what you paid.

Server staff can make every pet stronger or weaker with **Pet strength** in `/economy settings`.

Every pet side by side, and how much a neglected one still helps, is in the [economy guide](/docs/economy-pets#what-a-pet-does).
