# Stage 5: moderator permissions and anti-nuke

Status: **design note, waiting for approval.** Nothing here is built yet.

## 1. The brief, checked against the code

The brief is right about the core constraint. Five more things about how the bot works today shape the design:

- **Every moderation command asks Discord's own permission.** `/ban` declares `permissions: [BanMembers]`, and
  `buildSlashCommand` registers that as the command's `default_member_permissions` (`src/core/command.ts`). So a
  moderator without Ban Members **cannot even see** `/ban` in the slash menu, and `runChecks` refuses them on the
  prefix side. "Act through the bot without holding Ban Members" is impossible today, not just unconfigured.
- **Registration is global, not per server.** Commands are registered once for every server (unless
  `DISCORD_DEV_GUILD_ID` is set). `default_member_permissions` cannot differ between servers, so the bot cannot
  give staff in one server a different default from another.
- **Server admins can already override visibility.** Server Settings → Integrations lets an admin let a role or
  member use a command whatever its default ([Discord: Command Permissions](https://support-apps.discord.com/hc/en-us/articles/26501869403159-Command-Permissions)).
  That override only changes who _sees_ the command. The bot's own check in `runChecks` still runs afterwards.
- **The bot already reads the audit log live.** Stage 2 added `outsideCases.event.ts` on
  `GuildAuditLogEntryCreate`, which needs View Audit Log and the `GuildModeration` intent (both already used).
  The watchdog can share that listener rather than poll.
- **Actions the bot performs show the bot as the executor** in Discord's audit log, with the moderator only named
  in the reason. So the watchdog must skip the bot's own entries (as `outsideCases` does), and anything done
  _through_ the bot is limited by the bot's own staff layer instead.

## 2. Research

**Discord's limits**

- Audit log entries are kept 45 days. Reading them needs View Audit Log, and `GUILD_AUDIT_LOG_ENTRY_CREATE`
  delivers each entry as it is written. Some types (message deletes, moves, position updates) merge into one
  entry with a `count`, and a merged update fires no new event
  ([audit log docs](https://docs.discord.com/developers/resources/audit-log)). Bans, kicks, channel and role
  deletes, role updates, webhook creates and bot adds do not merge, so each one can be counted.
- Bots get 50 requests a second globally, with per-route limits on top; 10,000 refused requests in 10 minutes earns
  a temporary block ([rate limits](https://docs.discord.com/developers/topics/rate-limits)). Undoing a nuke has to
  queue its requests, not fire them all at once.
- `POST /guilds/{id}/bulk-ban` bans up to 200 users in one request and needs Ban Members **and** Manage Server
  ([guild docs](https://docs.discord.com/developers/resources/guild)). A nuker can empty a server in a handful of
  requests, so the watchdog has to react within seconds, and it has to count users, not requests.
- A bot can only act on members whose highest role is below its own, and never on the server owner. Every
  response below depends on the bot's role sitting above the staff roles.

**How other bots do it**

Read from each bot's own documentation on 6 December 2026. Numbers are their documented defaults or advice; where a
bot publishes none, the cell says so.

|                                  | Wick                                                                                                  | Security                                                                                                                                                                                                         | SCNX anti-nuke                                                                                    | greed / bleed-style                                          | Zeppelin, Carl-bot                                                                              |
| -------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Counts                           | per person                                                                                            | per person, plus a server-wide score (Beast Mode)                                                                                                                                                                | per person                                                                                        | per person                                                   | n/a (no anti-nuke)                                                                              |
| Window                           | tuned by hand, none published                                                                         | 10 minutes, every trigger                                                                                                                                                                                        | per trigger, 30 s to 120 s                                                                        | per module, no window published                              | n/a                                                                                             |
| Example limits                   | none published                                                                                        | "2 or 3 bans per 10 minutes" suits most servers                                                                                                                                                                  | 3 channel deletes a minute, 5 bans in 2 minutes, 2 permission escalations in 2 minutes            | none published                                               | n/a                                                                                             |
| On first offence (no limit)      | dangerous permission added to any role, vanity change                                                 | bot added (bot kicked too), prune, dangerous role given, dangerous permission added                                                                                                                              | none                                                                                              | none                                                         | n/a                                                                                             |
| Default response                 | quarantine role (strip roles, see nothing), DM owners                                                 | your choice: clear roles, kick, ban                                                                                                                                                                              | strip all roles                                                                                   | strip, kick or ban                                           | n/a                                                                                             |
| Exemptions                       | owner; "Trusted Admins" fully immune, and Wick says do **not** add any                                | owner, anyone above the bot, whitelist per trigger (Roles: Ban, Users: Kick…)                                                                                                                                    | owner, exempt list, and a **temporary** whitelist that expires (30m, 2h, 1d) and still logs       | whitelist (bypass) separate from trust (may change settings) | n/a                                                                                             |
| Attack spread over many accounts | lockdown                                                                                              | Beast Mode: every risky action adds to one score; past it, everything is punished at once for 1 to 2 hours                                                                                                       | no                                                                                                | no                                                           | n/a                                                                                             |
| Restore                          | snapshots ("Imaging") on a timer, everything except messages and member roles; without them "finicky" | backups every 6 h to weekly, keep 1 to 14; deleted items kept 90 days; preview before restore; safety backup first; backups pause 2 h after an attack; can undo all a punished member deleted in the last 30 min | Undo button on the alert; 30-day snapshots; reports an "Incomplete Nuke Response" after a restart | none                                                         | n/a                                                                                             |
| Lockdown                         | Panic Mode: only owner and bot keep power                                                             | no                                                                                                                                                                                                               | no                                                                                                | no                                                           | n/a                                                                                             |
| Moderation through the bot       | no                                                                                                    | grant single commands to a member by ID, no Discord permission needed; those commands count towards the anti-nuke limits                                                                                         | no                                                                                                | no                                                           | Zeppelin: numbered levels per role or user, `can_ban`/`can_kick` per level; Carl-bot: mod roles |
| Setup advice                     | bot role at the top, quarantine role right under it; no dangerous permission on member roles          | start low; whitelist a busy role rather than raise everyone's limit                                                                                                                                              | bot role above everyone it must act on, or responses fail silently                                | whitelist and trust staff and bots first                     | n/a                                                                                             |

Discord itself now has **Activity Alerts** and **Security Actions**: it warns staff about unusual joins or DMs and
lets them pause invites and DMs for a while. That covers raids, not a rogue admin, so it complements this rather than
replacing it.

Sources: [Wick features](https://docs.wickbot.com/intro/features/), [Wick setup](https://docs.wickbot.com/setup/),
[Security anti-nuke](https://docs.securitybot.gg/protection/anti-nuke.md),
[Security whitelists](https://docs.securitybot.gg/access/whitelists.md),
[Security Beast Mode](https://docs.securitybot.gg/protection/beast-mode.md),
[Security recovery](https://docs.securitybot.gg/settings/recovery.md),
[Security moderation](https://docs.securitybot.gg/access/moderation.md),
[SCNX anti-nuke](https://docs.scnx.xyz/docs/custom-bot/modules/moderation/anti-nuke/),
[greed anti-nuke](https://docs.greed.best/security/antinuke),
[Zeppelin mod actions](https://selfhosting-n497rou17-hangar.vercel.app/config/moderation/mod_actions),
[Discord Activity Alerts](https://support.discord.com/hc/en-us/articles/17439993574167).
Beemo does anti-raid only, which raid protection already covers here.

**What they agree on, and what this design takes from it**

1. **Count per person in a window, and make the window long.** A 1-minute window misses a patient nuker; Security
   counts everything over 10 minutes. The tiers below now use 10 minutes.
2. **Some actions trip on the first one.** Adding a bot, pruning, and giving a dangerous permission to a role or to
   @everyone are instant triggers in Security and Wick, because there is no innocent burst of them. Balanced and
   Strict now treat them that way.
3. **Strip roles by default, ban only by choice.** Every bot defaults to taking power away and leaving the person in
   the server so a human can look. Containment here does the same.
4. **The exemption list is the weak spot.** Wick tells servers not to use its fully immune list at all. So the
   trusted list here is per action (trusted for bans is not trusted for deletes), can expire like SCNX's, and trusted
   people are still logged and still count towards the server-wide alarm. Trust to change the settings is a separate
   thing from being exempt, as greed splits it.
5. **Catch attacks spread across accounts.** Beast Mode is the one idea here not in the first draft: a server-wide
   score, so five accounts deleting one channel each still trips. Added as its own PR.
6. **Restore is a preview, not a reflex.** Security shows every change first, takes a safety backup, and pauses its
   own backups for two hours so a damaged server never overwrites a good snapshot. SCNX puts an Undo button on the
   alert and reports a response a restart cut short. All four are taken.
7. **Moderation through the bot is rare, and nobody gates it.** Only Security lets a member run single commands
   without the Discord permission, and it counts those towards the same limits. Nobody asks a second moderator past
   a limit. That part of the brief has no prior art to copy, so it is built carefully and opt-in.
8. **Everything depends on the bot's role being on top.** Every bot's setup says so first, and SCNX notes responses
   fail silently otherwise. The health check makes it the first, red line.

The gap none of them fill is the brief's: **rate-limiting moderators acting through the bot, with a second
moderator's approval past the limit.** Every anti-nuke bot only reacts after Discord has carried out the action.

## 3. Options

1. **Watchdog only.** Count dangerous actions per person from the audit log and respond. It works whatever
   permissions moderators hold, but it can only react after the damage, and against a bulk ban that is up to 200
   people per request.
2. **Bot-mediated moderation only.** Staff levels and rate limits on the bot's own commands. This stops a rogue
   moderator only if they cannot bypass the bot, so it is useless while mod roles keep Ban Members.
3. **Both, plus a setup check (recommended).** The bot is the safe way to moderate. The watchdog covers whatever
   still happens outside it: admins, other bots, a compromised account. The setup screen walks a server towards
   taking Ban, Kick, Manage Roles, Manage Channels and Administrator off mod roles once it trusts the bot.

## 4. Recommendation

### a. Moderation through the bot: staff levels

- **Four levels per server:** helper, moderator, senior and admin. Each maps to Discord roles. Each action (warn,
  timeout, kick, ban, unban, softban, purge, lock, role give/take, nickname) gets a minimum level. The defaults:
  helper can warn and time out up to an hour; moderator adds kick and longer timeouts; senior adds ban and unban;
  admin can do everything. Every mapping is editable on the dashboard and in `/staff`.
- **Off by default, so nothing changes until a server opts in.** While it is off, today's rule stands: each command
  asks its Discord permission. Once it is on, `runChecks` allows an action to anybody who **either** holds the
  Discord permission **or** has the staff level for it. Server owners and Administrator always pass.
- **Visibility in the slash menu.** Because registration is global, the bot cannot lower `/ban`'s default per server.
  Two choices:
  - **(Recommended) The setup screen tells admins to add one Integrations override** per staff role, with a
    screenshot-style guide and a "check it" button that reads the command's permissions with
    `GET /applications/{app}/guilds/{guild}/commands/permissions` (needs only the bot's token). Prefix commands work
    straight away either way.
  - Alternatively, ask for the `applications.commands.permissions.update` OAuth scope when an admin signs in to the
    dashboard, so the bot can write the override for them. That adds a scary-looking scope to everybody's sign-in,
    which is why I do not recommend it.
- **The bot still checks the role hierarchy for staff actions**, exactly as Discord would: a moderator cannot ban
  somebody whose highest role is at or above theirs, even through the bot.

### b. Per-moderator rate limits and approvals

- **Limits per action per staff member**, for example 3 bans or 5 kicks in 10 minutes (per-server, editable). Admins
  are limited too, at higher defaults, because a compromised admin account is the main threat. The server owner is
  never limited.
- **Past the limit, the next action becomes a request.** The bot posts it in the staff alert channel with Approve and
  Deny buttons. Another staff member at the same level or higher approves it, never the requester. Requests expire
  after 15 minutes. They are stored in MongoDB with a TTL, so a restart does not lose them.
- **Repeated requests suspend the requester's bot access.** Three refused or expired requests in an hour, or any
  request while already suspended, suspends that staff member's bot access until an admin lifts it. The bot alerts
  the owner and admins. Suspension does **not** strip their Discord roles; the watchdog handles that if they turn to
  Discord's own tools.
- Counts are kept in memory per `guildId:userId`, like cooldowns ([multi-guild.md](../conventions/multi-guild.md)). A restart forgets them, which errs
  towards letting a moderator work. Suspensions and requests are stored.

### c. Anti-nuke watchdog

- **Watched, per person, from the audit log:** bans (counting each user of a bulk ban), kicks, prunes, channel
  deletes, role deletes, roles given Administrator, Ban, Kick, Manage Server, Manage Roles or Manage Channels,
  @everyone given any of those, webhook creation, and bots added.
- **Thresholds per server, counted per person over 10 minutes.** The tier you choose sets the defaults, and each
  number can be changed:

  | Tier     | Bans or kicks | Channel or role deletes | Webhooks created | Bot added, prune, dangerous grant |
  | -------- | ------------- | ----------------------- | ---------------- | --------------------------------- |
  | Relaxed  | 10            | 5                       | 5                | alert only                        |
  | Balanced | 5             | 3                       | 3                | the first one                     |
  | Strict   | 3             | 2                       | 1                | the first one                     |

- **A server-wide alarm** (Security's Beast Mode): every watched action from anyone adds points to one score for the
  server. Past it, every watched action is contained at once for an hour, so an attack spread over many accounts
  still trips. Off on Relaxed, on for Balanced and Strict.
- **Bans and kicks made through the bot count** towards the person who ran the command, not towards the bot, as
  Security counts its own moderation commands.
- **The server owner is immune but always alerted.** The bot itself is skipped. There is a trusted list of users and
  roles (at most 25 each), trusted **per action** rather than for everything, optionally until a time (30 minutes, a
  day). Trusted people are still logged and still add to the server-wide alarm. Another trusted bot (a backup bot,
  say) goes there. Being trusted never lets anybody change these settings; only Administrator does.
- **Responses, in order:**
  1. **Contain.** Strip every role from the offender that carries a dangerous permission (all their roles if they
     are a bot) and remove any dangerous permission just granted to @everyone. On Strict, also time the offender out
     for 28 days if they are not a bot, since roles can be re-granted by an accomplice. Containment always happens
     on Balanced and Strict.
  2. **Alert.** Post to the alert channel and DM the owner, naming the server, the offender, what tripped, and what was stripped.
     If the bot could not act (offender above it, missing permission), the alert says exactly that, because that is
     the case that needs a human fastest.
  3. **Undo.** Unban the batch and recreate deleted channels and roles. The question below decides whether this
     happens on its own or after an admin presses **Undo** on the alert.
- **What undo can and cannot bring back.** Unbans are exact. A deleted role or channel is recreated from the audit
  entry's own record of its old settings (name, colour, permissions, overwrites, topic, parent), which Discord
  includes in the delete entry, plus a light snapshot the bot keeps: which members held each role, and channel
  positions, refreshed hourly and on change. **Messages in a deleted channel are gone for good**, and recreated
  channels and roles get new IDs, so other bots' settings pointing at the old IDs break. The bot rewrites its own
  settings that pointed at the old IDs.
- **Undo is queued and rate-limited.** It runs one request at a time within Discord's route limits, so a big undo
  cannot get the bot temporarily blocked.
- **Undo shows its plan first** (what comes back, what cannot), and the snapshot pauses for two hours after an
  attack so a damaged server never overwrites the good one. A response a restart cut short is reported in the alert
  channel when the bot comes back.

### d. Setup screen and `/staff`

- **Dashboard → Moderation → Staff and anti-nuke** (and a `/staff` panel in Discord) holds levels, limits, the watchdog
  tier, the trusted list and the alert channel.
- **A health check, like Security's `/scan`:** the bot's role is above every staff role (warns with a red line if not,
  because nothing here works otherwise); the bot holds what it needs (View Audit Log, Manage Roles, Ban, Moderate
  Members, Manage Channels); which roles still hold Ban, Kick, Manage Roles, Manage Channels or Administrator, with
  "remove it" guidance once staff levels are on; and whether each staff role can see the moderation commands.
- The bot **recommends** removing those permissions but never removes them by itself. Changing a server's roles
  without being asked is exactly what this feature exists to stop.

### Where it lives

- A new switchable feature, `anti-nuke`, in `shared/src/botFeatures.ts`, with its own settings schema and repository,
  purged when the bot leaves ([data.md](../conventions/data.md)). `staffsettings`, `staffrequests` (TTL) and `staffsuspensions` hold names
  of people, so each goes in `ERASURE`. A suspension is kept like a moderation record.
- Every response writes a numbered case with source `anti-nuke`, so the Cases page shows it.
- The privacy notice gains a line: the bot reads the server's audit log for these actions and keeps which members
  held each role, for as long as the feature is on.

## 5. Build plan (one PR each, in this order)

1. **feature-08 staff levels:** schema, `/staff`, the `runChecks` change, hierarchy checks, dashboard screen.
2. **feature-09 rate limits and approvals:** counting, approval requests, suspensions.
3. **feature-10 watchdog:** detection, containment, alerts and cases.
4. **feature-11 undo:** the role snapshot, unban, recreate, rewrite the bot's own settings.
5. **feature-12 server-wide alarm:** the shared score and the hour of instant containment.
6. **feature-13 health check and setup guide.**

Each comes with tests using the existing harness. The watchdog gets a simulated nuke (a burst of audit entries,
bulk-ban shaped) that must be contained within one entry of the threshold, plus tests that the owner, the bot and
the trusted list are never punished.

## 6. Tradeoffs

- **Containment can hit a legitimate admin** having a busy clear-out day. Balanced thresholds are set above what a
  normal cleanup does in a minute, the trusted list exists for planned work, and an admin can give roles back in one
  press from the alert.
- **Nothing stops the owner or anyone above the bot.** A compromised owner account cannot be stopped by any bot. The
  setup check makes it obvious who is above the bot.
- **Automatic undo can reverse a correct decision.** If a moderator rightly bans five raiders in a minute, automatic
  undo lets them back in. That is why I recommend undo by approval.
- **Recreated channels lose their messages and get new IDs.** Wick has the same limit. Full message backups would
  cost storage and raise privacy questions, so they are out of scope.
- **Staff levels add a second permission system**, which admins must understand. It stays off until a server turns it
  on, and the health check explains what each role can do.

## 7. Decisions

Alber chose on 6 December 2026 to follow what the leading bots do. That reads as:

1. **Default strictness: Balanced**, per person over 10 minutes: 5 bans or kicks, 3 channel or role deletes, 3
   webhooks, and the first bot added, prune or dangerous grant.
2. **Containment is automatic, undo needs an admin's press** on the alert, with a preview first (Security and SCNX).
   A server can switch on automatic undo, as Wick restores from its snapshot on its own; off by default.
3. **Staff levels are opt-in.** No other bot gates moderators this way, so no server's moderation changes on deploy.
4. **The watchdog is on for every server at Balanced, alerting and containing only**, because a nuke usually happens
   before anyone thinks to turn protection on. It does nothing to anyone above the bot's role, and never to the owner.
