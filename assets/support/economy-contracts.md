---
id: economy-contracts
title: Town contracts
topic: economy
keywords: contract, contracts, town contract, server goal, help the server, harbour festival, market day, lost river, old lodge, together
questions: What is a town contract? | What does a town contract pay? | How do I help with a contract? | Why did my cast not count for the contract?
commands: quests
related: quests, jobs, gathering
---
A town contract is a job for the whole server that lasts {fact:contract.days} days, such as catching fish, working shifts and going scouting for a festival. `/quests goal` shows it under the weekly goal.
- You help by playing as you always do: `/work`, `/gather fish`, `/gather hunt`, `/gather scout` and claiming daily quests, whichever the contract asks for.
- One person can fill at most {fact:contract.limit} of each part, so it takes at least four of you.
- Each contract names two jobs. With {fact:contract.expertAt} shifts in either of them, everything you do counts double, up to the same limit.
- When every part is full, everybody who helped at least {fact:contract.minActions} times can press **Claim**. The more people help, the more everybody gets: {fact:contract.perPerson} mesos for each of them, up to {fact:contract.most} mesos each, and {fact:contract.bait} bait. You have until the end of the next contract.
- If more people help after you claimed, you can claim the difference too.
- If it is not finished in time, nobody loses anything and the next one starts.

The server only ever sees totals. What you added is shown to you alone.

How much a contract asks for follows how much the server played in the last two weeks. No contract opens while fewer than {fact:contract.leastPeople} people have played in that time.

What each contract asks for, and which jobs count double, is in the [economy guide](/docs/economy-together#town-contracts).
