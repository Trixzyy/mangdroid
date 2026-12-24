# What a reply looks like

Every answer follows one shape, so a member learns to read the bot once: **a headline fact, then the detail in groups,
then the next step**. `card()` in `src/lib/discord/card.util.ts` draws it, and a new command that uses it matches by default.

```ts
import { card, fact, factsInline } from "@lib/discord";

return card({
	category: "economy",
	icon: "ticket",
	title: "Server lottery",
	headline: [`**${mesosText(pot)} to win**`, `Drawn ${discordTime(next, "R")}`],
	sections: [{ lines: [factsInline(fact("Ticket", fee), fact("Sold", sold)), fact("Yours", mine || undefined)] }],
	controls: [row(button({ id, label: "Buy a ticket", style: ButtonStyle.Success, icon: "ticket" }))],
});
```

## The rules

- **One headline.** The fact the reader ran the command for goes under the title, in bold, before anything else.
- **No walls of inline fields.** Discord stacks them one under another on a phone, so nine fields are a screen of labels.
  Write `**Label** value` lines with `fact()`, join short ones with `factsInline()`, and group them under a title only when
  there are two groups or more.
- **No empty rows.** `fact()` gives nothing for a value that is missing and a section with no lines is dropped, title and
  all. A reader should never have to read "None", "Not set" or "Unknown". Say a missing thing only when its absence is
  the news.
- **One next step, as a button**, where there is an obvious one. More only when they are the panel's own controls.
- **Components V2 for anything with a button or several sections**; a short embed for a short result, such as `/beg`. An
  embed follows the same shape with its description: `linesOf(fact(…), fact(…))`, not fields, and `groupsOf()` for a gap between groups. What a member or a
  moderator wrote, such as a reason, goes through `blockquote()`.
- **Times are relative** (`discordTime(at, "R")`), money goes through `formatMesos()` or `mesosText()`, and symbols are
  [icons](icons.md).
- **Someone else's data is shown without buttons**, and without advice only its owner could act on.

## What stays an embed

- A message that is already an embed on somebody's screen and is edited in place, because the change only goes one way: see
  [components-v2.md](components-v2.md).
- Direct messages, case log posts and what a moderation command answers: short records, written as lines like everything
  else.
- The audit log and the operator's logs, which are read down a channel, so the same field in the same place helps.

## Before it ships

Look at it at a phone's width, with the fullest data and with the emptiest. Text a member typed, or a name, goes through
`escapeMarkdown`, and a card that names anybody goes out through `withoutPings`.
