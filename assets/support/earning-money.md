---
id: earning-money
title: Ways to earn money
topic: community
keywords: earn money, make money, daily, work, beg, income, get rich, rewards, streak, daily streak, explainer
questions: How do I earn money? | How does the daily reward work? | How often can I work?
commands: daily, work, beg, gather
related: jobs, robbing, heists, shop, gathering
---
- `/daily`: {fact:economy.dailyBase} plus {fact:economy.dailyStreakBonus} for each day in your streak, up to {fact:economy.dailyMax}, then wait {fact:cooldown.daily}.
- `/work`: your job's pay, or {fact:economy.workMin} to {fact:economy.workMax} for odd jobs without one, then wait {fact:cooldown.work}.
- `/beg`: up to {fact:economy.begMax}, then wait {fact:cooldown.beg}. Begging stops paying once your wallet and bank together reach {fact:economy.begWealthLine}.
- `/gather`: fish, hunt or scout, then sell what you find. Fishing and hunting need a tool from the shop.

### Keeping a streak
Claim `/daily` again within two days of the last claim and the streak grows, up to {fact:economy.dailyStreakCap} days. Miss that and it starts again from 1.

### Riskier ways
Robbing and heists can pay more, and can lose you money.

### Passive income
Houses and businesses from the shop pay into your bank on the hour, and so do epic and legendary pets, as an allowance that fades if the pet is neglected. Any pet also adds to what `/work` and `/gather` pay while it is looked after: see the pets guide. Income keeps landing for {fact:economy.passiveWindow} after your last economy command, then waits until you play again. `/economy stats` shows the total per hour and per day, and when the next payout lands.

Every price, wait and payout are in the [economy guide](/docs/economy#nerdy-details).
