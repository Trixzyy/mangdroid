# Decisions already made — do not relitigate

One file per feature or rule, holding what about it is load-bearing. Most points name a bug that already happened.
**Read a feature's file before changing the feature, and change the file in the same commit as the rule.**

| File                                               | What it covers                                                                           |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| [layout.md](layout.md)                             | One command object for both surfaces, lowercase folders, no `types/` directory           |
| [leaderboard.md](leaderboard.md)                   | One `/leaderboard`, no pages, its buttons; no command that only forwards to another      |
| [music.md](music.md)                               | yt-dlp and FFmpeg, passthrough, buffering, volume, the live panel, sources, refusals     |
| [new-money.md](new-money.md)                       | Administrator for large prizes, a new account's transfers, heists while on cooldown      |
| [economy-reset.md](economy-reset.md)               | `npm run economy:reset`: a new start for one server, its dry run and taking it back      |
| [money-record.md](money-record.md)                 | Where money comes from and goes, held money, the daily count, batches, closing, the lock |
| [warnings.md](warnings.md)                         | Warning steps, `issueWarning`, expiry, kick and ban from the dashboard                   |
| [word-filter.md](word-filter.md)                   | One filter over three stored lists, when they are shown apart, how words are matched     |
| [support.md](support.md)                           | `/ask` and the help desk: articles only, the model picks an id, the leak guard           |
| [casino.md](casino.md)                             | The casino was removed: the refund of what it held, and its name still accepted          |
| [role-menus.md](role-menus.md)                     | What a menu may offer, the grant rule, roles the bot hands out by itself                 |
| [reminders.md](reminders.md)                       | Lease and delivery, the DM fallback, unlogged text                                       |
| [ideas.md](ideas.md)                               | The idea board: votes, numbering, staff decisions; not `/feedback idea`                  |
| [starboard.md](starboard.md)                       | Claiming a repost, no pings, who starred is never kept                                   |
| [right-click-actions.md](right-click-actions.md)   | Warn, Time out, Report message, Add to starboard: gates and the five-per-kind cap        |
| [languages.md](languages.md)                       | Translated menus and shared refusals, `readerLanguage`, `say`                            |
| [temp-voice.md](temp-voice.md)                     | Join to create: only recorded channels are deleted, the sweep                            |
| [auto-responders.md](auto-responders.md)           | Whole-word triggers, scheduled posts with a lease, late posts skipped                    |
| [afk-and-goodbyes.md](afk-and-goodbyes.md)         | Away notes and goodbye messages                                                          |
| [birthdays.md](birthdays.md)                       | Day and month only, one post a year, who is pinged                                       |
| [cases.md](cases.md)                               | `recordCase`, numbering, warnings from before cases existed                              |
| [raid-protection.md](raid-protection.md)           | Holds as timeouts, join counting in memory, one alert per spike                          |
| [appeals.md](appeals.md)                           | Who can appeal, one open appeal, claiming the decision                                   |
| [applications.md](applications.md)                 | Moderator applications: reviewers are staff levels, votes, pictures, what expires        |
| [modmail.md](modmail.md)                           | One open conversation per person, nothing written is stored, relays                      |
| [invites.md](invites.md)                           | Telling which invite was used, counts in memory, the board                               |
| [transcripts.md](transcripts.md)                   | How a closed ticket is drawn without holding the bot up                                  |
| [tuning.md](tuning.md)                             | Pay and XP rates scale the bot's numbers rather than replacing them                      |
| [bounties.md](bounties.md)                         | Raiding a bank: where every coin is held, who may join, restarts                         |
| [goal-and-looks.md](goal-and-looks.md)             | The weekly server goal, and titles and styles                                            |
| [robbing.md](robbing.md)                           | Three ways to rob, one revenge, and why no hour of protection                            |
| [economy-guide.md](economy-guide.md)               | The generated guide, and how a Discord screen links to a topic of it                     |
| [gathering.md](gathering.md)                       | Luck, the collection, scouting trips, Mango's Plantation and his stash                   |
| [pet-trips.md](pet-trips.md)                       | What a pet can fetch, how the places rotate, and why it never comes back empty           |
| [prestige.md](prestige.md)                         | What counts, what is given up, what the bonus reaches                                    |
| [facilities.md](facilities.md)                     | What improving a business does, and why it is lost with the business                     |
| [contracts.md](contracts.md)                       | Town contracts: the quarter one person can fill, and what is kept about whom             |
| [careers.md](careers.md)                           | The task on a shift, where its answer is kept, and changing jobs                         |
| [first-steps.md](first-steps.md)                   | Eight goals for somebody new: read from the account, paid once, no claiming              |
| [shop.md](shop.md)                                 | The shop: one menu between six parts, nothing bought from a list, old names kept         |
| [shop-roles.md](shop-roles.md)                     | Roles for sale: Manage Roles, nothing that moderates, debit then add                     |
| [notices.md](notices.md)                           | The owners' notifications: one mention each, scheduling, readers                         |
| [delete-my-data.md](delete-my-data.md)             | `ERASURE`, what is kept, the three-step command                                          |
| [blacklist.md](blacklist.md)                       | What a blacklisted account may still reach on the dashboard                              |
| [feature-switches.md](feature-switches.md)         | `DISABLED_FEATURES` and `BOT_FEATURES`                                                   |
| [giveaways.md](giveaways.md)                       | Entering in a rush, the counted post, a fair draw, drawing again, older giveaways        |
| [gifts.md](gifts.md)                               | What staff and giveaways hand out, who may, and a prize that arrives once                |
| [audit-log.md](audit-log.md)                       | A channel per group or event, who did it, the post's limits and its buttons              |
| [audit-ignores.md](audit-ignores.md)               | Channels the audit log leaves out: what is still logged, and what a write may not drop   |
| [levelling-ignores.md](levelling-ignores.md)       | Channels, categories and roles that earn no XP, in text or voice                         |
| [analytics.md](analytics.md)                       | Shardlens: the collector, audit mode, what leaves the bot, the three keys                |
| [own-database.md](own-database.md)                 | The `db:*` commands: moving, backups, restoring, who may reach the database              |
| [greeting-the-inviter.md](greeting-the-inviter.md) | The one message to whoever adds the bot                                                  |

The larger features built here have their design in a plan as well: [the anti-nuke and staff levels](../../plans/anti-nuke.md),
[the word filter](../../plans/automod.md), [media in the audit log](../../plans/audit-media.md) and
[the economy](../../plans/economy.md). Read the plan before changing one of them.

**Global by design.** The blacklist, the user profile, reminders, the notifications' read state and analytics opt-outs
are deliberately not per server. See [multi-guild rules](../multi-guild.md).
