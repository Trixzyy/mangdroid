# Ticket transcripts

`transcriptDraw.util.ts` draws a closed ticket, as the page the dashboard hosts or as a file. Anybody who may open a
ticket writes what it draws, so four things about it are load-bearing:

- **A ticket always closes.** A page that cannot be hosted becomes a file, a file that cannot be drawn becomes its words
  as text, and a transcript that cannot be read or posted is logged and left out. A failure here once kept the ticket
  open.
- **Nothing a member writes may hold the bot up.** The library's patterns back up over endless runs of one mark, so
  `tameMarkup` shows such a run as it was typed. A ticket with more formatting than `MAX_MARKS` is kept as text.
- **The library's own `hydrate` stays off.** It turns the page into plain HTML on the bot's thread, which took two
  seconds for a single message of a thousand short lines. `finish` does the same on a worker thread, within a time and
  a size. The worker is plain JavaScript in a string, so it runs the same from `tsx`, Jest and `dist/`.
- **Names are escaped in the page's script.** The library writes them as JSON inside a `<script>`, where a name can end
  the script early.
