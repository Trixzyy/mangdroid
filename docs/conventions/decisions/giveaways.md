# Giveaways are entered with a button and drawn fairly

A giveaway is one record in `giveaways` and one record in `giveawayentries` for each person in it. The code is in
`src/lib/giveaways/`. It replaced `discord-giveaways` after a real giveaway where 100 people entered in about five
seconds. Load-bearing:

**Entering**

- **An entry is stored, then the giveaway is read again, and only then is somebody told they are in** (`enterGiveaway`).
  The draw closes the giveaway before it reads the entries, so nobody told "You are in" can be missing from the draw.
  A test ends a giveaway in the middle of a rush, and fails without the second read.
- **One record a person, under a unique index**, so 200 people pressing at once never wait on one another and pressing
  twice enters once. Never move the entrants into an array on the giveaway.
- **A press never edits the post.** The first one starts a five-second wait (`refreshSoon`), and everything that lands in
  it is one edit, drawn from what is stored at that moment. Edits to one post go one at a time (`redrawOnce`), so an old
  count cannot land on top of the result. Do not count in memory: a restart would lose it.

**Drawing**

- **`crypto.randomInt`, one draw at a time, out of everybody not yet drawn** (`drawWinners`). `Math.random` and sorting by
  a random number are both biased. A test works out every outcome's odds exactly rather than sampling.
- **Somebody who has left is passed over, and only when Discord says so.** Any other failure throws, and the whole draw is
  tried again when its claim runs out. The old library announced "nobody entered" when Discord did not answer.
- **Winners are stored before anybody is told.** Posting, drawing and announcing each take a claim (`claimDueGiveaway`), and
  `announcePending` has a restart in between announce the same winners. The nonce keeps a retry from posting twice.
- **Drawing again never picks somebody already drawn** (`drawnIds`), and can replace one winner and leave the rest.
- **Who entered is kept for 30 days after the draw**, by a TTL on `expiresAt`, because drawing again needs it. The privacy
  notice says so (`legal.storedL5`, `legal.retentionL30`), so change them together.

**Changing one**

- **`/giveaway edit` and the dashboard call the same `changeGiveaway`**, which saves each field by itself, so two people
  changing different things keep both. A change is refused once the giveaway is due.
- **A scheduled giveaway runs for its whole length from when it is posted**, so one that starts late is not cut short. One
  that cannot be posted turns `failed` and its host is told; a new start time schedules it again.
- **`/giveaway` asks for Manage Server and so does every press of its panel**, which outlives the permission.

**A prize the bot hands over** has its own rules: [gifts.md](gifts.md).

**Giveaways from before**

- `giveaways_x` is what `discord-giveaways` stored. `carryOverLegacyGiveaways` copies each one once, at start-up, and never
  deletes it. A copied giveaway has `countsReactions`: the 🎉 reactions on its post are entries too, read again before each
  draw, so nobody who entered the old way loses their place. Its embed becomes the button post in one edit with
  `content: null` and `embeds: []`; Discord refuses `embeds: null` (tried live, error 50035). The code can go once no such giveaway is running, and
  drawing one of them again no longer matters.
