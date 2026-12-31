# A pet fetches what its owner chose, and never comes back with nothing

`petTrips.util.ts` has the places, which are open on a day and the roll, and `PET_TRIPS` in `constants.ts` every number.

- **The owner chooses, and the choice rotates.** Three places a day, the same for everybody, changing at midnight UTC with the
  quests. The lock shop is open one day in three and the town square, which pays mesos, on the other two, so a padlock cannot be had
  every day and mesos are never far away. `openPlaces` is a pure function of the day, so nothing about it is stored.
- **The screen says exactly what a trip brings before it is chosen**: a sure amount and the chance of one more. Never add a trip that
  goes wrong, comes back empty or runs out.
- **One trip a day.** `sendPetOut` checks the day in the update that sends it. Three a day would be three padlocks.
- **Rarity sets the haul and care scales it.** The strength is stored on the trip when it leaves, so nothing done afterwards
  changes it. It includes the server's pet strength. At no strength the pet cannot go.
- **`welcomePetHome` matches that trip**, so two presses pay once; mesos (`pet-trip` in the money record) and bait arrive in the same
  update, items and catches right after it.
- **The mesos are new money, and kept small**: 300 a day from a common pet, a tenth of what a casual player earns, up to 1,300 from a
  legendary, about a quarter of its allowance. The other places are worth about as much, the lock shop more, which is why it is the rare one.
- **It keeps its whole effect while it is out** and can be fed; only a walk waits. A pet that left well kept comes back as if walked,
  but only once it is bored enough for the walk quest to count, and the quest is counted too. Otherwise a trip could spoil it.
- **No postcards and nothing in the pet's voice.** The first version had both, and Alber turned them down on 30 December 2026.
