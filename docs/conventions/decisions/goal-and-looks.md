# A goal is paid by claiming it, and a title never pays anything

The weekly goal lives in `goal.util.ts`, `goalActions.util.ts` and `serverGoalRepository.ts`; titles and styles in
`cosmetics.util.ts`. `GOAL` in `constants.ts` holds the numbers, and `simulation.test.ts` plays them.

- **A share is claimed, never handed out.** Paying everybody at once would mean a job that has to know whom it had paid.
  `claimGoalShare` marks the share paid and pays it in one update, so two presses pay once.
- **The title is named only to somebody without it.** `claimGoal` answers it once, and the goal tab leaves it off the reward
  after that. From then on a share is its mesos.
- **The account keeps two weeks**, `goal` and `lastGoal`, so a share can be claimed in the week after. `countOwnTrip` moves
  one to the other in a single update. Closing an account keeps both, or a second account could be paid again.
- **`servergoals` names nobody.** It is one count for each server and week, and MongoDB deletes it after a month.
- **The target is set by the week's first trip and never moves**, so exactly one trip is the one that reaches it, and that
  is the only one that posts the public line.
- **Titles and styles change nothing that is earned.** One that did would sell an advantage. Earned ones are worked out from
  the account where it shows them (`earned`) and stored only where it does not.
- **`wornLook` checks that what is worn is still owned**, since a finished set or a prestige can go with the account.
- **A look shows wherever others see its owner**: `/profile`, `/economy stats`, `/rank` and `/leaderboard`. The drawn cards
  take it from `looksOf`, which reads this server's accounts alone, on the board of every server too. With the economy
  switched off, nobody wears anything.
- **A chosen role's colours stand in where nobody wears a colour.** Staff choose the roles on the dashboard (Levelling, Rank
  cards: `cardRoleIds`), up to 250 because a custom role is often one person's; the Discord panel does not have it, since a
  menu there holds 25. `cardRole.util.ts` reads `role.colors` when the card is drawn, so nothing is stored that could go
  stale, and takes the highest chosen role that has a colour, as Discord does for a name. It never reads a role nobody chose.
- **The dashboard offers no "every role with a gradient".** Each tick saves by itself, so that button read as the one that saves,
  and one press chose every gradient role in the server. Only what a search shows can be added together.
- **A worn colour wins over the role**, which is how a member chooses between them: taking it off brings the role back, and
  the Colours page of the shop says so to somebody who has both. It needs no setting of its own, and nobody pays mesos for a
  colour that does not show. The role's colours are on the drawn cards alone, and work with the economy switched off.
- **`gradient.util.ts` keeps every gradient readable.** A name and the ink of a title pass 4.5 to 1 along the whole blend, not
  only at its ends, and a colour is moved lighter or darker only as far as that takes.
- **What somebody owns comes first in the shop**, among both titles and colours, so an earned title is not behind the ones for sale.
- **A title is offered where it is won**: the weekly goal, Mango's stash, a finished collection and a prestige all send
  `wonTitleText` and the button from `wonTitle.util.ts`. `SET_TITLES` and `PRESTIGE_TITLES` say which title belongs to what.
  The shop's handler answers it privately, so the message it was pressed on stays as it is.
- **The Hunting collection is stored as `game`.** The names are only for reading; an id that changed would lose a finished set.
- **Two titles are for one moment**, `MOMENT_TITLES`: a claimed share and the stash. Nothing else on the account shows them, so a
  reset gives them back ([economy-reset.md](economy-reset.md)).
- **The simulation leaves the titles out of its limits.** Nobody has to buy one, so they must not be what keeps the money
  supply inside them.
