# Changelog

What changed in each release of mangdroid. The newest release is first.

## 3.8.0

- **Staff levels count everywhere.** Closing mod mail, the word filter, raid protection, the link filter and the dashboard's Members,
  Bans, Warnings, Cases and Channel tools screens now accept a staff level in place of Discord's own permission, as the
  moderation commands already did.
- **Mod mail threads have a readable name.** New ones are named after the member, without the raw code of my icon in front.

## 3.7.1

- **Ban appeals follow your staff levels.** Whoever may unban, by staff level or Ban Members, can accept or refuse an appeal, in
  Discord and on the dashboard.
- **Ticket transcripts show headings and small print** as Discord does, instead of the `##` and `-#` they are typed with.
- **The ticket log says "Staff and the person who opened it"** can open a transcript, which was missing its "and".
- **A quieter audit log.** A command I tidy away myself is no longer posted as a deleted message.

## 3.7.0

- **One economy page instead of two.** The Money page is now part of Live economy: live figures first, and the daily books folded
  away at the bottom. Old links lead there. Somebody given only the Money page no longer sees either, because this one names
  members; give them Live economy if they should.
- **Where the money comes from, on the Live economy page.** How much of the new money came from work, heists, catches,
  scouting and the rest, and what it was spent on, for the latest finished day, 7 days or 30.

## 3.6.0

- **The audit log can use more than one channel.** Give a group of events, or a single event, its own channel, and send a test
  to see where each one arrives.
- **Buttons under audit log posts.** Look somebody up, read their cases, warn them, time them out or lift their ban without
  leaving the log.
- **Steadier moderation.** A softban always ends, and the check that you outrank somebody is never skipped when Discord is slow
  to answer.
- **Pay is saved together with its wait.** `/work`, `/beg` and the daily reward can no longer pay twice or start a wait without
  paying. The amounts are the same.
- **A faster dashboard.** Pages download less, you stay signed in while you use it, and an address that does not exist says so.
- **The weekly goal offers Team Player once.** It names the title only to members who do not have it yet, and shows just the
  mesos to everybody else. What it pays is the same.
- **A secret title has a shorter name.** Whoever has it keeps it.
- **Quieter logs for the owner.** Repeated problems are grouped into one line with a count.

## 3.5.0

- **A Live economy page on the dashboard.** What everybody has right now, which jobs, pets and houses there are, what was
  earned and spent each day, and a line of how the economy grows, refreshed twice a minute.
- **The Money page starts at a reset.** It counted the millions from before one as part of the new economy.
- **Giveaways can ask for something before somebody enters.** Choose up to 10 things, such as a level, messages sent lately, a
  role, time in the server, invites, a `/daily` streak or the answer to a question, and whether everyone needs all of them or
  any one. Use the new options on `/giveaway start`, **Who can enter** in `/giveaway edit`, or the dashboard. Giveaways already
  running stay as they are.
- **A giveaway for a pet really gives the pet.** Type a pet, a title or a colour by its name and I hand it over; before, only
  picking it from the list did. The answer to `/giveaway start` now says who hands the prize over.
- **`/give prize` works for somebody who already has a pet.** They get a **Collect** button and choose which one to keep.

## 3.4.0

- **Levelling can ignore a whole category.** Pick one in `/levelling ignored` or on the dashboard, and nothing in it earns XP,
  including tickets and other channels made there later. Voice channels can be picked too.

## 3.3.0

- **One word filter.** Slurs, swearing and your own words are now switches in one filter, with one set of rules for what happens.
  Lists you gave different rules keep them until you choose **Handle them alike**. Your saved settings stay as they are.
- **The word filter matches better.** A phrase of your own, such as `bad idea`, now works. Short words no longer catch the wrong
  ones: `ass` used to catch every `as`.
- **The audit log can ignore channels.** Choose channels or whole categories in `/audit-logging` or on the dashboard, and
  what happens in them is not logged. Deleting an ignored channel still is.
- **Anti-nuke alerts name the server** and list what was hit, such as who was banned or which channels were deleted.
- **Applications sit under their own server** in the dashboard's menu, with how many are waiting. Menu labels stay on one line.
- **Cases name the moderator behind another bot's action** when that bot's reason ends in `(by <user id>)`. The case still names the bot.
- **YouTube can use another connection.** Whoever runs the bot can set one for YouTube alone, and normal searches fall back to
  SoundCloud while it is down.
