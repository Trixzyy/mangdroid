---
id: word-filter
title: Filtering slurs and swear words
topic: moderation
keywords: word filter, swear filter, filter, slurs, slur, racial slurs, racist, hate speech, swear words, swearing, profanity, bad words, banned words, censor, blocked words, blocked word, allowed words, let through, exempt
questions: How do I stop people saying slurs? | How do I block swear words? | How do I add my own banned words? | Why was my message deleted? | How do I let a blocked word through the filter? | How do I stop racist messages?
commands: word-filter
related: automod
---
{bot} checks messages for slurs, swear words and words you choose, and deals with them the way you say. Slurs are checked in every server from the start; everything else is off until you turn it on.

### The three lists
- **Slurs:** on by default. Caught messages are deleted and the member is warned.
- **Custom words:** your own list, one word per line. Off until you add words.
- **Profanity:** swear words. Off by default.

A message with words from more than one list is handled by the strictest: slurs first, then custom words, then profanity.

### Setting it up
Run `/word-filter`. You need **Manage Server** and **Moderate Members**, because the filter can time members out. Each list has its own settings:
- **Delete the message**, **warn the member** (your warning steps then apply to it), **time them out**, and **tell staff** in the alert channel.
- **Check names:** nicknames, display names and usernames. A caught name is changed to "Moderated name" if {bot} may rename the member.
- **Roles and channels left alone**, for that list or for every list. Members with **Manage Server** are never checked.

### What it catches
It sees through the usual tricks: letters spaced out or split with dots, look-alike letters from other alphabets, accents, fancy fonts, invisible characters, numbers for letters and stretched words. It only reads English for the built-in lists; your own words can be in any language.

### When it gets one wrong
Add the word to **Allowed words** on the panel. That lets through an innocent word that contains a listed one, or a listed word you do not mind.

> **Tip:** staff alerts show the matched word with most of its letters hidden, like `f***`, and never quote the message. {bot} does not keep what anybody wrote.
