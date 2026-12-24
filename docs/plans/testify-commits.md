# Every Testify commit since the fork, and what we do with it

The list behind [the plan](next-release.md). It holds the 509 commits, merges left out, between Testify v2.5.5 (`0b3dcb18`)
and v2.9.2, each filed once under the theme that decides it. The reasons are in the plan.

To read one, fetch the upstream tag into this repository first:

```bash
git fetch https://github.com/Kkkermit/Testify.git refs/tags/release/v2.9.2:refs/up/v292
git show 6a83ecb6
```

A tick means the patch still applied to `develop` as it was on 24 December 2026. That says nothing about whether it is right for us.

## Split of `AGENTS.md`

Port · phase 0

- `f6be2c65` Split AGENTS.md into a short core and one conventions file per topic

## Dependency fixes

Port · phase 0

- `ae8c3bf4` Move hono, undici and fastify past the advisories that failed the nightly Snyk scan
- `21bcf2f5` Took fastify 5.12.10, which releases a stream the 5.12.9 Snyk advisory leaks
- `21a000e5` Pin parse5 to the release that fixes its denial of service

## Money printed or lost

Port · phase 1

- `6a83ecb6` Take the lottery pot before paying its winners ✓
- `3b282862` Keep the lottery pot when its settings change ✓
- `36e47518` Refused a typed number past what Discord takes, which let t?give hand out 1e300
- `fd303460` Pay an account that was deleted mid-payout rather than answering nothing ✓
- `78c9e0e8` Took the heist's server from where its button was pressed, not from its custom ID
- `7cf49384` Closed an economy account only after a day and its cooldowns, so reopening cannot print money
- `1cbe77f8` Charge and deliver a shop buy in one update, and pay everybody past one failed account

## Security list from the brief

Port · phase 1

- `f1afd596` Refuse a sealed token whose GCM tag was cut short ✓
- `bd63cf7b` Key a session's rate limit bucket on a digest, not the whole cookie ✓
- `b22edc4d` Keep a failed sign-in callback from signing the browser out, and end the old session on a new one
- `747d5d5f` Name a dashboard session by its unique username so nobody signs changes as another
- `9780b880` Keep nested env files out of the image and guard workflows against injection
- `98e8661b` Show no part of an unescaped database password in the address the bot prints ✓
- `0274778d` Download a picture someone named only from a public address, never the host's own network
- `85680f0f` Guard the global command toggles and cap slow dashboard sockets
- `4866c196` Stop a hostile ticket message freezing the bot or breaking its transcript
- `391504ab` Hold a channel's own permissions to that channel, so they cannot lock others or give roles
- `6cd59da3` Hide the database login of a connection string that names several hosts
- `65d26f14` Never name a hidden channel in an error, and ask for Embed Links in the log channel

## Softbans and permanent bans

Port, added to phase 1 · phase 1

- `a3baf663` Keep a softban's end apart from a permanent ban, so its expiry never lifts one
- `00c3683f` Lift a softban even when the bot restarts halfway through the unban ✓
- `600f695e` Keep one end for a softban two moderators give at once
- `bf5aeace` Keep one softban however two given at once are saved

## Link filter gaps

Port, added to phase 1 · phase 1

- `9455e641` Ran the link filter before prefix commands, which let any command carry a link past it ✓
- `5526fc69` Keep links out of edited messages, and out of what a member has a command post
- `f7d8f125` Warn once for a link edited into a message, not again when Discord adds its preview

## Permission checks that are missing or asked once

Port, added to phase 1 · phase 1

- `0481c73a` Asked Manage Server again on every press of the audit logging panel
- `8b4f7e6c` Refused the pause, the blacklist and a switched-off /ticket on the ticket panel's button
- `142f8027` Ask Moderate Members to change the warning punishments, as /warn punishments does
- `7648922b` Asked whether the presser is an owner on every page of the server list ✓
- `337d3d1e` Post only where the person who named a channel could post themselves
- `aa44d75d` Suggest nothing to somebody who may not run the command they are typing
- `2910157a` Keep a log out of a channel whoever picks it cannot post in ✓
- `ed896e85` Show where the music programs are installed only to the bot's owners ✓

## Secrets in logs and error posts

Port, added to phase 1 · phase 1

- `9fdf0e35` Redact secrets inside log values, error posts and eval output
- `aaa66470` Scrub secrets from the start-up failure box and its stack
- `c5a3016e` Leave ordinary words after Bot or Bearer in a log line unredacted

## Prefix commands with a target nobody can find

Port, added to phase 1 · phase 1

- `b9e3d30d` Refuse a person, channel or role a prefix command cannot find instead of ignoring it
- `1beceff8` Refuse a prefix command's person, channel or role that matches nobody
- `55c90952` Refuse a length with other words in it, so a typed slowmode cannot land on the wrong channel

## Bounded downloads

Port, added to phase 1 · phase 1

- `8920a159` Bounded what /add downloads, so an address or upload cannot run the bot out of memory
- `5a6106ee` Linked mod mail attachments past 10 MB rather than downloading them to send on ✓

## Delete my data on odd records

Port, added to phase 1 · phase 1

- `8aa7d099` Delete my data no longer fails on a warning without edits or a draw without winners ✓

## Two people on one screen, and lost typing

Port · phase 1.5

