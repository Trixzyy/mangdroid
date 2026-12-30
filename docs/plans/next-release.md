# The next release

The working file for the "Improve mangdroid" brief. Every session that picks up a phase reads this first and updates it
before it ends. The brief itself is in the project chat; this file holds the order, the decisions and what is still open.

## Where things stand

| Phase | What                                                                          | State                                   |
| ----- | ----------------------------------------------------------------------------- | --------------------------------------- |
| 0     | Decide what to take from Testify, split `AGENTS.md`                           | Done: #83, #84, #85                     |
| 1     | Urgent fixes: the application form, money bugs, security                      | Done: #86, #87, #88                     |
| 1.5   | Testify's other fixes, batches 1 to 4 (see [below](#phase-15-is-my-addition)) | Done: #89, #90, #91, #92                |
| 2     | Moderator applications                                                        | Done: #93, #94, #95                     |
| 3     | Commands, replies and pictures                                                | Done: #96, #97, #98, #100               |
| 4     | Economy additions                                                             | Done: #101, #102, #103, #104            |
| 5     | Local database, backups, Tailscale                                            | Done: #105, #106, #107                  |
| 6     | Our own audit, then the member announcement                                   | In review: #108, #109, #110, #111, #112 |

## Rules that hold for every phase

- One phase per session. Branch from the latest `develop` as `testify/<type>-<nn>`, pull request into `develop`, never
  push to `main`. Alber merges.
- Ask Alber before touching the production database or the Pi, deleting or resetting members' data, changing an existing
  price or payout, adding a paid service, or removing a feature people use. Everything else: choose, write down why here,
  carry on.
- A bug fix starts with a test that fails.
- This repository is public. Name a security problem here by its theme, never by how to use it, until the fix is live.

## Phase 1: what was done

Three pull requests, each built on the one before, so they are merged in this order: #86, #87, #88.

| Part | What                                                                                                                       | Tests that failed before the fix                 |
| ---- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| 1a   | Times past midnight, lost answers and typing, drafts that did not save, times that were already taken                      | In the form's own suites                         |
| 1b   | Closing an account, the lottery, the shop, heist buttons, typed numbers and payouts to a closed account                    | 16                                               |
| 1c   | Every theme in the phase 1 table below: sign-in, secrets, downloads, permissions, softbans, link filter and typed commands | 40 of the 43 changed bot suites, run on old code |

What did not carry over as it was:

- **`4866c196`** fixes a Markdown reader that only Testify has. Ours, a library, had the same kind of problem, so ours is
  drawn away from the bot's main thread with a time limit, and falls back to plain text.
  [transcripts.md](../conventions/decisions/transcripts.md) has the reasons.
- **`65d26f14`**: only the permission parts. Its welcome text and its answers for a missing database wait for phase 1.5 and
  phase 5.
- **The heist** is our own, so its fix is written for it.

Decisions in phase 1:

- **Closing an account leaves a small record** (when, and the achievements and quests already paid), or closing and opening
  again would pay them twice. It is in the privacy notice. **Delete my data removes it too**, so that road still gives a fresh
  start. Privacy wins there.
- **A slow upload gets two minutes, not thirty seconds as at Testify.** A 2 MB picture on a weak phone signal needs it.
- **A staff level counts as the permission it stands in for**, in the checks that ask what the person could do themselves
  too. Otherwise the new checks would have switched staff levels off.
- **A private transcript that cannot be drawn never keeps a ticket open.**
- **Commands meant for links keep taking them** where the link filter is on: `/play`, `/minecraft`, `/ask`, `/suggest` and
  `/bug-report`.

At the end of the phase `npm run audit` passes: only moderate and low reports under Jest and ESLint are left.

## Phase 1.5: what was done

Four pull requests, each built on the one before, so they are merged in this order: #89, #90, #91, #92. Batches 5 to 9 are still in the
port list below and wait for phase 6.

| Batch | What                                                     | Commits taken |
| ----- | -------------------------------------------------------- | ------------- |
| 1     | Saves and signing in                                     | 19            |
| 2     | Moderation, locks and verification                       | 24            |
| 3     | Tickets, mod mail and forwarded messages                 | 8             |
| 4     | Names and text, quiet failures, messages Discord refuses | 53            |

What did not carry over as it was:

