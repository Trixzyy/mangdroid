---
id: bounties
title: Bounties and raids
topic: community
keywords: bounty, bounties, raid, bank raid, wanted, vault lock, crew, explainer
questions: How do bounties work? | How do I raid someone's bank? | How do I stop a raid on my bank?
commands: bounty
related: heists, robbing, shop
---
A bounty is money put on a rich member. A crew can then raid that member's bank and wallet, and share the take and the bounty.

### Placing a bounty
- `/bounty place` adds at least {fact:bounty.min} from your wallet to the pot on a member. Every bounty on the same person goes into one pot.
- Only members worth at least {fact:bounty.targetWorth} can have a bounty on them, so new players never do.
- The bot posts a **Wanted** message in the channel, with a button to open a raid. It never says who paid.
- They get a direct message saying there is a bounty on them, never who posted it.
- You cannot put a bounty on yourself, and you cannot join a raid on somebody you put money on.
- `/bounty list` shows who is wanted and for how much.

### Raiding
1. Press **Open a raid** on a Wanted message, or run `/bounty raid` on a wanted member. It pings them.
2. {fact:bounty.crewMin} to {fact:bounty.crewMax} people join with the button within {fact:bounty.window}.
3. Joining holds {fact:bounty.stake} of your wallet, at least {fact:bounty.minStake}.

The crew starts at {fact:bounty.base}, gains {fact:bounty.perMember} per member and a little more for each raider's pet, and loses some for the target's guard pet. It never passes {fact:bounty.cap}.

- **A win** takes {fact:bounty.takeMin} to {fact:bounty.takeMax} of what they have in their bank and wallet, never more than {fact:bounty.takeCap} the pot. The crew splits it and the pot equally, and gets every stake back. If they have nothing, the crew still shares the pot.
- **A loss** pays every stake to the target. The pot goes back to whoever posted it, less {fact:bounty.fee}.

A member can be raided once every {fact:bounty.every}, whatever happens.

### Protecting yourself
A 🛡️ **Vault Lock** from the shop costs {fact:bounty.lockPrice}. Press **Use a Vault Lock** on the raid before it starts to stop it outright: every stake goes back and the bounty stays on you. You can hold {fact:bounty.maxLocks} at once. A guard pet also lowers the crew's chances.

> A server's managers can turn bounties off on `/economy settings` or the dashboard. They are also off whenever robbing is.

The odds for each crew size and a worked example are in the [economy guide](/docs/economy-together#bounties).
