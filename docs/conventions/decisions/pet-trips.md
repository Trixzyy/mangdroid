# A pet's trip costs nothing, and neither does forgetting it

`petTrips.util.ts` has the places, the postcards and the roll, and `PET_TRIPS` in `constants.ts` every number.

- **Nothing is ever lost.** The postcard waits for as long as it takes, the pet keeps its whole effect while it is out, and it
  can be fed meanwhile. Only a walk waits. Never add a trip that goes wrong or runs out.
- **`pet.trip` is when it last left and whether it was seen home.** What it brings is rolled when the owner looks, and
  `welcomePetHome` matches that trip, so two presses pay once.
- **It gives no mesos**, only bait or one catch from the place it went, through the same `bagCatches` as every other catch, so
  there is no money source of its own. Together that is worth well under 100 mesos a trip.
- **A pet that left well kept comes back as if walked, but only once it is bored enough for the walk quest to count**, and the
  quest is counted too. Otherwise a trip could spoil the day's quest.
- **`postcards` is on the account**, so they stay when the pet is rehomed and through a prestige. They are not wealth.