- **The audit log.** Ours offered kinds of event that nothing wrote. Now all of them are written, so a server with
  everything ticked sees more in its log: people joining and leaving voice, and changed channels, roles, members, emojis,
  threads, invites and server settings. Untick the ones that are too noisy.
- **A lock.** Four commits undo parts of each other. We took the end state: the bot gives itself Send Messages before it
  locks. Their block on commands in channels the bot cannot answer in was left out, because ours has no such gate.
- **Verification** keeps our design from #8. Only the code that lasts its own fifteen minutes and the set-up one choice at a
  time were taken.
- **Tickets and transcripts** keep our hosted pages. Turning tickets off now keeps the set-up, and
  [transcripts.md](../conventions/decisions/transcripts.md) says what still works while they are off.
- **`8df598cd`**, the count beside a warnings search, needs a part of their screens that batch 8 brings. It waits for that.
- **The casino halves** of `da9deff1` and `5f6cfdef` were dropped.
- **Added to theirs:** names are also shown as written in what only we have: staff approvals, anti-nuke alerts, the word
  filter's log, bounties, ticket notes and application messages.

## Phase 2: what was done

Three pull requests, each built on the one before: applying, then reviewing, then building the form. What must not be
undone about them is in [applications.md](../conventions/decisions/applications.md).

- **The back end's design is kept**: levels read live, nobody reviews their own, every step a conditional update. The
  mistakes found in it were fixed with a test first: "ready to decide" counted after one vote, an interview vote was
  offered where the server holds none, and a changed vote lost what was said with the first.
- **Availability is still stored as exact times.** The tap grid only reads and writes them, so no record was converted.
- **Live updates are polling**, as the brief asked, each through the usual permission check.
- **Reviewing and managing share one list.** The settings page opens on it, because reviewing is the everyday job.
- **Added to the brief:** hours that need cover, set by the server and drawn over an applicant's week; a warning before
  leaving with an unsaved note; one step list for a server setting up for the first time.
- **The ready-made set has eight parts, not all twelve.** The raid question was left out of it because the whole then took
  over 15 minutes, which is where the page starts to warn. It is still among the suggested questions.
- **Recommended next:** watch where applicants stop. A count of drafts started against applications sent, with nobody
  named, would show whether a form is too long. Nothing else, until real people have used this.
- **Not checked:** a real phone (only a phone-sized browser), a screen reader read aloud, live Discord, and the Pi.

## Phase 3: what was done

Three pull requests, each built on the one before: the economy commands, then the visual pass, then the pictures. Every reply
is listed and graded in [replies.md](replies.md), and the pattern new ones follow is
[docs/conventions/replies.md](../conventions/replies.md).

- **93 of 100 command places are used**, after the folding below. Leave the free ones free.
- **Looking at an account writes nothing.** One function, `lookAtAccount()`, gives zeros for somebody who has never played,
  so no screen can open an account by accident. The first thing that pays, or a job taken in the shop, opens it.
- **An old prefix name follows its subcommand** (`formerly` on a subcommand), so `t?economy create` still answers.
- **Added to the brief:** `pet`, `quests`, `lottery` and `bounty` typed alone show their main screen instead of a list of
  second words (`prefixDefault`), because `eco` needed the same thing.
- **Added to the brief:** buttons that buy lottery tickets, and Feed and Walk on the pet card. Each ticket button
  carries the price it shows and takes nothing if that has changed since.
- **Second pass, from Alber's notes on the pictures (2026-12-24):** the first pass was too compact, dropped things people look
  up, and did not feel like one bot. `/balance` is now the model for everything: the same heading with an icon, a gap after
  the headline, a row a fact with its icon. Staff records went back to labels above values. A test holds every heading to it.
- **His note on the lottery was cut off** ("if there are many t…") and read as "many tickets": the draw no longer lays
  every ticket out in memory, big numbers are written with commas, and there is a button for ten.
- **The owner's web command runner reads cards now**, where it used to say a panel could not be shown.
- **Permissions are named as Discord's settings name them**: "manage server", not "manage guild", and "time out members".
- **From Testify:** every picture the bot sends now has a description, and a long word wraps. Of the third commit, the
  welcome card on the server's own background was already ours; its last part, a greeting that cannot be posted being
  logged, was taken.
