---
id: robbing
title: Robbing, and keeping your money safe
topic: community
keywords: rob, robbery, steal, stolen, padlock, protect wallet, robbed, thief
questions: How do I rob someone? | How do I stop people robbing me? | Someone robbed me | Why can't I rob someone?
commands: rob, bank
related: bank-and-wallet, shop
---
`/rob` tries to take money from another member's wallet. After a try, you wait {fact:cooldown.rob} before the next.

- It succeeds {fact:economy.robChance} of the time and takes part of their wallet.
- If it goes wrong you might be fined up to {fact:economy.robFine} of your own wallet, lose some of it to the person you tried to rob, or just get away with nothing. A fine is at least {fact:economy.robFineLeast}, and comes out of your bank when your wallet is short.
- The target needs at least {fact:economy.robMinWallet} in their wallet.
- Nobody can rob somebody who was robbed in the last {fact:economy.robProtection}.

### Staying safe
- Money in the bank cannot be stolen. `/bank deposit all` moves your wallet there.
- A **padlock** from the shop stops one robbery. It breaks in the process.

Everything that can happen, with its odds, are in the [economy guide](/docs/economy-earning#bank-and-robbing).
