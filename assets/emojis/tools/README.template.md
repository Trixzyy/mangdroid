# mangdroid emoji pack

{{count}} custom emoji for the bot, drawn as one flat icon family. Each is a 128 × 128 PNG with a transparent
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

**A badge and a glyph.** Every icon is the same squircle badge, a superellipse (exponent 4.2) 122 px across, with transparent
corners outside it. On the badge sits one white glyph. Details such as a tick, eyes, a keyhole or a leaf are cut
out of the glyph, so the badge colour shows through. Each icon is exactly two colours.

**No outlines and no effects.** There are no strokes round the badge or the glyph, and no gradients, shadows,
bevels, gloss or text.

**Spacing.** Glyphs are drawn on the 128 px grid and scaled to 70%, which leaves about 22% padding inside the
badge. Lines and cuts keep round caps and joins.

**Colour-coded badges.** The badge colour carries the meaning; the glyph is always white `#FFFFFF`.

| Badge | Hex | Used for |
| --- | --- | --- |
| Slate | `#4A4C57` | Navigation and UI: pages, lock, maintenance, audit log, clock, Settings |
| Green | `#24A85C` | Success, add, Community |
| Red | `#E73A3C` | Error, remove |
| Gold | `#ECAC08` | Warning, star, trophy, Owner |
| Orange | `#EB880B` | Mangdroid, Mesos, wallet, Economy |
| Blue | `#3880E0` | Info, bank, mail, the Info category |
| Indigo | `#535CD3` | Moderation |
| Purple | `#8253DB` | Level up, Fun, Games |
| Pink | `#E83F8C` | Music, Giveaways |
| Teal | `#17A79B` | Verification, Tickets, Feedback |

The shapes and colours follow the reference sheet Alber supplied (6 × 6, on 18 December 2026).

Categories that share a colour have clearly different glyphs, so no icon relies on colour alone.

**Export.** 128 × 128 RGBA PNG, rendered from the SVG by resvg. The cut-outs are SVG masks, so the sources stay
editable. Every file is under 5 KB, far below Discord's 256 KB emoji limit.

## Mesos

The currency is a **Meso** (plural **Mesos**). `meso.png` is a coin with a ring and a mango leaf cut out of it, on the orange badge: no letter, no number. The
same leaf is cut into the Economy category's bag, and the wallet and Economy share the orange badge. The bank stays
its own colour and shape, so the coin is not repeated everywhere.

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
- **Error and remove:** kept apart. Error is a refusal (an X cut from a circle); remove is an action somebody chose
  (a white minus on red).
- **Add and plus:** one icon, `add`.
- **Pagination:** previous and next are chevrons; first and last add a bar. `theme.emoji.arrow` is unused and
  maps to `next`.
- **Lock and unlock:** one padlock, with the shackle shut or swung up.
- **Maintenance and settings:** kept apart. Maintenance is a traffic cone, "switched off for work"; settings is a
  gear.
- **Bank, wallet and currency:** three distinct shapes sharing the Meso gold.
- **Brand and mango:** one icon, `mangdroid`: a mango with a leaf and two robot eyes cut out. It also replaces the
  `confetti` key's `<:mango:…>`, which becomes `level_up` for level-ups.
- **Moderation and verification:** an indigo shield for moderation and the Moderation category, a teal rosette
  with a tick for verification.
- **Levelling:** one up arrow serves the level-up message and the category.
- **Dropped:** claim, close, refresh, search, the three status dots, bell, megaphone, alert and the separate
  counting and celebrate icons. Each had one or two uses, or Unicode already says it as well at emoji size.

{{inventory}}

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
{{table}}

## Rebuilding

```bash
npm i --no-save @resvg/resvg-js
node assets/emojis/tools/build.mjs
```

`tools/kit.mjs` holds the rules: outline, palette and shape helpers. `tools/icons.mjs` holds each icon. The build
rewrites `svg/`, `png/`, the three sheets, the manifest and this README. It uses DejaVu Sans for the labels on the
contact sheet only.