- `22ee2d58` Let an undone delete's key go once it is sent ✓
- `b45be40b` Open only a granted screen's half of the tuning record
- `845eb961` Key a waiting take-away of access by server and word its notice
- `ba309081` Forget cached toggles and prefixes on write so two saves cannot cross
- `267818a4` Ask before leaving unsaved treasure, lottery and casino edits
- `2128fab6` Read the key again after optimistic writes answered out of order
- `15c467c5` Keep both changes when two people save the same dashboard screen at once
- `3798adf2` Say when a session has ended and stop a save waiting for ever offline
- `08304dd8` Read numbers again when a screen is opened rather than after thirty seconds ✓
- `d3f56c17` Keep a half-typed form on screen when only a re-read fails
- `f9839a83` Keep what was typed when a member action fails ✓
- `42c81ebd` Ask before leaving a page with an unsaved message on it
- `267d6055` Ask once about unsaved changes when two parts of a page have some
- `b6fc2ce6` Wait for tags to be taken out of a message rather than saving it cut short

## Signing in when Discord is down

Port · phase 1.5

- `27f4dcdd` Answer Discord refusing the bot a permission as a 403 to fix, not a server error
- `cc66627b` Say why a sign-in failed instead of showing raw JSON or nothing
- `1f7cb838` Say on the dashboard that Discord is down or a channel is gone, and name it
- `e564fcb0` Keep people signed in to the dashboard while Discord is down ✓
- `b14e2888` Log a refusal an API route chose as a refusal, not as an error

## Typed deposit and withdraw amounts

Port · phase 1.5

- `b23d7aa7` Let people type their own amount to deposit or withdraw, and refuse one like 5k outright

## Moderation says what really happened

Port · phase 1.5

- `798e774c` Refused to lift a timeout that had already run out instead of recording a case for it ✓
- `6976d6d0` Show only Discord's own refusal when a rename fails, never another error's words ✓
- `10410ca1` Ask the bot's own permission before a member rename or a ban, not halfway through
- `fa1e8fb6` Count every event when the audit log records them all
- `849de25d` Stop a long reason or word breaking a command
- `c286275a` Treat a name, reason or message made only of spaces as left out
- `f2a33dc9` Write every kind of event the audit log offers, and why a member was banned
- `d24d9d9a` Say when there was no warning to remove, and show a warning's newest edits
- `e0252c8f` Say what a moderation action really did, and where to appeal a ban a warning gave
- `069e7687` Refuse to lift a ban the bot may not lift, instead of saying it was lifted
- `5b9bee3a` Leave a moderator's longer timeout alone when a young account rejoins ✓
- `de9f32ff` Post a message report once when it is sent twice ✓
- `108482d2` Say when a server has no room for another AutoMod rule ✓
- `74a45db1` Ask for Create Expressions to add an emoji or sticker, as Discord does
- `8df598cd` Count the members a warning search found instead of reading every name ✓
- `de2de191` Drop an unused answer and the assertions on a matched ID

## A lock must not lock the bot out

Port · phase 1.5

- `7bf89710` Run a typed /unlock in the channel a lock stopped the bot writing in
- `8d9474a5` Keep the bot able to write in a channel it locks, so typed commands still run there
- `4abb4645` Say why a lock keeps the bot able to write
- `8b1a4884` Run a typed unlock in a locked channel, and swap every role in a one-role menu

## Verification for people who come back

Port · phase 1.5

- `429ed75d` Give a verification code asked for again its own fifteen minutes ✓
- `63a925f0` Let members who rejoin verify again and keep a half set up panel usable
- `15b66f0e` Let verification be set up one choice at a time from the web
- `320e5178` Let a verified member who left and came back verify again

## Tickets

Port · phase 1.5

- `1fc15b37` Let the bot into the tickets it opens and forget one whose channel was deleted by hand
- `65d83333` Keep the ticket set-up and open tickets working once tickets are turned off
- `99a0e568` Let whoever makes a private thread see it ✓
- `0fd256d1` Reuse the ticket panel already posted when tickets are set up again after being off
- `b17b01ae` Open a ticket past one the bot cannot see, and keep tickets off while they are edited

## Mod mail and forwarded messages

Port · phase 1.5

- `8f45d606` Keep a mod mail conversation open when its thread is briefly unreachable
- `e049192c` Keep the words and files of forwarded messages in transcripts, mod mail and the starboard
- `139a8b61` Find a mod mail conversation by its thread through the index ✓

## Music

Port · phase 1.5

- `dcb837b0` Ended a looped queue whose tracks keep breaking instead of downloading them for ever ✓
- `8716fa22` Moved on from a looped track that was skipped or given up on instead of replaying it ✓
- `4db1d15e` Made Stop drop a track still opening, and leave no flag to end the next queue early ✓
- `54df0580` Made Skip pressed while a track opens skip that track instead of letting it start ✓
- `fcdb0b7b` Hold a voice channel's chat to the posting check like any other ✓
- `fbf2468e` Refused /play from another voice channel while the player is busy instead of moving it ✓
- `6ef47bf9` Open a music session only once a search has found something to play
- `1c835ef1` Show a track's title and artist as text in the music panel
- `3fcbc7fa` Say why an age-restricted, rate-limited or unstarted video was refused ✓
- `5ff0cdee` Limit playlist links, clean titles and ask yt-dlp once for each song
- `cbdffc44` End a music session with its voice channel and leave one nobody is in
- `5ca01c6e` Resume a broken track where it stopped and hold a paused one's new volume
- `d85c2255` Refuse a channel the bot cannot join and answer with why a song was skipped
- `8c06b088` Stop the player when music is switched off and check DJ roles on every press
- `b288363a` Page the music queue from the page it shows and say what Previous did
- `d4136f26` Limit how many song searches quick typing in /play can start
- `13758123` Clear up after a song that is skipped before yt-dlp has finished with it