- **Missing help articles are back.** They were hidden when that connection's user name was the same as the bot's name.

## 3.2.1

- **Stash Finder can be earned for certain.** Digging up Mango's stash still gives it, and now so does your 50th scouting trip.
- **Team Player and Stash Finder survive a reset.** Whoever had earned one gets it back with their new account, and `/balance`
  offers to put it on.
- **The shop says "Not earned yet"** beside a title that cannot be bought. It said "Earned", which read as if you had it.
- **Only the roles you tick colour the rank card.** The button that added every role with a gradient is gone from Levelling,
  **Rank cards**, because it looked like the one that saves.

## 3.2.0

### Giveaways

- **Prizes the bot hands over itself.** Give away a title, a profile colour, a pet, an item or mesos, and the winners have it as soon
  as they are drawn. A winner who already has a pet chooses whether to swap it. Starting one asks Administrator, as `/give` does.
- **Give somebody a prize by hand** with `/give prize`, or on their page on the dashboard.
- **Enter with a button.** Press **Enter** on the post and only you see that you are in, with a button to leave again. The
  post shows how many people have entered and catches up every few seconds, so a rush of hundreds costs it one edit.
- **Change a giveaway while it runs.** `/giveaway edit` and the dashboard change the prize, the details, how many win and
  when it ends. Add 10 minutes or an hour with one press.
- **Schedule one for later.** `/giveaway start` takes `starts-in`, up to 90 days ahead, and the dashboard takes a date and time.
- **A fairer draw.** Everybody who entered and is still in the server has exactly the same chance, and nobody is passed over
  because Discord was slow to answer. A restart in the middle of a draw keeps the winners it picked.
- **Replace one winner.** `/giveaway reroll` can draw somebody new for one winner and leave the others, for 30 days after
  the draw, and never picks somebody it already drew.
- **Giveaways that were running keep going.** Everybody who reacted to one is still in, and it gains the button.
- `/giveaway end`, `reroll` and `delete` now call their option `giveaway` rather than `message-id`.

### Commands

- **`/permissions` is now part of `/user-info`**, as a fourth button. Typing `t?permissions` still opens it.
- **`/calculate` is gone.** Hardly anybody used it.

### Rank cards

- **A custom role's colours on the rank card.** Staff choose the roles on the dashboard, under Levelling, **Rank cards**, and
  whoever holds one gets its gradient on `/rank` and on both leaderboards. The card follows the role when its colours change.
- **A shop colour still wins while you wear one.** Take it off to show your role's colours again.

### Economy

- **An opening week after a reset.** Everybody who had an account before gets the title Old Money when they come back, and whoever
  plays in the first week gets Day One. `/balance` tells you and puts one on.
- **The economy guide is a section of its own** in the docs, with a page to a subject. It now covers repair kits, town
  contracts, first steps, pet trips and the titles you can earn. Old links still land on the right topic.
- **A new shop.** `/shop` opens on a front page with six parts: items, property, jobs, pets, looks and roles. Everything has a page of
  its own that says what it does, what it costs and what your wallet has left, before you buy.
- **Jobs are more than a button.** A Delivery Driver picks a road, a Programmer finds a bug, a Doctor matches the remedy, a new **Ranger**
  brings back catches and a new **Mechanic** makes repair kits, for their own tools or a friend's. It all happens on the shift's own
  card. 10, 25 and 50 shifts in a job each earn a title. You can change jobs once a day.
- **First steps.** `/quests` shows new members eight things to try, and each one pays by itself. Members who have done some already are
  paid for those too.
- **Four places to fish.** `/gather spots` has the pier, the pond, the river and the deep sea, with fish that come and go through the
  day and a collection to finish. `/gather repair` mends a rod or a rifle with a repair kit.
- **Improve your businesses.** A Coffee Shop, Supermarket, Restaurant or Tech Company can be improved twice, for a shift that starts
  early, cheaper items, cheaper pet food or daily quests you can swap.
