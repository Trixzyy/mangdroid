# mangdroid emoji pack

36 custom emoji for the bot, drawn as one flat icon family. Each is a 128 × 128 PNG with a transparent
background in `png/`, with its editable SVG source in `svg/`.

| File | What it shows |
| --- | --- |
| `contact-sheet.png` | Every exported PNG at full size, then at 32 and 22 px on Discord's dark and light themes |
| `preview-32.png` | Every icon at 32 px on a dark and a light message background |
| `style-test.png` | The six icons the style was settled on before the rest were drawn |
| `manifest.json` | Key, suggested Discord name, file, purpose, code references and an empty `discordId` per icon |
| `tools/` | The drawing kit, the icon definitions and the build script |

Nothing in the bot uses these yet. No production code, Discord ID or dependency is changed by this folder.

## Style

**One outline.** Every shape is outlined in plum `#2A1633` at 8 px (on the 128 px canvas), with round joins and
caps. That is about 2 px at 32 and 1.4 px at 22, which keeps every shape separate on both Discord themes. No icon
has a second outline, a halo, a tile or a background.

**Flat fills.** Each shape is one solid colour. There are no gradients, highlights, bevels, shadows or 3D effects,
and no second shade.

**Palette.**

| Name | Hex | Used for |
| --- | --- | --- |
| Plum (outline) | `#2A1633` | Every outline, and symbols drawn on light fills |
| Mango orange | `#FF9F1C` | The brand, navigation, the Meso rim |
| Mango yellow | `#FFC93C` | The Meso face, warnings, stars, trophies, the crown |
| Leaf green | `#36B864` | Success, add, the Meso leaf, Community |
| Red | `#EE4B4B` | Error, remove, moderation |
| Blue | `#3E8EF0` | Info, the bank |
| Cream | `#FFF6E5` | Paper, faces and symbols drawn on strong fills |
| Purple | `#8F63F2` | Level up, Fun, Feedback |
| Pink | `#FF5C9E` | Music, Giveaways |
| Teal | `#21B5A6` | Wallet, verification, tickets, Community |
| Indigo | `#5B6CF0` | Info category |
| Grey | `#A3A6B8` | Metal: the gear, padlock shackles, the clipboard clip |

Colour carries meaning first: green is good, red is bad or destructive, yellow is caution or value. Categories
differ by silhouette as well as colour, so none relies on colour alone.

**Shape language.** Rounded geometry, large shapes, few parts. A symbol on a fill (a tick, an X, the `i`) is a
13 px round-capped stroke with no outline of its own: cream on strong fills, plum on light ones. No text, letters
or numbers appear anywhere.

**Safe area.** Artwork, outline included, stays inside about 8–12 px of the edge. Round icons are 104 px across
with their outline, so round and angular icons carry the same weight.

**Export.** 128 × 128 RGBA PNG, rendered from the SVG by resvg. Every file is well under Discord's 256 KB emoji
limit.

## Mesos

The currency is a **Meso** (plural **Mesos**). `meso.png` is an orange-rimmed gold token with a green mango leaf:
no letter, no number. The same leaf marks the Economy category's bag, and the wallet shows a gold token over its
edge. Bank and wallet otherwise stay their own shapes, so the coin is not repeated everywhere.

### Where the bot says "coins" today (follow-up, not done here)

The bot rarely names its currency. Most amounts are a bare number, and the words it does use are "money" and
"coins". Renaming to Mesos is a separate integration task:

- **Shown to people, worth changing:**
  - `src/lib/economy/gatherActions.util.ts` ("found **N** coins")
  - `src/lib/economy/pets.util.ts` (a pet description)
  - `assets/support/*.md`, which say "money" in about 45 places across 10 articles, and the `economy` article's keywords
  - the dashboard's legal copy in `dashboard/src/i18n/locales/*.json` (`fairUseL3`, `enforcementL1`, `inBotP1`, `termsGlanceCoins`, `aboutL1`, `liabilityP1`)
  - "money" in user-facing strings in `src/` (shop, bounties, give, leaderboards, robbing, the tuning panel, `problemText`)
  - the generated `docs/economy.md` ("Average coins")
  - `/give`'s `currency` option
- **Keep as they are:**
  - every stored field (`wallet`, `bank`, `prizePool` and the rest)
  - internal names like `coins` in `gathering.util.ts`, `sellBag` and `retiredCasinoRepository.ts`
  - `theme.emoji.coin`, which can keep its key and point at the Meso emoji