## Prefix commands read what was typed

Port · phase 1.5

- `51ebfdac` Read a prefix command's free text to the end, and took no word for an attachment ✓
- `35452913` Let a prefix command's name alone reach its own run, as the loader and docs promise
- `630ba92d` Answered a prefix command whose message was deleted, and kept t?clear off its own message
- `54d29678` Refuse to load an alias that shares a command's name in either order ✓
- `d99fb952` Point the too-many-commands error at the file that really groups subcommands ✓
- `fa70d792` Run no prefix command where the bot cannot answer, and say so in private
- `d9dad276` Refuse a negative or endless length of time and hold a giveaway to 30 days ✓
- `df5b81ab` Describe /prefix as the one panel it is, and every dashboard language
- `c4c88edc` Say which subcommands need a permission in the command list
- `304bec05` Show a prefix with a backtick in it as it is typed
- `3b30ddc5` Keep a prefix command's quotes, spacing and line breaks in free text
- `26a11d6a` Say which role a prefix command is missing, not that it cannot be found
- `74153f4a` Refuse a length such as 1h30 rather than read it as one hour ✓
- `994dee57` Refuse a text prefix made of characters nobody can see ✓
- `1012baee` Take a typed reason with no channel before it, and refuse an unreadable switch or length

## Names and text shown as they are written

Port · phase 1.5

- `b1052ae2` Strip the Arabic letter mark and other invisible format characters ✓
- `0a6c7324` Write typed names into the program report as text, not markdown ✓
- `ab29f961` Stop a name drawing a link, a heading or a list in the bot's posts
- `650b94b4` Strip a typed tag however many times it was encoded ✓
- `662219ea` Keep embeds within what Discord takes and show a Minecraft server's words as text
- `ab1cb163` Escape every link in a name and the server's name in a held account's note
- `32fd082e` Show members' own names as text on the user card and compatibility check
- `e6ae43c3` Say that names and remote text are shown through escapeMarkdown
- `d95b9638` Escape server and member names in idea, appeal and invite posts
- `2cff0728` Keep links, joined emoji and ampersands as they were typed
- `de8b53c8` Say why a notification with HTML in it will be changed ✓
- `5f6cfdef` Show names with Markdown in them exactly as they are written
- `92674fcd` Keep dollar signs in the name of a member's own voice channel ✓
- `0d20b9a6` Say that HTML has to be taken out rather than asking for another try ✓
- `5ebb53be` Write names with dollar signs in them as they are
- `b771083a` Show names with Markdown in them as written in the shop and in a missing account's refusal
- `0161f21d` Show a role's name as written when it cannot be handed out
- `f12a3fd5` Show a role's name as written when a member picks it from a menu

## Posts that fail quietly

Port · phase 1.5

- `b9a12054` Erase a person from the giveaways held in memory
- `3bb5ccea` Keep a shared birthday when Discord fails for a moment ✓
- `8ca7ae6d` Kept the DM log's reply confirmation in Discord's limit so a sent reply is not reported failed ✓
- `6e68e838` Retry a scheduled post whose channel Discord briefly failed to fetch ✓
- `630b1fac` Page the join-to-create sweep past channels it cannot close yet ✓
- `9a22b5e0` Judge a counted number again when another one moved the count before it was saved ✓
- `47e0eca5` Judge a thread by the age restriction of the channel it is in
- `c29f207d` Leave people who deleted their data off the invite board ✓
- `a717ffe7` Fill greeting placeholders once and keep the post to one message
- `a69e2c5f` Claim the idea pause and the auto-responder cap in the write that checks them
- `ac8cbdd0` Report a starboard repost that fails to update for any reason but a deleted one ✓
- `42b32cbe` Stop message handlers posting where the bot has no permission to
- `a00576db` Send a member a test without putting the untried draft live ✓
- `fbc892bc` Refuse a channel the bot cannot post in when a dashboard screen saves it
- `b0aa9677` Never turn link removal on because somebody only chose who may post links ✓
- `0acc2aa5` End guessing games where the bot cannot post, and take Pokémon names as people type them
- `4bdbcf93` Answer when a giveaway cannot be posted, and check its reaction first
- `04f0e41f` Check the permissions a post needs when its channel is chosen
- `89631323` Open join to create channels outside a full category and offer a new lobby once it is deleted ✓
- `54ade8ac` Leave one sticky message at the bottom however many people write at once
- `1a9cc709` Post a role menu once when Post is pressed twice
- `7d8cab8b` Count numbers typed at the same moment in order and reset a goal lowered below the count
- `a5c6961e` Warn when level-ups cannot be announced and ignore threads of an ignored channel
- `28184fb0` Count every bot in the voice counters after a restart and rename them once for a crowd ✓
- `12cf9f19` Refuse a poll with an invisible question ✓
- `a0bc0c84` Keep the greeting when welcome messages are turned off
- `c154fa53` Preview an announcement and send its test as it will be posted
- `8cab592d` Keep a role added to a menu after somebody opened its picker ✓
- `f36edf9f` Impersonate without downloading the avatar, and say when a name is not allowed ✓
- `35909614` Credit an invite with everybody who joins together and never the wrong one
- `15014b5a` Drop a deleted role from a role list when the dashboard next saves it ✓
- `7eeff8c8` Show the member count when the chart service is down ✓
- `da435488` Say giveaways are still loading in the first seconds after a restart
- `2580a6f5` Save levelling lists that still hold a role or channel deleted in Discord

