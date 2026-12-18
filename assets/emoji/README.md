# mangdroid icons

Every symbol the bot shows is one of these icons, uploaded to the bot's own application as an emoji named `md_<icon>`.
The code asks for an icon by name (`icon("check")`), never by an emoji ID, so the same code runs on the production
bot, the development bot and anybody's fork; each finds its own uploads by name when it starts.

| Path                 | What it is                                                                    |
| -------------------- | ----------------------------------------------------------------------------- |
| `src/md_<icon>.svg`  | The white symbol only, drawn in a 128 × 128 box. The tile is added by the build |
| `src/animations.ts`  | The six animations: how each symbol moves, frame by frame                     |
| `palette.json`       | The nine tile colours                                                         |
| `dist/`              | What the build writes and the sync uploads: 128 px PNGs, and `_anim` GIFs      |
| `manifest.json`      | One entry per file: name, file, animated, meaning, colour, and the code using it |
| `preview.html`       | Every icon at 22, 48 and 128 px on Discord's dark and light backgrounds        |
| `INVENTORY.md`       | Every emoji the bot used before the set, and the icon that replaced it        |
| `.sync/<appId>.json` | What the sync last uploaded to each application. Gitignored                   |

Which icons exist, what each means and its colour are declared once, in `src/config/icons.ts`.

## Building

```bash
npm run emoji:build
```

Draws every tile from `src/`, writes `dist/`, `manifest.json` and `preview.html`, and stops with a list of every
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
3. Use it with `icon("<icon>")` in text, `iconData("<icon>")` on a button or select option, and `plainIcon("<icon>")`
   where Discord cannot show a custom emoji: embed titles, author names and footers, field names, button and select
   labels, placeholders, form titles, autocomplete choices and command descriptions.

### The style

- A 128 × 128 tile with 28 px corners in one flat colour; the symbol is pure white `#FFFFFF`.
- Lines are 10 px strokes with round caps and joins. Nothing outlined, no gradients, no shadows.
- The symbol stays inside the central 72 × 72 (28 px in from every edge), and still reads at 22 px.
- A detail on a filled shape is cut out of it with a mask, so the tile shows through: the check on the success
  disc, the slot in the coin. Every circle icon uses the same 72 px disc.
- An animation starts on a frame identical to the static icon and holds it for one second, so the first frame a
  client shows matches the icon everywhere else. GIFs only for rewards: mesos, levelup, trophy, gift, mango and star.
