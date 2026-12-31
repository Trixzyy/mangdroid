# A town contract is filled by ordinary play, and nobody can fill it alone

`contracts.util.ts` holds the contracts and every rule, `contractActions.util.ts` opens, counts and pays, `townContractRepository.ts`
keeps the server's side and `CONTRACT` in `constants.ts` every number.

- **Every size is a multiple of four and one account is held to a quarter of it**, so four people at their limit fill a part exactly
  and three never can. The limit is checked in the update that adds to the account (`countOwnContract`), so no crowd of presses can
  pass it.
- **`towncontracts` names nobody.** It holds a server's totals and MongoDB deletes it after a month. What one member added is on
  their own account and shown to them alone: no ranking, no list, and the public line says only that a contract is done.
- **An action that adds nothing is not help.** At the limit it is not one of the three that earn the reward. A double one is still
  one action.
- **A contract opens when somebody first needs it**, not on a timer, and its size never changes after that. The size comes from the
  activity record of the fourteen whole days before.
- **A reward waits through the next contract** (`lastContract`), or a contract filled in its last hour would pay nobody.
- **Closing an account keeps both parts in `economyclosures`**, so coming back does not start a new quarter.
- **It pays the same to everybody, and more the more people help.** A share is `perPerson` for each of them, up to `mostPeople`; no
  prestige bonus touches it. Somebody who claims early can claim the difference later (`paidFor`), so nobody loses by pressing first.
- **The most is a cap on purpose.** Without it every extra account would raise everybody's pay. Checked with the economy simulation
  on 30 December 2026: about 6% of a busy member's income, and a bit over a quarter of what a regular one gets from work.
- **It says what to do and nothing else.** No made-up people and no voice lines, here or in daily quests: Alber turned them down.
