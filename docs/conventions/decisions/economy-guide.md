# The economy guide is generated, examples included

`docs/economy.md` and the pages in `docs/economy/` are written by `npm run docs:economy` from `scripts/economyDocs/`, and the
website serves them. `tests/scripts/economyDoc.test.ts` holds them to the code.

- **Change the generator, never a page.** The sums in a worked example call the same function the bot does, so an example
  cannot disagree with a payout. Do not type a number that the code has.
- **It says how things work today.** What changed belongs in the changelog, and why in `docs/plans/`.
- **Each topic keeps its order**: plain words, what people ask, nerdy details. `topic()` in `text.ts` writes all three.
- **`PAGES` in `text.ts` is the list of pages and their topics.** The first page's index and the links at the top of every page come
  from it. A new page also goes in `docs.pages.ts`, in the `economy` group, which is its own section of the docs. The Help page
  has no economy section: the guide is read in the docs, like a wiki.
- **A topic that changes page gets a line in `MOVED_TOPICS`** (`docs.pages.ts`), because Discord messages already posted link to the
  old place.
- **`GUIDE_TOPICS` in `guide.util.ts` is the list of topics a Discord screen links to.** The test fails on one whose heading
  is gone, so renaming a heading means changing it there. The help desk's economy articles have the topic `economy` and link to the guide the same way.
- **A link shows only when members can open it.** `publicSite()` is null for a website that is off or only answers on the
  host's own machine, and the line is then left out.
- **The plantation stays a hint.** The guide says there is a fourth place, never its name or odds, and a test checks.
