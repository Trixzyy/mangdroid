---
id: robbing
title: Robbing, and keeping your money safe
topic: community
keywords: rob, revenge, get it back, robbery, steal, stolen, padlock, protect wallet, robbed, thief
questions: How do I rob someone? | How do I get stolen money back? | How do I stop people robbing me? | Someone robbed me
commands: rob, bank
related: bank-and-wallet, shop
---
`/rob` tries to take money from another member's wallet. After a try, you wait {fact:cooldown.rob} before the next.

Only you see the choice of how to do it:

- **Quick grab** works {fact:economy.robQuickChance} of the time and takes a little. Failing costs nothing.
- **Normal** works {fact:economy.robChance} of the time. If it goes wrong you might be fined up to {fact:economy.robFine} of your own wallet, lose some of it to the person you tried to rob, or just get away with nothing.
- **Go big** works {fact:economy.robBigChance} of the time and takes about half their wallet. If it goes wrong you lose {fact:economy.robBigStake}, so you need that much on you.

The target needs at least {fact:economy.robMinWallet} in their wallet.

### If somebody robs you
The bot pings you with a **Get it back** button. You have one try, within {fact:economy.revengeTime}. It works {fact:economy.revengeChance} of the time and costs nothing if it fails. It finds the money even if they put it in their bank, and they cannot answer it in turn.

### Staying safe
- Money in the bank cannot be robbed. `/bank deposit all` moves your wallet there.
- A **padlock** from the shop stops one robbery. It breaks in the process.

Everything that can happen, with its odds, are in the [economy guide](/docs/economy-earning#bank-and-robbing).
