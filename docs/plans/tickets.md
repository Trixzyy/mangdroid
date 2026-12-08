# Tickets: adding people, and hosted transcripts

Stage 3 design note. Nothing here is built yet. Part 1 is small; part 2 is the design that needs approval.

## What the code does today

- **Adding people.** The ticket's **Manage members** button calls `memberCandidates` (`src/lib/tickets/ticketFlow.util.ts`), which reads `guild.members.fetch({ limit: 25 })`. That is the first 25 members by Discord's own order, not a search, so in any server bigger than 25 the person you want is usually not offered. Picking someone toggles them on or off. Nothing shows who is already on the ticket, and a role can't be added.
- **`/ticket` asks Manage Server for the whole command.** `permissions: [ManageGuild]` sits on the command, not on `setup`, `status` and `disable`, and Discord hides the whole command from everyone without that permission. A `/ticket add` for staff can't live under it unchanged.
- **Transcripts.** `closeTicket` renders the channel with `discord-html-transcripts` 3.2.0 and posts the `.html` file to the transcript channel. Then it deletes the ticket record, so nothing about a closed ticket stays in the database. The privacy notice says exactly this (`legal.messagesP2`: "Both copies live in Discord ... not in the bot's database").
- **What the file needs to open.** Without `hydrate`, the library's HTML loads a script from `cdn.jsdelivr.net` (`generator/index.js`, line 119) and renders in the reader's browser. Our CSP refuses third-party scripts, so that file can't be served from the dashboard as it is.
- **Images in the file are Discord attachment links.** Since late 2023 those carry a signature that expires after about 24 hours outside the Discord client ([ghacks](https://ghacks.net/2023/11/06/discord-makes-file-links-temporary-to-fight-abuse/), [Engadget](https://www.engadget.com/discord-is-switching-to-expiring-links-for-files-shared-off-platform-202533531.html)). A transcript opened a few days later shows broken images. The library's `saveImages` downloads every image with no size cap and no timeout, and trusts the server's content type (`utils/utils.js`, `downloadImageToDataURL`).

## What other ticket bots do

- **Ticket Tool** posts the HTML to a transcript channel. Premium can DM it to the opener, auto-save it on close, embed attachments up to 8 MB, or save it to the server's Google Drive. Transcripts are capped at 1,000 messages. The docs describe no hosted viewer. ([Transcript options](https://docs.tickettool.xyz/dashboard/panel-configs/transcript-options))
- **TicketsBot (Tickets v2)** stores transcripts and shows them on its dashboard to staff who could see the ticket when it closed. The opener can always view their own transcript and gets a DM link on close, and that "can't be disabled". ([Transcripts](https://docs.tickets.bot/dashboard/transcripts))
- **Ticket King** always requires signing in with Discord. The author always has access, and so do server managers. Support roles have access server-wide by default, or only the roles on that ticket's panel when a per-server switch is on. ([Role-specific viewing](https://ticketking.xyz/docs/transcripts/role-specific-viewing))

The common shape: sign in with Discord, staff and managers can read, the opener can read their own, and access is decided when the page is opened. That matches your proposal.

## Part 1: adding people and roles

**Discord's native picker.** A mentionable select (`MentionableSelectMenuBuilder`) searches the whole server for users and roles, takes up to 25 picks, and can be pre-ticked with `default_values` ([discord.js guide](https://discordjs.guide/message-components/select-menus), [builder docs](https://discord.js.org/docs/packages/builders/stable/MentionableSelectMenuBuilder:Class)). It replaces `memberCandidates` entirely.

- **Manage members** opens a private panel. At the top: "On this ticket: @owner, @Staff, @Sam, @Moderators". Below it, one mentionable select pre-ticked with everyone and every role added so far, with `minValues: 0`.
- Ticking adds, unticking removes, and the panel redraws. This is the pre-ticked pattern AGENTS §11 already uses, so there is no separate remove control.
- The owner and the staff role are always on the ticket. The select never offers to remove them, and the server refuses it if a request tries.
- Bots are refused, apart from the bot itself.
- A role must pass `chooserProblem`'s reach rule, so a handler can't use the ticket to give `@everyone` access. `@everyone` is refused outright.
- **`/ticket add` and `/ticket remove`** each take a `user` option or a `role` option (the command framework has no mentionable option type). They work with the prefix too, as `t?ticket add @Sam`. They only work inside a ticket channel and only for the staff role, the same rule as the buttons, and answer with the "On this ticket" line.
- **Permissions move down a level.** `ManageGuild` and the bot permissions move from the command to `setup`, `status` and `disable`, where `runChecks` merges them as it does for `/music system`. The cost: `/ticket` becomes visible in the slash menu to everyone, and a non-manager running `setup` is refused with the usual message. The alternative is a new top-level command, which we can't afford at 98 of 100.
- **Data.** Tickets gain `roleIds: string[]`, with no default, so older records read as `[]`. Delete my data already pulls `memberIds`; `roleIds` names no person, so `ERASURE` is unchanged.

## Part 2: hosted transcripts

### Recommendation in one paragraph

When the dashboard is on, a closing ticket is rendered **server-side** (`hydrate: true`), which drops the jsdelivr script. It's compressed and stored in MongoDB under a random 128-bit token, with the images it uses copied alongside within size caps. The transcript log message gets a **View transcript** link button to `/t/<token>`. Opening it needs a Discord sign-in, then a live check against the server. The page is served with a sandboxed CSP that runs no script at all. Each server picks how long transcripts are kept, and an expired one disappears through MongoDB's TTL. With the dashboard off, nothing changes from today.

### Token and link

- `crypto.randomBytes(16)` in base64url gives 22 characters and 128 bits. It's never the channel id or the ticket number.
- **Only a SHA-256 of the token is stored**, the same as sessions (`storedSessionId`). A copy of the database can't be turned into working links. The only place the token itself appears is the log message's button, plus the opener's DM if a server turns that on.
- `/t/` gets its own rate limit (30 a minute per address). It isn't needed against guessing at 128 bits, but it keeps someone from hammering the route.
- The token is never logged. Any log line for the route names the transcript by its database id.

### Who can open one

The reader must be signed in. A signed-out reader goes through the normal sign-in with `returnTo=/t/<token>`; the `returnTo` schema already accepts that path. Then, checked live on every open, never from the session's cached guild list:

| Reader                                | Default | Setting                                |
| ------------------------------------- | ------- | -------------------------------------- |
| Holds Manage Server in that server    | yes     | always                                 |
| Holds the ticket's staff role **now** | yes     | always                                 |
| Opened the ticket                     | yes     | per server: on or off                  |
| Was added to the ticket               | no      | per server: on or off                  |
| The bot's owners                      | no      | never, unless one of the above applies |

- The reader must still be a member of the server. Someone who left, or was banned, can't open it.
- A refusal is a plain 404 that doesn't confirm the transcript exists, the same as `requireOwner`.
- The bot owners are deliberately left out. A transcript can hold someone's support request, and owning the bot shouldn't mean reading every server's.

### Serving the page safely

The transcript is other people's text, so the page is treated as hostile content.

- **CSP:** `sandbox; default-src 'none'; img-src 'self' data: https://cdn.discordapp.com https://media.discordapp.net; style-src 'unsafe-inline'; font-src 'self' data:`.
  - `sandbox` with no `allow-scripts` means nothing in the page can run, even if a message ever got past the library's escaping.
  - The two small inline scripts the library adds (scroll to a reply, reveal a spoiler) simply don't run. Spoilers show as blurred until hovered, through the library's own CSS.
- **Other headers:** `X-Robots-Tag: noindex`, `Referrer-Policy: no-referrer`, `Cache-Control: private, no-store`, `Vary: Cookie`, `X-Content-Type-Options: nosniff`.
- **Where it's served:** on its own path outside the SPA, so the dashboard's scripts never load alongside it.

### Media

| Option                                             | Images still show later     | Storage   | Privacy                       |
| -------------------------------------------------- | --------------------------- | --------- | ----------------------------- |
| A. Links only                                      | broken after about 24 hours | none      | nothing copied                |
| B. Library `saveImages`                            | yes                         | unbounded | everything copied, no limits  |
| C. Copy images ourselves, capped (**recommended**) | yes, within the caps        | bounded   | only images, only within caps |

**C, in detail:**

- **Discord's own CDN hosts only:** `cdn.discordapp.com` and `media.discordapp.net`. That's the same `https`-only, no-redirect, size-counted fetch as `fetchPicture`.
- **Images only** (PNG, JPEG, WebP, GIF), checked by their header the way `safeToDecode` does it, not by the claimed type.
- **Caps:** 8 MB an image, 25 MB a transcript, 200 images. Past a cap, the image stays a link and the page says "not kept".
- **Stored separately** and served from `/t/<token>/m/<n>` with its real type and `nosniff`. The HTML's links are rewritten to point there.
- Video, audio and other files stay as links with their name and size. They're large and rarely needed.
- A server can switch image copying off, which leaves option A.

### Storage

- **No GridFS, no new dependency, no new service.** The HTML is gzipped and stored in a `tickettranscripts` record with the guild, ticket number, opener, added members, staff role, who closed it, when, the size and `expiresAt`.
- Images go in `tickettranscriptfiles`, one record each, with the same `expiresAt`.
- A **TTL index on both** means MongoDB deletes them without a job, the same way insights expire.
- One transcript record must stay under MongoDB's 16 MB limit. Gzipped HTML is far smaller than that (a 5,000-message transcript is a few MB before compression), and a transcript that's still too big is cut at the oldest messages and says so.
- **Cost:** 25 MB per ticket at worst with images on, typically a few hundred KB. A server closing 50 tickets a week with 90-day retention is around 50 to 200 MB on Atlas. That's worth knowing on a shared cluster, and it's why the caps and the switch exist.

### Settings (per server; Discord and the dashboard Tickets screen)

| Setting                | Choices                 | Default                                             |
| ---------------------- | ----------------------- | --------------------------------------------------- |
| Transcripts            | hosted, file, both      | hosted when the dashboard is on, file when it's off |
| Keep for               | 30, 90, 180 or 365 days | 90                                                  |
| Copy images            | on, off                 | on                                                  |
| Opener can view        | on, off                 | on                                                  |
| Added members can view | on, off                 | off                                                 |
| DM the opener a link   | on, off                 | off                                                 |

"File" is today's behaviour. "Both" keeps the attachment as well, for servers that want a copy in Discord, but anyone who can read the transcript channel can then read it without the access check, and the setting says so.

### Data rules

- **Privacy notice:** `legal.messagesP2` stops being true for hosted transcripts. The notice gains a line saying a closed ticket's messages and images are kept by the bot for the server's chosen period, readable only by that server's staff and the opener. The retention section gains the period. All 8 locales, pinned by `LegalPage.test.tsx`.
- **Delete my data** deletes every transcript of a ticket the person **opened**, and its images. Their words in someone else's ticket stay, since that ticket is the other person's and the server's record, and we can't remove one person's messages from rendered HTML. In `ERASURE`, `ownerId` becomes `delete` and `memberIds` becomes `remove`. _This is the one data decision I'd like you to confirm._
- **Leaving the server** (`purgeGuild`): ticket setup is kept on purpose (AGENTS §13). I'd keep transcripts too, so a server that re-adds the bot still has them until they expire. Retention already bounds them.
- **Switching off.** `DISABLED_FEATURES=tickets` already removes the routes. `/t/` goes under the tickets feature in `botFeatures.ts`, so it answers 404 too.

### Also on the Tickets screen

- A **Transcripts** list: ticket number, opener, closed by, when, and an **Open** link. Searchable by number or member, under the same access rule, so a manager doesn't have to scroll the transcript channel.
- A delete button per transcript, for Manage Server, recorded as a change.

### What it won't do

- No public or unauthenticated links, even as an option. Your brief says the link and the sign-in are both required, and every bot above that hosts transcripts agrees.
- No editing of transcripts.
- No download of the media bundle. The page itself can be saved from the browser.

## Order of work, once approved

1. **Part 1** (one PR, `testify/feature-04`): the mentionable picker, `/ticket add` and `/ticket remove`, roles on tickets, and the permission move. Smaller, and useful on its own.
2. **Part 2** (one PR, `testify/feature-05`):
   - storage and settings;
   - the render and image copy at close;
   - `/t/` with its access check and headers, plus an attack test like `accountPentest.test.ts`;
   - the View transcript button;
   - the dashboard settings and list;
   - the privacy notice;
   - Delete my data.

## Decisions for you

1. Approve the overall design, or tell me what to change.
2. Delete my data: delete transcripts of tickets the person opened (recommended), or keep every transcript as a server record.
3. Defaults: opener can view **on**, added members **off**, keep **90 days**, images **on**. Change any of them if you want.
