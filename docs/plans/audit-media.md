# Stage 6: audit log media

Status: **design note, waiting for approval.** Nothing here is built yet.

## 1. The brief, checked against the code

The brief is right. Reading the handlers turned up three more gaps:

- **A deleted message logs its text and nothing else.** `messageAudit.event.ts` writes Author, Channel and Content
  through `shown()`, which prints _Not cached._ when discord.js has no copy and _No text._ when the message had only
  attachments. So an image-only message that is deleted is logged as "No text": it looks as if nothing was posted.
- **An edit that only removes an attachment is not logged at all.** `messageUpdateAudit.event.ts` returns early
  when `content` is unchanged, and removing an attachment leaves the content as it was.
- **Bulk deletes are not logged.** No handler listens to `messageDeleteBulk`, so `/clear`, a ban that deletes
  recent messages, and a mass delete by another bot leave no record in the log channel.
- **"Not cached" has two causes.** discord.js keeps the last 200 messages per channel (`MessageManager`'s default),
  and the cache is empty after a restart. A message older than either is a partial when it is deleted: Discord
  sends only its id and channel. No setting can recover it. Only copying something at create time can.

Discord itself sets the hard constraint. Attachment links are signed (`ex`, `is` and `hm` query parameters) and
stop working outside Discord about 24 hours after they are issued
([Discord's change to file links](https://piunikaweb.com/2023/10/20/discord-file-hosting-ending-this-year-what-you-need-to-know/)).
The file itself is deleted with the message. A log that only stores the link shows a dead link within a day, and
often at once.

## 2. Research

**What Discord gives us per attachment** ([APIAttachment](https://discord.js.org/docs/packages/discord-api-types/main/v10/APIAttachment:Interface)):
`filename`, `title`, `content_type`, `size`, `width`/`height`, `duration_secs` and `waveform` (voice messages
only), and `flags` (spoiler and remix). A voice message is a message with `MessageFlags.IsVoiceMessage` (8192) and
one `audio/ogg` attachment. Stickers arrive as `message.stickers` with a name, an id and a format; their images
stay on Discord's CDN after the message is deleted, so a sticker can be logged as a link. A Tenor or Giphy GIF is
usually a plain link in the content, which Discord previews as an embed of type `gifv`. The link outlives the
message, so logging the link is enough.

**Upload limits** ([Discord file size limits](https://support.discord.com/hc/en-us/articles/33694251638295)):
10 MB per file in an unboosted server and at boost level 1, 50 MB at level 2, 100 MB at level 3. A bot uploads into
the log channel under that server's limit. Any re-post cap has to stay under it.

**Bulk delete**: discord.js emits `messageDeleteBulk` with a collection of messages, cached or partial, and only
when the collection is not empty. Discord sends up to 100 ids in one event.

**How other bots do it**

- **Dyno** ([Action Log docs](https://docs.dyno.gg/en/modules/actionlog)) caches the last 10 messages per channel,
  or 100 on Premium. It has a separate "Image Delete" event, a "Bulk Message Delete" event, and ignored
  channels, categories and roles. Its log does not say who deleted a message.
- **Yzbot** ([logging docs](https://yzfire.gitbook.io/yzbot/yzbot-logging)) has attachment logging off by default.
  It covers images and videos only, and its docs put the responsibility for keeping them on the server's operator.
- **Logger Bot** ([listing](https://top.gg/bot/992768077345337454)), a dedicated logger, advertises showing
  deleted and edited images. That only works if the bot copies the file before the message is deleted.
- **Carl-bot**: I found no public documentation of how it handles media, so I make no claims about it.

The common pattern: metadata is always logged, keeping the file itself is opt-in, and the copy is short-lived and
in memory. None of them promises to keep a file for ever.

## 3. Options for keeping the file

| Option                | How                                                                                              | Cost                                                                                     | Verdict                            |
| --------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- | ---------------------------------- |
| **A. Metadata only**  | Log names, types, sizes, duration, sticker and GIF links                                         | Nothing stored                                                                           | Always on, whatever else is picked |
| **B. Memory cache**   | Download opted-in media at create into an in-memory LRU; re-post on delete; drop after N minutes | RAM and download bandwidth; lost on restart                                              | **Recommended**                    |
| **C. MongoDB/GridFS** | Same, stored in the database with a TTL                                                          | Atlas storage (paid per GB) and write traffic per message; personal files at rest        | Rejected                           |
| **D. Vault channel**  | Re-upload every file to a hidden channel at create                                               | One upload per image posted, in every server; hits rate limits; keeps files indefinitely | Rejected                           |

B is the only one where nothing personal is written to disk. It also costs nothing for a server that has not
turned it on. Losing the cache on restart is acceptable: the log says so (see §4), and a deploy is rare compared
with the deletes it catches.

## 4. Recommendation

**Always on, in every server with message logging enabled (no new switch):**

- **Deleted messages** list each attachment: its file name, kind (image, GIF, video, audio, voice message, file),
  size, and dimensions or duration. A voice message reads "Voice message, 0:14". A spoiler is marked as one.
- **Stickers** are listed by name, with a link to the sticker image.
- **Tenor and Giphy GIFs** are logged as their links, and any other embed is summarised by type and title.
- **Edits** are logged when attachments or embeds change, even if the text did not. The entry says which files
  were removed.
- **Bulk deletes** post one entry: the channel, how many messages, and who deleted them when the audit log can say
  (needs View Audit Log; otherwise "unknown"). It attaches a `.txt` file with one block per message: time, author,
  text and attachment names. Partial messages appear as "not cached" lines with their id and time, which Discord's
  snowflake gives us.
- **"Not cached" says why**: "sent before the bot last started, or too far back in a busy channel".

This is a new event in the audit panel (`messageDeleteBulk`, label "Bulk message deletes"). It is on wherever
`enabledLogs` is `["all"]`, so servers that log everything start getting it automatically.

**Opt-in, off by default: keep a copy of media and re-post it when the message is deleted.**

Per-server settings, stored on the audit log record as a new `media` subdocument, read on demand with defaults:

| Setting      | Default                      | Choices                                                      |
| ------------ | ---------------------------- | ------------------------------------------------------------ |
| Keep media   | off                          | on / off                                                     |
| Kinds        | images, GIFs, voice messages | + videos, + other audio                                      |
| Largest file | 8 MB                         | 1, 4, 8, 25, 50 MB (capped at the log server's upload limit) |
| Channels     | every channel                | "only these" or "all but these", up to 25                    |
| Keep for     | 60 minutes                   | 15 min, 1 h, 6 h, 24 h                                       |

How it works:

- At message create, in a server with Keep media on and a channel that passes the include/exclude list, the bot
  downloads each attachment of a chosen kind under the size cap. The download goes through the same safe fetch the
  image cards use (`https` only, size counted as the body arrives), restricted to Discord's CDN host.
- Files are held in one in-memory LRU, keyed by message id. There is a cap per server (default 100 MB) and a global
  cap set by a new optional env var `AUDIT_MEDIA_MAX_MB` (default 512). The oldest files are evicted first, and
  every file is dropped when its "keep for" time passes.
- On delete, the log entry attaches the cached files, as many as Discord allows in one message (10). Spoilers are
  re-posted as spoilers. On an edit that removed a file, the removed file is attached the same way.
- **Media from an age-restricted channel is never re-posted into a log channel that is not age-restricted.** The
  entry lists the files and says why they were held back.
- Bots' messages are skipped, as today.
- Turning it on asks Manage Server and shows one sentence: "Deleted images will be re-posted to the log channel,
  where everyone who can see it will see them."

**Privacy**

- A new line in the privacy notice (`legal.messagesP7`-style key, plus `LEGAL_UPDATED`): when a server turns this
  on, the bot keeps a temporary copy of images and voice messages in memory for up to 24 hours. Nothing is written
  to disk, and a restart clears it.
- **Delete my data** drops the person's cached files at once. Copies already re-posted into a log channel are the
  server's record, like the existing deleted-message logs.
- No new collection, so `ERASURE` and `purgeGuild` need no new entries. The `media` subdocument goes with the audit
  log record, which `purgeGuild` already removes.

**Surfaces**: the Discord audit panel gets a "Media" page for the settings, and the dashboard's Audit log screen
gets a Media panel. Both write through one `applyAuditMedia`. The feature sits under the existing audit-log feature
in `botFeatures.ts`, so `DISABLED_FEATURES` turns it off with the rest of logging. All eight locales.

## 5. Build plan

1. **feature-14, metadata.** Attachment, sticker, voice and GIF summaries in delete and edit logs. Attachment-only
   edits. The `messageDeleteBulk` event with the `.txt` export and the deleter from the audit log. The clearer
   "not cached" wording. No storage and no new settings except the new audit event.
2. **feature-15, media copies.** The memory cache, the settings on Discord and the dashboard, re-posting, the age
   restriction rule, the privacy line, and Delete my data.

Tests will cover:

- The pure formatters: attachment kinds, durations, the bulk export text.
- The cache's caps, eviction and expiry, using an injected clock.
- The include/exclude decision and the age restriction rule.
- The settings route and the panel. Both PRs keep coverage at or above 75%.

## 6. Tradeoffs

- **Memory.** With the default caps, the worst case is 512 MB of RAM for the whole bot. A small host should lower
  `AUDIT_MEDIA_MAX_MB`. The cost scales with what opted-in servers post, not with how many servers the bot is in.
- **Bandwidth.** Every opted-in image is downloaded once, whether or not it is ever deleted. That is the price of
  being able to show it afterwards, and it is why the feature is opt-in and per channel.
- **Restart gap.** Anything posted before a restart cannot be re-posted. The log says so instead of failing
  silently.
- **Exposure.** A re-posted image is visible to everyone who can see the log channel. That is often the point, for
  evidence of abuse. It is also why the feature is off by default, and why the warning is shown when it is turned on.
- **Videos** are large and quickly use up the cap, so they are an extra choice, not a default.

## 7. Questions for you

1. Keep media **off by default** in every server (my recommendation), or on for images only in new servers?
2. Is **60 minutes** a sensible default for how long copies are kept, with 24 hours as the longest choice?
3. Should **videos** be offered at all, given the memory cost, or should only images, GIFs and voice messages be
   kept?
