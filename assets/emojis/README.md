# mangdroid emoji pack

51 custom emoji, drawn for mangdroid as one family: 35 essential, 16 optional. Each is a
256 × 256 PNG with a transparent background, ready to upload to Discord on its own, and each has an editable SVG
source beside it.

![Contact sheet](contact-sheet.png)

The contact sheet shows every icon at preview size, then at 32 px on Discord's dark and light message
backgrounds. It is for review only; upload the files in `png/`.

**Nothing in the bot uses these yet.** No Discord ID has been added anywhere, and `src/config/theme.ts`,
`src/config/categories.ts` and `src/config/strings.ts` are unchanged. Once the images are uploaded, the IDs go into
the [handoff table](#emoji-id-handoff) and a separate change wires them in.

## What is in this folder

| Path                | What it is                                                               |
| ------------------- | ------------------------------------------------------------------------ |
| `png/`              | One uploadable PNG per emoji, 256 × 256, transparent                     |
| `svg/`              | The same icons as standalone SVG, for editing                            |
| `contact-sheet.png` | Every icon at preview size and at 32 px, on dark and light               |
| `manifest.json`     | The manifest below as data, with a `discordId` field per icon (all null) |
| `tools/`            | The drawing rules, the icon list and the build script that writes all of it |

## The style

- **One ink outline.** Every part has a 12 px plum outline (`#2B1736`, the dark of the brand tile), which is 1.5 px
  at 32 px. It keeps the silhouette on Discord's light theme and gives a clean edge on the dark one.
- **One light, from above.** Each part is its tone with its lower edge in a darker shade, as if lit from the top,
  and most carry one soft highlight on the upper left. No gradients, no textures, nothing that vanishes when small.
- **The brand's palette.** Mango orange (`#FFA22E`, beside the theme's `#ff9f1c`), mango yellow and leaf green
  lead; red, blue, purple, pink, teal and steel are kept for the meanings people already read into them.
- **Status keeps its colour.** Success is green, error red, warning yellow, info blue. Similar meanings are told
  apart by shape as well as colour: success is a badge, tick a bare check, verified a rosette; error is a badge,
  offline a plain dot.
- **One family of controls.** Paging is four orange tiles with white chevrons; add is an orange badge.
- **No text, letters or numbers.** The coin and the money bag carry a mango leaf instead of a currency sign;
  counting is tally marks.
- **Padding.** Every icon sits inside the canvas with at least 10 px clear on every side.

The brand marks are new: `mango` is the fruit (it takes over from today's `<:mango:…>`), and `mangdroid` is a mascot,
the mango with a visor and an antenna.

## What was audited, and what stays Unicode

Audited on `develop`: `theme.emoji` (19 keys) in `src/config/theme.ts`, the 13 categories and `categoryEmoji()` in
`src/config/categories.ts`, the ticket controls in `src/config/strings.ts`, every use of `theme.emoji.*`, and every
pictograph written into `src` (counted by symbol; the most repeated are ⚠️ 37, 🛡️ 24, ✅ 22, ⭐ 20, 💰 12, 📬 11).

Every `theme.emoji` key and every category has an icon here. Several share one:

- `theme.emoji.moderation` and the Moderation category are one shield, `moderation.png`.
- `theme.emoji.verify` (an unlock today) and the ticket's unlock are `unlock.png`; `verified.png` is offered for the
  verification panel if a separate mark is wanted there.
- `theme.emoji.confetti` holds the mango today, so it maps to `mango.png`; `celebrate.png` is the party popper, for
  the places that use 🎉.

**Left as Unicode on purpose**, because they are content rather than interface, and one picture each would be
hundreds of emoji with no theme to hold them together: pets and wild animals, fish, shop and inventory items,
quests' and achievements' own symbols, game moves (rock, paper, scissors, cards), music sources (📺 YouTube, 🔊
SoundCloud), rarity colours, the music player's transport buttons (⏮️ ⏸️ ⏭️ 🔁 🔀 ⏹️, which are Discord's own
controls vocabulary), the idea board's 👍 and 👎 votes, and the starboard's ⭐ reaction, which members add
themselves.

## Uploading

Both kinds of Discord emoji take these files as they are: PNG, under 256 KB (the largest here is about 14 KB),
names of 2 to 32 letters, digits and underscores.

- **Application emoji** are the better fit for a bot in many servers: they belong to the bot rather than one
  server, it can use them everywhere, and an application holds up to 2,000. Upload them in the Discord Developer
  Portal, under the application's **Emojis** page.
- **Server emoji** work too, but only while the bot stays in that server, and they count against its emoji slots.