## Messages Discord refuses

Port · phase 1.5

- `da9deff1` Refuse rows and messages Discord would, and shorten the two panels that outgrew it

## Backup and copy between servers

Port · phase 1.5

- `9e95fb70` Read a backup naming a channel toString without the page crashing ✓
- `7a3e4022` Refuse an empty save, and name every change it made in the audit log
- `db7a9745` Match a copied setup's channels by what they are as well as their name
- `3ba8ff58` Bring nothing from a backup for a lottery its server never set up
- `8b1452b6` Show what a backup or a copy would change before it is applied
- `f325dc41` Name the channels in a list of changes ✓

## Accessibility

Port · phase 1.5

- `6788b690` Scroll quick search's highlighted result into view ✓
- `5c7eaf65` Keep the mobile drawer's focus in it and hand it back on Escape ✓
- `2723e485` Give a docs page that does not exist its level-one heading ✓
- `21c6e43c` Let a keyboard scroll the docs' wide code samples and tables ✓
- `043df2af` Group the hourly counts the insights chart reads out ✓
- `483cc85c` Group leaderboard ranks and idea votes like every other count
- `3fed1d1e` Raise the dashboard's button, border and warning colours to AA contrast
- `7277db67` Announce each new page and keep the drawer's focus inside it
- `503b77c2` Show charts, switches and selection without relying on colour ✓
- `47214902` Keep keyboard focus when a control is replaced by the next step
- `07da867f` Tie each form problem to its field and announce it
- `45cdf169` Mark English content as English, and let the example conversation be paused ✓
- `ea60cab5` Announce what a search found and what a run answered
- `1714eec8` Titled a screen outside somebody's access as such rather than Servers ✓
- `61f04837` Let the undo time run while the pointer rests where the button was
- `3b078ad0` Keep quick search open while a Japanese word is being typed
- `72293346` Count people and bots without a wrong plural ✓
- `a1fbe282` Give focus back to a control once its save has finished
- `602e3a69` Keep the keyboard's place after an undo, a new page and a closed server
- `a6883319` Open a tile's explanation on a tap ✓
- `34a4e06f` Say in words whether an AutoMod rule is on
- `11051684` Leave the Help box's keys to an input method that is composing
- `81581376` Put a guide's headings in order
- `b9dbf4d6` Outline buttons in forced colours and wrap a long role name
- `2db3bf3c` Name an error page in its title and announce a screen that crashed
- `b8bfdb5e` Keep focus in the pager when the page reached disables the button pressed
- `9286ce86` Keep focus in a field after its save and stop a trailing space reading as unsaved
- `1057c362` Say when somebody is blocked in the owner console and keep focus in its form
- `dc43dd14` Never scroll back to a field when a slow save gives it focus
- `70847a40` Keep focus on the page after a deletion made by mouse is undone by keyboard
- `6f71c834` Say when focus is given back quietly and what counts as an unsaved field

## Phones

Port · phase 1.5

- `88b2e107` Let a role menu's long role names shrink on a phone ✓
- `646ab5e7` Wrap a long member name on the member and warnings pages ✓
- `9535add8` Keep a long name from widening the insights cards past a phone ✓
- `f3e5c972` Wrap a long username in a ban appeal's heading ✓
- `e0b4b0c5` Sweep screens with every Discord name at its longest
- `d8677a2d` Wrap Discord names at their longest rather than scrolling the page sideways
- `2f8eeda3` Keep a long embed field from the command runner inside a phone's width ✓
- `973c5a45` Scroll buttons and wheel scrolling for tab strips wider than the screen
- `bf172233` Coloured the phone browser's bar as the page in both themes ✓
- `7c565b73` Stop iOS blurring the header, and keep the partner in sight in the phone menu
- `317b72c3` Size what covers the screen by what shows, not by what iOS lays out
- `baf311bc` Fit the menu, dialogs and undo message to what an iPhone shows
- `35f9e750` Kept the phone menu's close button clear of the account picture
- `eb988e94` Let long names and labels wrap where they were cut or pushed a notice off the screen ✓
- `28c6004b` Made fields as tall as the buttons beside them and lined up fields with a hint
- `2eafeb8f` Kept paragraphs to a readable width on wide screens
- `05fc2ac1` Made docs tables, code and the page list readable on a phone
- `b256b737` Evened out the gaps, borders and alignment of headers, tab strips and panels
- `b6d851d7` Wrap text a narrow or zoomed screen cut off
- `9fef9814` Kept long names inside the full sidebar, with the server switcher's arrow in view ✓
- `14fe3109` Gave a command's name and switch room on a phone, where they lay on top of each other ✓
- `39f27a59` Kept rows with a name and a button from squeezing the name to a letter a line
- `b2755f8a` Kept number tiles in a row the same height, and short words whole on narrow screens
- `1e9e02f0` Let long words fit tiles, swatches and tables on the narrowest phones
- `a50c3360` Gave audit entries, top inviters and the changes filter room to line up
- `798b52ee` Gave the owner table server names room, with one figure beside them until wide screens
- `d8151d46` Let number tiles take a row each where long words or enlarged text need it
- `06f37608` Kept the site header, feature list and rows on the screen with text at 200%
- `2f4c6eed` Stretched number tiles to their row rather than to the whole block
- `8b5074c6` Wrapped a long bot name in an empty state instead of pushing the page sideways ✓
- `59760991` Kept the leave dialog's buttons in reach on a short screen with large text ✓

