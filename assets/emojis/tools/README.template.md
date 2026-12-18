# mangdroid emoji pack

{{count}} custom emoji, drawn for mangdroid as one family: {{essential}} essential, {{optional}} optional. Each is a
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

{{manifest}}

## Emoji ID handoff

Fill in the last column after uploading. `<:md_success:123…>` is the form the bot will use, built from the name and
the ID, so only the ID is needed here. Leave a row blank for an icon you decide not to upload.

{{handoff}}

## Changing an icon

The icons are drawn in code, so a change is an edit and a rebuild rather than a hand edit of a PNG:

1. Change its entry in `tools/icons.mjs` (the shared rules, tones and outline live in `tools/draw.mjs`).
2. From the repository root, run `npm i --no-save @resvg/resvg-js`, then `node assets/emojis/tools/build.mjs`. The
   install changes neither `package.json` nor the lockfile.
3. That rewrites `svg/`, `png/`, `contact-sheet.png`, `manifest.json` and this README. Re-upload only the files
   that changed, and keep their IDs.

This README is generated from `tools/README.template.md`; edit that, not this file.
