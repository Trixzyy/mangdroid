# What a reply looks like

Every answer takes after `/balance`, so a member knows mangdroid when they see it: **the bot's icon and a title, the one
thing they asked for, a gap, then rows of facts, then the next step**. `card()` and `embed()` in `src/lib/discord/` draw the same
heading, and a new command that uses either matches by default.

```ts
import { card, iconFact } from "@lib/discord";

return card({
	category: "economy",
	icon: "ticket",
	title: "Server lottery",
	headline: [`${formatMesos(pot, { bold: true, icon: true })} to win`, `Drawn ${discordTime(next, "R")}`],
	sections: [{ lines: [iconFact("ticket", "Ticket", fee), iconFact("chart", "Sold", sold)] }],
	controls: [row(button({ id, label: "Buy 1", style: ButtonStyle.Success, icon: "ticket" }))],
});
```

## The rules

- **One heading.** `## ` with an icon before it. Leave `icon` out and the category's own is used; `emoji` is for a thing with
  its own, such as a pet or a job. `icon: null` keeps a title in somebody else's words plain. Never write `## ` by hand
  without an icon: `tests/lib/discord/look.test.ts` fails on one.
- **One headline, then a gap.** The fact the reader ran the command for goes straight under the title. `card()` leaves the
  gap after it; an embed uses `groupsOf()`. Text with no gaps was the first complaint about the shorter replies.
- **A row a fact.** `iconFact(icon, label, value)` is the row `/balance` is made of. Put related rows in one group of two to
  six, and only join facts on a line with `factsInline()` when they are read together.
- **Never lose something people look up.** A row that somebody would look for says "Not set", "None" or "No". Leave a row
  out only when the reader would not miss it, such as a promotion that did not happen.
- **One next step, as a button**, where there is an obvious one. More only when they are the panel's own controls.
- **IDs and asides go last, in small print**: the `hint` of a card, the footer of an embed.
- **Times are relative** (`discordTime(at, "R")`), money goes through `formatMesos()` or `mesosText()`, and symbols are
  [icons](icons.md).
- **Someone else's data is shown without buttons**, and without advice only its owner could act on.

## Records: labels above values

What staff look up again and again (warnings, cases, kicks, bans, timeouts, ticket settings) is an embed with fields, because
a label above its value is quicker to scan than a sentence. `recordFields()` in `src/lib/moderation/` keeps the order: the
member on a line of their own (`memberField()`), a row of short facts such as the moderator, the reason quoted, what came of it.
A value too long for the row moves below the reason by itself. What a person wrote is always quoted, so it never reads as
the bot's own words. No field that
only repeats another, and no more than three across.

## Card or embed

- **A card** (Components V2) for anything with a button or several sections.
- **An embed** for a short result, a record, a direct message, and a message that is already an embed on somebody's screen
  and is edited in place, because the change only goes one way: see [components-v2.md](components-v2.md).
- The audit log and the operator's logs stay as fields, since they are read down a channel.

## Before it ships

Look at it at a phone's width, with the fullest data and with the emptiest. Text a member typed, or a name, goes through
`escapeMarkdown`, and a card that names anybody goes out through `withoutPings`.