## Loading, empty and error states

Port · phase 1.5

- `3ecbfe1a` Stop the page flashing unstyled on load, and the servers page crashing
- `e8f55995` Give every screen a loading, empty and error state, and show one while the app starts
- `35f8396b` Hold every screen still while it loads, and fit phones at 200% text

## Dashboard, small fixes

Port · phase 1.5

- `a0e1c0b6` Share the status report being built with every request waiting on it ✓
- `0314ec65` Leave a switched-off feature out of the overview, inbox, week and channel map ✓
- `156d0d90` Translate the owner console's screen names and a reply preview's missing mentions
- `bd6643a0` Offer the invite on an empty server list and notice the bot once it is added
- `b9f8e8dc` Say in plain words what is wrong with a setting
- `df919bcf` Leave out a help article whose every command is switched off
- `5dad3c81` Spend no source files and log no warnings while GitHub limits the bot
- `ffb2da8f` Show the bot as down on the status page once it has lost Discord
- `43b4ee6f` Leave the bot's own name out of the Help page's suggestions
- `6e3ae743` Say the dashboard is off instead of an error on a website-only copy
- `2967a5e9` Open a docs or legal page at the heading its link names
- `05039ea1` Offer the home page on the not-found page, not only the sign-in
- `0f245893` Name somebody who has left or been banned on their page
- `894c21a5` Pick a helper by name when giving them dashboard access
- `06c48440` Say which numbers a form accepts instead of leaving its button to do nothing

## Owner console

Port · phase 1.5

- `56253c5b` Show the error /eval was given and keep its output in one block
- `ebbe9eff` Record leaving a server only once Discord has let the bot go
- `61c17208` Give unblocking somebody an undo, and count the whole blacklist
- `cdf8ae02` Send one rename when the owner presses Rename twice ✓
- `1c9a6333` Draw a command run from the console as Discord would show it

## Help desk

Port · phase 1.5

- `e219c4af` Link a docs page's Markdown only to addresses that work outside the repository
- `3890e40a` Answer a help question that holds the word constructor ✓
- `172ec4a7` Answer deleting data, kicking and price with the right help article ✓
- `7065f9c6` Build the help catalogue once rather than for every guide page ✓
- `62287891` Answer a help question from search once the model is ten seconds late ✓
- `dd9b4933` Warn in the log when the help desk's model starts failing

## Small hardening

Port · phase 1.5

- `ee3ad923` Keep a link preview's address on this site for a path starting // ✓
- `343f9481` Mark a missing or refused file as never to be cached ✓
- `9be6483b` Count an IPv6 caller's requests by its /64 rather than each address
- `54c38106` Point script links in a ticket transcript nowhere
- `aa367ea7` Refuse a dashboard address with a login, query, fragment or script scheme
- `617f7aab` Share a member count still being read, so a burst is one gateway fetch rather than many ✓
- `cca2a8ad` Bound each shutdown step so one that hangs cannot skip the rest
- `376660f3` Remember who is not in a server, so a stranger reloading its pages is not a Discord request each time
- `85aafcf9` Leave .env readable by its owner alone when the secret script writes it ✓
- `50c8871b` Pass straight on when requireGuild has already admitted the request
- `26cad37d` Send /index.html to the home page instead of the unfilled file
- `a6487e39` Gzip the website's pages and assets

## Build and test tooling

Port · phase 1.5

- `d11d3b00` Give every workflow job a timeout so a hung run fails within minutes
- `4b42a9f8` Lint and formatting skip the separate checkouts a coding agent makes
- `586be6d2` Keep the fixture server up when a client drops a request mid-body ✓
- `856b6a8b` Give the dashboard's coverage threshold its own root config so npm test stops warning
- `44864614` Give React its own chunk so the vendor chunk stays under Vite's size warning
- `e91d9ee1` Build on Windows, where npx could not be started ✓
- `62c60827` Give a slow machine twenty seconds for each dashboard test, as the bot's tests have ✓

## Tests that pin behaviour we also have

With the code · phase 1.5

