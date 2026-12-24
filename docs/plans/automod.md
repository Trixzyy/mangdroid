# Stage 4 — a word filter that is hard to dodge

Status: **design note, waiting for approval.** Nothing here is built yet.

## 1. The brief needs correcting first

The brief says `contentFilter.util.ts` filters chat with one global list. **Nothing filters chat today.**
`containsProfanity` is only ever called on text the bot is asked to repeat: `/say`, `/nickname`, `/fake-tweet`,
`/oogway`, `/ascii`, `/pepe-sign`, `/suggest`, `/impersonate`, the profile fields and the dashboard's nickname field.
No message handler reads chat for words. The only chat filter is the link filter (`antiLink.event.ts`). `/automod`
and the dashboard's AutoMod screen manage Discord's own AutoMod rules and store nothing.

So Stage 4 is a **new feature**: the bot scanning messages, edits and names. It is not a tune-up of an existing
one. Everything below is planned that way.

## 2. What was measured

I built a small corpus: 36 ways of writing three common swear words (spaced, dotted, zero-width characters,
Cyrillic, Armenian and Greek look-alikes, full-width, maths letters, circled letters, regional-indicator emoji,
accents, leetspeak, repeated letters) and 45 clean words that naive filters trip on (Scunthorpe, assassin, cockpit,
Dickinson, shiitake, therapist, Hitchcock, Nigeria, snigger, raccoon, "of u can come", and others).

| Filter                                                  | Evasions caught | Clean text flagged                    |
| ------------------------------------------------------- | --------------- | ------------------------------------- |
| Today's `containsProfanity`                             | 12 / 36         | 0 / 45                                |
| `obscenity` 0.4.6 with its recommended settings         | 24 / 36         | 3 / 45 (shiitake, cockpit, Dickinson) |
| Prototype: a clean-up pass, then `obscenity`            | 35 / 36         | 3 / 45 (same three)                   |
| Prototype plus a 3-word allowlist and one extra pattern | 36 / 36         | 0 / 45                                |

To be honest about the last row: I added the allowlist and the pattern after seeing the misses, so that row is
tuned to this corpus. Real-world rates will be lower. The build stage adds a second corpus written after tuning,
the same discipline the support desk's eval uses ([support.md](../conventions/decisions/support.md)), and I will report that number rather than this one.

Speed: the prototype checked 10,000 ordinary 240-character messages in 460 ms on this container, about **46 µs a
message**. That is small next to everything else a message already costs (levelling, counting, activity).

## 3. Research

**Discord's own AutoMod** ([docs](https://docs.discord.com/developers/resources/auto-moderation)):

- A keyword rule holds 1,000 keywords of up to 60 characters each, plus 10 regex patterns of up to 260 characters
  (Rust regex syntax) and an allow list of 100.
- A server gets 6 keyword rules, 1 spam rule, 1 preset rule, 1 mention-spam rule and 1 member-profile rule.
- Wildcards go only at the ends (`cat*`, `*cat`, `*cat*`). Matching ignores case. No Unicode normalisation is
  documented, so `fսck` (Armenian ս) or `f​uck` (with a zero-width space) gets through.
- Actions are: block the message (with a custom reply of up to 150 characters), alert a channel, time out (keyword
  and mention rules only, up to 4 weeks) and block member interactions. A rule can exempt 20 roles and 50 channels.
- Its big strength is that it blocks a message **before anybody sees it**. A bot can only delete afterwards,
  usually within a fraction of a second, but the message does reach the gateway and notifications first.

