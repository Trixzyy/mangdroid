---
id: levelling
title: Setting up levelling
topic: setup
keywords: levelling, leveling, level, levels, xp, experience, rank, level up, level-up messages, announcements, turn on levelling, explainer
questions: How do I set up levelling? | How does XP work? | How do I turn on levels? | Where are level-ups announced?
commands: levelling, rank, leaderboard
related: level-rewards, leaderboards, levels-not-counting
featured: true
---
Members earn XP by chatting and can earn passive XP in voice channels. Voice XP is off by default until an admin turns it on.

### How XP works
- Each message earns {fact:levelling.xpMin} to {fact:levelling.xpMax} XP. After earning some, a member waits {fact:levelling.xpCooldown} before their messages count again.
- Level 1 takes {fact:levelling.xpForLevel1} XP, level 5 takes {fact:levelling.xpForLevel5} and level 10 takes {fact:levelling.xpForLevel10}, so each level takes longer than the last.

### Turning it on
- **In Discord:** run `/levelling setup`. It opens the levelling panel and switches it on.
- **On the dashboard:** open your server, then **Levelling** under Community.

### Level-up messages
Choose a channel for them, or leave it empty and they are posted where the member was chatting. You can also silence them completely.

### Voice XP
- Qualifying members earn {fact:levelling.voiceXpPerMinute} XP per minute when at least two people pass the rules.
- Deafened members do not earn XP. Muted members earn half. Members alone, in the AFK channel, in ignored channels or with ignored roles do not earn XP.
- Audience members in a Stage channel count as listeners at the muted rate while suppressed.

> **Tip:** Turning levelling off stops new XP, but nobody loses what they have already earned.