- `b0682094` Pin the per-server cooldown, its expiry and the gates checks.ts left untested
- `9210cca9` Pin quoted phrases, trailing reasons and the prefix's option readers ✓
- `797844e8` Hold a channel named in a list to being visible to its person ✓
- `4db77f16` Prove a refused write re-asks for server access instead of sleeping ✓
- `f9a51e80` Pin the API client's headers, paging's slices and a blank remembered name ✓
- `91c6f570` Reset the status, health, timing and help desk caches between tests
- `2ffb4d82` Give the switched-off feature test a typed default
- `915535c8` Type the member in the goodbye length test
- `b149d8fd` Format the absent member test
- `c3b4a967` Spell the hostile attachment schemes so the source tree still names no javascript link
- `f72c1e31` Font test reads each bundled font's own file instead of measuring drawn text ✓
- `66e46c3a` A help article's breadcrumb trail ends on the article itself
- `e8e62cc2` The privacy page test follows the renamed analytics helper and reads 15 * 60 as 900 ✓
- `dbb40e8d` Type the showcase fixture's rows instead of casting each field
- `050c7a53` Read the legal page's source checks from the renamed helper and the code lifetime
- `70b14273` Stub shutdown's step modules and fake the autocomplete deadline ✓
- `d18fe04c` Check a failed read's retry and single h1 in one render, and skip retry delays
- `3f191a2b` Import test helpers by alias and file the giveaway and sticky tests by what they test
- `8ec3576f` Fold tests that repeat another's render or assertions into it
- `bc2cee57` Put each refusal's cases in one table and name tests for what they check
- `d7db31f4` Run the tooltip and chart readout delays on fake timers
- `837e6dbe` Check each list of cases in one test that names the rows that fail ✓
- `65091186` Load Mongoose before faking timers and let the legal page settle before axe
- `dab8cde8` Answer every request the dashboard makes in tests, and silence errors a boundary expects ✓
- `45b8adc0` Wait for a page's requests to answer before axe audits it
- `9f0ea71b` Format the passive income test

## Pictures the bot sends

Port · phase 3

- `288cdb47` Draw welcome cards on the server's own background and warn when they cannot be posted
- `d0082822` Describe every picture the bot sends
- `9f2e5529` Break a word too long for a picture's line onto the next rather than cut it ✓

## Shop shows a changed price before it is paid

Port · phase 4

- `bc4c04d3` Open the shop again, with its six tabs in two rows and a changed price shown before it is paid
- `2f236b47` Say a shop price's range in the words the other ranges use

## Lottery and heist robustness

Port · phase 4

- `e80fd532` Draw lottery winners by ticket counts rather than a slot per ticket
- `9e998466` Work out a level from its XP in a few steps instead of counting up to it
- `badf588b` Point the unset treasure panel at its Turn on button, and drop its aliases
- `17651ea1` Hold each roulette chip to the bet limits, and /lottery setup to the dashboard's
- `0c2be81f` Free a heist nobody could see or start, and say whose account is missing
- `449f4308` Draw every server's lottery when one can no longer announce its own
- `21f5a59c` Record a lottery draw in one write, so thousands of entrants take moments, not minutes ✓
- `de936b0e` Freeze only a lottery that is there, so one being deleted does not come back half empty

## Calm behaviour when the database is away or full

Port · phase 5, first

- `d867f494` Retry only the activity counts that failed to save so none are counted twice
- `ef50bf92` Say once that MongoDB is full instead of failing every job and request on its own
- `6387e5b5` Recognise a full database inside an error that wraps it, as the insights save does
- `9a6d1c7e` Answer at once and log once while the database is away
- `8c4f932f` Log another service's outage and an expired command as warnings
- `715b5e95` Keep the dashboard open while the database is full
- `2f67bd07` Let the bot log in when the database cannot finish an index
- `667c4cd2` Keep the status page open to somebody signed in while the database is away
- `c5311996` Open the website and its status page to somebody signed in while the database is away
- `e8227c4a` Wait for a database that is coming back before a message is dropped
- `e4a8545b` Count a write cut off part way as the database being away

## Analytics that store less

Port · phase 5

- `1c0e7a43` Update Shardlens to 1.4 and store less when it runs inside the bot
- `da4f5e35` Say when Shardlens analytics could not be erased, log SDK failures and own the settings key
- `bf41b183` Count a person's own mistake as refused, not as a failure of the bot's

## A smaller, checked image

Port · phase 5

- `2d65e4b5` Named log levels, a checked yt-dlp, no TypeScript in the image, own figlet and calculator

## Setting up and starting the bot

Port · phase 5

- `3f71f142` Report a wrong owner ID as wrong rather than as an unset variable ✓
- `3d428aa6` Answer unhealthy in one line when the healthcheck cannot load the environment ✓
- `01334d06` Explain the start-up failures a new host is likeliest to meet
- `ca27caf7` Write nothing from the setup wizard until its last answer
- `8dd721a0` Correct the setup, hosting and troubleshooting guides
- `b025ee43` Say the settings came from the environment where there is no .env file ✓
- `905b2ccc` Take a token or connection string with a space left around it

## AI skills for the repository

Optional · phase 6

- `7a5ea02a` Add Testify skills for the codebase, scripts, checks, releases and drop seven unused ones ✓
- `ca2f9abc` Add lookup, section and CI scripts to the Testify skills ✓
- `ce347936` Add scripts and the i18n and screen check skills, and tighten every Testify skill
- `38b11fcd` Make the skill scripts explain themselves with --help, and test them against the repository

## Already here

Already have

- `1a5c3d2c` Let ticket staff add anybody in the server through Discord's member search
- `597286f5` Upgrade to Mongoose 9 so the MongoDB driver is past its SRV redirect advisory
- `7fc7944c` Hand the MongoDB driver Node's os in tests, which Jest's sandbox cannot import
- `0e3a0625` Partner button and click counts, bundled card fonts, dashboard address warnings

## The same change committed twice upstream

Skip

