# A bounty raids a bank, and every coin in it is held somewhere

`/bounty place`, `/bounty list` and `/bounty raid` pool money on a rich member and let a crew raid their bank, which
`/rob` never touches. `BOUNTIES` in `constants.ts` holds every number and `bounty.util.ts` the pure rules. Four things
about it are load-bearing:

- **Nothing joins a pot while a raid on it forms or settles.** `addToBounty` matches only an `open` record, so a bounty
  placed mid-raid meets the unique `{ guildId, targetId }` index and is handed back; the pot a raid plays for cannot
  move under it. `claimRaid` then moves the pot and its posters onto the raid before anything is paid.
- **Every stake and share is taken off its list in the update that writes down the payout** (`payRaider`, `payDefender`,
  `payRaidPoster`), like a heist's crew, so a second settler finds nobody to pay and a stop loses nobody's:
  [money-record.md](money-record.md#a-payout-is-owed-until-it-has-arrived). `sweepRaids`, and `sweepHeists` for heists, finish one still on record ten
  minutes after its start, which a database outage leaves behind. A restart calls off a forming raid without counting it as the
  target's raid for the day, and finishes a pay-out cut short. A win stores its loot and each raider's `share` on the raid
  before anybody is paid (`addLoot`), so the rest get the same share out of what is left; one cut short before that pays
  stakes only, since it may already have taken from the bank. Loot can still be lost to a stop between the bank and the
  raid: [money-record.md](money-record.md#still-open-money-on-its-way-in-can-be-lost).
- **A bounty is handed back while its raid may be settling**, when its target deletes their data or the bot leaves. It ends
  only once nobody is left in the crew or in **either** list of posters, asked of the record itself, unless the pot was
  already shared out and is the crew's. The first raider refunded calls the raid off in the same update (`REFUNDED`), and
  `addLoot` shares out only a raid that is still won, however many raiders are left; once it has (`raid.share`), nobody is
  refunded. So whichever comes first has the whole pot. A raid claimed after its refund began stays called off.
- **A bounty that ended while somebody on it cannot be paid yet stays as `closing`, without its target's id**, so neither
  Delete my data nor the next bounty on them waits for it.
- **Posters and the target never ride in the crew**, checked in the update that adds a raider, and a Vault Lock is
  spent before the raid is claimed and given back if the raid had already ended. A shop item with `maxHeld` is capped
  in the update that stacks it.
- **It follows robbing, and has a switch of its own** (`bounties` on `servertuning`). Leaving a server and Delete my
  data hand every pot and stake back before the records go.