Use the suggested names: every one starts `md_`, so they sort together and never collide with a server's own.

## Manifest

### Core interface and status

| Semantic key | Discord name | File | Purpose | Source references | Need | Upload status |
| --- | --- | --- | --- | --- | --- | --- |
| `theme.emoji.success` | `md_success` | [`png/success.png`](png/success.png) | A command or action worked. | src/config/theme.ts (emoji.success)<br>6 uses of theme.emoji.success<br>✅ in 22 places | Essential | Waiting for upload |
| `theme.emoji.error` | `md_error` | [`png/error.png`](png/error.png) | A command failed or was refused. | src/config/theme.ts (emoji.error)<br>5 uses of theme.emoji.error<br>❌ in 7 places | Essential | Waiting for upload |
| `theme.emoji.warning` | `md_warning` | [`png/warning.png`](png/warning.png) | Something needs attention but nothing failed. | src/config/theme.ts (emoji.warning)<br>4 uses of theme.emoji.warning<br>⚠️ in 37 places | Essential | Waiting for upload |
| `theme.emoji.info` | `md_info` | [`png/info.png`](png/info.png) | A neutral note or explanation. | src/config/theme.ts (emoji.info)<br>ℹ️ in help and notices | Essential | Waiting for upload |
| `theme.emoji.tick` | `md_tick` | [`png/tick.png`](png/tick.png) | A plain tick beside a confirmed choice or a done item in a list. | src/config/theme.ts (emoji.tick)<br>✓ in lists | Essential | Waiting for upload |
| `theme.emoji.arrow` | `md_arrow` | [`png/arrow.png`](png/arrow.png) | Points at a result, a next step or a field. | src/config/theme.ts (emoji.arrow)<br>➜ in 3 places | Essential | Waiting for upload |
| `theme.emoji.first` | `md_first` | [`png/first.png`](png/first.png) | Go to the first page. | src/config/theme.ts (emoji.first)<br>src/lib/discord pagination | Essential | Waiting for upload |
| `theme.emoji.previous` | `md_previous` | [`png/previous.png`](png/previous.png) | Go back one page. | src/config/theme.ts (emoji.previous)<br>⬅️ and ⏮️ on paged panels | Essential | Waiting for upload |
| `theme.emoji.next` | `md_next` | [`png/next.png`](png/next.png) | Go forward one page. | src/config/theme.ts (emoji.next)<br>➡️ and ⏭️ on paged panels | Essential | Waiting for upload |
| `theme.emoji.last` | `md_last` | [`png/last.png`](png/last.png) | Go to the last page. | src/config/theme.ts (emoji.last)<br>src/lib/discord pagination | Essential | Waiting for upload |
| `theme.emoji.maintenance` | `md_maintenance` | [`png/maintenance.png`](png/maintenance.png) | A command switched off bot-wide, or the bot under maintenance. | src/config/theme.ts (emoji.maintenance)<br>checkSwitchedOff in src/core/checks.ts | Essential | Waiting for upload |
| `ticket lockEmoji`<br>`channel lock` | `md_lock` | [`png/lock.png`](png/lock.png) | Locked: a ticket, a channel or a setting nobody can change. | src/config/strings.ts (tickets.lockEmoji)<br>🔒 in 9 places (channel tools, tickets) | Essential | Waiting for upload |
| `theme.emoji.verify`<br>`ticket unlockEmoji` | `md_unlock` | [`png/unlock.png`](png/unlock.png) | Unlocked or let in: verification, reopening a ticket or channel. | src/config/theme.ts (emoji.verify)<br>src/config/strings.ts (tickets.unlockEmoji)<br>🔓 in 2 places | Essential | Waiting for upload |
| `ticket claimEmoji` | `md_claim` | [`png/claim.png`](png/claim.png) | A staff member takes a ticket. | src/config/strings.ts (tickets.claimEmoji)<br>👋 in 5 places | Essential | Waiting for upload |
| `ticket closeEmoji` | `md_close` | [`png/close.png`](png/close.png) | Close and archive a ticket or a conversation. | src/config/strings.ts (tickets.closeEmoji)<br>📪 on ticket panels<br>mod mail close | Essential | Waiting for upload |
| `manageEmoji`<br>`add` | `md_add` | [`png/add.png`](png/add.png) | Add something: a member to a ticket, a song to the queue, a row to a list. | src/config/strings.ts (tickets.manageEmoji)<br>➕ in 5 places (music, tickets) | Essential | Waiting for upload |
| `delete` | `md_remove` | [`png/remove.png`](png/remove.png) | Delete or remove something. | 🗑️ in 2 places (scheduled messages, notices) | Optional | Waiting for upload |
| `refresh` | `md_refresh` | [`png/refresh.png`](png/refresh.png) | Reload a panel with fresh figures. | 🔄 in 2 places (music panel Refresh, owner panels) | Optional | Waiting for upload |
| `search` | `md_search` | [`png/search.png`](png/search.png) | Look something up: help, members, songs. | 🔍 in 2 places (/ask, search panels) | Optional | Waiting for upload |
| `time` | `md_clock` | [`png/clock.png`](png/clock.png) | Times and waits: reminders, cooldowns, schedules. | ⏰ in 7 places (reminders, scheduled messages, cooldowns) | Optional | Waiting for upload |
| `status online` | `md_online` | [`png/online.png`](png/online.png) | On, healthy, running. | 🟢 in 8 places (/bot status, health and setup panels) | Optional | Waiting for upload |
| `status idle` | `md_idle` | [`png/idle.png`](png/idle.png) | Degraded, waiting or paused. | 🟡 in 4 places (status and health panels) | Optional | Waiting for upload |
| `status offline` | `md_offline` | [`png/offline.png`](png/offline.png) | Off, down or not set up. | 🔴 in 7 places (status and health panels) | Optional | Waiting for upload |

