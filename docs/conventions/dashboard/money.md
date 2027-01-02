# The daily books

The folded part at the bottom of the [Live economy screen](live-economy.md) shows what the daily record already holds: the
counts, the sources and whether they agree. What those figures mean is in [money-record.md](../decisions/money-record.md);
this file is about showing them. It was the Money screen, and `/guilds/:id/money` still leads here.

- **It only reads.** `GET /api/guilds/:guildId/money?days=7|30|90` is the whole API, opened by the `live-economy` area, and
  `readMoneyReport` asks one server's `MoneyDay` records and nothing else. A control that changes a balance belongs on
  another screen.
- **Only finished UTC days are sent.** Totals of a day still going move within seconds of a payment, so somebody
  refreshing the page could tell when a member was paid, and how much.
- **A reset starts the books again.** `readMoneyReport` shows nothing from before the day in `economyopenings`. That day also
  holds the closing of the old economy, millions that were never part of the new one, so its closing line is put back to
  what was made earlier the same day. The records themselves are never changed.
- **How many times a source paid is never sent**, because a total next to "1 payment" is one member's payment.
- **Nothing missing is shown as zero.** A day without a count has `count: null`, the first count has `comparison: null`,
  and each has its own words on the page. The whole
  period's total says how many days it is missing.
- **A new money source needs a name here**: a key under `money.sources` in all eight languages and a row in
  `money.labels.ts`. `tests/config/moneyLabels.test.ts` fails without it.
