# The people in town change the words, never the numbers

`townsfolk.util.ts` holds who asks for each daily quest and town contract, why, and how they say thank you.

- **Nothing about them is stored.** Who asks comes from the quest's id, and which line from the day, so a quest reads the same all
  day and the same for everybody who has it. A quest nobody asks for any more shows its task alone.
- **The task stays in bold above what is said.** The line is there to be fun, and must never be the only place that says what to do.
- **A new quest or contract needs somebody to ask for it.** `townsfolk.test.ts` fails without one, and on a line too long for a phone.