### Branding and features

| Semantic key | Discord name | File | Purpose | Source references | Need | Upload status |
| --- | --- | --- | --- | --- | --- | --- |
| `theme.emoji.confetti` | `md_mango` | [`png/mango.png`](png/mango.png) | The brand mark: a mango. Footers, greetings and celebrations. | src/config/theme.ts (emoji.confetti, today <:mango:…>) | Essential | Waiting for upload |
| `brand` | `md_mangdroid` | [`png/mangdroid.png`](png/mangdroid.png) | The mascot: a mango with a visor. The bot introducing itself, /bot info, the about page. | src/commands/info (bot info)<br>inviterGreeting in src/lib/bot | Optional | Waiting for upload |
| `celebrate` | `md_celebrate` | [`png/celebrate.png`](png/celebrate.png) | Wins and milestones: a giveaway winner, a level-up, an accepted idea. | 🎉 in 5 places (giveaways, level-ups, quests) | Optional | Waiting for upload |
| `theme.emoji.coin` | `md_coin` | [`png/coin.png`](png/coin.png) | The server's currency. | src/config/theme.ts (emoji.coin)<br>🪙 across the economy | Essential | Waiting for upload |
| `theme.emoji.bank` | `md_bank` | [`png/bank.png`](png/bank.png) | The bank: deposits, withdrawals, the bank balance. | src/config/theme.ts (emoji.bank)<br>5 uses of theme.emoji.bank | Essential | Waiting for upload |
| `theme.emoji.wallet` | `md_wallet` | [`png/wallet.png`](png/wallet.png) | The wallet: money in hand. | src/config/theme.ts (emoji.wallet)<br>5 uses of theme.emoji.wallet | Essential | Waiting for upload |
| `theme.emoji.auditLog` | `md_audit_log` | [`png/audit_log.png`](png/audit_log.png) | Audit logs, cases and the changes record. | src/config/theme.ts (emoji.auditLog)<br>📋 in 4 places<br>📜 in 4 places | Essential | Waiting for upload |
| `theme.emoji.counting` | `md_counting` | [`png/counting.png`](png/counting.png) | The counting game. | src/config/theme.ts (emoji.counting)<br>🔢 in 2 places | Essential | Waiting for upload |
| `verified` | `md_verified` | [`png/verified.png`](png/verified.png) | Verification passed, or a trusted setting. Distinct from a plain success. | /verify panel (today theme.emoji.verify)<br>src/lib/settings verification | Optional | Waiting for upload |
| `starboard` | `md_star` | [`png/star.png`](png/star.png) | The starboard, featured items and favourites. | ⭐ in 20 places (starboard, quests, shop)<br>src/lib/starboard/starboard.constants.ts | Optional | Waiting for upload |
| `mod mail` | `md_mail` | [`png/mail.png`](png/mail.png) | Mod mail, direct messages and the inbox. | 📬 in 11 places<br>📨 in 5 places (mod mail, appeals, DM log) | Optional | Waiting for upload |
| `notifications` | `md_bell` | [`png/bell.png`](png/bell.png) | The owners' notifications and reminders that ping. | 🔔 on /bot-notifications<br>src/lib/notices | Optional | Waiting for upload |
| `announce` | `md_megaphone` | [`png/megaphone.png`](png/megaphone.png) | Announcements and posts the bot makes for staff. | 📣 in 5 places (/announce, scheduled messages) | Optional | Waiting for upload |
| `raid alert` | `md_alert` | [`png/alert.png`](png/alert.png) | Raid alerts, anti-nuke and anything urgent. | 🚨 in 7 places (raid protection, anti-nuke) | Optional | Waiting for upload |
| `leaderboard` | `md_trophy` | [`png/trophy.png`](png/trophy.png) | Leaderboards, winners and achievements. | 🏆 in 6 places (leaderboards, quests) | Optional | Waiting for upload |

