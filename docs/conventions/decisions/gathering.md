# Luck changes a catch and nothing else, and Mango only hands out what he took

Fishing, hunting and scouting live in `gathering.util.ts` (tables and odds), `gatherActions.util.ts` (the writes),
`luck.util.ts`, `collection.util.ts` and `plantation.util.ts`. `LUCK` and `PLANTATION` in `constants.ts` hold every number,
and `simulation.test.ts` plays them. These things about it are load-bearing:

- **Luck is one score from one pure function**, `luckOf`, capped at `LUCK.cap`. It multiplies the weight of uncommon and
  better catches in `rowsOf`. Work, the daily, robbing, bounties, the lottery and the chance of the plantation never read it.
  The legendary pet's bigger daily is called Generous for that reason: "luck" means one thing.
- **No spot pays more than another.** `SPOTS` in `fishingSpots.util.ts` holds each one's odds, and `fishingSpots.test.ts` holds
  their averages to the pier's within 1%, with either rod and at any hour. A fish that comes at one time of day takes the turn of
  another of the same price, never a turn of its own. The pier is what everybody had before, and where they stay until they pick.
- **The other spots' fish are a set of their own, worth a title and no luck.** In the Fishing collection they would have undone
  one that somebody had finished, and luck would have paid for it.
- **A boat ticket runs out on the clock, not by a job**: `spotOf` reads it, and answers the pier once it is over.
- **One drink works at a time.** More of the same adds casts, and a different one is refused while any are left, so nobody
  pours away a Golden Mango. The item goes and the luck starts in one update (`drinkLuck`).
- **A finished set's luck is worked out from the catch log, never stored or paid**, so there is nothing to pay twice.
- **A scouting trip records the places it offered** (`scoutPlaces`), and `claimScout` matches one of them. The place in the
  button's custom ID is only what somebody asks for: before this, any known place was accepted.
- **The stash holds only what Mango took** (`mangostashes`, one number for each server, naming nobody). Finding it moves
  money and makes none. A share is worked out in the update that takes it, so two finders at once split what is there. An
  almost empty stash pays an ordinary haul, which is new money and is in the simulation.
- **Stash Finder is not left to luck alone.** One trip in 1,250 digs up the stash, and nobody ever had. So trip number
  `PLANTATION.titleTrips` gives the title too, with no mesos and no change to any odds.
- **Reaching the plantation gives a secret title, Uninvited Guest, however the visit ends.** It is `hidden`, so the shop, the guide and the
  help desk never mention it to somebody without it. The title is the only record of who has been there.
- **Mango never touches the bank.** With next to nothing in the wallet he takes catches up to the same worth, so banking
  everything first is no way round him.
- **A haul gets the server's gather rate and no pet or prestige boost.** It is the plantation's own number.
- **The public line never says what somebody lost**, and pings nobody. The full odds are left out of the guide and the help
  desk on purpose: it is meant to be found.
