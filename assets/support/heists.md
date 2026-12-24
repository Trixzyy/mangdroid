---
id: heists
title: Heists
topic: community
keywords: heist, group heist, bank job, team robbery, stake, explainer
questions: How do heists work? | How do I start a heist?
commands: heist
related: earning-money, robbing
---
A heist is a group job. Everybody who joins puts in the same stake.

1. Run `/heist`, optionally with a stake. You need that much in your wallet.
2. Other members join with the button within {fact:economy.heistJoin}.
3. It needs {fact:economy.heistMin} to {fact:economy.heistMax} people, and goes ahead once the time is up, or sooner if whoever started it presses **Start now**.

### Your stake
- Your stake leaves your wallet the moment you join, and the bot tells you privately that you are in.
- If the heist is full, or you cannot cover the stake, you are told why and nothing is taken.
- If whoever started it presses **Call it off**, or too few people join, everybody gets their stake back.
- If the bot restarts before a heist goes ahead, every stake is given back.

### The odds
A crew of {fact:economy.heistMin} wins {fact:economy.heistChanceMin} of the time, and each extra member adds to that, up to {fact:economy.heistChanceMax}. A win pays each member {fact:economy.heistPayMin} to {fact:economy.heistPayMax} their stake back; a loss keeps every stake.

A cared-for pet adds a little to its crew's odds, and gear adds a little more, up to {fact:pets.heistCap} altogether.

### Gear
Anybody in the crew can press **Buy gear**, once per heist. It adds up to {fact:heist.gearPoints} points to the odds and costs {fact:heist.gearShare} of all the stakes together. The most it can cost is held when you press, and what is left over comes back when the heist starts. A crew that is already at its best odds is never charged, and a heist that is called off gives it all back.

Everybody in the crew then waits {fact:cooldown.heist} before starting another. Waiting never stops you joining somebody else's crew, and a heist that is called off starts no wait.

The odds for each crew size and a worked example are in the [economy guide](/docs/economy-together#heists).
