---
id: word-filter
title: Filtering slurs and swear words
topic: moderation
keywords: word filter, swear filter, filter, slurs, slur, racial slurs, racist, hate speech, swear words, swearing, profanity, bad words, banned words, censor, blocked words, blocked word, allowed words, let through, exempt
questions: How do I stop people saying slurs? | How do I block swear words? | How do I add my own banned words? | Why was my message deleted? | How do I let a blocked word through the filter? | How do I stop racist messages?
commands: word-filter
related: automod
---
{bot} has one filter for slurs, swear words and words you choose, and one set of rules for what happens to them. Slurs are checked in every server from the start; everything else is off until you turn it on.

### What you can switch on
Run `/word-filter`, or open **Word filter** on the dashboard. You need **Manage Server**, and **Moderate Members** or a staff level that can time out, because the filter can time members out.
- **Slurs:** on by default.
- **Profanity:** swear words. Off by default.
- **Custom words:** your own words and phrases, one per line. Off until you add some and turn it on.

### What happens
Press **Change** beside **What happens**. It is the same for everything the filter catches:
- **Delete the message**, **warn the member** (your warning steps then apply to it), **time them out**, and **tell staff** in the alert channel.
- **Check names:** nicknames, display names and usernames. A caught name is changed to "Moderated name" if {bot} may rename the member.

To treat them differently, such as a timeout for slurs only, press **Set each list apart**. A message with words from more than one list is then handled by the strictest: slurs first, then custom words, then profanity. **Handle them alike** goes back to one set.

You can pick roles and channels the filter leaves alone. Members with **Manage Server** are never checked.

### What it catches
It sees through the usual tricks: letters spaced out or split with dots, look-alike letters from other alphabets, accents, fancy fonts, invisible characters, numbers for letters and stretched words. It only reads English for the built-in lists; your own words can be in any language.

### When it gets one wrong
Add the word or phrase to **Allowed words** on the panel. That lets through an innocent word that contains a listed one, or a listed word you do not mind.

> **Tip:** staff alerts show the matched word with most of its letters hidden, like `f***`, and never quote the message. {bot} does not keep what anybody wrote.