- **Prestige counts your businesses** and its bonus now reaches property and daily quests too.
- **Your title and colour show on the leaderboards and the rank card**, not only on your profile.
- **The two dearest properties pay less.** A Mansion pays 700 mesos an hour, down from 900, and a Tech Company 1,300, down from 1,700.
- **Send your pet to fetch something.** `/pet trip` offers three places a day: padlocks one day in three, mesos on the others, and bait,
  fish, hunting catches or Mango Smoothies. You see what it would bring before you choose, and a rarer, well-kept pet brings more.
- **Town contracts** are jobs for the whole server, filled by playing as usual. The more people help, the more everybody gets: 500
  mesos for each of them, up to 7,500 mesos each.
- **Choose how you rob.** `/rob` now offers a quick grab that costs nothing if it fails, a normal try, or going big for about half
  their wallet with 1,000 of yours at risk. Only you see the choice.
- **Get it back.** Whoever is robbed is pinged with one try at taking the money back, for a day, even out of the robber's bank.
- **Bounties pay more and are easier to find.** A raid takes 10 to 15% of what the target has in their bank and wallet together, instead
  of 5 to 10% of the bank. Placing one posts a Wanted message with a button to open a raid, and never says who paid.
- **A raid's result says where the money came from**, also when the target had nothing to take.
- **One message each.** Getting your money back changes the robbery's own message, and a raid takes the Wanted post's place
  and ends in the same message.
- **A Money screen on the dashboard** shows what a server's economy holds, where its mesos come from and go, how that changes
  day by day, and whether the books match. It only shows totals, for days that are over.
- **Every meso is counted by where it came from or went**, added up for the whole server each day with no names and no list
  of who did what. The totals are kept from now on, and the Money screen shows them.
- **Money the bot is holding is counted too**: stakes, pots, the lottery and Mango's Stash, and what houses and businesses
  cost. Once a day all of it is counted for real, and anything that does not match is written down with its amount.
- **A raid cut short by a restart pays the same share to everybody**, instead of only the stake to whoever was still waiting.
- **Winnings and refunds always arrive.** If the bot stops while it pays out a heist, a raid, a bounty, the lottery or a find
  in Mango's Stash, whoever was not paid yet is paid when it is back, once.
- **What you put into a game is in there or back in your wallet.** If the bot stops while you join a heist or a raid, buy gear
  or a ticket, or place a bounty, you get the money back about a minute after it returns, unless you were already in.
  A ticket never ends up in a lottery that replaced the one you bought it for, nor at another price.
- **Selling catches cannot lose any.** The catch leaves your bag and the money arrives in one step.
- **Deleting your data holds while a game is finishing.** A lottery draw or a raid under way at that moment no longer brings
  your ID or your account back.
- **A transfer always arrives.** If the bot stops halfway through `/transfer`, `/give` or a robbery, the money is paid in when
  it is back, once.

## 3.1.0

### Economy

- **`/economy stats` shows your economy life at a glance**: what you are worth, your job, streak, pet, what you own and what
  it earns, with nothing shown for what you do not have. One button flips to your cooldowns and back. `/economy stats
user:` shows somebody else.
- **`/economy cooldowns` lists what you can do now first**, then the rest by how soon it is ready.
- **`/economy server`** has the server's totals. `/economy-info` is gone: everything about your account is under `/economy`,
  and its old names still work after the prefix.
- **Quick to type.** `eco` is your stats and `cd` your cooldowns, after the prefix. `pet`, `quests`, `lottery` and `bounty`
  on their own show their main screen instead of asking for a second word.
- **Nobody is told they have no account.** Balance, the shop, the inventory and the bank show zeros and where to start, and
  the first thing that pays you opens your account. `/economy create` and `/economy status` are gone.

- **Mango's Plantation.** Once in a very long while, `/gather scout` offers a fourth place. What happens there depends on
  Mango, who may send you home rich or with lighter pockets. What he takes goes into **Mango's Stash**, whose size is on
  `/economy server`, and somebody will find it.
- **Luck.** A Mango Smoothie from the shop makes better catches likelier for your next 10 casts or hunts. Luck changes
  fishing and hunting and nothing else.