**`obscenity`** ([npm](https://www.npmjs.com/package/obscenity), MIT, about 380 KB, last release January 2026):

- A pattern matcher with a built-in English dataset of 69 root words. Each word has variants and a whitelist of
  innocent words that contain it.
- It ships transformers for duplicate letters, confusables, leetspeak, skipping non-letters and lower-casing.
- It has no answer for spaced-out letters, zero-width characters, regional indicators or maths letters. That is the
  gap the clean-up pass fills.
- Its dataset **mixes slurs and swear words** in one list. Every entry carries its root word, though, so splitting
  it into a slur tier and a profanity tier takes one table, not a new list.

**Unicode TR39** ([confusables](https://www.unicode.org/reports/tr39/#Confusable_Detection)) defines a "skeleton"
for each character that looks like another. `confusables.txt` is under the Unicode licence (permissive). The useful
part here is the few hundred characters whose skeleton is a single Latin letter. A script can generate that subset
into `assets/data/`, so nothing is hand-typed and nothing is fetched at runtime.

**Other bots:**

- **Zeppelin** is open source ([`matchWords.ts`](https://github.com/ZeppelinBot/Zeppelin/blob/master/backend/src/plugins/Automod/triggers/matchWords.ts)).
  Every option is per rule: `normalize`, `loose_matching` (up to N separator characters between letters),
  `only_full_words` (on by default), and separate switches for messages, embeds, nicknames, usernames, display names
  and custom status. Its loose matching is a regex built per word, which is the shape most likely to go slow.
- **Dyno** ([docs](https://docs.dyno.gg/modules/automod)) has exact and wildcard word lists. Actions are delete,
  warn, mute and ban, with violations counted over a 5-minute window, plus ignored roles and channels both
  server-wide and per rule. It has no anti-evasion layer beyond wildcards.
- **Carl-bot** and **Wick** are closed source and their public docs describe word lists, censoring and exempt
  roles without saying how they normalise text. I could not verify more than that, so nothing below depends on them.

The pattern across all of them: tiers or rules, each with its own action and exemptions, and names checked as
well as messages. That matches the brief.

## 4. Options

1. **Extend today's hand-rolled filter.** No new dependency, but the leetspeak map, confusables, variants and
   whitelists all have to be written and maintained here. It is the most work for the weakest result.
2. **`obscenity` behind a clean-up pass (recommended).** One small MIT dependency with no install script does the
   variant and whitelist work. The clean-up pass and the TR39 map cover what it misses. Measured above.
3. **Discord's AutoMod only.** It blocks before anyone sees the message, but it cannot be made evasion-resistant,
   cannot warn through the server's warning steps, and the brief's tiers would not fit in 6 rules with 20 exempt
   roles each.
4. **A hosted moderation model** (Perspective, OpenAI moderation and similar). Better at context, but every chat
   message would go to a third party. That breaks the privacy notice's promises and adds a key and a bill for every
   self-hoster. Rejected.

## 5. Recommendation

### How a message is checked

`src/lib/moderation/wordFilter/` (a new domain folder, with a barrel):

1. **Clean:** NFKD, strip combining marks, strip invisible characters (zero-width, soft hyphen, bidi controls,
   variation selectors, Hangul fillers), map regional indicators and circled letters to letters, apply the TR39
   single-letter skeleton map, then NFKC.
2. **Rejoin:** three or more single characters split by the same separator (`f u c k`, `f.u.c.k`, `f_u_c_k`) are
   joined. This is one linear pass with no nested quantifiers. A Scunthorpe-style word never becomes two words
   this way, because it only joins runs of single characters.
3. **Match** the cleaned text and the rejoined text with one precompiled `obscenity` matcher per server. obscenity
   applies its own leetspeak, duplicate-letter and whitelist handling.
4. **Allowlist:** a built-in list (cockpit, Dickinson, shiitake and whatever the corpus finds) plus each server's
   own words.

Each server's matcher is built once from its tiers and lists and kept in a `ReadCache`, replaced on every save.
Custom words are escaped into obscenity's pattern syntax, so a server cannot write a regex: at most 200 words of up
to 40 characters each. Nothing a member types can make it slow. The old `containsProfanity` moves onto the same
pipeline (both tiers, with no server settings), so `/say` and the rest get the same evasion resistance.

### Tiers

| Tier          | Words                                                              | Default     |
| ------------- | ------------------------------------------------------------------ | ----------- |
| **Slurs**     | The slur roots split out of obscenity's dataset, plus any it lacks | **On**      |
| **Profanity** | The rest of obscenity's dataset, plus today's `filter.json`        | Off         |
| **Custom**    | The server's own words, matched with the same clean-up             | Off (empty) |

Each tier has its own:

- **action**: any of _delete_, _warn_ (through `issueWarning`, so the server's warning steps apply exactly as the
  link filter's do), _time out_ (a length from the existing timeout list), and _alert staff_ (a post to a chosen
  channel);
- **exempt roles and channels**, added to server-wide exemptions that cover every tier.

Manage Server always bypasses, like the link filter's bypass permission, and bots are never checked.

**Proposed defaults for the slur tier:** on, delete plus a warning, no timeout, and an alert if an alert channel
is set. A warning feeds the warning steps, which a server may have set to kick or ban. That is why I stopped short
of a timeout by default. See the questions at the end.

### Edits, nicknames and display names

- **Edits:** a new handler on `messageUpdate` re-checks only when the content changed, with the same tiers and
  actions.
- **Names:** on join and on `guildMemberUpdate` the bot checks the nickname, display name and username.
  - A name cannot be deleted. So the bot sets a neutral server nickname ("Moderated name"), if it has Manage
    Nicknames and outranks the member, and alerts staff.
  - It never warns over a name, because changing one's own global name is not chat.
  - Names follow the slur tier by default; profanity and custom are opt-in per tier.

### What is logged, and the privacy side

- **The matched term is redacted everywhere it appears**: the alert post, the warning's reason and the case. The
  first letter and the length are shown, the rest is stars (`n*****`, `f***`), so staff know which tier fired
  without reading the slur again.
- **The message text is never stored.** The alert links to the channel and says the message was removed, nothing
  more.
- The settings name roles and channels only, never a person, so `ERASURE` gains nothing new. The warnings and cases
  the filter writes are the existing moderation records, kept as they are today. The privacy notice gets one line
  saying the bot reads messages to filter words when a server turns it on, and keeps no text.

### Discord's AutoMod as a front line (optional, off by default)

A per-server switch, **"Also block slurs in Discord before they're sent"**, creates and keeps one keyword rule
(named for the bot) from the slur tier's plain forms. It uses wildcard ends where the root is safe and adds the
tier's allowlist to the rule's allow list, with the tier's exemptions within Discord's 20 roles and 50 channels.
It blocks the plain spellings before anyone sees them, and the bot catches the dodges after.

It costs one of the server's 6 keyword rules and needs Manage Server for the bot, which is why it is off by
default. It lives beside the existing AutoMod screen rather than replacing it.

### Where it is set

- **Discord:** `/word-filter` opens an apply-immediately settings panel (like `/levelling`): a tab per tier with
  its switch, action buttons and pre-ticked role and channel selects, plus a custom-words editor and the allowlist
  as forms.
- **Dashboard:** a **Word filter** screen under Moderation, following the six edits in [adding-a-screen.md](../conventions/dashboard/adding-a-screen.md), using
  `SettingRows`.
- **Both** write through one `applyWordFilterSettings`. Changes are recorded and can be put back (`RESTORABLE`).
  Every string goes into all 8 locales, and help articles are added.
- **Switching it off:** declared as a `wordFilter` feature in `shared/src/botFeatures.ts`, so `DISABLED_FEATURES`
  removes it whole.

### Tests

- A corpus file under `tests/fixtures/` with evasions per tier and a clean set. The suite prints catch and
  false-positive rates and fails below 95% caught or above 0 clean words flagged.
- A held-back corpus is written after tuning, and its rate goes in the handover.
- Unit tests for each clean-up step, the redaction, exemptions and the action matrix (as the link filter's are).
- A timing test that a 2,000-character adversarial message (long runs of separators, every confusable) is checked
  in a few milliseconds.

## 6. Tradeoffs

- **The bot deletes after the fact.** A slur is visible for the fraction of a second before deletion, and anyone
  with a notification preview may still see it. The optional AutoMod sync is the only cure, and only for plain
  spellings.
- **More evasion caught means more innocent words at risk.** Rejoining and the confusable map raise both. The
  allowlist and the clean corpus are the guard, and a server's own allowlist is the escape hatch.
- **English only.** obscenity's dataset is English. Custom lists are the answer for other languages for now.
- **A slur tier that is on by default changes behaviour on deploy** in every server the bot is in. It only deletes
  slurs, but it does start reading messages for a new purpose in servers that never asked.

## 7. Questions for you before I build

1. **Slur tier on by default in every server, including existing ones** (as the brief says), or on for new
   servers only, with existing servers seeing a prompt?
2. **Default action for slurs:** delete plus a warning (my recommendation), or delete only? A warning can trigger
   whatever kick or ban steps a server has set.
3. **The AutoMod front line:** fine as an opt-in switch, or leave it out?
