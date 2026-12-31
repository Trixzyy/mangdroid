# A shift pays first, and its task only ever adds

`careers.util.ts` makes the tasks and says what a choice is worth, `careerActions.util.ts` keeps and settles them, and
`CAREERS` in `constants.ts` holds every number.

- **The answer is on the account (`task`), never in a button.** Anybody can read a custom ID. The button carries the task's
  id and which place was pressed.
- **Base pay lands before the task is offered**, so a task that is missed, expires after ten minutes or is replaced by the next
  shift costs nothing.
- **A shift is one card.** The task is its last part (`taskSection`), and `withOutcome` puts the outcome where the question was, so
  no other `### ` heading may come into that reply. The buttons that are not the task's stay.
- **`settleTask` clears the task and pays in one update**, matched on its id and its time, so four presses pay once.
- **A task is made from a template and random numbers, never by a model**, and its right answer is equally likely in each place.
  `careers.test.ts` solves thousands of them from the question alone and counts the places.
- **Four things are counted apart**: all shifts (`worked`), the job level, shifts in each profession (`careers`), and what a job
  asks when it is taken. Changing jobs touches none of them.
- **`takeJob` claims the day in the update that sets the job.** Leaving a job is free and frees nothing.
- **A profession's titles are hidden in the shop until earned**, or fifteen of them would bury the ones for sale. The job's own
  page says which one comes next.
- **A Ranger's catches go in the bag like any other** and are money only when sold. They wear out no tool, use no bait or luck and
  count for no quest.
- **A Mechanic's kit comes with the shift, whatever they answer**, so it is never a payment for being right. A kit cannot be given
  or sold: it is a number on the account (`kits`), not an item.
- **A repair is one update on the tool's owner**, matched on the day (`repairedOn`), the count of repairs on the tool in hand
  (`repairs`) and how worn it is. That is what keeps twenty Mechanics from making a rod last for ever. The count goes when the
  tool breaks, and a spare has none. The kit is taken first and put back if the repair is refused.