### Categories

| Semantic key | Discord name | File | Purpose | Source references | Need | Upload status |
| --- | --- | --- | --- | --- | --- | --- |
| `CATEGORIES.community` | `md_cat_community` | [`png/category_community.png`](png/category_community.png) | The Community category in /help and the dashboard's command list. | src/config/categories.ts (community)<br>categoryEmoji() in src/lib/info/helpPages.util.ts | Essential | Waiting for upload |
| `CATEGORIES.economy` | `md_cat_economy` | [`png/category_economy.png`](png/category_economy.png) | The Economy category. | src/config/categories.ts (economy)<br>💰 in 12 places | Essential | Waiting for upload |
| `CATEGORIES.fun` | `md_cat_fun` | [`png/category_fun.png`](png/category_fun.png) | The Fun category. | src/config/categories.ts (fun) | Essential | Waiting for upload |
| `CATEGORIES.games` | `md_cat_games` | [`png/category_games.png`](png/category_games.png) | The Games category. | src/config/categories.ts (games)<br>🎯 today | Essential | Waiting for upload |
| `CATEGORIES.info` | `md_cat_info` | [`png/category_info.png`](png/category_info.png) | The Info category, help and docs. | src/config/categories.ts (info)<br>📚 in 4 places | Essential | Waiting for upload |
| `CATEGORIES.levelling` | `md_cat_levelling` | [`png/category_levelling.png`](png/category_levelling.png) | The Levelling category, ranks and level-ups. | src/config/categories.ts (levelling)<br>📈 in 3 places | Essential | Waiting for upload |
| `theme.emoji.moderation`<br>`CATEGORIES.moderation` | `md_moderation` | [`png/moderation.png`](png/moderation.png) | Moderation: the category, case posts and every sanction's embed. One shield for both. | src/config/theme.ts (emoji.moderation)<br>src/config/categories.ts (moderation)<br>9 uses of theme.emoji.moderation<br>🛡️ in 24 places | Essential | Waiting for upload |
| `CATEGORIES.music` | `md_cat_music` | [`png/category_music.png`](png/category_music.png) | The Music category and the player. | src/config/categories.ts (music)<br>🎵 in 6 places | Essential | Waiting for upload |
| `CATEGORIES.settings` | `md_cat_settings` | [`png/category_settings.png`](png/category_settings.png) | The Settings category and every settings panel. | src/config/categories.ts (settings)<br>⚙️ in 4 places | Essential | Waiting for upload |
| `CATEGORIES.tickets` | `md_cat_tickets` | [`png/category_tickets.png`](png/category_tickets.png) | The Tickets category and ticket panels. | src/config/categories.ts (tickets)<br>🎫 in 5 places | Essential | Waiting for upload |
| `CATEGORIES.giveaway` | `md_cat_giveaway` | [`png/category_giveaway.png`](png/category_giveaway.png) | The Giveaways category and giveaway posts. | src/config/categories.ts (giveaway)<br>🎁 today | Essential | Waiting for upload |
| `CATEGORIES.developer` | `md_cat_feedback` | [`png/category_feedback.png`](png/category_feedback.png) | The Feedback category: /bug-report and /suggest. | src/config/categories.ts (developer, labelled Feedback)<br>💬 in 6 places | Essential | Waiting for upload |
| `CATEGORIES.owner` | `md_cat_owner` | [`png/category_owner.png`](png/category_owner.png) | The Owner category, seen only by the bot's owners. | src/config/categories.ts (owner)<br>👑 in 2 places | Essential | Waiting for upload |

## Emoji ID handoff

Fill in the last column after uploading. `<:md_success:123…>` is the form the bot will use, built from the name and
the ID, so only the ID is needed here. Leave a row blank for an icon you decide not to upload.