- **A collection to fill.** `/gather collection` keeps every catch you have found and your biggest of each. Finishing a set
  gives a little luck for good. It starts with your next catch.
- **A goal for the whole server, every week.** Everybody's fishing, hunting and scouting counts towards one number, on
  `/quests goal`. Reach it together and everybody who made 10 trips can claim 1,000 mesos and a title.
- **Titles and styles.** Six titles and six colours to buy in `/shop`, and seven titles that can only be earned. They show on
  your profile and `/economy stats`, and change nothing you earn.
- **Heist gear.** Anybody in a crew can press **Buy gear** for up to 3 more points of success. It costs 5% of all the stakes
  together, never more, and nothing at all when the crew is already at the best odds there are.
- **The shop never charges a price you were not shown.** If a price changed while the shop was open, you see the new one
  first. Selling works the same way, and a job says which items it still needs by their names.
- **Sturdier lotteries and heists.** One server's broken lottery channel no longer holds up everybody else's draw, pausing a
  lottery cannot bring a deleted one back, and a heist whose message could not be posted gives the stake back.
- **A new account sends at most 100,000 mesos a day for its first week**, which `/economy settings` and the dashboard can change or
  turn off, and `/transfer` only pays people in the server, so a
  second account is no way to feed a first one.
- **Big prizes ask for Administrator.** A lottery's starting pot above 50,000 or treasure drops above 5,000 need it, as
  `/give` does. What is already set stays.
- **The legendary pet perk called Lucky is now Generous**, since it makes your daily bigger and has nothing to do with luck.
  What it pays is the same.

- **The economy guide is a small wiki now.** Four pages on the website say how everything works today: where to start, one topic
  at a time in plain words, the questions people ask, and the exact odds with a worked example for anybody who wants them.
  There is a part for server owners too. Every number is read from the bot, and screens such as the shop, a heist and your
  pet link straight to their own topic.

### Replies

- **Every answer looks like mangdroid.** They all take after `/balance`: the bot's own icon before the title, the one thing
  you asked for under it, room to breathe, then a row for each fact led by its icon. Titles are the same size everywhere,
  and a title without an icon of its own shows its command group's.
- **Staff records read the same way each time.** Warnings, cases, kicks, bans and timeouts show who, by whom, the reason
  quoted and what came of it, always in that order, with the ID in small print at the bottom. A member's own warning
  message shows the warning ID beside how many they have.
- **`/server-info`, `/role-info` and `/permissions` are easier to look things up in.** Server information keeps everything it
  had, in groups. Permissions are sorted into running the server, moderating, voice and chatting, each with what is allowed
  and what is not, and named as in Discord's own settings.
- **`/lottery info` has buttons that buy one ticket or ten** at the price they show, and **`/pet view` has Feed and Walk
  buttons**. A lottery with a very large number of tickets draws at once.
- **Pictures speak.** Rank cards, welcome cards, leaderboards and the joke pictures carry a description for people who use
  a screen reader, and a very long word wraps onto the next line of a picture instead of being cut off.

### Commands

- **`/help` starts with something to do.** A few commands to try come first for somebody new, with `/ask` at the top.
- **Fewer commands that repeat each other.** `/user-info` has the avatar and banner, `/server-info` says how many joined lately,
  and `/feedback bug` and `/feedback idea` replace `/bug-report` and `/suggest`. `/bot-stats-channel` is now
  `/bot stats-channel`, and `/bot-notifications` is `/bot notices`. The old names still work after the prefix.
- **`/member-count` no longer draws a chart**, so nothing about a server is sent to an outside chart service.
- **`/how drunk` and `/how high` are gone**, and so is `/verify edit`: `/verify setup` opens the same panel.

### Moderation

- **Moderator applications.** A server writes its own questions, or picks them from a suggested bank, and says who
  may apply. Members apply on the website with saved drafts, their weekly availability in their own time zone and
  picture answers. Staff review by staff level: each scores a rubric, votes and leaves notes the applicant never
  sees, and an admin makes the final decision, which can hand out a role.
- **Applying takes a few taps on a phone.** Tap the parts of the week you are around, or use "Weekday evenings",
  "Weekends" and "Copy to every day"; exact times are still there. The page says how long the form is, guesses your time
  zone, takes you to an answer that needs another look, and always says whether your draft is saved.
