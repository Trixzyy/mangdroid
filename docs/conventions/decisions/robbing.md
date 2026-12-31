# Robbing is a choice, and whoever was robbed gets one answer

`/rob` shows three ways to go, `robbery.util.ts` holds their odds and `robberyActions.util.ts` moves the money. It was built from
a members' poll (30 December 2026): choosing between a safe grab and a big risk won, one revenge try came second.

- **The choice is private and the result is a new message.** The target would otherwise be warned, and an edit pings nobody.
- **Everything is asked again when the button is pressed**, so an old choice cannot get round the cooldown, the server's switch or
  a stake the robber no longer has.
- **Normal is what `/rob` always was.** Quick never costs anything. Big loses a flat `robBigStake`, so it needs that much in the
  wallet.
- **Revenge is one try, and cannot be answered.** `claimRevenge` takes it off the victim's account in the update that checks it, before
  the roll. A robber with nothing at all leaves the try open. It carries an ID and an end, and no names: the button says who.
- **A robbery and its answer are one message.** The revenge is drawn over it, so the robber is not pinged when the money goes
  back. Members' chats filling up mattered more.
- **Revenge reaches the robber's bank, for no more than was stolen.** Otherwise banking the loot at once would end every revenge.
- **There is no hour of protection and no minimum fine.** Both were built, and members voted for neither: protection got no votes.