- **Worth adding:** one formatter (say `mesos(n)` in `src/lib/format/`) that writes the emoji and "Meso" or
  "Mesos" beside an amount, so every surface changes at once.
- **Search keeps working:** add "meso" and "mesos" beside "coins" in `shared/src/supportWords.ts`.

## Inventory

The previous 51-icon set was cut to the icons with a recurring use. The decisions:

- **Success and tick:** one icon. `theme.emoji.tick` is unused, and the counting game's reaction is a success.
- **Error and remove:** kept apart. Error is a refusal (an X in a red circle); remove is an action somebody chose
  (a red minus).
- **Add and plus:** one icon, `add`.
- **Pagination:** previous and next are chevrons; first and last add a bar. `theme.emoji.arrow` is unused and
  maps to `next`.
- **Lock and unlock:** one padlock, with the shackle shut or swung up.
- **Maintenance and settings:** kept apart. Maintenance is a traffic cone, "switched off for work"; settings is a
  gear.
- **Bank, wallet and currency:** three distinct shapes sharing the Meso gold.
- **Brand and mango:** one icon, `mangdroid`: a mango with a leaf and two robot eyes. It also replaces the
  `confetti` key's `<:mango:…>`, which becomes `level_up` for level-ups.
- **Moderation and verification:** a red shield for moderation and the Moderation category, a teal rosette with a
  tick for verification.
- **Levelling:** one up arrow serves the level-up message and the category.
- **Dropped:** claim, close, refresh, search, the three status dots, bell, megaphone, alert and the separate
  counting and celebrate icons. Each had one or two uses, or Unicode already says it as well at emoji size.

### Status

- **success**: Something worked: a saved setting, a finished action, a correct count.
- **error**: Something failed or was refused.
- **warning**: Read this first: a risky change, a missing permission or a limit.
- **info**: A neutral note, a tip or an explanation.
- **maintenance**: A command or feature is switched off for maintenance.

### Navigation and controls

- **first**: Go to the first page.
- **previous**: Go back a page.
- **next**: Go forward a page; also a pointer in lists.
- **last**: Go to the last page.
- **add**: Add something: a member to a ticket, a song to the queue, a row to a list.
- **remove**: Remove or delete something. Not an error: an action the reader chose.
- **lock**: Locked: a locked channel or ticket, or a Lock button.
- **unlock**: Unlocked: an Unlock button, or a channel opened again.

### Mangdroid and Mesos

- **mangdroid**: The bot itself: greetings, /bot info, the inviter greeting and the footer of the bot's own posts.
- **meso**: The currency, Mesos: beside every balance, price, reward and payout.
- **wallet**: The wallet: Mesos in hand, which /rob can take.
- **bank**: The bank: Mesos kept safe from /rob.
- **level_up**: A level gained, and the Levelling category.

### Features

- **audit_log**: The audit log, cases and change records.
- **verified**: Verification: the Verify button and its panel.
- **star**: The starboard, favourites and highlights.
- **mail**: Mod mail, appeals and direct messages.
- **trophy**: Leaderboards, winners and achievements.
- **clock**: Time: reminders, scheduled posts and cooldowns.

### Command categories

- **category_community**: The Community category.
- **category_economy**: The Economy category: a bag of Mesos.
- **category_fun**: The Fun category.
- **category_games**: The Games category.
- **category_info**: The Info category.
- **shield**: Moderation: warnings, cases, bans, raid protection and the Moderation category.
- **category_music**: The Music category and the player.
- **category_settings**: The Settings category and settings panels.
- **category_tickets**: The Tickets category and ticket panels.
- **category_giveaway**: The Giveaways category.
- **category_feedback**: The Feedback category: /bug-report and /suggest.
- **category_owner**: The Owner category and owner-only notices.

### Left as Unicode

These stay as Unicode emoji, because they are content rather than interface, or one-off:

- **Content:** pets, shop items, gathered catches, game moves, trivia answers and music sources.
- **Music transport buttons:** ⏮️ ⏸️ ▶️ ⏭️ 🔁 ⏹️ 🔀 🔉 🔊, which Discord users already read as player controls.
- **Status dots:** 🟢 🟡 🔴.
- **Ticket controls with no icon here:** claim 👋 and close 📪.
- **One-offs:** 🎭 🚨 📣 🔔 🔍 🔄 💀 ⚖️.

