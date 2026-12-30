# First steps are read from the account, and pay once for ever

`FIRST_STEPS` in `firstSteps.util.ts` is the list; `takeSteps` in `questActions.util.ts` pays it.

- **A step is reached by what the account already says** (shifts worked, deeds, the bank), never by a counter of its own.
  That is what lets a member from before the steps be paid for what they have done, and why no step may be written that
  only an event could tell.
- **Nothing is claimed.** `recordProgress` pays what is due after every counted task, `firstStepsNote` after a deposit or a
  job, and opening `/quests` catches anything missed.
- **`grantFirstStep` records the step and gives its reward in one update**, so two commands at once pay once.
- **`firstSteps` survives a prestige and goes on the closed account's record**, or closing an account would restart them.
- **The starter rod is in `FOUND_ITEMS`**, so no shop sells it, and last among the fishing tools, so a bought rod wears first.
- **The tab goes once every step is done**, which leaves room in a row that holds five buttons.
