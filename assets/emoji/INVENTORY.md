# Emoji inventory

Every emoji the bot used in `src/` before the icon set (develop at the time of the change), what it meant and the icon it maps to now. "kept" rows were left as they are, for the reason given. Generated once from `git grep`; line numbers are the old ones.

494 emoji in 118 files: 372 now icons, 122 kept.

## `theme.emoji`

| Key | Was | Icon |
| --- | --- | --- |
| `error` | <:cross:1570961043583410287> | md_cross |
| `success` | <:check:1570959183392546836> | md_check |
| `warning` | <:warning:1570959189298126959> | md_warning |
| `info` | <:info:1570959184994897961> | md_info |
| `arrow` | <:arrow:1570959157203443754> | md_arrow |
| `auditLog` | 📋 | md_clipboard |
| `coin` | 🪙 | md_mesos |
| `bank` | 🏦 | md_bank |
| `wallet` | 👛 | md_wallet |
| `confetti` | <:mango:1570943864997428328> | md_mango (animated: md_mango_anim) |
| `counting` | 🔢 | md_hash |
| `moderation` | <:shield:1570959187553423410> | md_shield |
| `verify` | <:unlock:1570963016734744586> | md_unlock |
| `first` | <:first:1570959180670697482> | md_first |
| `previous` | <:previous:1570959178682470521> | md_previous |
| `next` | <:next:1570959174987292873> | md_next |
| `last` | <:last:1570959625740746902> | md_last |
| `tick` | <:tick:1570959181937115206> | md_check |
| `maintenance` | 🛠️ | md_wrench |

## Categories

| Category | Was | Icon |
| --- | --- | --- |
| `community` | 👥 | md_community |
| `economy` | 💰 | md_moneybag |
| `fun` | 🎮 | md_controller |
| `games` | 🎯 | md_dice |
| `info` | 📚 | md_book |
| `levelling` | 📈 | md_levelup |
| `moderation` | 🛡️ | md_shield |
| `music` | 🎵 | md_music |
| `settings` | ⚙️ | md_settings |
| `tickets` | 🎫 | md_ticket |
| `giveaway` | 🎁 | md_gift |
| `developer` | 💬 | md_chat |
| `owner` | 👑 | md_crown |

## Every use