If a custom emoji is ever missing (deleted, or the bot not yet updated), the Unicode it replaced in the table's
"Replaces" column is the fallback.

## Discord IDs

Upload each file in `png/` under its suggested name. **Application emoji** (Developer Portal → your app → Emojis)
work in every server the bot is in, which suits a multi-server bot. Fill the ID column here and send the IDs on;
wiring them into `src/config/theme.ts`, `src/config/categories.ts` and `src/config/strings.ts` is a separate change.

| Key | Discord name | File | Replaces | Discord ID |
| --- | --- | --- | --- | --- |
| `success` | `md_success` | `png/success.png` | `theme.emoji.success`, `theme.emoji.tick`, `theme.emoji.counting` | |
| `error` | `md_error` | `png/error.png` | `theme.emoji.error` | |
| `warning` | `md_warning` | `png/warning.png` | `theme.emoji.warning` | |
| `info` | `md_info` | `png/info.png` | `theme.emoji.info` | |
| `maintenance` | `md_maintenance` | `png/maintenance.png` | `theme.emoji.maintenance` | |
| `first` | `md_first` | `png/first.png` | `theme.emoji.first` | |
| `previous` | `md_previous` | `png/previous.png` | `theme.emoji.previous` | |
| `next` | `md_next` | `png/next.png` | `theme.emoji.next`, `theme.emoji.arrow` | |
| `last` | `md_last` | `png/last.png` | `theme.emoji.last` | |
| `add` | `md_add` | `png/add.png` | `strings.tickets.manageEmoji` | |
| `remove` | `md_remove` | `png/remove.png` | — | |
| `lock` | `md_lock` | `png/lock.png` | `strings.tickets.lockEmoji` | |
| `unlock` | `md_unlock` | `png/unlock.png` | `strings.tickets.unlockEmoji` | |
| `mangdroid` | `md_mangdroid` | `png/mangdroid.png` | — | |
| `meso` | `md_meso` | `png/meso.png` | `theme.emoji.coin` | |
| `wallet` | `md_wallet` | `png/wallet.png` | `theme.emoji.wallet` | |
| `bank` | `md_bank` | `png/bank.png` | `theme.emoji.bank` | |
| `level_up` | `md_level_up` | `png/level_up.png` | `theme.emoji.confetti`, `category: levelling` | |
| `audit_log` | `md_audit_log` | `png/audit_log.png` | `theme.emoji.auditLog` | |
| `verified` | `md_verified` | `png/verified.png` | `theme.emoji.verify` | |
| `star` | `md_star` | `png/star.png` | — | |
| `mail` | `md_mail` | `png/mail.png` | — | |
| `trophy` | `md_trophy` | `png/trophy.png` | — | |
| `clock` | `md_clock` | `png/clock.png` | — | |
| `category_community` | `md_cat_community` | `png/category_community.png` | `category: community` | |
| `category_economy` | `md_cat_economy` | `png/category_economy.png` | `category: economy` | |
| `category_fun` | `md_cat_fun` | `png/category_fun.png` | `category: fun` | |
| `category_games` | `md_cat_games` | `png/category_games.png` | `category: games` | |
| `category_info` | `md_cat_info` | `png/category_info.png` | `category: info` | |
| `shield` | `md_shield` | `png/shield.png` | `theme.emoji.moderation`, `category: moderation` | |
| `category_music` | `md_cat_music` | `png/category_music.png` | `category: music` | |
| `category_settings` | `md_cat_settings` | `png/category_settings.png` | `category: settings` | |
| `category_tickets` | `md_cat_tickets` | `png/category_tickets.png` | `category: tickets` | |
| `category_giveaway` | `md_cat_giveaway` | `png/category_giveaway.png` | `category: giveaway` | |
| `category_feedback` | `md_cat_feedback` | `png/category_feedback.png` | `category: developer (Feedback)` | |
| `category_owner` | `md_cat_owner` | `png/category_owner.png` | `category: owner` | |

## Rebuilding

```bash
npm i --no-save @resvg/resvg-js
node assets/emojis/tools/build.mjs
```

`tools/kit.mjs` holds the rules: outline, palette and shape helpers. `tools/icons.mjs` holds each icon. The build
rewrites `svg/`, `png/`, the three sheets, the manifest and this README. It uses DejaVu Sans for the labels on the
contact sheet only.
