---
id: tickets-for-staff
title: Handling tickets as staff
topic: setup
keywords: claim ticket, close ticket, lock ticket, add member to ticket, add role to ticket, remove from ticket, transcript, ticket buttons, staff role, handle tickets
questions: How do I close a ticket? | How do I claim a ticket? | How do I add someone to a ticket?
commands: ticket
related: tickets
---
Every ticket channel starts with a message holding the controls.

- **Claim** marks the ticket as yours, so other staff know it is handled.
- **Lock** stops the member writing, and **Unlock** lets them write again.
- **Members** shows who is on the ticket, with a picker that searches the whole server for members and roles. Tick someone to let them in, untick them to take them off.
- **Close** posts the transcript to the transcripts channel, as a **View transcript** link or a file, and deletes the ticket after {fact:ticket.closeDelay}.

Only the staff role can claim, lock or add members. The member who opened the ticket can close it too.

Inside a ticket, `/ticket add` and `/ticket remove` do the same as the picker for one member or role. The opener and the staff role always stay on the ticket.

> **Tip:** A member can have one ticket open at a time, so they are asked to close it before opening another.

### On the dashboard
Open your server, then **Tickets** under Moderation. Every open ticket is listed, oldest first, with who opened and who claimed it. **Close** files the transcript and deletes the channel, like the button, and asks for the staff role. The **Transcripts** card under it lists closed tickets kept as pages, searched by ticket number or name, and Manage Server can delete one early.
