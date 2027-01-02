---
id: economy-admin
title: Managing the economy as an admin
topic: economy
keywords: give money, give xp, reset economy, reset levels, wipe, admin economy, economy server, add money, pay rate, xp rate, starting money, turn off robbing, double xp
questions: How do I give someone money? | How do I reset the economy? | How do I reset everyone's levels? | How do I change how much the economy pays? | How do I turn off robbing? | How do I make XP faster?
commands: give, reset, economy
related: dashboard-members
---
These need **Administrator**.

- `/give prize` gives a member a title, a profile colour, a pet or an item. Start typing and pick it from the list. Somebody who already has a pet gets a **Collect** button and chooses which to keep. A member's page on the dashboard does the same, and both ask for Administrator.
- `/give currency` adds money to a member's wallet or bank, and `/give xp` adds XP.
- `/reset user` wipes one member's economy account.
- `/reset server` wipes every economy account in the server.
- `/reset levels` wipes every level in the server.

`/economy server` shows the economy's totals for the server.

### Pay and rates
`/economy settings` needs **Manage Server** and changes how this server's economy and XP differ from {bot}'s own numbers:
- **Pay** scales `/daily`, `/work` and `/beg`, from a quarter to three times the usual.
- **Cooldowns** scales the wait between `/daily`, `/work`, `/beg`, `/rob`, `/heist` and `/gather`, from a quarter to three times the usual.
- **Passive income** scales what houses, businesses and pet allowances pay each hour.
- **Gathering** scales what fishing, hunting and scouting pay.
- **Pet strength** scales every pet's boost, perks, heist bonus and allowance.
- **Quests** scales what first steps, daily quests, achievements, the weekly goal and town contracts pay.
- **New accounts start with** sets the starting wallet, for accounts opened from then on.
- **New accounts can send** sets how much somebody can `/transfer` a day in their first week. 0 means no limit.
- **Robbing** can be turned off, and `/rob` is then refused.
- **Bounties** can be turned off, and `/bounty` is then refused. They are off whenever robbing is.
- **XP** scales what each message earns before any boost role, and **XP cooldown** sets the wait between messages that earn it.

On the dashboard the XP ones are on the Levelling page, and the rest are **Economy settings** under Economy.

> **Tip:** On the dashboard, a member's page can add or take money and XP too. It asks **Administrator**, just as `/give` does.

What each setting does, with an example, is in the [economy guide](/docs/economy-owners#rates).
