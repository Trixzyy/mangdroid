---
id: giveaways
title: Running a giveaway
topic: setup
keywords: giveaway, giveaways, prize, draw, winner, reroll, contest, raffle, end giveaway, enter giveaway, schedule giveaway, edit giveaway, entries
questions: How do I start a giveaway? | How do I reroll a giveaway? | How do I end a giveaway early? | How do I enter a giveaway? | How do I schedule a giveaway? | How do I change a giveaway that is running? | Are the winners random?
commands: giveaway
related: lottery
---
Members press **Enter** on the post, and winners are drawn when the time is up. Only you see the answer that you are in, with a button to leave again. The number of entries on the post catches up every few seconds.

### In Discord
- `/giveaway start` takes the prize and how long it runs, such as `1h` or `3d`, plus how many winners, any details and where to post it. `starts-in` schedules it for later, up to {fact:giveaway.maxAhead} ahead.
- `/giveaway edit` changes the prize, the details, how many win and when it ends, while it runs or before it starts.
- `/giveaway end` ends one early, `/giveaway reroll` draws again or replaces one winner, and `/giveaway delete` removes one. Start typing and each offers this server's giveaways by prize, so there is no message ID to find.

### On the dashboard
Open your server, then **Giveaways** under Entertainment. Start or schedule one there, and change, end, draw again or delete any of them on its own row.

### Prizes I hand over myself
Type the prize in `/giveaway start` and pick a title, a colour, a pet, an item or mesos from the list. The winners then get it from me as they are drawn. On the dashboard, pick me under **Who hands it over**. Starting one like that asks for Administrator, as `/give` does. Somebody who already has a pet gets a **Collect** button and chooses which to keep.

A giveaway runs from {fact:giveaway.minDuration} to {fact:giveaway.maxDuration}, with up to {fact:giveaway.maxWinners} winners. A server can have {fact:giveaway.maxOpen} running or scheduled at once.

### How winners are picked
Everybody who entered has one entry and exactly the same chance. Bots, and people who have left the server, cannot win. You can draw again for {fact:giveaway.keepEntries} after it ends, and nobody already drawn is picked twice.
