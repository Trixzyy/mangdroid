# The shop has one menu, and nothing is bought from a list

`shopScreen.util.ts` draws every screen, `shopEntries.util.ts` says what each list holds, and `buttons/shop.ts` answers.
Alber approved this layout from drawings, because eight section buttons under every list looked disorganised.

- **One menu moves between the six parts, on every screen**, and it is the only thing that does. A button stays inside its
  part: View, Manage, Wear, Houses or Businesses, Titles or Colours.
- **A list opens a page, and only that page buys.** The page shows the price, what it does and what the wallet is left with.
  Titles and colours already owned are the exception: Wear and Take off cost nothing, so they are in the list.
- **An item's page also sells 5 or 10 at once** (`SHOP_BULK`), as buttons with the whole price on them and nothing to type.
  They go through in one update, all or none. An item with `maxHeld` offers only what still fits, and one with
  `oneIsEnough` offers none.
- **Each fact on that page is its own text part** (`factPart`): a heading with the icon, a short line, then small print. As
  lines of one text the icons touched and wrapped lines ran under them, which Alber sent back.
- **Green means it can be bought now.** A grey View still opens the page, which says what is missing.
- **`SHOP_SECTIONS` are the names inside buttons on messages already posted**, so none is renamed or removed. The parts are
  `SHOP_PARTS`, and `sectionFor` reads both. The typed command takes the old names through `alsoTyped`.
- **What property pays is shown at the server's own rate**, which `shopBalances` reads with the roles.
- **Each profile colour has its own swatch icon.** Its tile in `palette.json` is the same colour as in `cosmetics.util.ts`,
  and a test compares the two.
- **Leaving a job asks first**, since a retired job cannot be taken again.
- **A retired job stays in `JOBS`** with `retired`, since `/work` looks up the pay of whoever still has it there. The shop
  and the guide leave it out.
