# mangdroid icons

Every symbol the bot shows is one of these icons, uploaded to the bot's own application as an emoji named `md_<icon>`.
The code asks for an icon by name (`icon("check")`), never by an emoji ID, so the same code runs on the production
bot, the development bot and anybody's fork; each finds its own uploads by name when it starts.

| Path                 | What it is                                                                    |
| -------------------- | ----------------------------------------------------------------------------- |
| `src/md_<icon>.svg`  | The white symbol only, drawn in a 128 × 128 box. The tile is added by the build |
| `src/animations.ts`  | The six animations: how each symbol moves, frame by frame                     |
| `palette.json`       | The nine tile colours, and the darker or lighter shade a glyph uses where a tile colour would not read |
| `dist/`              | What the build writes and the sync uploads: 128 px PNGs, `_g`/`_w` glyphs and `_anim` GIFs |
| `manifest.json`      | One entry per file: name, file, animated, version, meaning, colour, and the code using it |
| `preview.html`       | The icons in context (buttons of every style, a heading, an amount, the balance, shop and ticket panels drawn by the bot's own code), then every file at 22, 48 and 128 px, in both themes |
| `INVENTORY.md`       | Every place the code draws an icon: file and line, icon, version and context. Generated |
| `.sync/<appId>.json` | What the sync last uploaded to each application. Gitignored                   |

Which icons exist, what each means, its colour and which versions of it are built are declared once, in
`src/config/icons.ts`. `expectedEmojiNames`, the build and the sync all read that list.

## Three versions

| Version        | Name           | What it is                                             | Where it goes                                     | Helper                         |
| -------------- | -------------- | ------------------------------------------------------ | ------------------------------------------------- | ------------------------------ |
| Tile           | `md_<icon>`    | White symbol on its coloured square                    | The one icon leading a heading or a status line    | `icon`, `animatedIcon`         |
| Coloured glyph | `md_<icon>_g`  | The symbol alone, in its colour, on transparent        | Inside a line of text, grey buttons, select options | `inlineIcon`, `iconData`       |
| White glyph    | `md_<icon>_w`  | The symbol alone, in white                             | Primary, Success and Danger buttons                | `buttonIcon` (through `button`) |

Only the versions the code uses are built: an icon says `glyph: true` or `white: true` in `icons.ts`, and
`tests/config/iconUse.test.ts` reads the source and fails on a version the code asks for that is not declared. The
mesos glyph also has `md_mesos_g_anim` for reward amounts (`animatedGlyph`). A glyph is the symbol scaled to fill
88% of the canvas. Each lookup falls back to the next version that was uploaded (white → coloured glyph → tile) and
then to the Unicode emoji.

**A coloured glyph reads on both of Discord's backgrounds.** It needs 3:1 against `#313338` and `#FFFFFF`. Green,
red, blue and pink pass as they are; amber, mango, grey, purple and cyan do not, so `palette.json` holds a shade for
each under `glyph`, the same hue moved only as far as it takes. The tile colours never change. The build refuses a
glyph shade that does not read on both.

### Where each goes

- **One tile per line.** A heading or a status line may start with a tile; anything else on that line is a glyph.
- **Embed titles show no custom emoji**, so `embed({ icon, title })` writes the title as a `###` heading with the tile
  at the top of the description instead. A container does the same with `## ${icon(…)} Title`.
- **Mesos are words by default.** `formatMesos(n)` is `200,000 mesos`; `{ icon: true }` adds the coloured glyph for a
  headline figure (a wallet in a header, a payout, a balance total) and `{ icon: "animated" }` the animated one for a
  reward moment (daily, work, beg, quests, lottery, treasure, a heist or bounty win). Prices in lists are plain.
- **Buttons pass `icon`, never an emoji**, and `button()` picks the version for the button's own style.
- **Items keep their own emoji.** Pets, catches, tools, places, shop items, houses, businesses and jobs are drawn
  with their standard emoji; the interface around them uses only `md_` icons. `tests/config/iconUse.test.ts` fails on
  a standard emoji anywhere else in `src/`, outside an approved list with a reason for each.
- **`plainIcon` is a last resort**, for a place Discord draws no custom emoji and the icon cannot move: a modal title,
  say. Nothing calls it today, and the same test fails on a new caller that is not approved.

## Building

```bash
npm run emoji:build
```

Draws every tile and glyph from `src/`, writes `dist/`, `manifest.json`, `preview.html` and `INVENTORY.md`, and stops with a list of every
problem instead: an icon in `icons.ts` with no SVG, an SVG nobody declared, a colour not in the palette, a file over
Discord's 256 KiB or not 128 × 128. Running it twice writes the same bytes, so a rebuild with nothing changed shows
no diff. Open `preview.html` afterwards to look the set over.

## Uploading to a bot

The sync reads `DISCORD_TOKEN` and `DISCORD_CLIENT_ID` from `.env`, or from `.env.development` with `--dev`, like the
bot itself. Always look at a dry run first:

```bash
npm run emoji:sync -- --dry-run         # production application: what would change
npm run emoji:sync                      # production application: do it
npm run emoji:sync:dev -- --dry-run     # development application: what would change
npm run emoji:sync:dev                  # development application: do it
npm run emoji:all                       # build, then sync to production
```

| Flag          | What it does                                                                     |
| ------------- | -------------------------------------------------------------------------------- |
| `--dry-run`   | Prints the plan and changes nothing                                              |
| `--force`     | Re-uploads every icon, ignoring what the state file remembers                    |
| `--prune`     | Deletes `md_` emojis the set no longer has. Without it they are only listed       |
| `--only a,b`  | Syncs only these, by their `md_` names                                           |
| `--dev`       | Uses `.env.development`, so the development application                          |

What it will and will not do:

- **It only ever touches emojis whose name starts `md_`.** Anything else on the application is counted towards
  Discord's limit and otherwise left alone, with or without `--prune`.
- **Everything is checked before anything changes**: every file, every name, `--only`, and that the application stays
  within Discord's 2,000 emojis. One problem and nothing is uploaded or deleted.
- An icon missing from the application is uploaded. One whose file changed since the last sync is deleted and
  uploaded again, which gives it a new ID. One that is unchanged is skipped.
- **With no state file**, which is the first sync from a new machine, an `md_` emoji already there is taken as
  unchanged. Pass `--force` to replace them all.
- It works one emoji at a time, waits and retries when Discord answers 429 or 5xx, carries on past one failure,
  prints a table of what happened and exits non-zero if anything failed.

**Restart the bot after a sync.** It reads its emojis once, when it starts; there is no command to reload them.
Until then an icon uploaded since shows as its Unicode stand-in, and the start-up log names every icon the bot could
not find (`[ICONS]`).

## Drawing a new icon

1. Add it to `ICONS` in `src/config/icons.ts`: a meaning, a colour from the palette, and the Unicode emoji to show
   until it is uploaded.
2. Draw `src/md_<icon>.svg` to the rules below, then `npm run emoji:build` and check `preview.html`.
3. Use it as above: `icon` to lead a heading or a line, `inlineIcon` inside text, `icon: "<icon>"` on a button or a
   select option, and `embed({ icon, title })` for an embed. Then `npm run emoji:build`: the guard test names any
   glyph or white glyph the new use needs that `icons.ts` does not yet declare.

### The style

- A 128 × 128 tile with 28 px corners in one flat colour; the symbol is pure white `#FFFFFF`. The glyphs are made
  from the same SVG, so there is nothing else to draw.
- Lines are 10 px strokes with round caps and joins. Nothing outlined, no gradients, no shadows.
- The symbol stays inside the central 72 × 72 (28 px in from every edge), and still reads at 22 px.
- A detail on a filled shape is cut out of it with a mask, so the tile shows through: the check on the success
  disc, the slot in the coin. Every circle icon uses the same 72 px disc.
- An animation starts on a frame identical to the static icon and holds it for one second, so the first frame a
  client shows matches the icon everywhere else. GIFs only for rewards: mesos, levelup, trophy, gift, mango and star.
