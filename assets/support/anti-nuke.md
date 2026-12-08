---
id: anti-nuke
title: Anti-nuke
topic: moderation
keywords: anti nuke, antinuke, nuke, nuked, server wiped, channels deleted, roles deleted, watchdog, compromised admin, hacked moderator, undo attack, restore channels, put back roles, server-wide alarm, stand down, health check, setup check, bot role position
questions: What is anti-nuke? | How do I stop somebody nuking my server? | Someone deleted all our channels, can {bot} stop that? | Why did {bot} take my roles away? | Can I get deleted channels back after an attack? | Is anti-nuke set up properly?
commands: staff
related: staff-levels, raid-protection
---
Anti-nuke watches your server's audit log for one person tearing the server down — banning or removing members, deleting channels or roles, or making webhooks faster than anybody normally would — and stops them. It is on in every server, and needs nothing set up.

### What it does when it steps in
- Takes away the roles that let them do it, and keeps their other roles.
- Removes a bot that did it.
- On **Strict**, also times the person out for 28 days.
- Takes a dangerous permission back off a role it was just given.
- Records a numbered case, and tells the owner by direct message and the alert channel if you pick one.

### Putting it back
Each alert has an **Undo…** button for the owner and anybody with Administrator. It first shows what it can put back: unbanning members, making deleted roles and channels again (with the roles given back to the members who held them, from a snapshot taken each hour) and deleting the webhooks the attacker made. It also says what cannot come back: the messages in a deleted channel, and members who were removed, who need a new invite. Things made again get new IDs; {bot} moves its own settings to them.

If you would rather not wait for a press, switch on **Undo automatically**, and {bot} puts things back 30 seconds after an attack is contained. Recent attacks are listed on the dashboard's Anti-nuke page for 30 days.

### The server-wide alarm
An attack can be spread over several accounts so that no one person reaches their limit. So every watched action from anybody also adds to one score for the whole server. On Balanced, five channel deletions by five different people raise the alarm; on Strict it takes fewer, and on Relaxed it is off. For the next hour, anybody's first ban, removal, deletion or webhook is contained, apart from the owner and the trusted list. The owner or an administrator can press **Stand down** on the alert, the panel or the dashboard to end it early.

### Strictness
- **Balanced**, the default: 5 bans or removals, 3 channel or role deletions, or 3 webhooks by one person in 10 minutes. A bot added, a prune or a dangerous permission given is stopped at once.
- **Relaxed**: twice the room, and a bot added, a prune or a dangerous permission is only reported.
- **Strict**: lower limits, and a 28-day timeout as well.

### Who it never acts against
The owner, anybody on its trusted list, and anybody whose highest role sits at or above {bot}'s. For them it only tells you. Keep {bot}'s role near the top and give it the permissions its panel asks for, or it can see an attack and not stop it.

### Checking it is set up
Press **Health check** on its panel, or read the card on the dashboard. It checks {bot}'s role position and permissions, the alert channel, @everyone, and whether staff can see their commands, and says where to fix each.

### Changing it
Run `/staff` and press **Anti-nuke**, or open your server on the dashboard and pick **Anti-nuke** under Moderation. Both need Administrator.
