# How a command runs, end to end

Worth understanding before changing anything in `core/`.

**Startup** (`src/index.ts`) — the order is load-bearing, and every step of it fixes a real bug in the original:

```ts
async function main(): Promise<void> {
	const env = loadEnv(); // 1. env first, validated, fail-fast
	const logger = createLogger(env.LOG_LEVEL); // 2. then the logger
	const client = new TestifyClient(env, logger);
	handleProcessSignals(client); // registered exactly once
	await connectDatabase({ uri: env.MONGODB_URI, logger });
	const counts = loadEverything(client, client.featuresOff); // registers all but what a switched-off feature owns
	await publishCommands(client); // AWAITED, before login
	await client.login(env.DISCORD_TOKEN);
}
```

**One process runs every shard.** `TestifyClient` passes `shards: "auto"`, so discord.js asks Discord how many shards
the bot needs and runs them all here. Discord refuses an unsharded bot once it is in 2,500 servers, and keeping every
shard in one process is what lets the dashboard go on reading one live cache; a `ShardingManager` that split them
across processes would take that away.

**The image asks the bot whether it is serving.** `src/healthcheck.ts` is the `Dockerfile`'s `HEALTHCHECK`: it asks
`/api/health` and passes only on `ok`, which needs Discord ready and the database connected. With the website and the
dashboard both off there is no listener to ask, so it passes rather than marking every such install unhealthy.

**Command registration scope** — this is the single-guild vs multi-guild switch:

- `DISCORD_DEV_GUILD_ID` **set** → commands register to that guild only, so a half-built one is not live everywhere.
- `DISCORD_DEV_GUILD_ID` **blank** → commands register globally.

**Neither takes an hour.** Registration is immediate on both paths; it is the Discord _client_ that caches the
list it was last handed, so a command that has not turned up needs a client reload (Ctrl+R, Cmd+R on macOS)
rather than a wait. Do not write the old "up to an hour to propagate" line back into the docs.

**Dispatch:**

- Slash → `events/command/interactionCreate.event.ts` → `checks.ts` gates → `command.run(input, client)`
- Prefix → `events/message/…` → `core/prefix.ts` resolves name or alias → **the same** `command.run`. The prefix matches in
  any case, so `T?help` — what a phone's auto-capitalisation types — runs `t?help`. A prefix run naming no
  subcommand the command has is refused by `runChecks` in the reader's language, before a cooldown starts. A person,
  channel or role that matches nobody is refused rather than read as left out, and nothing runs in a channel the bot
  cannot answer in: whoever typed it is told in a direct message, at most once a minute there.
  `/lock` first gives the bot its own Send Messages in the channel, so the `t?clear` and `t?unlock` typed after a lock
  can still answer
- Components → the one `interactionCreate` listener → `client.buttons` registry keyed by the custom-ID prefix →
  `button.run(interaction, { client, action, args })`
- Right-click → the same listener → `client.contextMenus` by name → `checkContextMenu` → `menu.run(interaction, client)`

There is **exactly one** `interactionCreate` listener of the bot's own. The original had 27. Shardlens, when it is on,
adds one of its own that only watches, and is not this rule's concern.

**Every interaction is answered inside Discord's three seconds, whatever the handler does.** The listener wraps each
command, component and right-click action in `acknowledge` (`src/core/acknowledge.ts`) before its checks run, because
the checks read the database too. If nothing has answered `INTERACTION.autoDeferMs` (2 seconds, from Discord's own
clock) after the interaction was made, the guard defers — privately for a `private` command, `deferUpdate` for a
component — and turns the handler's later answers into what Discord accepts after a defer: `reply` becomes `editReply`
(or deletes a public "thinking…" and follows up, for a private answer), `update` becomes `editReply`, a second defer
does nothing, and a form is refused in the reader's language (`formTooLate`), since a form has to be the first answer.
A thinking message the handler never replaced is taken down at the end. Four things follow:

- **A command or action that answers with a form says `defer: false`**, which holds the timer; one that is always slow
  says `defer: true`, which defers at once. A subcommand's own `defer` beats its command's.
- **The handler is handed the guard's proxy, never the raw interaction**, so every surface keeps working through
  `reply()` and `tell()` unchanged. A test comparing the object a handler got must match its fields, not its identity.
- **Every answer's timing is logged**: `[INTERACTION] Answered Discord.` at `debug` with the age it went at, and at
  `warn` past `INTERACTION.slowAckMs`, which is how a slow database shows itself before anybody sees 10062.
- **It is proved with a clock, not hoped.** `tests/core/acknowledge.test.ts` puts a handler behind a 2.5-second read
  and fails if Discord would have heard nothing within three seconds.
