# Ideas for the economy, to pick from

Status: **proposed on 24 December 2026, nothing here is built.** Alber picks. Every number is a first guess to be put through
`simulation.test.ts` before it is real. For scale, somebody who plays casually earns about 3,000 mesos a day from work and
gathering, and in the simulation the money still grows about 6% a day after a month. So an idea that takes mesos
out is worth more to us right now than one that pays.

Sizes: **small** is one pull request, **medium** is two, **large** is a phase of its own.

## My order

1. **Fishing spots**, because they make something people already do more interesting without paying more.
2. **The mango orchard**, once the fishing spots are settled.
3. **Seasonal events**, when there is a date worth building one for.
4. **Crafting last, or never.** It adds the most screens and the least fun.

The server project was first here until 29 December 2026, when it was [shelved](#the-server-project-shelved).

## The four from the brief

### A mango orchard

**The loop.** Plant saplings, come back the next day, pick the mangoes. Water them once for a slightly better harvest. Miss a
day and they wait; nothing dies, since this is a server for younger people too. A golden tree turns up now and then.

**Mesos in and out.** A sapling costs about 400 and a harvest sells for about 600, so three plots add 600 a day, a fifth of a
casual day. More plots cost 10,000, 25,000 and 60,000, which takes months to earn back. Overall it adds a little.

**Effort: medium.** A list of plots on the account, one card with buttons, two quests, a reminder on `/economy cooldowns`. It
must not feel like the plantation, which stays rare and Mango's own.

### Fishing spots (built)

**The loop.** Choose where to cast: the pond, the river, the pier, the deep sea. Each has fish of its own, and a few bite only
in the morning, the evening or at night. The collection grows with them, so there is a reason to come back at an odd hour.

**Mesos in and out.** None in, if each spot's average is held to what the rod earns today. A boat ticket to the deep sea, about
1,500 for a day, takes some out. A test pins every spot's average, as it does for the rods now.

**Effort: medium.** Tables and a place picker like scouting's. Two things to settle first: the hours have to follow one clock,
UTC as for the quests, and new fish must not undo a Fish set somebody has already finished, so they go in a set of their own.

### Simple crafting

**The loop.** Turn catches you would have sold into something useful: three salmon and some bait become a snack for your pet,
antlers become a sturdier rod.

**Mesos in and out.** It takes out a little, since what is used up is not sold. If a recipe is worth more than what goes
in, everybody makes only that one. If it is worth less, nobody makes any.

**Effort: large** for what it gives: recipes, a screen to browse them, more kinds of item in a bag and an inventory that are
simple today. I would not build it unless members ask.

### Seasonal events

**The loop.** For two weeks, trips also turn up something of the season. Collect enough and swap them for a title and a style that
are only around that year. The weekly goal can wear the same theme.

**Mesos in and out.** None. The finds cannot be sold and what they buy is only for show.

**Effort: medium the first time, small after that.** The engine is a start date, an end date, a find and two looks. Somebody has
to draw and write each one, so I would promise two a year and not more.

## My own additions

### The server project (shelved)

**Shelved by Alber on 29 December 2026, and not on the roadmap.** Its pictures are most of what it is, and he wants them drawn by
an artist he commissions, not generated or stood in for by placeholders. That takes time and coordination he does not want
to spend now. The idea is kept below in case he picks it up again; nothing else may wait for it or build on it.

**The loop.** The server builds something together that takes a month: a treehouse, a lighthouse, a statue of Mango. Anybody can
put in mesos, and a card shows it growing in five stages. Everybody who helped is named on it for good and gets a title.
Then the next one starts.

**Mesos in and out.** It only takes out. If the regulars give a tenth of what they earn, that is 300 a day each, and somebody
with a million has something to spend it on at last. The first stage has to be small, or a quiet server never sees one finished.

**Effort: medium.** It can copy how the weekly goal counts and how a bounty takes money. The pictures are most of the work.

### Send your pet on a trip

**Built 30 December 2026**, then changed the same day: no postcards. The owner sends it for padlocks, mesos, bait, catches or
smoothies, from places that change every day. See [pet-trips.md](../conventions/decisions/pet-trips.md). What follows is the first idea.

**The loop.** Your pet goes off for a few hours and comes back with a postcard, sometimes with bait or a small gift. It cannot be
hurt or lost, and a well-kept pet comes back happier.

**Mesos in and out.** Almost none: about 100 mesos' worth a trip, three a day at most.

**Effort: small.** One button on `/pet view`, one time on the pet. It gives a pet something to do besides being fed.

### Postcards between members

**The loop.** Pick a card, pick one of the ready-written lines, and send it to a friend for a small price. Ready-written, so it
cannot be used to bother somebody, and each member can switch them off.

**Mesos in and out.** It takes out 50 to 500 each.

**Effort: small.** Nothing of value changes hands, so it opens no door for second accounts.

## What I would not add

- **A streak that punishes.** Losing a long streak is why people stop altogether. Ours has a day's grace, and that is enough.
- **Anything that pays for inviting or voting.** It brings second accounts.
- **More things on a short timer.** There are already eight waits. Another one is homework.
- What the brief already ruled out: betting, a crime command, loans, and trading between members for now.

These come from what I know of how economy bots are usually built. I looked for published figures on what keeps people playing
and found nothing solid, so treat the order as judgement, not proof.
