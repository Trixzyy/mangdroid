# A button on Today runs the command, not a copy of it

`todayScreen.util.ts` draws `/economy today`, `TODAY_RUNS` says what each button runs, and `runFromButton` in
`src/lib/bot/commandButton.util.ts` runs it.

- **The press goes through `checkCommand` and `runCommand`**, so the server's switches, the blacklist and every cooldown hold as
  they do for the typed command. A panel that did the work itself would have to be kept the same as the command by hand.
- **The press is answered with `deferUpdate` first.** The command's own answer is a private follow-up and the panel is redrawn
  after it, so nothing is posted in the channel.
- **Only a command that needs no option has a button.** Robbing and heists are named and not pressed.
- **A press keeps passive income landing**, as the command does.
- **`eco @somebody` opens their stats**, because the usual subcommand takes no person and the first that does is used instead.
