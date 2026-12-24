# Icons, never a typed emoji

Every symbol the bot shows is one of its own icons, uploaded to the application as `md_<icon>` by `npm run emoji:sync`
(see [`assets/emoji/README.md`](../../assets/emoji/README.md)) and found by name when the bot starts, so no emoji ID is
written anywhere. Each icon comes in up to three versions, declared in `src/config/icons.ts`: the tile, a coloured
glyph (`_g`) and a white glyph (`_w`). `src/core/emoji.ts` is the only way to one, and five rules say which:

- **One tile per line.** `icon(name)` leads a heading or a status line; anything else on that line is
  `inlineIcon(name)`, the coloured glyph. `animatedIcon` is a reward moment's leading icon.
- **A button or a select option passes `icon: name`**, never an emoji: `button()` picks the white glyph for Primary,
  Success and Danger and the coloured one for Secondary (`buttonIcon`), and `option()` the coloured one. `emoji:` is
  only for an item's own Unicode emoji. Close, Delete, Sell and Remove are Danger; Confirm, Claim, Buy and Daily
  Success; a panel's main neutral action Primary; the rest Secondary.
- **Discord draws no custom emoji in an embed title**, so `embed({ icon, title })` moves both into a `###` heading at
  the top of the description. Field names, labels, placeholders, form titles, autocomplete choices and command
  descriptions get no icon. `plainIcon`, the Unicode stand-in, is for the rare place that needs one there and is
  approved in `tests/config/iconUse.test.ts`; nothing calls it today.
- **Mesos are words.** `formatMesos(n)` is "200,000 mesos"; `{ icon: true }` adds the glyph to a headline figure and
  `{ icon: "animated" }` the animated glyph to a reward. Never "coins"; stored fields keep their old names.
- **Items keep their own emoji** — pets, catches, tools, places, shop items, houses, businesses, jobs — and nothing
  else in `src/` holds a standard emoji. `tests/config/iconUse.test.ts` fails on one outside its approved list, and on
  a version the code asks for that `icons.ts` does not build.

**Never call one at module load**: a table of icons holds the `IconName` and calls `icon()` where it is drawn, because
the bot learns its emojis after every module has loaded. `theme.emoji` is the same lookup by the older names.