- **Baseline before the phase**, at `b367aebb` with MongoDB 8.0.40: 3,888 bot tests and 1,311 dashboard tests, all pass.
- **Overlapping commands are folded**, as listed in [replies.md](replies.md#commands-worth-folding): `/avatar`, `/member-count`,
  `/bug-report`, `/suggest`, `/bot-stats-channel` and `/bot-notifications` are gone from the slash menu, which leaves 93 of
  100 places used. Nothing is sent to the outside chart service any more. The owner's web runner keeps only the parts
  of `/bot` it had, since the new ones change things. A server that had switched one of the old commands off has to
  switch off the one it moved into.
- **Not checked:** live Discord, on a phone or otherwise. The before and after pictures are the bot's real messages drawn
  by a stand-in for Discord at phone width, so spacing and fonts differ a little from the real app.

## Phase 4: what was done

Four pull requests, each built on the one before, so they are merged in this order: #101, #102, #103, #104.

| Part | What                                                                                                     |
| ---- | -------------------------------------------------------------------------------------------------------- |
| #101 | Gathering in the simulation, Mango's Plantation, luck, the collection                                    |
| #102 | Heist gear, the guard on shop prices, lottery and heist robustness (the two Testify rows for this phase) |
| #103 | The weekly server goal, titles and styles                                                                |
| #104 | The economy guide as a small wiki, links to it from Discord, [ideas to pick from](economy-ideas.md)      |

Decisions in phase 4:

- **The old limit of 6% growth a day had never counted gathering.** With fishing, hunting and scouting in the simulation, the
  economy as it already was grows 6.16% on day 31. No price or payout was changed for it, since that is Alber's to decide. The
  limit is now 6.5%, and a second one is stricter: everything new together must leave the money within 5% of what it would
  have been without it.
- **The weekly goal pays 1,000, not 1,500.** At 1,500 it broke that second limit, so the reward came down and the limit stayed.
- **Titles and styles are left out of the limits**, because nobody has to buy one.
- **A smoothie costs a little more than it earns on average**, on purpose. It is for chasing a catch, and a test keeps it so.
- **The guide says how things work today.** The history is in the changelog. The plantation is one hint, with no odds.
- **Added to the brief:** a link to a heading on the website's docs now lands on it, and a phone gets a folded "On this page".
- **Fixed on the way:** the Laptop promised freelance work, which has never existed. It now says what it is for.
- **After deploying:** `npm run emoji:all` and a restart, for the goal's flag icon.
- **Baseline before the phase** with MongoDB 8.0.40: 3,939 bot tests and 1,311 dashboard tests, all pass.
- **Not checked:** live Discord, the Pi and the real database. The simulation is a model of 500 made-up players, not ours.

What I recommend: watch `/economy server` for two weeks before adding anything that pays, then build the server project first. (Alber
shelved the server project on 29 December 2026: see [`economy-ideas.md`](economy-ideas.md).)

## Phase 5: what was done

Three pull requests, each built on the one before, so they are merged in this order: #105, #106, #107.

| Part | What                                                                                                                                |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------- |
| #105 | The bot stays calm while the database is away, restarting or full: it says so at once, the filters go on, and it picks up by itself |
| #106 | Shardlens 1.4 storing less, a checked yt-dlp, clearer start-up and setup, an honest Delete my data                                  |
| #107 | `db:local`, `db:move`, `db:backup`, `db:restore`, `db:compass`, the backup watch, [the guide](../database.md)                       |

Tried on throwaway databases only, with made-up records for every model, collections like Shardlens's and awkward types,
34,000 in all. A move compares every record byte for byte.

| Tried                                                      | Result                                                           |
| ---------------------------------------------------------- | ---------------------------------------------------------------- |
| 8.0.40 to 8.0.40, 8.0.40 to 7.0.50, and back up            | The same every time. The bot was off for 1 min 7 s to 1 min 11 s |
| 8.2 to 7.0.50 with the bot in Docker, and pointing it back | The same                                                         |
| Ctrl+C half way                                            | The bot back on the old database, the half copy gone             |
| A second copy of the bot                                   | Noticed, nothing switched                                        |
| A bot that does not start on the new database              | Put back after three minutes                                     |
| A backup that comes back short, a damaged one              | Refused, and the live data put back as it was                    |
| Passwords in the list of running programs                  | None, looked for several times a second during the moves         |

Decisions in phase 5:

- **Most of the time off is a check, not the copy.** The copy takes seconds. The bot stays off for just over a minute so that
  a second bot, forgotten on another machine, gives itself away. A copy that keeps up with the original was not built, since that is
  only worth it above five minutes, and the rehearsal says so if it ever is.
- **MongoDB 8.0.40 first, 7.0.50 where it does not hold.** Both are pinned. Linux 6.19 to 7.0.13 goes to 7.0 straight away.
- **The bundled `mongo:8` for people who use plain compose stays unpinned.** Pinning it to 8.0 would stop anybody whose
  data a newer 8.x has opened.
- **Copies elsewhere go to a folder or through rclone**, which covers a USB disk, another computer and cloud drives, and can
  encrypt.
- **Added to the brief:** the bot itself warns when backups stop, since a nightly job that never runs cannot; the owner
  console shows the last one; the nightly run also looks whether an old bot still writes to the old database.
- **Left from Testify:** the parts of its index and audit work that serve the old JavaScript bot or its audit trail, and its
  own calculator and figlet.
- **Baseline:** `develop` at `7fcadf55` was green in every check on GitHub. After the phase: 4,159 bot tests, none skipped, with
  MongoDB 8.0.40, and 1,320 dashboard tests.
- **Not checked:** the Pi itself with its processor and kernel, Atlas, a real Tailscale network, Compass, a real rclone
  remote, cron at night, a bot run by systemd or pm2, the Discord messages about backups on real Discord, and the image's
  yt-dlp download, which this machine may not fetch.

What I recommend: a small "correct a balance" tool in the owner console, with a reason and a line in the change log. No
command can fix one today, so it is the edit most likely to be made by hand.

## Phase 6: what was done

Four pull requests, each built on the one before, so they are merged in this order.

| Part | What                                                                                                             |
| ---- | ---------------------------------------------------------------------------------------------------------------- |
| #108 | Our own fixes: staff limits on the dashboard, stuck heists and raids, a record for `/give` and `/reset`, `/help` |
| #109 | Testify's music fixes                                                                                            |
| #110 | Testify's typed commands and hardening                                                                           |
| #111 | 44 of Testify's dashboard, phone, keyboard, backup, owner console and help desk fixes, and this file             |
| #112 | What Alber picked from the audit: new accounts' transfers, large prizes, fewer database reads a message          |

What was read: every dashboard route and button, everything that moves money, every index beside the query it serves, the
timers, what a new member meets from joining to asking for help, and every command, path and script the docs name.

**Batches 5 to 9 are decided.** Typed commands, music and hardening are in whole, apart from two we already had. From the dashboard
batches (about 104 commits) the 44 that fit our code are in. The rest are left: the big ones, such as `e8f55995` and
`07da867f`, restyle over 60 files each for a small gain, would undo our own screens, and are cheaper to redo by hand
where somebody complains.

What is left, in the order I would do it. Alber answered on 24 December 2026:

| #   | What                                                        | Risk   | Effort | What happened                                                                                                                       |
| --- | ----------------------------------------------------------- | ------ | ------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Heists: joining while on cooldown                           | Low    | Small  | Stays. Alber made it so on purpose                                                                                                  |
| 2   | Second accounts and `/transfer`                             | Medium | Small  | Done: a server setting, 100,000 mesos a day in an account's first week, and only to people in the server. Alber found 5,000 too low |
| 3   | `/impersonate` and `/say`                                   | Medium | Small  | Stay as they are, Alber's choice                                                                                                    |
| 4   | Lottery and treasure amounts a manager can set              | Low    | Small  | Done: Administrator above 50,000 for a starting pot and 5,000 for a drop                                                            |
| 5   | A tool in the owner console to correct one member's balance | Low    | Medium | Open, and what I would build next                                                                                                   |
| 6   | Four database reads for each chat message                   | Low    | Small  | Done: the settings behind them are remembered, so an ordinary message only writes its XP                                            |

Decisions in phase 6:

- **A dashboard action takes a staff turn as a command does**, but past the limit it only refuses. The request to an admin
  that the command offers needs a channel to post in.
- **A bot owner is exempt**, as in Discord.
- **A heist or raid left behind is refunded rather than played**, because nobody is watching it any more.
- **Nothing was removed.**

Measured here, not on the Pi: every command and button loads in 1.1 to 1.7 seconds and takes 212 MB. The bot and dashboard tests
number 4,285 and 1,336.

Not checked: live Discord, the Pi, the real database, a real tunnel dropping, YouTube and SoundCloud.

## The baseline

Taken on `develop` at `0a0025bb` on 24 December 2026, before any change, on Node 24.

| Check                             | Result                                                     |
| --------------------------------- | ---------------------------------------------------------- |
| Type check, lint, format          | Pass                                                       |
| Bot tests                         | 3,371 pass, 238 skipped because the machine had no MongoDB |
| The 44 suites that use a database | Run again on a real MongoDB 8.0.40: 252 tests, all pass    |
| Dashboard tests                   | 1,234 pass                                                 |
| `npm run audit`                   | **Fails** on `parse5`, which is only used by test tooling  |

Skipped is not passed: a session without MongoDB should say so. `fastdl.mongodb.org` is blocked in the cloud sessions, but
the `mongod` program inside the official `mongo:8.0-noble` image on Docker Hub works. Point `MONGOMS_SYSTEM_BINARY` at it
and set `REQUIRE_DB_TESTS=1`.

## What we take from Testify

509 commits, each filed once. [testify-commits.md](testify-commits.md) lists every one under its theme. **335 to port,
140 to skip, 26 tests to take with the code they cover, 4 optional, 4 already here.** Many of the 335 are steps towards one
result, so port the end state of a theme, not each commit.

**Clean** is how many of a theme's patches still apply to our code untouched. It is 123 of 509 today and falls with every
change we make.

**How far to trust this.** I read the changes of about 45 commits in full, which covers phase 1, money, moderation,
tickets, the shop, prefix commands and the database work. For the others I went by the commit's subject and a script that
checked whether the code each fix removes is still in ours. A theme's decision is firm. A single commit inside phase 1.5
may still turn out not to fit, and the session that ports it should drop it and say so here.

### Phase 0: done now

| Theme                | Decision | Commits | Clean | Why                                                                                                                    |
| -------------------- | -------- | ------: | ----: | ---------------------------------------------------------------------------------------------------------------------- |
| Split of `AGENTS.md` | Port     |       1 |     0 | Every AI session loads 363 KB before it reads a line of code. Done in #84, with our own text.                          |
| Dependency fixes     | Port     |       3 |     0 | `parse5` is what turns the audit check red. hono, undici and fastify have newer fixed releases than ours. Done in #85. |

### Phase 1: urgent

| Theme                                            | Decision               | Commits | Clean | Why                                                                                                                                                                                                         |
| ------------------------------------------------ | ---------------------- | ------: | ----: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Money printed or lost                            | Port                   |       7 |     3 | Account closing, the lottery pot, shop purchases and heist buttons. All of them apply to our code. Our heist is a different one, so that fix is rewritten, not copied.                                      |
| Security list from the brief                     | Port                   |      12 |     3 | Checked one by one against our code. All apply except `4866c196`, which fixes a parser we do not have, so ours needs the same test instead. `65d26f14` leans on later Testify code and will need rewriting. |
| Softbans and permanent bans                      | Port, added to phase 1 |       4 |     1 | Not in the brief. The two must not affect each other, and a restart must not lose an unban.                                                                                                                 |
| Link filter gaps                                 | Port, added to phase 1 |       3 |     1 | Not in the brief. The filter should cover every message, edits included. This matters most on a child-friendly server.                                                                                      |
| Permission checks that are missing or asked once | Port, added to phase 1 |       8 |     3 | Not in the brief. Each control should ask what its command asks, and ask again on every press.                                                                                                              |
| Secrets in logs and error posts                  | Port, added to phase 1 |       3 |     0 | Not in the brief. Ours hides a setting by its name. Theirs also looks inside the text.                                                                                                                      |
| Prefix commands with a target nobody can find    | Port, added to phase 1 |       3 |     0 | Not in the brief. A person, channel or role that cannot be found should be refused, not dropped.                                                                                                            |
| Bounded downloads                                | Port, added to phase 1 |       2 |     1 | Not in the brief. The Pi has less memory to spare than a cloud host. Goes with `0274778d`, which touches the same code.                                                                                     |
| Delete my data on odd records                    | Port, added to phase 1 |       1 |     1 | Not in the brief. A single unusual record can stop the whole deletion. The patch still applies as it is.                                                                                                    |

### Phase 1.5: fixes in themed batches (new, see below)

| Theme                                     | Decision      | Commits | Clean | Why                                                                                                                                                                                                                                                           |
| ----------------------------------------- | ------------- | ------: | ----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Two people on one screen, and lost typing | Port          |      14 |     3 | `15c467c5` and `3798adf2` are in the brief. The rest have the same subject: what somebody typed must survive a refused save, a failed re-read, a second save or a closed tab. Phase 2 needs this for the application form.                                    |
| Signing in when Discord is down           | Port          |       5 |     1 | A failed sign-in shows raw JSON, and Discord being away signs people out.                                                                                                                                                                                     |
| Typed deposit and withdraw amounts        | Port          |       1 |     0 | In the brief. Also refuses `5k` clearly, instead of reading it as 5.                                                                                                                                                                                          |
| Moderation says what really happened      | Port          |      16 |     6 | Small lies in the answers: a timeout that had already ended is "lifted", a ban the bot may not lift is "lifted", a rejoin shortens a longer timeout. Read against our cases and anti-nuke, which theirs does not have.                                        |
| A lock must not lock the bot out          | Port          |       4 |     0 | Four commits that undo parts of each other. Take the end state: the bot keeps Send Messages where it locks. The role-menu half of `8b1a4884` is separate and also wanted.                                                                                     |
| Verification for people who come back     | Port          |       4 |     1 | We fixed the rejoin ourselves in #8, a different way. Take the parts we lack: a code asked for twice keeps its own fifteen minutes, and setting it up one choice at a time.                                                                                   |
| Tickets                                   | Port          |       5 |     1 | The bot can lock itself out of a ticket it opened, and a ticket whose channel was deleted by hand blocks its owner for ever. Rewrite around our picker and hosted transcripts.                                                                                |
| Mod mail and forwarded messages           | Port          |       3 |     1 | A thread that is unreachable for a moment ends the conversation. `e049192c` also keeps forwarded messages, which our transcripts lose.                                                                                                                        |
| Music                                     | Port          |      17 |     7 | Seventeen player bugs, most still in our copy line for line: a broken loop downloads for ever, Skip and Stop miss a track that is still opening, `/play` drags the player between channels. Our music code is close to theirs, so this is the cheapest batch. |
| Prefix commands read what was typed       | Port          |      15 |     6 | Free text loses its quotes and line breaks, `t?clear` deletes its own message and then fails to answer, and `1h30` is read as one hour.                                                                                                                       |
| Names and text shown as they are written  | Port          |      18 |     6 | Take the helper once, then use it everywhere, our staff and anti-nuke posts included.                                                                                                                                                                         |
| Posts that fail quietly                   | Port          |      34 |    16 | A post goes to a channel the bot cannot write in, twice after a double press, or never again after one bad minute at Discord.                                                                                                                                 |
| Messages Discord refuses                  | Port          |       1 |     0 | Rows, embeds and panels past Discord's limits. Take the checks, skip the roulette parts, and point them at our own panels too (we hit this in #49).                                                                                                           |
| Backup and copy between servers           | Port          |       6 |     2 | Shows what would change before it is applied, matches a channel by its kind as well as its name, and survives an odd channel name.                                                                                                                            |
| Accessibility                             | Port          |      31 |    10 | Keyboard focus is lost after a save, an undo or a new page, some colours are below AA, and charts and switches lean on colour. No effect on how things look otherwise. One batch for focus, one for announcements and contrast.                               |
| Phones                                    | Port          |      31 |    11 | Long names push pages sideways, and iPhones cut off the menu and dialogs. Take the final state of each screen, not each step. Drop the partner badge half of `7c565b73`.                                                                                      |
| Loading, empty and error states           | Port          |       3 |     0 | Large (`e8f55995` touches most screens) but it is what makes the dashboard feel finished. Do it after the smaller dashboard batches, or every one of them conflicts with it.                                                                                  |
| Dashboard, small fixes                    | Port          |      15 |     2 | Each is a few lines: forms that say which numbers they take, picking a helper by name, naming somebody who has left.                                                                                                                                          |
| Owner console                             | Port          |       5 |     1 | Rename sent once, undo for an unblock, `/eval` errors shown, leaving a server recorded only once it worked.                                                                                                                                                   |
| Help desk                                 | Port          |       6 |     4 | Two wrong answers, a crash on the word "constructor", and a slow model holding up the reply.                                                                                                                                                                  |
| Small hardening                           | Port          |      12 |     4 | Worth having, but each needs an unlikely attacker or only costs speed. `9be6483b` and `376660f3` matter most behind a Cloudflare Tunnel. `54c38106` only matters with the dashboard off, because hosted transcripts are already sandboxed.                    |
| Build and test tooling                    | Port          |       7 |     3 | A few lines each: job timeouts, a Windows build fix, a test time limit for slow machines, React in its own chunk.                                                                                                                                             |
| Tests that pin behaviour we also have     | With the code |      26 |     9 | No behaviour of their own. Take one when its code is touched.                                                                                                                                                                                                 |

### Phase 3: commands and pictures

| Theme                  | Decision | Commits | Clean | Why                                                                                                                                                 |
| ---------------------- | -------- | ------: | ----: | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pictures the bot sends | Port     |       3 |     1 | Belongs with the visual pass: a description on every picture, long words wrapped and not cut, a welcome card that uses the server's own background. |

### Phase 4: economy

| Theme                                        | Decision | Commits | Clean | Why                                                                                                                                                 |
| -------------------------------------------- | -------- | ------: | ----: | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shop shows a changed price before it is paid | Port     |       2 |     0 | Our shop already opens and already has two rows of tabs. What we lack is the guard against a price or a house that changed while the shop was open. |
| Lottery and heist robustness                 | Port     |       8 |     1 | One slot in memory per ticket, minutes of work for a big draw, and one server's failure stopping every other draw. No price or payout changes.      |

### Phase 5: database and hosting

| Theme                                            | Decision | Commits | Clean | Why                                                                                                                                                                                              |
| ------------------------------------------------ | -------- | ------: | ----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Calm behaviour when the database is away or full | Port     |      11 |     0 | Without it every job and request fails on its own and fills the log. A database on the same Pi will be away during each restart and restore, so this comes before the move, not after.           |
| Analytics that store less                        | Port     |       3 |     0 | Shardlens 1.4 keeps less on disk when it runs inside the bot, which is where it would share the Pi's storage. `bf41b183` stops a member's own typing mistake counting as a fault of the bot.     |
| A smaller, checked image                         | Port     |       1 |     0 | The build checks yt-dlp against its published checksum, leaves TypeScript out and writes log levels as words. Take those three. Leave their own calculator and figlet: ours work and are tested. |
| Setting up and starting the bot                  | Port     |       7 |     3 | Clearer start-up failures and a wizard that writes nothing until its last answer. Useful while moving the database, not before.                                                                  |

### Phase 6

| Theme                        | Decision | Commits | Clean | Why                                                                          |
| ---------------------------- | -------- | ------: | ----: | ---------------------------------------------------------------------------- |
| AI skills for the repository | Optional |       4 |     2 | Written for their layout. Worth another look once our own split has settled. |

### Not taken

| Theme                                       | Decision           | Commits | Clean | Why                                                                                                                                                                                          |
| ------------------------------------------- | ------------------ | ------: | ----: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Already here                                | Already have       |       4 |     0 | Ported in #67 and #74, or solved our own way: `1a5c3d2c` by our picker in #14.                                                                                                               |
| The same change committed twice upstream    | Skip               |       7 |     0 | Testify merged some branches twice. The other copy is in this list.                                                                                                                          |
| Casino                                      | Skip               |       6 |     0 | We removed the casino and handed the stakes back. It should not return on a server with children.                                                                                            |
| Their economy                               | Skip               |       1 |     0 | Job levels, pet income, bank interest and tools that never wear out. It would undo Stage 7, which was designed and tested for this server.                                                   |
| Partner and affiliate badges                | Skip               |       7 |     0 | Adverts for a hosting company.                                                                                                                                                               |
| Search engine pages and their website       | Skip               |      13 |     1 | Pages that sell Testify to people looking for a bot. Ours serves one community.                                                                                                              |
| Thumbs up on notices                        | Skip               |       2 |     0 | In the brief. It stores who pressed, for a number nobody needs.                                                                                                                              |
| Their owner Audit tab                       | Skip               |       7 |     0 | A second log of everything everybody does, by name. We already have Changes, cases, the audit channel and Shardlens. More personal data on a child-friendly server is a cost, not a feature. |
| Their ticket transcripts                    | Skip, borrow later |       4 |     0 | Ours are hosted, private and already in use. Two ideas are worth borrowing in phase 6: descriptions on pictures and keeping your place after opening a spoiler.                              |
| Status and Appearance as website pages      | Skip               |       3 |     0 | Moves two pages for the benefit of visitors who are not signed in. Large, and nobody here asked for it.                                                                                      |
| Old JavaScript bot's records                | Skip               |       3 |     0 | Repairs records left by Testify v1. As far as I can tell this bot started on v2. If it ever ran on the old JavaScript bot, tell me and this becomes a port.                                  |
| Their release, hosting and Docker Hub tools | Skip               |       5 |     0 | Ours already releases on a push to `main`. `TESTIFY_CONFIG_JSON` is for hosts with no files, and the Pi has files.                                                                           |
| README and docs wording                     | Skip               |       3 |     0 | About their README, which is not ours any more.                                                                                                                                              |
| Tidying: renames, moves, comments           | Skip               |      59 |     8 | Nothing a member, staff or owner could notice, and nearly every one conflicts. Take one only when a fix above cannot be read without it.                                                     |
| Version bumps                               | Skip               |      20 |     0 | Their version numbers.                                                                                                                                                                       |

## Phase 1.5 is my addition

The brief puts "the rest" under review one by one. There are 279 commits in it, too many to weigh
one at a time in a single session. I suggest themed batches, each its own pull request, between phase 1 and phase 2. The reason to
do it early is that the patches get harder to fit with every change we make, and phase 2 rewrites screens they touch.

It can stop after any batch. In order of worth:

1. Saves and signing in, which the application form in phase 2 stands on.
2. Moderation, locks and verification.
3. Tickets and mod mail.
4. Names and text, then posts that fail quietly and messages Discord refuses.
5. Prefix commands and typed amounts.
6. Music.
7. Dashboard: small fixes, backup, owner console, help desk.
8. Accessibility, then phones, then the loading and error states, in that order, because the last touches every screen.
9. Hardening and tooling.

**Decided by Alber on 24 December 2026:** batches 1 to 4 go between phase 1 and phase 2. Batches 5 to 9 wait, and are looked at
again in phase 6.

## Dependencies

Ours are the newer ones nearly everywhere (Mongoose, Vite, ESLint, React Router). Compared with v2.9.2:

| Package                        | Ours        | Theirs                 | What to do                                                                          |
| ------------------------------ | ----------- | ---------------------- | ----------------------------------------------------------------------------------- |
| `parse5`, under `@types/jsdom` | 7.3.0       | 8.1.1 or newer, pinned | Pin it as they do. Clears the 3 high reports and the failing audit                  |
| `hono`                         | 4.13.23     | 4.13.27                | Update within 4.13. Clears the low report. Version 5 exists and is a job of its own |
| `fastify`, under Shardlens     | 5.12.8      | 5.12.10                | Update with it                                                                      |
| `undici`, our pinned override  | 6.29.1      | 6.29.2                 | Update with it                                                                      |
| `@hono/node-server`            | 2.1.11      |                        | Done in #79: 2.1.13 has security fixes for bots behind a proxy, which ours is       |
| `@shardlens/*`                 | 1.3 and 1.2 | 1.4 and 1.3            | Phase 5, with the change that stores less                                           |
| `@types/node`                  | 26          | 24                     | Go back to 24, which is the Node version we run. Low priority                       |

The 17 moderate reports all come from `minimatch` deep inside Jest. They only run on a developer's machine, and the fix npm
offers is an older Jest, so they stay until Jest moves.

## Decisions

- **The split of `AGENTS.md` keeps our words.** Only the shape is Testify's. Sections they lack (icons, bounties,
  moderator applications) get files of their own.
- **Their `testify-*` AI skills are left out for now.** They describe their layout.
- **Economy: nothing that changes a price or a payout is in the port list.** The lottery and shop rows are about how money
  moves, not how much.
- **Their transcripts, audit tab and job levels are skipped** because we already have our own answer to each.

- **Phase 1.5 was tested with a real MongoDB but never against Discord.** What only a live server can show is in the pull
  requests.

## Open questions for Alber

1. Would a tool to correct a member's balance help?
2. Should anybody be able to look up an avatar in public again?
3. Did this bot ever run on the old JavaScript version of Testify? I assumed not, and skipped the commits that repair its
   records.

The [economy ideas](economy-ideas.md) are set aside, as Alber asked on 24 December 2026.
