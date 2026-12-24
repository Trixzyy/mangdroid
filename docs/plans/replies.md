# Every reply, graded

Phase 3 went through the places the bot answers, group by group. **A** already follows [the pattern](../conventions/replies.md), **B** is fine but
plain, **C** had a wall of fields, empty rows or no headline. Every C was redrawn, and then redrawn once more after Alber's notes: see
[the plan](next-release.md#phase-3-what-was-done).

| Reply                                                                                       | Was | What was wrong                                             | Now                                                   |
| ------------------------------------------------------------------------------------------- | --- | ---------------------------------------------------------- | ----------------------------------------------------- |
| `/economy-info account`, `status`, `server`, `cooldowns`                                    | C   | 14 fields, "None" rows, cooldowns in the order of the code | `/economy stats`, `cooldowns`, `server`               |
| `/server-info`                                                                              | C   | 7 grouped columns, unreadable on a phone                   | Everything it had, in groups with icons               |
| `/permissions`                                                                              | C   | 53 names in code boxes                                     | Four groups, allowed and not allowed in each          |
| `/user-info`, `/role-info`                                                                  | C   | 10 and 8 fields, "None", "Not boosting"                    | Rows with icons, nothing lost                         |
| `/pet view`                                                                                 | C   | 10 fields, no way to act                                   | Card with Feed and Walk                               |
| `/lottery info` and the draw                                                                | C   | 8 fields, the pot no bigger than the rest                  | The pot first, a button to buy                        |
| Heist and bounty raid: forming, closed, result                                              | C   | What you win in the third column                           | When it starts, or what everybody got, first          |
| `/warn create`, `/warn info`, `/case view`, kick, ban, timeout, softban, and their messages | C   | Labels longer than the facts, "Edits (0) None"             | Labels above values, always in one order, the ID last |
| `/ticket status`, the closed ticket post                                                    | C   | Two fields called Transcripts, "Nobody"                    | Labels above values, no label twice                   |
| `/bot info`, `status`, `specs`, the statistics message                                      | C   | Up to 10 fields and a blank one as filler                  | Cards with a row a fact                               |
| `/work`, `/rob`                                                                             | C   | The sum split over up to 5 fields                          | What you earned or lost, then the story               |
| `/profile view`, `/invites view`, `/lookup minecraft`, `/treasure status`                   | C   | "Not set", "Not known", "Unknown"                          | Rows with icons; a profile says what is not set       |
| `/warn list`, `/case list`, `/automod list`, `/lock`, `/unlock`, `/ticket transcripts`      | B   | No icon, IDs before reasons                                | Small fixes                                           |
| `/bounty list`, `/softban list`, `/member-count`, `/lookup translate`, `/calculate`         | B   | Nothing worth changing                                     | Unchanged                                             |
| `/fun`, `/how`, `/game`, `/lookup` jokes and facts                                          | B   | One line or one picture                                    | Unchanged                                             |
| `/balance`                                                                                  | A   | Alber likes it                                             | Unchanged, but for the hint at zero                   |
| `/shop`, `/inventory`, `/gather`, `/quests`, `/leaderboard`, `/rank`, `/music`, `/help`     | A   | Already panels or pictures                                 | Unchanged, but for the hint at zero                   |
| Settings panels, welcome, role menus, applications, anti-nuke, reminders, giveaways, polls  | A   | Already panels                                             | Unchanged                                             |
| Success and error answers                                                                   | A   | One line each                                              | Unchanged                                             |
| Audit log, command log, owner's logs, `/eval`, `/shardlens`                                 | B   | Fields, on purpose                                         | Unchanged                                             |

## Commands worth folding

Nothing here was removed: these wait for Alber's answer. A prefix name would keep working wherever a command moved.

| Command                                      | Recommendation                                                     | Why                                                                                          |
| -------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `/avatar`                                    | Fold into `/user-info`                                             | `/user-info` already has Avatar and Banner buttons that show the same pictures               |
| `/member-count`                              | Fold into `/server-info`                                           | The same counts plus a chart, drawn by an outside service that is sent the server's name     |
| `/bug-report` and `/suggest`                 | One `/feedback`, with `bug` and `idea`                             | Both write to the developers, and `/suggest` is easily mistaken for the server's own `/idea` |
| `/bot-stats-channel`, `/bot-notifications`   | Move under `/bot`, as `stats-channel` and `notices`                | Long names for things about the bot. `/bot specs` can go into `/bot info` as well            |
| `/how gay`, `drunk`, `high`, `stupid`        | Remove these four, keep `sus` and `simp`, or move them into `/fun` | They rate members on things that do not belong in a child-friendly server                    |
| `/verify edit`                               | Remove, `/verify setup` opens the same panel                       | Two names for one screen                                                                     |
| `/privacy` and `/delete-my-data`             | Leave                                                              | They overlap a little, but somebody looking for either should find it by name                |
| `/lock` and `/unlock`, `/mute` and `/unmute` | Leave                                                              | Staff type these in a hurry                                                                  |

All of it together would leave 93 of 100 places used.
