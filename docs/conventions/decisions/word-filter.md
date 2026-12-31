# The word filter is one filter

`/word-filter` and the dashboard's **Word filter** screen show one filter: switches for what it catches (slurs,
profanity, custom words) and one set of rules for what happens. The first design and its research are in
[the plan](../../plans/automod.md).

- **The lists are still stored apart**, `slursActions`, `profanityActions` and so on, and the filter judges by those. One
  set of rules is only how they are shown while they agree: `handledAlike` in `shared/src/wordFilter.ts` decides it, and
  the Discord panel and the dashboard both ask it. Nothing was migrated, so no server's filtering changed when the lists
  were joined on screen.
- **Lists that differ are shown one by one.** One set over them would hide what a server chose. Only **Handle them
  alike** (`handleAlikePatch`) joins them: the worst list's rules win, and a role or channel stays skipped only if every
  list skipped it.
- **A list switched on joins the shared rules**, unless it was set up differently while it was off. A shared change is
  also written to the switched-off lists that follow it, so turning one off and on does not set it apart.
- **A panel left open must not flatten lists set apart since**, so its shared buttons check `handledAlike` again first.
- **A custom word is cleaned exactly as a message is.** When only the message had its digits read as letters, `n00b`
  caught `nb` and missed itself, and a phrase never matched at all. Repeated letters are compared run by run, because
  squeezing both sides made `ass` catch `as`.