| File:line | Emoji | Meaning | Icon |
| --- | --- | --- | --- |
| `src/api/routes/guildBackup.ts:48` | ⚠️ | Warning, something to fix | md_warning |
| `src/buttons/antiNukeUndo.ts:70` | 🛡️ | Moderation and protection | md_shield |
| `src/buttons/antiNukeUndo.ts:98` | 🛡️ | Moderation and protection | md_shield |
| `src/buttons/gather.ts:12` | 💰 | The economy | md_moneybag |
| `src/buttons/modmail.ts:88` | 📬 | Mail, messages, invites | md_mail |
| `src/buttons/modmail.ts:89` | 📬 | Mail, messages, invites | md_mail |
| `src/buttons/quests.ts:28` | 🏆 | Achievements, winners | md_trophy |
| `src/buttons/quests.ts:48` | 🏆 | Achievements, winners | md_trophy |
| `src/buttons/quests.ts:51` | 💰 | The economy | md_moneybag |
| `src/buttons/quests.ts:52` | 🎉 | The brand, celebrations and confetti | md_mango |
| `src/buttons/quests.ts:73` | ⭐ | Star, prestige, perks | md_star |
| `src/buttons/starboardSettings.ts:58` | ⭐ | Star, prestige, perks | md_star |
| `src/buttons/treasure.ts:29` | ⚙️ | Settings | md_settings |
| `src/commands/community/birthday.command.ts:59` | 🎂 | Birthdays | md_cake |
| `src/commands/community/birthday.command.ts:104` | 🎂 | Birthdays | md_cake |
| `src/commands/community/invites.command.ts:39` | 📨 | Mail, messages, invites | md_mail |
| `src/commands/community/invites.command.ts:60` | 📨 | Mail, messages, invites | md_mail |
| `src/commands/community/starboard.command.ts:8` | ⭐ | Star, prestige, perks | md_star |
| `src/commands/developer/bugReport.command.ts:28` | 🐛 | Reports and bugs | md_flag |
| `src/commands/developer/suggest.command.ts:30` | 💡 | Ideas and suggestions | md_bulb |
| `src/commands/economy/accountInfo.command.ts:41` | 👛 | Wallet balance | md_wallet |
| `src/commands/economy/accountInfo.command.ts:104` | 🏦 | Bank balance | md_bank |
| `src/commands/economy/beg.command.ts:49` | 🙏 | The currency, mesos | md_mesos |
| `src/commands/economy/bounty.command.ts:63` | 💀 | Bounties | md_target |
| `src/commands/economy/gather.command.ts:12` | 🎣 | fishing and hunting marks (gathering content) | kept |
| `src/commands/economy/gather.command.ts:12` | 🏹 | fishing and hunting marks (gathering content) | kept |
| `src/commands/economy/gather.command.ts:88` | 💰 | fishing and hunting marks (gathering content) | kept |
| `src/commands/economy/lottery.command.ts:55` | ❄️ | Pause, frozen | md_pause |
| `src/commands/economy/lottery.command.ts:55` | 🟢 | Switched on, running | md_on |
| `src/commands/economy/lottery.command.ts:55` | ⚪ | Switched off, stopped | md_off |
| `src/commands/economy/quests.command.ts:12` | 🏆 | Achievements, winners | md_trophy |
| `src/commands/economy/rob.command.ts:97` | 🔒 | Locked, closed | md_lock |
| `src/commands/economy/rob.command.ts:120` | 💰 | The economy | md_moneybag |
| `src/commands/economy/rob.command.ts:140` | 🚨 | Alarm, a failure to look at now | md_alarm |
| `src/commands/economy/work.command.ts:85` | 🎉 | The brand, celebrations and confetti | md_mango |
| `src/commands/economy/work.command.ts:95` | ⭐ | Star, prestige, perks | md_star |
| `src/commands/fun/how.command.ts:14` | 🌈 | joke flavour | kept |
| `src/commands/fun/how.command.ts:15` | 🤨 | joke flavour | kept |
| `src/commands/fun/how.command.ts:16` | 🤓 | joke flavour | kept |
| `src/commands/fun/how.command.ts:17` | 🥺 | joke flavour | kept |
| `src/commands/fun/how.command.ts:18` | 🍺 | joke flavour | kept |
| `src/commands/fun/how.command.ts:19` | 🍁 | joke flavour | kept |
| `src/commands/fun/subcommands/hack.command.ts:45` | ✅ | joke flavour | kept |
| `src/commands/fun/subcommands/iq.command.ts:15` | 🧠 | joke flavour | kept |
| `src/commands/fun/subcommands/iq.command.ts:15` | 📚 | joke flavour | kept |
| `src/commands/fun/subcommands/oogway.command.ts:30` | 🐢 | joke flavour | kept |
| `src/commands/fun/subcommands/relationship.command.ts:14` | 💞 | joke flavour | kept |
| `src/commands/fun/subcommands/relationship.command.ts:15` | 💖 | joke flavour | kept |
| `src/commands/fun/subcommands/relationship.command.ts:16` | 💗 | joke flavour | kept |
| `src/commands/fun/subcommands/relationship.command.ts:17` | 💔 | joke flavour | kept |
| `src/commands/fun/subcommands/relationship.command.ts:18` | 🙃 | joke flavour | kept |
| `src/commands/fun/subcommands/relationship.command.ts:44` | 💘 | joke flavour | kept |
| `src/commands/fun/subcommands/relationship.command.ts:46` | 💞 | joke flavour | kept |
| `src/commands/info/ask.command.ts:84` | 🔎 | Search, look closer | md_search |
| `src/commands/info/permissions.command.ts:33` | ✅ | Success, done, accepted | md_check |
| `src/commands/info/permissions.command.ts:34` | ❌ | Error, refused, closed | md_cross |
| `src/commands/info/serverInfo.command.ts:40` | 📜 | Time, reminders, waiting | md_clock |
| `src/commands/info/serverInfo.command.ts:41` | 💳 | Counting | md_hash |
| `src/commands/info/serverInfo.command.ts:42` | 👑 | The bot's owners | md_crown |
| `src/commands/info/serverInfo.command.ts:43` | 🌍 | Every server | md_globe |
| `src/commands/info/serverInfo.command.ts:44` | 💻 | Every server | md_globe |
| `src/commands/info/serverInfo.command.ts:50` | 👀 | Moderation and protection | md_shield |
| `src/commands/info/serverInfo.command.ts:51` | 🔞 | Moderation and protection | md_shield |
| `src/commands/info/serverInfo.command.ts:52` | 🔒 | Locked, closed | md_lock |
| `src/commands/info/serverInfo.command.ts:58` | 👥 | Community, people, welcome | md_community |
| `src/commands/info/serverInfo.command.ts:58` | 🤖 | Statistics | md_chart |
| `src/commands/info/serverInfo.command.ts:63` | 📈 | Levelling, level up | md_levelup |
| `src/commands/info/serverInfo.command.ts:63` | 💎 | Star, prestige, perks | md_star |
| `src/commands/info/serverInfo.command.ts:71` | 💬 | Conversation, feedback | md_chat |
| `src/commands/info/serverInfo.command.ts:72` | 🔊 | Volume up, voice | md_volume_up |
| `src/commands/info/serverInfo.command.ts:73` | 🧵 | Conversation, feedback | md_chat |
| `src/commands/info/serverInfo.command.ts:74` | 📑 | Information, help, guides | md_book |
| `src/commands/info/serverInfo.command.ts:81` | 📺 | Pictures and media | md_image |
| `src/commands/info/serverInfo.command.ts:82` | 🗿 | Pictures and media | md_image |
| `src/commands/info/serverInfo.command.ts:83` | 🏷 | Roles | md_tag |
| `src/commands/moderation/add.command.ts:74` | ⭐ | Star, prestige, perks | md_star |
| `src/commands/moderation/lock.command.ts:33` | 🔒 | Locked, closed | md_lock |
| `src/commands/moderation/modmail.command.ts:45` | 🔒 | Locked, closed | md_lock |
| `src/commands/moderation/unlock.command.ts:33` | 🔓 | Unlocked, verification | md_unlock |
| `src/commands/settings/automod.command.ts:104` | 🟢 | Switched on, running | md_on |
| `src/commands/settings/automod.command.ts:104` | ⚪ | Switched off, stopped | md_off |
| `src/commands/tickets/ticket.command.ts:133` | 🎫 | Tickets, lottery | md_ticket |
| `src/config/categories.ts:3` | 👥 | Community, people, welcome | md_community |
| `src/config/categories.ts:4` | 💰 | The economy | md_moneybag |
| `src/config/categories.ts:5` | 🎮 | Fun | md_controller |
| `src/config/categories.ts:6` | 🎯 | Bounties | md_target |
| `src/config/categories.ts:7` | 📚 | Information, help, guides | md_book |
| `src/config/categories.ts:8` | 📈 | Levelling, level up | md_levelup |
| `src/config/categories.ts:9` | 🛡️ | Moderation and protection | md_shield |
| `src/config/categories.ts:10` | 🎵 | Music | md_music |
| `src/config/categories.ts:11` | ⚙️ | Settings | md_settings |
| `src/config/categories.ts:12` | 🎫 | Tickets, lottery | md_ticket |
| `src/config/categories.ts:13` | 🎁 | Giveaways, gifts | md_gift |
| `src/config/categories.ts:14` | 💬 | Conversation, feedback | md_chat |
| `src/config/categories.ts:15` | 👑 | The bot's owners | md_crown |
| `src/config/strings.ts:26` | 📪 | Error, refused, closed | md_cross |
| `src/config/strings.ts:28` | 🔒 | Locked, closed | md_lock |
| `src/config/strings.ts:30` | 🔓 | Unlocked, verification | md_unlock |
| `src/config/strings.ts:32` | 👋 | Success, done, accepted | md_check |
| `src/config/strings.ts:34` | ➕ | Add, joined | md_plus |
| `src/config/theme.ts:25` | 📋 | Logs, lists, quests | md_clipboard |
| `src/config/theme.ts:26` | 🪙 | The currency, mesos | md_mesos |
| `src/config/theme.ts:27` | 🏦 | Bank balance | md_bank |
| `src/config/theme.ts:28` | 👛 | Wallet balance | md_wallet |
| `src/config/theme.ts:30` | 🔢 | Counting | md_hash |
| `src/config/theme.ts:38` | 🛠️ | Maintenance, troubleshooting | md_wrench |
| `src/core/checks.ts:154` | 🚫 | Error, refused, closed | md_cross |
| `src/core/terminal.ts:99` | ✔ | terminal output, not Discord | kept |
| `src/core/terminal.ts:103` | ✖ | terminal output, not Discord | kept |
| `src/database/models/economy.schema.ts:127` | 📦 | stored default on records | kept |
| `src/database/models/economy.schema.ts:147` | 🏠 | stored default on records | kept |
| `src/database/models/economy.schema.ts:158` | 🏢 | stored default on records | kept |
| `src/database/models/starboard.schema.ts:4` | ⭐ | comment | kept |
| `src/database/models/starboard.schema.ts:41` | ⭐ | comment | kept |
| `src/database/models/tickets.schema.ts:35` | 🎫 | stored per-server button emoji default | kept |
| `src/events/message/treasureDrops.event.ts:51` | 💰 | The economy | md_moneybag |
| `src/jobs/lotteryDraw.util.ts:41` | 🎟️ | Tickets, lottery | md_ticket |
| `src/jobs/lotteryDraw.util.ts:50` | 🎟️ | Tickets, lottery | md_ticket |
| `src/lib/account/erasePanel.util.ts:24` | 🗑️ | Delete | md_trash |
| `src/lib/afk/afk.util.ts:28` | 💤 | Time, reminders, waiting | md_clock |
| `src/lib/afk/afk.util.ts:45` | 💤 | Time, reminders, waiting | md_clock |
| `src/lib/afk/afk.util.ts:54` | 👋 | Community, people, welcome | md_community |
| `src/lib/antiNuke/antiNukeActions.util.ts:83` | ✅ | Success, done, accepted | md_check |
| `src/lib/antiNuke/antiNukeActions.util.ts:84` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/antiNuke/antiNukeActions.util.ts:92` | 🛡️ | Moderation and protection | md_shield |
| `src/lib/antiNuke/antiNukeActions.util.ts:135` | 🚨 | Alarm, a failure to look at now | md_alarm |
| `src/lib/antiNuke/antiNukeActions.util.ts:156` | 🛡️ | Moderation and protection | md_shield |
| `src/lib/antiNuke/antiNukeActions.util.ts:216` | 🛡️ | Moderation and protection | md_shield |
| `src/lib/antiNuke/antiNukeActions.util.ts:320` | 🛡️ | Moderation and protection | md_shield |
| `src/lib/antiNuke/antiNukePanel.util.ts:50` | 🚨 | Alarm, a failure to look at now | md_alarm |
| `src/lib/antiNuke/antiNukePanel.util.ts:59` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/antiNuke/antiNukePanel.util.ts:75` | 🛡️ | Moderation and protection | md_shield |
| `src/lib/antiNuke/healthPanel.util.ts:9` | ✅ | Success, done, accepted | md_check |
| `src/lib/antiNuke/healthPanel.util.ts:9` | ℹ️ | Information | md_info |
| `src/lib/antiNuke/healthPanel.util.ts:9` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/antiNuke/healthPanel.util.ts:9` | ❌ | Error, refused, closed | md_cross |
| `src/lib/antiNuke/healthPanel.util.ts:61` | 🩺 | Moderation and protection | md_shield |
| `src/lib/antiNuke/healthPanel.util.ts:64` | ❌ | Error, refused, closed | md_cross |
| `src/lib/antiNuke/healthPanel.util.ts:66` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/appeals/appealPanel.util.ts:14` | 🟡 | Time, reminders, waiting | md_clock |
| `src/lib/appeals/appealPanel.util.ts:16` | ✅ | Success, done, accepted | md_check |
| `src/lib/appeals/appealPanel.util.ts:16` | ❌ | Error, refused, closed | md_cross |
| `src/lib/appeals/appealPanel.util.ts:27` | ⚖️ | Warning, something to fix | md_warning |
| `src/lib/appeals/appealPanel.util.ts:54` | ⚖️ | Warning, something to fix | md_warning |
| `src/lib/appeals/appealPanel.util.ts:55` | ⚖️ | Warning, something to fix | md_warning |
| `src/lib/appeals/appealPanel.util.ts:80` | ⚖️ | Warning, something to fix | md_warning |
| `src/lib/appeals/appealPanel.util.ts:86` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/applications/applicationPosts.util.ts:19` | 📝 | Forms, applications, editing | md_pencil |
| `src/lib/applications/applicationPosts.util.ts:32` | 🟡 | Time, reminders, waiting | md_clock |
| `src/lib/applications/applicationPosts.util.ts:33` | 🟡 | Time, reminders, waiting | md_clock |
| `src/lib/applications/applicationPosts.util.ts:34` | 🗣️ | Conversation, feedback | md_chat |
| `src/lib/applications/applicationPosts.util.ts:35` | ✅ | Success, done, accepted | md_check |
| `src/lib/applications/applicationPosts.util.ts:36` | ❌ | Error, refused, closed | md_cross |
| `src/lib/applications/applicationPosts.util.ts:37` | ↩️ | Reply, withdrawn | md_reply |
| `src/lib/applications/applicationPosts.util.ts:45` | 📝 | Forms, applications, editing | md_pencil |
| `src/lib/applications/applicationPosts.util.ts:50` | 🔍 | Search, look closer | md_search |
| `src/lib/applications/applicationPosts.util.ts:68` | 📝 | Forms, applications, editing | md_pencil |
| `src/lib/applications/applicationPosts.util.ts:69` | 🗣️ | Conversation, feedback | md_chat |
| `src/lib/applications/applicationPosts.util.ts:70` | ✅ | Success, done, accepted | md_check |
| `src/lib/autoResponders/autoResponderPanel.util.ts:24` | 💬 | Conversation, feedback | md_chat |
| `src/lib/autoResponders/autoResponderPanel.util.ts:65` | ➕ | Add, joined | md_plus |
| `src/lib/autoResponders/autoResponderPanel.util.ts:106` | 💬 | Conversation, feedback | md_chat |
| `src/lib/birthdays/birthdayPanel.util.ts:26` | 🎂 | Birthdays | md_cake |
| `src/lib/birthdays/birthdayPanel.util.ts:36` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/bot/dmLog.util.ts:39` | ↩️ | Reply, withdrawn | md_reply |
| `src/lib/bot/dmLog.util.ts:55` | 📨 | Mail, messages, invites | md_mail |
| `src/lib/bot/guildLifecycle.util.ts:52` | 📥 | Add, joined | md_plus |
| `src/lib/bot/guildLifecycle.util.ts:52` | 📤 | Remove, left | md_minus |
| `src/lib/bot/ownerAudit.util.ts:79` | 🚨 | Alarm, a failure to look at now | md_alarm |
| `src/lib/bot/ownerAudit.util.ts:130` | 🧪 | Settings | md_settings |
| `src/lib/canvas/musicCard.util.ts:120` | ♪ | drawn on the canvas card | kept |
| `src/lib/economy/balancePanel.util.ts:29` | 💰 | The economy | md_moneybag |
| `src/lib/economy/balancePanel.util.ts:35` | ✅ | Success, done, accepted | md_check |
| `src/lib/economy/balancePanel.util.ts:69` | 🛒 | The shop | md_cart |
| `src/lib/economy/balancePanel.util.ts:70` | 🎒 | Inventory and bag | md_box |
| `src/lib/economy/balancePanel.util.ts:71` | 🔄 | Refresh, repeat | md_refresh |
| `src/lib/economy/bountyActions.util.ts:131` | 💀 | Bounties | md_target |
| `src/lib/economy/bountyActions.util.ts:133` | 🛡️ | Moderation and protection | md_shield |
| `src/lib/economy/bountyActions.util.ts:151` | 💀 | Bounties | md_target |
| `src/lib/economy/bountyActions.util.ts:176` | 💀 | Bounties | md_target |
| `src/lib/economy/bountyActions.util.ts:179` | 🛡️ | Moderation and protection | md_shield |
| `src/lib/economy/bountyActions.util.ts:194` | 🛡️ | Moderation and protection | md_shield |
| `src/lib/economy/bountyActions.util.ts:214` | 💀 | Bounties | md_target |
| `src/lib/economy/bountyActions.util.ts:414` | 💰 | The economy | md_moneybag |
| `src/lib/economy/bountyActions.util.ts:419` | 🚨 | Alarm, a failure to look at now | md_alarm |
| `src/lib/economy/bountyActions.util.ts:428` | 🛡️ | Moderation and protection | md_shield |
| `src/lib/economy/bountyActions.util.ts:433` | 💀 | Bounties | md_target |
| `src/lib/economy/bountyActions.util.ts:481` | 🛡️ | Moderation and protection | md_shield |
| `src/lib/economy/gatherActions.util.ts:141` | 🐾 | pet find (pet content) | kept |
| `src/lib/economy/gatherActions.util.ts:142` | 🪱 | bait item (gathering content) | kept |
| `src/lib/economy/gatherActions.util.ts:150` | 💥 | Warning, something to fix | md_warning |
| `src/lib/economy/gatherActions.util.ts:232` | 🪱 | bait item (gathering content) | kept |
| `src/lib/economy/gatherActions.util.ts:233` | 🔒 | Locked, closed | md_lock |
| `src/lib/economy/gatherScreen.util.ts:32` | 🧺 | Inventory and bag | md_box |
| `src/lib/economy/gatherScreen.util.ts:36` | 🪱 | bait item (gathering content) | kept |
| `src/lib/economy/gatherScreen.util.ts:85` | 💰 | The economy | md_moneybag |
| `src/lib/economy/gatherScreen.util.ts:97` | 🧭 | Search, look closer | md_search |
| `src/lib/economy/gatherScreen.util.ts:115` | 🧭 | Search, look closer | md_search |
| `src/lib/economy/gathering.util.ts:25` | 🥾 | catches, places and tools (catalogue content, stored in bags) | kept |
| `src/lib/economy/gathering.util.ts:26` | 🥫 | catches, places and tools (catalogue content, stored in bags) | kept |
| `src/lib/economy/gathering.util.ts:27` | 🐟 | catches, places and tools (catalogue content, stored in bags) | kept |
| `src/lib/economy/gathering.util.ts:28` | 🐟 | catches, places and tools (catalogue content, stored in bags) | kept |
| `src/lib/economy/gathering.util.ts:29` | 🐠 | catches, places and tools (catalogue content, stored in bags) | kept |
| `src/lib/economy/gathering.util.ts:30` | 🐡 | catches, places and tools (catalogue content, stored in bags) | kept |
| `src/lib/economy/gathering.util.ts:31` | 🗡️ | catches, places and tools (catalogue content, stored in bags) | kept |
| `src/lib/economy/gathering.util.ts:32` | ✨ | catches, places and tools (catalogue content, stored in bags) | kept |
| `src/lib/economy/gathering.util.ts:33` | 🦴 | catches, places and tools (catalogue content, stored in bags) | kept |
| `src/lib/economy/gathering.util.ts:34` | 🐇 | catches, places and tools (catalogue content, stored in bags) | kept |
| `src/lib/economy/gathering.util.ts:35` | 🐦 | catches, places and tools (catalogue content, stored in bags) | kept |
| `src/lib/economy/gathering.util.ts:36` | 🐗 | catches, places and tools (catalogue content, stored in bags) | kept |
| `src/lib/economy/gathering.util.ts:37` | 🦌 | catches, places and tools (catalogue content, stored in bags) | kept |
| `src/lib/economy/gathering.util.ts:38` | 🫎 | catches, places and tools (catalogue content, stored in bags) | kept |
| `src/lib/economy/gathering.util.ts:39` | 🤍 | catches, places and tools (catalogue content, stored in bags) | kept |
| `src/lib/economy/gathering.util.ts:170` | 🌳 | catches, places and tools (catalogue content, stored in bags) | kept |
| `src/lib/economy/gathering.util.ts:171` | 🧺 | catches, places and tools (catalogue content, stored in bags) | kept |
| `src/lib/economy/gathering.util.ts:172` | 🏞️ | catches, places and tools (catalogue content, stored in bags) | kept |
| `src/lib/economy/gathering.util.ts:173` | 🕸️ | catches, places and tools (catalogue content, stored in bags) | kept |
| `src/lib/economy/gathering.util.ts:174` | ⚓ | catches, places and tools (catalogue content, stored in bags) | kept |
| `src/lib/economy/gathering.util.ts:175` | ⛏️ | catches, places and tools (catalogue content, stored in bags) | kept |
| `src/lib/economy/heistActions.util.ts:74` | 🎭 | The economy | md_moneybag |
| `src/lib/economy/heistActions.util.ts:102` | 🎭 | The economy | md_moneybag |
| `src/lib/economy/heistActions.util.ts:229` | 🎭 | The economy | md_moneybag |
| `src/lib/economy/heistActions.util.ts:306` | 💰 | The economy | md_moneybag |
| `src/lib/economy/heistActions.util.ts:322` | 🚨 | Alarm, a failure to look at now | md_alarm |
| `src/lib/economy/inventoryScreen.util.ts:55` | 🎒 | Inventory and bag | md_box |
| `src/lib/economy/inventoryScreen.util.ts:63` | ✅ | Success, done, accepted | md_check |
| `src/lib/economy/inventoryScreen.util.ts:111` | 🛒 | The shop | md_cart |
| `src/lib/economy/inventoryScreen.util.ts:112` | 💰 | The economy | md_moneybag |
| `src/lib/economy/leaderboardActions.util.ts:79` | 🏠 | This server | md_home |
| `src/lib/economy/leaderboardActions.util.ts:80` | 🌍 | Every server | md_globe |
| `src/lib/economy/moneyPanel.util.ts:84` | ⬅️ | Previous page, back | md_previous |
| `src/lib/economy/moneyPanel.util.ts:103` | ✅ | Success, done, accepted | md_check |
| `src/lib/economy/petCard.util.ts:35` | 💼 | The economy | md_moneybag |
| `src/lib/economy/petCard.util.ts:36` | 🎭 | The economy | md_moneybag |
| `src/lib/economy/petCard.util.ts:45` | ✨ | Star, prestige, perks | md_star |
| `src/lib/economy/petCard.util.ts:48` | 🪙 | The currency, mesos | md_mesos |
| `src/lib/economy/pets.util.ts:31` | 🦊 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:40` | 🐰 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:49` | 🦝 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:58` | 🦦 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:67` | 🐼 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:78` | 🦊 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:87` | 🦨 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:96` | 🦌 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:105` | 👽 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:114` | 🦎 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:125` | 🐈 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:134` | 🐕 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:143` | 🦅 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:152` | 🐍 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:161` | 🦊 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:172` | 🦈 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:181` | 🐦 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:190` | 🐆 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:199` | 🐲 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:208` | 🐺 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:219` | 🦁 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:228` | 🤖 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:237` | 🐉 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:246` | 🦄 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:255` | 🔥 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/pets.util.ts:305` | 🐾 | pet species and moods (catalogue content, stored on pets) | kept |
| `src/lib/economy/questActions.util.ts:82` | 📜 | Logs, lists, quests | md_clipboard |
| `src/lib/economy/questActions.util.ts:86` | 🏆 | Achievements, winners | md_trophy |
| `src/lib/economy/questScreen.util.ts:55` | 📜 | Logs, lists, quests | md_clipboard |
| `src/lib/economy/questScreen.util.ts:55` | 🏆 | Achievements, winners | md_trophy |
| `src/lib/economy/questScreen.util.ts:55` | ⭐ | Star, prestige, perks | md_star |
| `src/lib/economy/questScreen.util.ts:73` | 📜 | Logs, lists, quests | md_clipboard |
| `src/lib/economy/questScreen.util.ts:76` | ✅ | Success, done, accepted | md_check |
| `src/lib/economy/questScreen.util.ts:76` | 🎉 | The brand, celebrations and confetti | md_mango |
| `src/lib/economy/questScreen.util.ts:76` | ▫️ | Not done yet | md_todo |
| `src/lib/economy/questScreen.util.ts:92` | ✅ | Success, done, accepted | md_check |
| `src/lib/economy/questScreen.util.ts:102` | ✅ | Success, done, accepted | md_check |
| `src/lib/economy/questScreen.util.ts:104` | ▫️ | Not done yet | md_todo |
| `src/lib/economy/questScreen.util.ts:108` | 🏆 | Achievements, winners | md_trophy |
| `src/lib/economy/questScreen.util.ts:118` | ⭐ | Star, prestige, perks | md_star |
| `src/lib/economy/questScreen.util.ts:140` | ⭐ | Star, prestige, perks | md_star |
| `src/lib/economy/questScreen.util.ts:153` | ⭐ | Star, prestige, perks | md_star |
| `src/lib/economy/quests.util.ts:206` | ⭐ | Star, prestige, perks | md_star |
| `src/lib/economy/shop.util.ts:47` | 🎣 | shop item marks (catalogue content, stored in inventories) | kept |
| `src/lib/economy/shop.util.ts:56` | 🎏 | shop item marks (catalogue content, stored in inventories) | kept |
| `src/lib/economy/shop.util.ts:65` | 💻 | shop item marks (catalogue content, stored in inventories) | kept |
| `src/lib/economy/shop.util.ts:74` | 🏹 | shop item marks (catalogue content, stored in inventories) | kept |
| `src/lib/economy/shop.util.ts:83` | 🔒 | shop item marks (catalogue content, stored in inventories) | kept |
| `src/lib/economy/shop.util.ts:92` | 🛡️ | shop item marks (catalogue content, stored in inventories) | kept |
| `src/lib/economy/shop.util.ts:105` | 🏢 | shop item marks (catalogue content, stored in inventories) | kept |
| `src/lib/economy/shop.util.ts:113` | 🏡 | shop item marks (catalogue content, stored in inventories) | kept |
| `src/lib/economy/shop.util.ts:121` | 🏖️ | shop item marks (catalogue content, stored in inventories) | kept |
| `src/lib/economy/shop.util.ts:129` | 🏰 | shop item marks (catalogue content, stored in inventories) | kept |
| `src/lib/economy/shop.util.ts:140` | ☕ | shop item marks (catalogue content, stored in inventories) | kept |
| `src/lib/economy/shop.util.ts:148` | 🍽️ | shop item marks (catalogue content, stored in inventories) | kept |
| `src/lib/economy/shop.util.ts:156` | 🛒 | shop item marks (catalogue content, stored in inventories) | kept |
| `src/lib/economy/shop.util.ts:164` | 📱 | shop item marks (catalogue content, stored in inventories) | kept |
| `src/lib/economy/shop.util.ts:175` | 💰 | shop item marks (catalogue content, stored in inventories) | kept |
| `src/lib/economy/shop.util.ts:183` | 🚚 | shop item marks (catalogue content, stored in inventories) | kept |
| `src/lib/economy/shop.util.ts:191` | 💻 | shop item marks (catalogue content, stored in inventories) | kept |
| `src/lib/economy/shop.util.ts:199` | 👨‍⚕️ | shop item marks (catalogue content, stored in inventories) | kept |
| `src/lib/economy/shopScreen.util.ts:105` | ✨ | Star, prestige, perks | md_star |
| `src/lib/economy/shopScreen.util.ts:221` | 🎭 | Roles | md_tag |
| `src/lib/economy/shopScreen.util.ts:262` | 🛒 | The shop | md_cart |
| `src/lib/economy/shopScreen.util.ts:269` | ✅ | Success, done, accepted | md_check |
| `src/lib/economy/shopScreen.util.ts:342` | ⬅️ | Previous page, back | md_previous |
| `src/lib/economy/shopScreen.util.ts:364` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/economy/tuningPanel.util.ts:46` | ⚙️ | Settings | md_settings |
| `src/lib/format/format.util.ts:146` | ▬ | progress bar knob | kept |
| `src/lib/format/format.util.ts:146` | 🔘 | progress bar knob | kept |
| `src/lib/format/format.util.ts:146` | ▬ | progress bar knob | kept |
| `src/lib/games/hackReport.util.ts:28` | 💻 | joke flavour | kept |
| `src/lib/games/hackReport.util.ts:29` | 📦 | joke flavour | kept |
| `src/lib/games/hackReport.util.ts:30` | 🔑 | joke flavour | kept |
| `src/lib/games/hackReport.util.ts:31` | 📡 | joke flavour | kept |
| `src/lib/games/hackReport.util.ts:32` | 💳 | joke flavour | kept |
| `src/lib/games/hackReport.util.ts:33` | 🔍 | joke flavour | kept |
| `src/lib/games/hackReport.util.ts:34` | ☁️ | joke flavour | kept |
| `src/lib/giveaways/giveaways.util.ts:32` | 🎉 | the reaction members enter with | kept |
| `src/lib/ideas/ideaPanel.util.ts:14` | ✅ | Success, done, accepted | md_check |
| `src/lib/ideas/ideaPanel.util.ts:15` | ❌ | Error, refused, closed | md_cross |
| `src/lib/ideas/ideaPanel.util.ts:21` | 🟡 | Time, reminders, waiting | md_clock |
| `src/lib/ideas/ideaPanel.util.ts:50` | 💡 | Ideas and suggestions | md_bulb |
| `src/lib/ideas/ideaPanel.util.ts:54` | 👍 | vote buttons (no icon for a vote) | kept |
| `src/lib/ideas/ideaPanel.util.ts:54` | 👎 | vote buttons (no icon for a vote) | kept |
| `src/lib/ideas/ideaPanel.util.ts:69` | 💡 | Ideas and suggestions | md_bulb |
| `src/lib/ideas/ideaPanel.util.ts:89` | 💡 | Ideas and suggestions | md_bulb |
| `src/lib/ideas/ideaPanel.util.ts:98` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/info/helpPages.util.ts:80` | 📊 | Statistics | md_chart |
| `src/lib/info/helpPages.util.ts:84` | 🔤 | Settings | md_settings |
| `src/lib/info/helpPages.util.ts:88` | 📂 | Information, help, guides | md_book |
| `src/lib/info/helpPages.util.ts:92` | 💬 | Conversation, feedback | md_chat |
| `src/lib/info/helpPages.util.ts:105` | 🖥️ | Statistics | md_chart |
| `src/lib/info/helpPages.util.ts:193` | 📚 | Information, help, guides | md_book |
| `src/lib/info/helpPages.util.ts:208` | 📚 | Information, help, guides | md_book |
| `src/lib/invites/invitePanel.util.ts:22` | 📨 | Mail, messages, invites | md_mail |
| `src/lib/invites/invitePanel.util.ts:27` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/invites/inviteTracker.util.ts:125` | 📨 | Mail, messages, invites | md_mail |
| `src/lib/levelling/levelPanel.util.ts:49` | 🟢 | Switched on, running | md_on |
| `src/lib/levelling/levelPanel.util.ts:49` | 🔴 | Switched off, stopped | md_off |
| `src/lib/levelling/levelPanel.util.ts:50` | 📈 | Levelling, level up | md_levelup |
| `src/lib/moderation/antiLinkPanel.util.ts:20` | 🔗 | Moderation and protection | md_shield |
| `src/lib/moderation/auditMediaPanel.util.ts:71` | 🖼️ | Pictures and media | md_image |
| `src/lib/moderation/auditPanel.util.ts:58` | 📋 | Logs, lists, quests | md_clipboard |
| `src/lib/moderation/auditPanel.util.ts:69` | 📋 | Logs, lists, quests | md_clipboard |
| `src/lib/moderation/auditPanel.util.ts:71` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/moderation/auditPanel.util.ts:76` | 📋 | Logs, lists, quests | md_clipboard |
| `src/lib/moderation/auditPanel.util.ts:78` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/moderation/auditPanel.util.ts:145` | 🖼️ | Pictures and media | md_image |
| `src/lib/moderation/auditPanel.util.ts:166` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/moderation/auditPanel.util.ts:172` | ✅ | Success, done, accepted | md_check |
| `src/lib/moderation/auditPanel.util.ts:181` | 🖼️ | Pictures and media | md_image |
| `src/lib/moderation/warnLadderPanel.util.ts:15` | ⚖️ | Warning, something to fix | md_warning |
| `src/lib/moderation/warnLadderPanel.util.ts:68` | ➕ | Add, joined | md_plus |
| `src/lib/moderation/warnLadderPanel.util.ts:75` | 🗑️ | Delete | md_trash |
| `src/lib/modmail/messageReport.util.ts:103` | 🚩 | Reports and bugs | md_flag |
| `src/lib/modmail/modmailActions.util.ts:231` | 📬 | Mail, messages, invites | md_mail |
| `src/lib/modmail/modmailActions.util.ts:244` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/modmail/modmailActions.util.ts:248` | ✅ | a reaction the bot adds | kept |
| `src/lib/modmail/modmailActions.util.ts:269` | ✅ | a reaction the bot adds | kept |
| `src/lib/modmail/modmailActions.util.ts:277` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/modmail/modmailActions.util.ts:300` | 🔒 | Locked, closed | md_lock |
| `src/lib/modmail/modmailActions.util.ts:300` | 🔒 | Locked, closed | md_lock |
| `src/lib/modmail/modmailActions.util.ts:310` | 📬 | Mail, messages, invites | md_mail |
| `src/lib/modmail/modmailPanel.util.ts:14` | 📬 | Mail, messages, invites | md_mail |
| `src/lib/modmail/modmailPanel.util.ts:25` | 📬 | Mail, messages, invites | md_mail |
| `src/lib/modmail/modmailPanel.util.ts:44` | 📬 | Mail, messages, invites | md_mail |
| `src/lib/modmail/modmailPanel.util.ts:46` | ✏️ | Forms, applications, editing | md_pencil |
| `src/lib/modmail/modmailPanel.util.ts:59` | 📬 | Mail, messages, invites | md_mail |
| `src/lib/modmail/modmailPanel.util.ts:80` | 📬 | Mail, messages, invites | md_mail |
| `src/lib/modmail/modmailPanel.util.ts:99` | 📬 | Mail, messages, invites | md_mail |
| `src/lib/modmail/modmailPanel.util.ts:121` | 📬 | Mail, messages, invites | md_mail |
| `src/lib/modmail/modmailPanel.util.ts:129` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/music/musicBinaries.util.ts:175` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/music/musicPanel.util.ts:40` | 📺 | music source mark | kept |
| `src/lib/music/musicPanel.util.ts:41` | 🔊 | music source mark | kept |
| `src/lib/music/musicPanel.util.ts:42` | 🟢 | Switched on, running | md_on |
| `src/lib/music/musicPanel.util.ts:43` | 🎧 | music source mark | kept |
| `src/lib/music/musicPanel.util.ts:92` | 🔴 | Switched off, stopped | md_off |
| `src/lib/music/musicPanel.util.ts:92` | ⏸️ | Pause, frozen | md_pause |
| `src/lib/music/musicPanel.util.ts:92` | 🔴 | Switched off, stopped | md_off |
| `src/lib/music/musicPanel.util.ts:97` | ⏸️ | Pause, frozen | md_pause |
| `src/lib/music/musicPanel.util.ts:112` | 🔊 | Volume up, voice | md_volume_up |
| `src/lib/music/musicPanel.util.ts:112` | 🔊 | Volume up, voice | md_volume_up |
| `src/lib/music/musicPanel.util.ts:113` | 🔁 | Refresh, repeat | md_refresh |
| `src/lib/music/musicPanel.util.ts:114` | 👤 | Community, people, welcome | md_community |
| `src/lib/music/musicPanel.util.ts:137` | ➕ | Add, joined | md_plus |
| `src/lib/music/musicPanel.util.ts:149` | ⏮️ | First page, previous track | md_first |
| `src/lib/music/musicPanel.util.ts:155` | ▶️ | Play, resume | md_play |
| `src/lib/music/musicPanel.util.ts:155` | ⏸️ | Pause, frozen | md_pause |
| `src/lib/music/musicPanel.util.ts:159` | ⏭️ | Last page, skip track | md_last |
| `src/lib/music/musicPanel.util.ts:163` | 🔁 | Refresh, repeat | md_refresh |
| `src/lib/music/musicPanel.util.ts:169` | ⏹️ | Stop | md_stop |
| `src/lib/music/musicPanel.util.ts:190` | 🔀 | Shuffle | md_shuffle |
| `src/lib/music/musicPanel.util.ts:196` | 🔉 | Volume down | md_volume_down |
| `src/lib/music/musicPanel.util.ts:202` | 🔊 | Volume up, voice | md_volume_up |
| `src/lib/music/musicPanel.util.ts:205` | 🔄 | Refresh, repeat | md_refresh |
| `src/lib/music/musicPanel.util.ts:237` | ⏸️ | Pause, frozen | md_pause |
| `src/lib/music/musicPanel.util.ts:237` | 🎵 | Music | md_music |
| `src/lib/music/musicPanel.util.ts:256` | ⏮️ | First page, previous track | md_first |
| `src/lib/music/musicSources.util.ts:47` | 🎵 | Music | md_music |
| `src/lib/music/musicSources.util.ts:48` | 🎵 | Music | md_music |
| `src/lib/music/musicSources.util.ts:49` | 🎵 | Music | md_music |
| `src/lib/music/musicSystemPanel.util.ts:23` | 🎛️ | Settings | md_settings |
| `src/lib/music/musicSystemPanel.util.ts:37` | 🚫 | Error, refused, closed | md_cross |
| `src/lib/music/musicSystemPanel.util.ts:37` | ✅ | Success, done, accepted | md_check |
| `src/lib/music/musicSystemPanel.util.ts:42` | 🎧 | Community, people, welcome | md_community |
| `src/lib/notices/noticePanel.util.ts:16` | 📣 | Announcements and notices | md_megaphone |
| `src/lib/notices/noticePanel.util.ts:17` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/notices/noticePanel.util.ts:18` | ✅ | Success, done, accepted | md_check |
| `src/lib/notices/noticePanel.util.ts:36` | ⏳ | Time, reminders, waiting | md_clock |
| `src/lib/notices/noticePanel.util.ts:52` | 📣 | Announcements and notices | md_megaphone |
| `src/lib/notices/noticePanel.util.ts:132` | 📣 | Announcements and notices | md_megaphone |
| `src/lib/notices/noticePanel.util.ts:133` | 🔔 | Notify again | md_bell |
| `src/lib/notices/noticePanel.util.ts:143` | 📣 | Announcements and notices | md_megaphone |
| `src/lib/notices/noticePanel.util.ts:180` | 📣 | Announcements and notices | md_megaphone |
| `src/lib/raid/raidActions.util.ts:156` | 🛡️ | Moderation and protection | md_shield |
| `src/lib/raid/raidActions.util.ts:156` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/raid/raidActions.util.ts:184` | 🚨 | Alarm, a failure to look at now | md_alarm |
| `src/lib/raid/raidPanel.util.ts:15` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/raid/raidPanel.util.ts:19` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/raid/raidPanel.util.ts:25` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/raid/raidPanel.util.ts:48` | 🛡️ | Moderation and protection | md_shield |
| `src/lib/reminders/reminderPanel.util.ts:38` | ⏰ | Time, reminders, waiting | md_clock |
| `src/lib/reminders/reminderPanel.util.ts:69` | ⏰ | Time, reminders, waiting | md_clock |
| `src/lib/reminders/reminderPanel.util.ts:89` | ⏰ | Time, reminders, waiting | md_clock |
| `src/lib/reminders/reminderPanel.util.ts:118` | ⏰ | Time, reminders, waiting | md_clock |
| `src/lib/reminders/reminderPanel.util.ts:119` | ⏰ | Time, reminders, waiting | md_clock |
| `src/lib/roles/roleMenuPanel.util.ts:43` | 🎭 | Roles | md_tag |
| `src/lib/roles/roleMenuPanel.util.ts:106` | 🎭 | Roles | md_tag |
| `src/lib/roles/roleMenuPanel.util.ts:132` | ➕ | Add, joined | md_plus |
| `src/lib/roles/roleMenuPanel.util.ts:177` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/roles/roleMenuPanel.util.ts:207` | 🎭 | Roles | md_tag |
| `src/lib/scheduledMessages/scheduledMessagePanel.util.ts:30` | ⏰ | Time, reminders, waiting | md_clock |
| `src/lib/scheduledMessages/scheduledMessagePanel.util.ts:94` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/scheduledMessages/scheduledMessagePanel.util.ts:114` | ⏰ | Time, reminders, waiting | md_clock |
| `src/lib/settings/autoRolePanel.util.ts:24` | 🎭 | Roles | md_tag |
| `src/lib/settings/autoRolePanel.util.ts:35` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/settings/countingPanel.util.ts:19` | 🔢 | Counting | md_hash |
| `src/lib/settings/settingsPanel.util.ts:77` | 🟢 | comment | kept |
| `src/lib/settings/settingsPanel.util.ts:77` | 🔴 | comment | kept |
| `src/lib/settings/settingsPanel.util.ts:79` | 🟢 | Switched on, running | md_on |
| `src/lib/settings/settingsPanel.util.ts:79` | 🔴 | Switched off, stopped | md_off |
| `src/lib/settings/settingsScreen.util.ts:126` | 🟢 | comment | kept |
| `src/lib/settings/settingsScreen.util.ts:126` | 🔴 | comment | kept |
| `src/lib/settings/settingsScreen.util.ts:128` | 🟢 | Switched on, running | md_on |
| `src/lib/settings/settingsScreen.util.ts:128` | 🔴 | Switched off, stopped | md_off |
| `src/lib/settings/verifyPanel.util.ts:68` | 🛡️ | Moderation and protection | md_shield |
| `src/lib/settings/verifyPanel.util.ts:77` | 🛡️ | Moderation and protection | md_shield |
| `src/lib/settings/verifyPanel.util.ts:94` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/settings/verifyPanel.util.ts:101` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/settings/voiceStatsPanel.util.ts:21` | 📊 | Statistics | md_chart |
| `src/lib/settings/voiceStatsPanel.util.ts:34` | 👥 | Community, people, welcome | md_community |
| `src/lib/settings/voiceStatsPanel.util.ts:47` | 🤖 | Statistics | md_chart |
| `src/lib/staff/staffLimits.util.ts:264` | ⛔ | Error, refused, closed | md_cross |
| `src/lib/staff/staffPanel.util.ts:62` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/staff/staffPanel.util.ts:81` | ⛔ | Error, refused, closed | md_cross |
| `src/lib/staff/staffPanel.util.ts:116` | 🛡️ | Moderation and protection | md_shield |
| `src/lib/staff/staffRequestPost.util.ts:30` | ✅ | Success, done, accepted | md_check |
| `src/lib/staff/staffRequestPost.util.ts:31` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/staff/staffRequestPost.util.ts:35` | ❌ | Error, refused, closed | md_cross |
| `src/lib/staff/staffRequestPost.util.ts:46` | 🛡️ | Moderation and protection | md_shield |
| `src/lib/staff/staffRequestPost.util.ts:80` | ⛔ | Error, refused, closed | md_cross |
| `src/lib/staff/staffRequestPost.util.ts:95` | ✅ | Success, done, accepted | md_check |
| `src/lib/starboard/starboard.constants.ts:6` | ⭐ | comment | kept |
| `src/lib/starboard/starboardActions.util.ts:155` | ⭐ | comment | kept |
| `src/lib/starboard/starboardActions.util.ts:172` | ⭐ | Star, prestige, perks | md_star |
| `src/lib/starboard/starboardActions.util.ts:195` | ⭐ | Star, prestige, perks | md_star |
| `src/lib/starboard/starboardActions.util.ts:207` | ⭐ | Star, prestige, perks | md_star |
| `src/lib/starboard/starboardActions.util.ts:219` | ⭐ | Star, prestige, perks | md_star |
| `src/lib/starboard/starboardActions.util.ts:220` | ⭐ | Star, prestige, perks | md_star |
| `src/lib/starboard/starboardActions.util.ts:254` | ⭐ | Star, prestige, perks | md_star |
| `src/lib/starboard/starboardPanel.util.ts:87` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/support/supportScreen.util.ts:24` | 🚀 | Information, help, guides | md_book |
| `src/lib/support/supportScreen.util.ts:25` | 🖥️ | Statistics | md_chart |
| `src/lib/support/supportScreen.util.ts:26` | ⚙️ | Settings | md_settings |
| `src/lib/support/supportScreen.util.ts:27` | 🛡️ | Moderation and protection | md_shield |
| `src/lib/support/supportScreen.util.ts:28` | 🎉 | The brand, celebrations and confetti | md_mango |
| `src/lib/support/supportScreen.util.ts:29` | 🎵 | Music | md_music |
| `src/lib/support/supportScreen.util.ts:30` | 🧰 | Maintenance, troubleshooting | md_wrench |
| `src/lib/support/supportScreen.util.ts:102` | 📖 | Information, help, guides | md_book |
| `src/lib/support/supportScreen.util.ts:103` | 💬 | Conversation, feedback | md_chat |
| `src/lib/tempVoice/tempVoicePanel.util.ts:20` | 🔊 | Volume up, voice | md_volume_up |
| `src/lib/tempVoice/tempVoicePanel.util.ts:44` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/tickets/ticketActions.util.ts:108` | 🎫 | Tickets, lottery | md_ticket |
| `src/lib/tickets/ticketActions.util.ts:180` | 🎫 | Tickets, lottery | md_ticket |
| `src/lib/welcome/goodbyePanel.util.ts:32` | 👋 | Community, people, welcome | md_community |
| `src/lib/welcome/goodbyePanel.util.ts:47` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/welcome/welcomePanel.util.ts:31` | 👋 | Community, people, welcome | md_community |
| `src/lib/welcome/welcomePanel.util.ts:38` | 👋 | Community, people, welcome | md_community |
| `src/lib/wordFilter/wordFilterActions.util.ts:178` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/wordFilter/wordFilterActions.util.ts:182` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/wordFilter/wordFilterActions.util.ts:184` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/wordFilter/wordFilterActions.util.ts:202` | 🛡️ | Moderation and protection | md_shield |
| `src/lib/wordFilter/wordFilterPanel.util.ts:63` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/wordFilter/wordFilterPanel.util.ts:68` | ⚠️ | Warning, something to fix | md_warning |
| `src/lib/wordFilter/wordFilterPanel.util.ts:85` | 🛡️ | Moderation and protection | md_shield |
| `src/lib/wordFilter/wordFilterPanel.util.ts:183` | 🛡️ | Moderation and protection | md_shield |
