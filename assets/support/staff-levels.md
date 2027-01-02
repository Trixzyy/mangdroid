---
id: staff-levels
title: Staff levels
topic: moderation
keywords: staff, staff levels, staff roles, helper, senior moderator, mod levels, rogue moderator, staff limits
questions: What are staff levels? | How do I give moderators the ban command without Ban Members? | Can helpers use the moderation commands?
commands: staff
related: moderation, bot-permissions, anti-nuke
---
Staff levels let your moderators use {bot}'s moderation commands without holding Discord's own moderation permissions. Every action then goes through {bot}, so it can be limited and stopped if a moderator's account is stolen. Nothing changes until an administrator turns it on.

### The four levels
Each level is one or more of your roles: **Helper**, **Moderator**, **Senior moderator** and **Admin**. A member takes the highest level any of their roles holds. By default helpers can warn, time out and read cases; moderators add removing members, clearing messages, nicknames, locks and slowmode; senior moderators add bans, unbans and softbans; admins can also hand out roles. You can move any action to another level.

### Setting it up
Run `/staff`, which needs Administrator, or open your server on the dashboard and pick **Staff levels** under Moderation. Pick the roles for each level, then turn it on.

### Limits and approval
While staff levels are on, each person may only ban, remove members, softban, time out or hand out roles so many times in 10 minutes. Administrators get twice as many and the owner is never counted. Past the limit, {bot} posts the action in the channel you pick for requests, and another member of staff at the same level or above presses **Approve** to run it. Without a request channel the action waits until the 10 minutes pass. A request nobody answers runs out after 15 minutes. Three refused or expired requests in an hour suspend that person from the moderation commands until an administrator presses **Lift**; their roles are left alone.

### Showing the commands to staff
Discord hides a slash command from anybody without its permission. Open **Server Settings → Integrations**, pick {bot}, and add your staff roles to each moderation command they should see. Prefix commands such as `{prefix}ban` work straight away.

### Where a level counts
A level stands in for the Discord permission in the commands, the right-click actions, the buttons on ban appeals and mod mail, and the moderation screens on the dashboard. Somebody without Manage Server still has to be given a dashboard screen before they can open it. Changing the warning punishments, the word filter or raid protection also needs Manage Server.

### What still applies
- Owners and administrators always pass.
- A staff member still cannot act on somebody whose highest role is at or above theirs, or above {bot}'s.
- A role that can moderate or manage the server can only be handed out by somebody with Discord's own Manage Roles.

> Once your staff use the commands, remove Discord's moderation permissions and Administrator from their roles. {bot} warns you about any staff role that still has them.
