---
id: audit-log
title: Logging server events
topic: setup
keywords: audit log, media copies, deleted pictures, deleted images copy, re-post, logging, logs, log channel, record events, message deleted, edited messages, deleted images, attachments, bulk delete, purge, joins, leaves, bans, track changes
questions: How do I set up logging? | How do I log deleted messages? | How do I see who changed something? | Can the log keep a copy of a deleted picture?
commands: audit-logging
related: moderation
---
The audit log posts server events to a channel you choose, so moderators can see what happened and who did it.

### What it can record
Deleted and edited messages, including what they held besides text: attachments with their names and sizes, stickers, how long a voice message was, and GIF links; messages deleted in bulk, sent as a text file with who deleted them; channels, roles and threads being created, changed or deleted; members joining, leaving and changing; bans and unbans; emoji, invite and server changes; and voice channel activity.

### Setting it up
- **In Discord:** run `/audit-logging` and choose a channel. Everything is logged from then on, and each change you make in the panel saves straight away.
- **On the dashboard:** open your server, then **Audit log** under Moderation. Turn on **Record server events**, choose the main channel, tick the events you want, or a whole group at once, and press **Save changes**.

### Copies of deleted media
Discord removes a file once its message is deleted, so the log can only name it. Turn on **Media copies** and {bot} holds a copy of each picture, GIF and voice message (videos and audio if you tick them) for a time you pick, from 15 minutes to a day. If the message is deleted or the file removed in that time, the copy is posted with the log entry; otherwise it is thrown away.
- Copies are held in memory only, so a restart forgets them, and each file is kept only up to the size your server can upload.
- Pick which channels are copied: all, only some, or all but some.
- Copies from an age-restricted channel are only posted if the log channel is age-restricted too.
- Find it under **Media copies** in `/audit-logging` or on the dashboard's Audit log page. It is off until you turn it on.

> **Tip:** Choose a channel only moderators can read, because the log names who did what.