| Discord name | File | Replaces | Emoji ID |
| --- | --- | --- | --- |
| `md_success` | `png/success.png` | `theme.emoji.success` |  |
| `md_error` | `png/error.png` | `theme.emoji.error` |  |
| `md_warning` | `png/warning.png` | `theme.emoji.warning` |  |
| `md_info` | `png/info.png` | `theme.emoji.info` |  |
| `md_tick` | `png/tick.png` | `theme.emoji.tick` |  |
| `md_arrow` | `png/arrow.png` | `theme.emoji.arrow` |  |
| `md_first` | `png/first.png` | `theme.emoji.first` |  |
| `md_previous` | `png/previous.png` | `theme.emoji.previous` |  |
| `md_next` | `png/next.png` | `theme.emoji.next` |  |
| `md_last` | `png/last.png` | `theme.emoji.last` |  |
| `md_maintenance` | `png/maintenance.png` | `theme.emoji.maintenance` |  |
| `md_lock` | `png/lock.png` | `ticket lockEmoji`, `channel lock` |  |
| `md_unlock` | `png/unlock.png` | `theme.emoji.verify`, `ticket unlockEmoji` |  |
| `md_claim` | `png/claim.png` | `ticket claimEmoji` |  |
| `md_close` | `png/close.png` | `ticket closeEmoji` |  |
| `md_add` | `png/add.png` | `manageEmoji`, `add` |  |
| `md_remove` | `png/remove.png` | `delete` |  |
| `md_refresh` | `png/refresh.png` | `refresh` |  |
| `md_search` | `png/search.png` | `search` |  |
| `md_clock` | `png/clock.png` | `time` |  |
| `md_online` | `png/online.png` | `status online` |  |
| `md_idle` | `png/idle.png` | `status idle` |  |
| `md_offline` | `png/offline.png` | `status offline` |  |
| `md_mango` | `png/mango.png` | `theme.emoji.confetti` |  |
| `md_mangdroid` | `png/mangdroid.png` | `brand` |  |
| `md_celebrate` | `png/celebrate.png` | `celebrate` |  |
| `md_coin` | `png/coin.png` | `theme.emoji.coin` |  |
| `md_bank` | `png/bank.png` | `theme.emoji.bank` |  |
| `md_wallet` | `png/wallet.png` | `theme.emoji.wallet` |  |
| `md_audit_log` | `png/audit_log.png` | `theme.emoji.auditLog` |  |
| `md_counting` | `png/counting.png` | `theme.emoji.counting` |  |
| `md_verified` | `png/verified.png` | `verified` |  |
| `md_star` | `png/star.png` | `starboard` |  |
| `md_mail` | `png/mail.png` | `mod mail` |  |
| `md_bell` | `png/bell.png` | `notifications` |  |
| `md_megaphone` | `png/megaphone.png` | `announce` |  |
| `md_alert` | `png/alert.png` | `raid alert` |  |
| `md_trophy` | `png/trophy.png` | `leaderboard` |  |
| `md_cat_community` | `png/category_community.png` | `CATEGORIES.community` |  |
| `md_cat_economy` | `png/category_economy.png` | `CATEGORIES.economy` |  |
| `md_cat_fun` | `png/category_fun.png` | `CATEGORIES.fun` |  |
| `md_cat_games` | `png/category_games.png` | `CATEGORIES.games` |  |
| `md_cat_info` | `png/category_info.png` | `CATEGORIES.info` |  |
| `md_cat_levelling` | `png/category_levelling.png` | `CATEGORIES.levelling` |  |
| `md_moderation` | `png/moderation.png` | `theme.emoji.moderation`, `CATEGORIES.moderation` |  |
| `md_cat_music` | `png/category_music.png` | `CATEGORIES.music` |  |
| `md_cat_settings` | `png/category_settings.png` | `CATEGORIES.settings` |  |
| `md_cat_tickets` | `png/category_tickets.png` | `CATEGORIES.tickets` |  |
| `md_cat_giveaway` | `png/category_giveaway.png` | `CATEGORIES.giveaway` |  |
| `md_cat_feedback` | `png/category_feedback.png` | `CATEGORIES.developer` |  |
| `md_cat_owner` | `png/category_owner.png` | `CATEGORIES.owner` |  |

## Changing an icon

The icons are drawn in code, so a change is an edit and a rebuild rather than a hand edit of a PNG:

1. Change its entry in `tools/icons.mjs` (the shared rules, tones and outline live in `tools/draw.mjs`).
2. From the repository root, run `npm i --no-save @resvg/resvg-js`, then `node assets/emojis/tools/build.mjs`. The
   install changes neither `package.json` nor the lockfile.
3. That rewrites `svg/`, `png/`, `contact-sheet.png`, `manifest.json` and this README. Re-upload only the files
   that changed, and keep their IDs.

This README is generated from `tools/README.template.md`; edit that, not this file.
