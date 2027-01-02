---
id: giveaways
title: Running a giveaway
topic: setup
keywords: giveaway, giveaways, prize, draw, winner, reroll, contest, raffle, end giveaway, enter giveaway, schedule giveaway, edit giveaway, entries, entry requirements, code word
questions: How do I start a giveaway? | How do I reroll a giveaway? | How do I end a giveaway early? | How do I enter a giveaway? | How do I schedule a giveaway? | How do I change a giveaway that is running? | Are the winners random? | How do I set requirements for a giveaway? | Why can I not enter a giveaway?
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

### Who can enter
Ask for up to {fact:giveaway.maxRequirements} things, such as a level, messages sent lately, a role, time in the server, invites or the answer to a question. Everyone needs all of them, or any one if you say so.
- On `/giveaway start`, `needs-level`, `needs-messages` and `needs-role` cover the common ones, and `choose-entry` shows all of them before it is posted.
- Later, use **Who can enter** in `/giveaway edit` or on the dashboard. Whoever is already in stays in.

Somebody who cannot enter yet is told what is missing. A role, a boost or the server tag is checked again at the draw.

### Prizes I hand over myself
Type the prize in `/giveaway start` and pick a title, a colour, a pet, an item or mesos from the list. The winners then get it from me as they are drawn. On the dashboard, pick me under **Who hands it over**. If you type a pet, a title or a colour by its full name, I hand it over too. My answer says who hands over the prize. Starting one like that asks for Administrator, as `/give` does. Somebody who already has a pet gets a **Collect** button and chooses which to keep.

A giveaway runs from {fact:giveaway.minDuration} to {fact:giveaway.maxDuration}, with up to {fact:giveaway.maxWinners} winners. A server can have {fact:giveaway.maxOpen} running or scheduled at once.

### How winners are picked
Everybody who entered has one entry and exactly the same chance. Bots, and people who have left the server, cannot win. You can draw again for {fact:giveaway.keepEntries} after it ends, and nobody already drawn is picked twice.