- `3fa5f8c1` Open the shop again, with its six tabs in two rows and a changed price shown before it is paid
- `98db63ed` Open the shop again, with its six tabs in two rows and a changed price shown before it is paid
- `c4d9d5d6` Let people type their own amount to deposit or withdraw, and refuse one like 5k outright
- `e754960c` Let people type their own amount to deposit or withdraw, and refuse one like 5k outright
- `c626aba0` Answer a help question that holds the word constructor
- `1bd74b1c` Let the bot into the tickets it opens and forget one whose channel was deleted by hand
- `5f8fcf51` Let the bot into the tickets it opens and forget one whose channel was deleted by hand

## Casino

Skip

- `191b6a00` Type the roulette bet rows as a tuple so no assertion is needed
- `819a4222` Kept every roulette bet, chip, clear and spin to a round in the player's own server
- `0dd93a57` Refused a Play again call its game lacks before taking the stake
- `cbfee86e` Name the welcome image bytes and the roulette replay chip for what they hold
- `b5a179fa` Answer each roulette press at once, so a busy table does not lose presses it has charged for
- `efc0fdf2` Draw a busy roulette table once for a crowd's presses, with every chip on it

## Their economy

Skip

- `5bba78c8` Job levels, pet income, bank interest, and rods and rifles you keep

## Partner and affiliate badges

Skip

- `7dfff220` Let a copy link its home page to a paid host, always labelled as an affiliate link
- `6b6692a3` Add a Deploy on Blip Host button to the README, labelled as an affiliate link
- `689e1cd4` Show a hosting partner's own badge and artwork on the home page and in the sidebar
- `869eebc6` Put the Blip Host badge at the top of the README and explain Blip Host in the hosting guide
- `2a233bb7` Leave room under the partner badge for what an iPhone cuts off
- `0bab4bc4` Put the partner badge under Sign out in the phone menu
- `be694c6a` Showed the hosting partner on the icon-only sidebar

## Search engine pages and their website

Skip

- `0b107c7a` Serve the website's pages as readable HTML for crawlers, with a sitemap and llms.txt
- `d17eaeb1` Say plainly what Testify is, add a comparison with hosted bots and a citation file
- `b41c6155` Home page link in the dashboard, and features, setup steps and questions on the landing page
- `08494db9` Tell search engines more about the website, and keep them off pages that are not pages
- `af6956b9` Serve every help article as an indexable page
- `b42eb24e` Show every feature on the features page and give switching off its own
- `718a9c9c` Add a page comparing Testify with MEE6, Dyno and Carl-bot
- `5e52bc25` README links the website, asks for a star once, and lists servers that ask to be
- `0c73850a` Who uses Testify is a page on the website, in the docs beside the comparison
- `84d9c6d2` Give the home page its own address in each of the eight languages
- `037df984` The showcase page's title names the bot through its placeholder, so a fork renames it
- `9a8338e9` Drop the canonical link once a visitor has moved to another page ✓
- `0a6c35b0` Add a page of working bot code and let search engines draw the site

## Thumbs up on notices

Skip

- `7fb718f2` Let readers give the owners' notifications a thumbs up, and show the owners who did
- `0b962939` Close the thumbs up races, keep who gave one private to owners, and tidy the feature

## Their owner Audit tab

Skip

- `d937ebef` Record everything done with the bot and dashboard in an owner console Audit tab
- `19ab22c1` Kept refused owner-only attempts in the audit trail when the answer fails or clicks flood it
- `893bdf18` Answer a console reply to a deleted account as undeliverable rather than a server error
- `1115a70d` Say a console reply to a deleted account is answered as undeliverable
- `6116ba07` Keep the audit trail from recording a person again around Delete my data
- `61aca995` Count audit trail entries already written as written so a partial batch cannot loop
- `4a19a8b5` Keep a person who asked to be forgotten out of an audit trail write already under way

## Their ticket transcripts

Skip, borrow later

- `6a54d6e0` Own ticket transcripts, read on the dashboard by whoever can see their channel
- `1adae674` Transcripts keep what Discord showed, save their pictures for 30 days, and file once
- `aee5155b` Describe transcript pictures and keep the place after a spoiler opens
- `8269252f` Make a saved ticket transcript readable without colour, sight or a mouse

## Status and Appearance as website pages

Skip

- `bf7b43c2` Move Status and Appearance to the website and keep the bot's health checks for sign-in
- `e990a01a` Describe the public status page, what signing in adds, and retake both pictures
- `e5e7f420` Group the digits of the counts on Status, and reword its error for a public page

## Old JavaScript bot's records

Skip

- `5c234c5a` Direct messages page failing on messages the JavaScript bot kept
- `620c771a` Read the profiles and blocks the JavaScript bot saved, instead of failing on them
- `b8fec603` Build every unique index beside the JavaScript bot's records, and wait for them before login

## Their release, hosting and Docker Hub tools

Skip

- `0f52bfa6` Script the release with a Prepare release workflow and a bump script
- `fbf4488d` Give the release script a usage line and refuse a missing argument
- `a5505384` Check a version bump by its diff instead of searching for the old version
- `cfed36ba` Read the instance config from TESTIFY_CONFIG_JSON on hosts with nowhere to put a file
- `69a9b557` Optional Docker Hub copy of each release image, with its own description

## README and docs wording

Skip

- `ed66eace` Shorten the README for newcomers and move its guides into docs in plain words
- `c5d23c0a` Keep the coffee badge and the star request at the top of the README
- `da565485` Tidy the README, add a features table and bring back the star history chart

## Tidying: renames, moves, comments

Skip

