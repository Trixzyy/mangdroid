# Ticket transcripts

`transcriptDraw.util.ts` draws a closed ticket, as the page the dashboard hosts or as a file. Anybody who may open a
ticket writes what it draws, so five things about it are load-bearing:

- **A ticket always closes.** A page that cannot be hosted becomes a file, a file that cannot be drawn becomes its words
  as text, and a transcript that cannot be read or posted is logged and left out. A failure here once kept the ticket
  open. The one refusal is said before anything starts, and names the permission an admin has to give the bot.
- **Nothing a member writes may hold the bot up.** The library's patterns back up over endless runs of one mark, so
  `tameMarkup` shows such a run as it was typed. A ticket with more formatting than `MAX_MARKS` is kept as text.
- **The library's own `hydrate` stays off.** It turns the page into plain HTML on the bot's thread, which took two
  seconds for a single message of a thousand short lines. `finish` does the same on a worker thread, within a time and
  a size. The worker is plain JavaScript in a string, so it runs the same from `tsx`, Jest and `dist/`.
- **Names are escaped in the page's script.** The library writes them as JSON inside a `<script>`, where a name can end
  the script early.
- **Headings and small print are the bot's own** (`transcriptHeadings.util.ts`), since the library leaves them as
  typed. They are marked in the words and drawn in the finished page, so a `##` in code or escaped stays a `##`.

## Opening, closing and turning off

- **Turning tickets off keeps the set-up** (`enabled: false`), and `getTicketSetup` answers null for it unless asked
  `evenIfOff`, which everything that serves a ticket already open or a transcript already kept does.
- **The bot lets itself into the channel it makes.** A ticket whose channel is gone, or that the bot cannot see, holds
  nobody back from a new one.
- **A ticket is filed once**: `ticketClosing` refuses a second close while the first is running, and
  `requireTranscriptPostable` refuses the close while the server keeps files and the bot may not post them.
- **A forwarded message is empty itself**, so whatever reads what members wrote goes through `shownIn` or, for a filter,
  `wordsIn`.