- **Reviewing applications is one short page.** The answers are on one side and one **Your review** card on the other: vote,
  comment and ratings under a single button, with everything that happened in one list below. Colleagues' votes and
  comments appear by themselves, and if somebody else decides first the page says so and keeps what you were writing.
- **Applications are where the work is.** They count in the server's inbox, the menu shows them only to people who review,
  with how many wait, and a server's Applications page opens on the list. Mark the hours your team needs cover, and
  each application says how much of them that person covers.
- **Building the form is quicker.** Start with a ready-made set, drag questions into order (or use the arrow keys), and see a
  preview that is exactly what an applicant gets. The page warns when a form is getting long, and a server that is new
  to applications is walked through setting them up. They can only be turned on once there is a question to answer.

- **Staff limits and suspensions count on the dashboard too.** Where staff levels are on, somebody who is suspended, or has
  used up their ten minutes of bans, kicks, timeouts or role changes, is told so there as well.
- **Handing out money or XP is written down.** `/give` and `/reset` show in the dashboard's Changes, with who ran them.

### Hosting

- **The database can live on your own machine.** `npm run db:local` sets MongoDB up beside the bot with logins of its own,
  `npm run db:move` practises the move with the bot still running and then makes it, and puts everything back if any
  step fails. [The guide](docs/database.md) has every step.
- **Nightly backups that are tried.** `npm run db:backup -- --install` makes one a night, restores it into an empty database to
  prove it works, and copies it to a second place. The owners get a message when one fails, the bot notices when they stop,
  and the owner console shows the last one. `npm run db:restore` puts one back, or beside the live data to look at.
- **Open it from your own computer** with MongoDB Compass over Tailscale: `npm run db:compass` prints the address, with a
  login that can only look unless you ask for the other.

### Fixes

- **Typed commands keep what you wrote.** A reason, a song title or a message is read to its end with its quotes and line breaks,
  `t?lock raid in progress` knows it is a reason, and a length such as `1h30`, a yes-or-no it cannot read or a channel that
  is not there is refused rather than guessed at. Where the bot cannot answer, nothing runs and it tells you why in private.
- **The dashboard is easier on a phone and a keyboard.** Long names wrap instead of pushing the page sideways, tab strips and
  docs tables scroll, the menu keeps your place, and charts and switches no longer rely on colour alone.
- **A backup or a copy shows what it would change before it changes it**, and a helper is given access by name.
- **The help desk finds the right article** for deleting your data, kicking and what the bot costs, and never waits more
  than ten seconds.
- **The website loads faster** on a slow connection, because the bot packs its pages before sending them.
- A link in a ticket's transcript can only open a web page or an email.
- **A heist or raid cut short always gives the money back.** If the database went away as one played, it blocked the next
  until the bot restarted. Now it is put right within twenty minutes.
- **Music behaves itself.** The bot leaves two minutes after the last person does, and comes back after its channel is deleted.
  Skip and Stop work on a song that is still opening, a song that breaks carries on where it stopped, and a loop of
  broken songs ends. `/play` no longer pulls the player out of somebody else's channel, says why a video was refused, and
  takes at most a hundred songs from one playlist. Losing the DJ role stops the player's buttons too.
- **A database outage is no longer a mystery.** While the database is away every command, button and form says so at once
  instead of leaving "the application did not respond", the website and its status page still open, and the word and link
  filters go on working. The bot picks up again on its own when the database is back. A database that is full says that too.
- **Setting the bot up says what is wrong in plain words.** A token or address pasted with a space around it is accepted, one
  with quotes around it is explained, and the setup questions write nothing until the last answer.
- **Delete my data tells the truth when the usage analytics are out of reach**: it says what is left and how to delete it later,
  instead of saying everything is gone.
- Shardlens is updated to 1.4 and writes less to the database, with `SHARDLENS_RAW_RETENTION_DAYS` to keep single events for
  fewer days.
- **"Ready to decide" counts right.** It counted an application as ready after a single vote; now it waits for as many as the
  server asks for. An interview vote is only offered where the server holds interviews, and changing a vote keeps what you
  first said.
