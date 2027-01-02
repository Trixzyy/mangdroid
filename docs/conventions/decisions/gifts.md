# Staff hand out what the shop sells, and a won prize arrives once

`/give prize`, a member's page on the dashboard and a giveaway hand out titles, colours, pets, items and, for a giveaway,
mesos. `gifts.util.ts` holds the list, `giftActions.util.ts` hands over, and `giveawayPrizes.util.ts` does it for winners.

**What and who**

- **A title that says somebody did something cannot be given**, or it would stop meaning that. Nor can a house, a business or
  a job, which go on paying. The list is what the shop sells, and the Golden Mango.
- **Administrator, on every surface, as `/give` asks.** `/giveaway` itself asks Manage Server, so starting one with such a prize,
  changing how many win and drawing again all take `mayGive`. It has no default, so a new caller cannot forget it.
- **Every one is recorded** under Changes, from Discord too.
- **A given pet has `gift` set and rehoming it pays nothing** (`petRefund`), or a free Phoenix would be half a million mesos.
- **Somebody who has a pet is offered the new one by `/give prize`**, which posts a **Collect** button for them alone. The button
  carries a receipt, which the account keeps as it does a giveaway's id, so one offer is one pet. The dashboard has no
  message to put a button on, so it refuses.
- **A prize typed in full as a pet, a title, a colour or an amount of mesos is that thing** (`giftNamed`). On 2 January 2027 a
  giveaway for `bob` was only a word, and no winner got the pet. An item is not taken so, because a laptop can be a
  real one. The answer to `/giveaway start` always says who hands the prize over.
- **Nothing is put on for them.** What somebody wears is their choice, so they get a button.

**A prize that is won**

- **The winners and what they are owed (`prizeDueIds`) are stored in one update**, and the account takes the prize and the giveaway's id
  (`received`) in another. So a stop between the two hands it over once, with no limit on how much later. The ids stay on
  the account: forgetting one would let a worker that slept pay it again.
- **Winners are named whatever happens to a prize.** One that cannot arrive, because the economy is shut, is tried again every five
  minutes by the same job, and the message says it is on its way.
- **Somebody who owns the title or colour is not entered.** Whoever bought it after entering is paid its price, which is what they
  just spent. The gift never changes once a giveaway is made, or that would not hold.
- **A pet never replaces another by itself.** It waits in `prizeWaitingIds` until its winner presses Collect. The button carries the pet
  they agreed to give up, and the swap matches only that one.
- **Drawing again takes nothing back**, since mesos may be spent. The new winner gets the prize too, and only a pet nobody had
  collected goes with the place.
- **Delete my data takes somebody off both lists before their account goes**, or the prize would open one for them again.
- **Mesos are booked as `giveaway-prize`**, and nothing else here is money. See [money-record.md](money-record.md).

A new start for a server's economy deletes what was given along with everything else ([economy-reset.md](economy-reset.md)). A
giveaway still running then pays into the new one.