- `2c9d05af` Use zod's error parameter in place of the deprecated message ✓
- `1332f15a` Move raid protection's has-work rule into shared, where both surfaces read it ✓
- `4c13bc18` Read the signed-in session through one helper in the API context ✓
- `1a46a3e3` Cut AI-flavoured comments, decorative formatting and owner-directed wording
- `e20892fc` Cut comments on the new site code that only restate it
- `4677d2a4` Two more comments that restated their fields, and a clearer one on serveDashboard
- `47ab4070` Remove unused options, exports and re-exports from src/lib
- `c74ce16c` Rename nameOf, link and percent in src/lib to say what they return
- `58ac7732` Drop comments in src/lib that only restate their identifier
- `5d3d650e` Share one timedOutUntil between the member page and the directory
- `9615ce37` Write the inline durations in src/lib with the named time constants
- `4e9a66d2` Read the support desk's secrets from secretValues rather than an alias
- `003db8fd` Share the upsert options and literal search pattern between repositories
- `c183a26e` Remove database exports nothing but their own tests used
- `9111a4bf` Cut database comments that restate the code or narrate it ✓
- `a7fc8016` Name economy and insights repository functions for what they do
- `bcfeba4b` Drop an unused re-export and name the robbery outcome
- `56a7a5ee` Drop an unreachable amount check and a comment that restated a constant ✓
- `9db36956` Remove unused helpers, parameters and exports from the bot core and API
- `600aeb61` Name the API's session helpers plainly and reuse them instead of local copies
- `5c9cbb3e` Trim restating and misplaced comments in the bot core and API
- `ab66d7a4` Write the API's and handlers' inline durations with the named time constants
- `347d1ae1` Type the counting celebration and command runner without borrowed or redundant types
- `bb586b28` Trim and correct comments in the first half of src/lib
- `2dc8f896` Rename shadowed and look-alike helpers in the bot, appeals and canvas libs
- `83077c76` Drop duplicate types, a second channel fetch and needless exports from src/lib
- `11276662` Name Discord's close and error codes by their enums and drop needless casts ✓
- `703ab7d3` Name the activity queue's trim and the SDK line rewrite for what they do
- `15ca6108` Trim restating and inaccurate comments in shared and the dashboard
- `ce426043` Rename the role-use text, uptime percent and audit query helpers
- `1ca9869f` Reuse the shared snowflake and shutdown phrase, and drop two unused types
- `639e095f` Stop exporting helpers only their own module uses
- `8fc02f49` Say what the transcript picture source returns in one line
- `ac47203f` Trim dashboard comments that restate the code or duplicate another
- `611d8264` Name dashboard helpers and leaderboard values for what they hold
- `48aab309` Drop unused dashboard props, aliases and imports that bypass the barrels
- `1b35c12b` Switch commands through the shared optimistic mutation hook ✓
- `c0cb8c28` Remove runChecks and test the command gate through checkCommand
- `fe6e0695` Drop selectRow for row and name a run's command and subcommand in one place
- `2a981728` Give modal fields, integer colours and the missing-figure dash one helper each
- `395e7c8e` Move the treasure settings panel renderer into lib/economy
- `0dc816aa` Require a logger for TimerRegistry so a failing job is always reported
- `f91fc56a` Name the durations in shared once and have the bot's constants reuse them
- `b04aa827` Stop exporting what only its own file uses, and drop two unused test helpers
- `37328f87` Drop the db:wipe:dev and test:watch scripts, which only repeat a flag
- `0ebe54c3` Drop the Add Reactions name no refusal can ask for ✓
- `ac195508` Cut repeated and long comments from the workflows, Dockerfile and compose file
- `99fca874` Remove disableAll, which only its own test called
- `b0ed73d2` Stop exporting shared types and constants only their own module uses
- `ff83098f` Stop exporting types and constants no other file names
- `36965cb1` Trim comments that retell a fix
- `3fa0c848` Drop comments that repeat the code
- `37dc2fa7` Drop comments that retell a bug or repeat the code
- `67c186ba` Leave a lottery never set up out of a copy by the one general rule
- `548d5ad1` Drop comments that retell a bug or repeat the code
- `34e146e3` Drop two comments the code does not need
- `0c5afd3d` Drop comments that repeat the code or tell a bug's history
- `517198ff` Use one range check for sticky caps and treasure amounts
- `4706b0c2` Remove comments that tell a bug's story or repeat the code

## Version bumps

Skip

- `a41c8d7d` Bump the version to 2.5.6
- `c02a5ce1` Bump the version to 2.6.0
- `d641e400` Bump the version to 2.6.1
- `9c3a6e02` Bump the version to 2.6.2
- `a5816747` Bump the version to 2.6.3
- `a5107e38` Bump the version to 2.7.0
- `87766737` Bump the version to 2.7.1
- `330d4f47` Bump the version to 2.8.0
- `a981080f` Bump the version to 2.8.1
- `649c4037` Bump the version to 2.8.2
- `799006df` Bump the version to 2.8.3
- `b5d988f0` Bump the version to 2.8.4
- `e7305db2` Bump the version to 2.8.5
- `0eae1535` Bump the version to 2.8.6
- `1dee6bfa` Bump the version to 2.8.7
- `a57619a4` Bump the version to 2.8.8
- `8a6e3c7d` Bump the version to 2.8.9
- `15b8948e` Bump the version to 2.9.0
- `2311605a` Bump the version to 2.9.1
- `4db9262c` Bump the version to 2.9.2