- **Applying to be a moderator no longer loses answers.** Times that run past midnight are accepted, the page keeps your
  place and your typing while it saves, and it says when a draft could not be saved and why. "Add a time" never offers
  a time that is already taken.
- **Closing an economy account asks first** and says what goes. It waits until the account is a day old and nothing is
  cooling down, and an account opened again starts empty, with the achievements it was already paid for.
- **Money moves in one step.** A shop purchase or sale can no longer take the money without the goods, or the other way
  round, when the bot restarts in between. A lottery prize is paid once, and changing a running lottery keeps its pot.
- **A temporary ban and a permanent ban no longer affect each other**, and a temporary ban still ends when the bot
  restarts at that moment.
- **The link filter covers more of what members can post**, edited messages included.
- A typed command says when it cannot find the person, channel or role it was given, and does nothing.
- A command, button or suggestion asks for the same permission wherever it is used, and asks again on every press. A
  command that posts in a channel asks that you can post there yourself.
- Closing a ticket works even when its transcript cannot be drawn, and a very long transcript no longer slows the bot.
- Delete my data finishes when one of the records is unusual.
- **The dashboard keeps what you typed.** A refused save, a page that could not be read again or a sign-in that ran out no
  longer empties the form, and leaving with unsaved changes asks first. Two people saving at once both keep their change.
- When Discord is the one that is down, the dashboard says so instead of asking you to sign in again.
- **The audit log writes every kind of event it offers**: changed channels, roles, members, emojis and server settings,
  threads, invites and people joining or leaving voice. Before, ticking those did nothing.
- **`/lock` no longer locks the bot out**, so a typed `/unlock` or `/clear` still gets an answer in that channel.
- A moderation action says what really happened: when somebody else got there first, when the bot may not lift a ban, and
  when there was no warning to remove. A ban given by a warning tells the member where to appeal.
- A young account that leaves and rejoins keeps the longer timeout a moderator gave it.
- Picking from a one-role menu always swaps the old role out, and an old open menu no longer removes a newer role.
- `/add` asks for Create Expressions, as Discord does, and says when the server has no room or the file is too big.
- Verification can be set up one choice at a time on the website, and a second code lasts its own fifteen minutes.
- **Turning tickets off keeps their set-up**, and tickets already open can still be closed. Editing the wording of tickets
  that are off no longer turns them on.
- A ticket whose channel was deleted by hand no longer stops its owner opening another, and pressing Close twice files one
  transcript.
- **Forwarded messages keep their words and files** in transcripts, mod mail, the starboard and the audit log.
- **The word and link filters cover more of what members can post.**
- A mod mail conversation stays open when Discord cannot reach its thread for a moment.
- `/create thread` adds whoever made a private thread to it.
- **Names show as they are written.** A name with stars, underscores, brackets or dollar signs in it no longer turns bold,
  becomes a link or loses a letter, in every message the bot posts.
- **The bot says when it cannot post in a channel you choose**, naming the permission it is missing, on the website and in
  Discord. Panels warn when the channel they already use has stopped working.
- **Turning welcome messages off keeps their wording and picture** for when they are turned on again.
- Sending yourself a test greeting no longer puts the wording you are still trying out live, and an announcement's
  preview and test look exactly like the real post.
- Several people writing at once leave one sticky message, count in order in the counting channel, and cannot slip past
  the wait between ideas. Pressing Post twice posts one role menu.
- An invite is credited with everybody who joins together, and never with somebody else's member.
- Join-to-create still opens a channel when its category is full, and voice counters stay right after a restart.
- A role list, level reward or ignored channel can be saved again after something in it was deleted in Discord.
- Giveaways answer when Discord refuses them, and say they are still loading just after a restart.
- A panel can no longer grow past what Discord accepts, which used to show as "Something went wrong".
- An emoji made of several, such as a family or a flag, stays whole when it is typed on the website.
- **Security.** Sign-in, slow connections, downloads and what the bot writes in its logs are all stricter.
- Heist buttons only ever act on the heist in the server they are pressed in.
- A number too large for Discord is refused in typed commands too.
- A member on a heist cooldown can join somebody else's heist again.
- `/ping` and `/bot uptime` are now one `/bot status`.

