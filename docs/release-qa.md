# Release QA checklist: 3.0.0

A manual pass over everything that changed since 2.5.5, stage by stage. Run it on the development bot in a test
server, with an alt account, the dashboard on and a second server for the cross-server checks. Tick each line as it
passes. Anything that fails goes in a bug report with the steps that caused it.

## Before you start

- [ ] `npm ci`, then `npm run check` passes.
- [ ] `npm run build` and `npm start` boot with no error box. The start-up report lists 93 commands.
- [ ] Back up the production database before the release reaches it (old economy accounts convert on first read).

## Stage 1: reliability

- [ ] Run a slow command (`/leaderboard economy`, `/rank`) several times. Every one answers, none shows "The
      application did not respond".
- [ ] A command that opens a form (`/profile set`, `/remind me` with no text) still opens the form.
- [ ] Ban the alt with direct messages closed. The case and the reply say the message could not be delivered.
- [ ] The error channel receives nothing for a Discord 10062 or 5xx, only a `warn` line in the log.

## Stage 2: fixes

- [ ] Verify the alt, have it leave and rejoin. With the default it is asked to verify again. Switch the panel to
      give the role back, repeat: it gets the role on join.
- [ ] Start a heist, join with the alt, restart the bot before it runs. Both stakes come back exactly once.
- [ ] Ban or time out somebody from Discord's own menu. A numbered case appears in `/case list` and on the Cases screen.
- [ ] `/economy stats` shows the next passive payout at the next whole hour, and it is paid then, pets included.
- [ ] The theme colour picker explains and previews each colour.

## Stage 3: tickets

- [ ] Open a ticket, then add and remove a member and a role with the picker and with `/ticket add` / `/ticket remove`.
- [ ] Close the ticket. The transcript link opens on the bot's site, not the dashboard's "Page not found".

## Stage 4: word filter

- [ ] In a fresh server a slur is deleted and the member warned, with nothing set up.
- [ ] Switch profanity on, add a custom word. Both are deleted. Switching each off stops it.
- [ ] Switch the AutoMod copy on. A matching rule appears in Discord's AutoMod settings, and switching it off
      removes it. Without Manage Server for the bot, the switch refuses and reverts.
- [ ] Give one list a rule of its own. The panel and the dashboard show the lists apart, and **Handle them alike** joins
      them again.
- [ ] The dashboard's word filter screen shows and changes the same settings.

## Stage 5: anti-nuke and staff levels

- [ ] Give a staff member a level and a limit with `/staff`. Going past the limit is refused or asks for approval,
      and a second staff member's approval lets it through.
- [ ] Suspend and unsuspend a staff member.
- [ ] With the alt (not owner, not trusted), delete four channels quickly. It is contained and the alert names it.
- [ ] Deleting one channel with the alt does not contain it. The owner and trusted members never trigger anything.
- [ ] Press Undo on the alert. The deleted channels come back from the snapshot with their settings.
- [ ] Two different people acting at once raise the server-wide alarm. Stand down ends it.
- [ ] The health check on `/staff` → Anti-nuke and on the dashboard lists what the bot can and cannot protect.

## Stage 6: audit log media

- [ ] Delete a message with a picture, one with a sticker and a voice message. The log names each.
- [ ] Bulk-delete with `/clear`. The log carries a `.txt` of every deleted message and who deleted them.
- [ ] Switch media copies on. A deleted picture is re-attached in the log. After the keep time it no longer is.

## Stage 7: economy

- [ ] An account from before the update opens normally. Bank Upgrades were refunded into the bank once.
- [ ] `/bank deposit` and `/bank withdraw` work, and so do `t?deposit` and `t?withdraw`.
- [ ] `/economy cooldowns` lists what is ready first, and its button and the stats card's flip to each other. `t?eco`,
      `t?cd` and the old `t?economy-info account` still work.
- [ ] Somebody with no account sees zeros and one line on where to start in `/balance`, `/shop`, `/inventory`, `/bank` and
      `/economy stats`, and still has no account after looking.
- [ ] `/gather` fishes, hunts and scouts. Tools wear out and can be replaced. Selling empties the bag into the wallet.
- [ ] After `npm run emoji:all` and a restart, `/profile view`, `/server-info` and `/economy stats` show drawn icons at the start of
      each row, never a plain emoji.
- [ ] `/lottery info`, **Buy 1** and **Buy 10** pressed by somebody else: they buy that many, are told privately, and the pot on the message goes
      up. After `/lottery setup` changes the price, the old message's button takes nothing and says so.
- [ ] `/pet view`, then **Walk** and **Feed**: the card redraws with what happened.
- [ ] Start a heist and a bounty raid: the message updates as people join and closes at the end, and only the raid's target
      is pinged.
- [ ] `/pet view` shows the new furry species name, care, boost and perks. Feeding and walking raise care.
- [ ] `/quests today` offers three quests you can actually do. Finishing one pays. Achievements and prestige show.
- [ ] `/bounty place` on a rich member, then `/bounty raid` with a crew. A Vault Lock blocks a raid and is used up.
- [ ] `/economy settings` and the dashboard's Economy settings change pace, passive, gather, pet strength, quests and
      the bounty switch, and each takes effect.
- [ ] No casino command, button or dashboard screen is left anywhere.
- [ ] The website's four economy guide pages open, and **How heists work** under a heist opens the heists topic.

## Branding

- [ ] Every embed footer, the dashboard, the website and `/bot info` say mangdroid with its own icon and links.

## Release

- [ ] Merge the release PR from `develop` into `main` only after everything above passes.
- [ ] The release workflow tags `release/v3.0.0` and publishes "v3.0.0 mangdroid" with the release notes.
