# The casino was removed, and what it held is handed back

The casino was always switched off on this bot, so it was taken out whole: its command, buttons, jobs, dashboard
screen, help article and the canvas files only it drew with. Three things about the removal are load-bearing:

- **A stake it was still holding goes back.** `refundRetiredCasino` in `retiredCasinoRepository.ts` runs once, ten
  seconds after start-up (`casino-refunds`): each open hand's `staked` is paid back and the hand deleted, and each round still
  betting or spinning is settled with every player's bets refunded. Both write what they owe on the record in the update
  that ends it, so two starts cannot pay twice and a stop loses nothing. The job belongs to the economy, since it pays into accounts: with the economy off
  it waits for a start with it on.
- **Its collections are left on disk**, untouched apart from that, so no data is lost. `purgeGuild` and Delete my
  data still reach them by name (`purgeRetiredCasino`, `eraseRetiredCasino`). `CasinoHand` and `CasinoRound` are models only for the refund
  a record owes, and never create either collection.
- **`DISABLED_FEATURES=casino` still starts.** `RETIRED_FEATURES` names it, so the setting is accepted and ignored
  rather than refused as an unknown feature.

**Every piece of canvas text goes through `drawText` in `src/lib/canvas/text.util.ts`, never `fillText` with a
family name.** Skia resolves a family through the host, which gave one host a serif board and a Windows host a
card with grey digits and no letters at all, and it never falls back per character, so a single character
the font lacked — the `ツ` in a name — became a box. `wrapLines` wraps with the same fonts it will draw in.
`text.test.ts` fails on `fillText`, `strokeText`, a `.font =` or `sans-serif` anywhere else in `src`. The helper draws in Inter and Space Grotesk from
`assets/fonts` (OFL, licences beside them) and hands any character they lack to an installed font that has it,
emoji fonts first for pictographs and flags; a missing glyph is recognised by measuring exactly like U+FFFF. Where the host has none, `assets/fonts/fallback` (written by `npm run fonts:fallback`) supplies emoji and everyday Chinese, Japanese and Korean, each loaded only when a card first needs it; the start-up report and the owner console's Hosting checks say when a kind of character would still draw as a box. The image installs its own and leaves that folder out.

**Everything is drawn, nothing is a glyph.** The container ships only DejaVu Sans, which has no star or symbol worth
using, so a card's symbols are paths. A `★` in a title rendered as a missing-glyph box.