## 3.0.0

The first release as mangdroid. It is a major version because the casino is gone and some commands moved (see
**Moved and removed**). Every existing record is kept: old economy accounts are converted the first time they are
read, and nothing has to be wiped.

### Reliability

- Every command, button and menu now answers Discord within its three seconds, even when the database is slow, so
  "The application did not respond" should no longer appear.
- Discord's own hiccups are logged as warnings and never reach the error channel. A moderation case says whether
  the member's direct message arrived.
- Settings that are read on every message stay fast while the database is briefly unreachable.
- The verified role now decides who is verified, so a member who rejoined without it is no longer told they are
  already verified. Each server chooses whether a returning member verifies again or gets the role back as they join.
- A heist holds each stake from the moment somebody joins, so a restart can no longer lose or duplicate one.
- Passive income is paid on the hour, and one bad pet record can no longer stop it for everybody.

### Moderation

- **Word filter.** Slurs are blocked in every server by default. Profanity and a server's own list of words can be
  switched on, each deleting the message and warning the member. An optional matching Discord AutoMod rule catches
  messages before they are posted.
- **Anti-nuke.** A watchdog contains anybody who bans, kicks, deletes channels or roles, makes webhooks, or adds bots
  faster than the server's limits. It also raises a server-wide alarm when two people act at once, and offers a
  health check. Undo puts back what was removed from hourly snapshots, either on an admin's press or automatically if
  the server turns that on. The server owner and the trusted list never trigger it.
- **Staff levels.** Servers can give staff limits per person, require a second staff member to approve chosen
  actions, and suspend a moderator.
- **Cases for moderation done outside the bot.** Bans, kicks and timeouts made in Discord itself are read from the
  audit log and numbered as cases too.
- **Tickets.** Staff can add or remove a member or a role with a picker or `/ticket add` and `/ticket remove`.
  Transcripts are now hosted on the bot's own site and open in the browser.
- **Audit log media.** Attachments, stickers, voice messages and GIFs are named in the log. A bulk delete comes with
  a file listing every message deleted. Servers can opt in to keeping short-lived copies of deleted pictures in
  memory, never on disk.

### Economy

The full details, with every number, are in [the economy guide](docs/economy.md).

- **Rebalanced.** Pay, cooldowns and odds were tuned with a 90-day simulation of 500 players. `/beg` stops paying
  once you are rich, job levels count, heist odds are fairer, property pays for up to 24 hours away, and selling a
  property back returns 60% of its price, or all of it within 30 days. Existing accounts are converted: Bank
  Upgrades are refunded into the bank and job levels catch up with shifts already worked.
- **Gathering.** `/gather` lets you fish, hunt and scout with tools that wear out, keep a bag, and sell what you find.
- **Pets.** Pets have new furry species (old pets keep their identity and are shown under the new names). A
  well-cared-for pet boosts pay by 3 to 30%, gains perks, helps on heists, and rare pets pay an allowance.
- **Quests.** `/quests` gives three daily quests picked from what you can actually do. It also has 17 achievements
  and prestige levels that add 5% each.
- **Bounties.** `/bounty` pools money on a rich member, and a crew can raid their bank. A Vault Lock from the shop
  protects against a raid.
- **More per-server rates.** Servers can now set pace, passive income, gathering, pet strength, quests and a bounty
  switch, beside the existing pay and XP rates.

### Look and branding

- The bot is now called mangdroid everywhere a reader sees it, with its own icon, banner, website and support server.
- Each server theme colour is explained and previewed before it is picked.

### Moved and removed

- **The casino was removed.** Any stake it still held is refunded the first time the bot starts, and its records are
  kept. `DISABLED_FEATURES=casino` is still accepted.
- `/deposit` and `/withdraw` are now `/bank deposit` and `/bank withdraw`, and `/cooldowns` is now
  `/economy-info cooldowns`. The old names still work as prefix aliases.

### For hosts

- Merged upstream Testify 2.5.5.
- New settings: `AUDIT_MEDIA_MAX_MB` caps the memory used by audit log media copies.
- The bot registers 100 commands, which is Discord's limit.
