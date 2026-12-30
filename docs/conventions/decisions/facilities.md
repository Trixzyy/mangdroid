# An improvement belongs to the business, and goes with it

`facilities.util.ts` says what each level does and `FACILITIES` in `constants.ts` holds every number.

- **The level is `facility` on the business (0 to 2, missing is 0), never the old `level`**, which every business has had at 1
  since long before and which means nothing.
- **It is money spent, not property.** Nothing of it is in a business's `value`, its sale price, somebody's worth or a prestige's
  cost, and no prestige bonus touches it. Selling and prestige say how much goes before they ask.
- **None of them pays by the hour.** The Restaurant and the Tech Company save less than they cost, and the shop says so. Do not
  call them an investment.
- **A Coffee break is one early shift in any 24 hours, kept in `earlyShift` on the account**, so selling, buying again and a
  prestige do not bring it back. The next wait runs from the shift really worked. `claimEarlyShift` matches the last shift, the
  last break and the level in one update.
- **A swap is only for a quest with no progress, and only for one of a kind not begun today.** Progress is counted by kind, so a
  kind already begun could arrive half done. Quests swapped away stay in `quests.swapped` for the day and are never offered
  again; there are always three.
- **The Supermarket's discount is on Items only**, worked out by `itemPrice` for the page and again when it is bought.
