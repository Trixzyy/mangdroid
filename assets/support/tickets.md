---
id: tickets
title: Setting up tickets
topic: setup
keywords: tickets, ticket, support ticket, contact staff, help desk, ticket panel, transcripts, transcript link, open ticket, modmail, explainer
questions: How do I set up tickets? | How do members contact staff? | How do I make a ticket panel? | How long are ticket transcripts kept?
commands: ticket
related: tickets-for-staff
---
Tickets give members a button that opens a private channel with your staff.

### In Discord
Run `/ticket setup`, which asks for four things:
1. **panel-channel**: where the button is posted.
2. **category**: where new ticket channels are created.
3. **transcripts**: where a closed ticket's transcript is sent.
4. **staff-role**: the role that can see and handle every ticket.

You can also set the panel's message and the button's wording.

### On the dashboard
Open your server, then **Tickets** under Moderation. Choose the four destinations, then publish the panel.

`/ticket status` shows the setup, and `/ticket disable` turns tickets off. Open ticket channels are left alone, and the panel message has to be deleted by hand.

### Transcripts
When the dashboard is on, a closed ticket's transcript is kept as a page, and the transcripts channel gets a **View transcript** button. Opening it needs a Discord sign-in, and only staff can read it, plus the person who opened the ticket if you allow that. Everybody is checked again each time they open it, so somebody who has lost the staff role or left the server can no longer read it.

`/ticket transcripts`, or the **Transcripts** card on the dashboard, chooses:
- whether you get the page, the HTML file as before, or both. Anybody who can read the transcripts channel can open the file;
- how long a page is kept: 30, 90, 180 or 365 days;
- whether images are copied, since Discord's own image links stop working after a while;
- whether the opener, or people added to the ticket, may read it back, and whether the opener is sent the link.

Without the dashboard, every transcript is an HTML file in the transcripts channel. Delete my data leaves transcripts in place, because they are the server's record of the ticket.
