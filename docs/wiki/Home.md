**mangdroid is an all-in-one Discord bot written in TypeScript, with a web dashboard.** You can add the public bot to
your server or run your own copy. It covers moderation, an economy, levelling, music, tickets,
giveaways, welcome messages and more. Every command works as a slash command (`/ban`) and as a prefix command
(`t?ban`), and nearly every feature can also be set up from the dashboard in a browser.

This wiki is a map: where to start and where everything lives. The details stay in the repository and on the
website, where they're checked against the code, so they don't go out of date.

## Where to start

| You want to…                               | Read                                                 |
| ------------------------------------------ | ---------------------------------------------------- |
| Add mangdroid to your server and set it up | [Using mangdroid](Using-mangdroid)                   |
| Configure your server from a browser       | [The dashboard](The-dashboard)                       |
| Learn how the economy works                | [The economy](The-economy)                           |
| Look up a command                          | [Commands](Commands)                                 |
| Fix something that isn't working           | [Help and troubleshooting](Help-and-troubleshooting) |
| Run your own copy of the bot               | [Self-hosting](Self-hosting)                         |
| Update your copy, or see what changed      | [Releases and updates](Releases-and-updates)         |
| Change the code or send a pull request     | [Contributing](Contributing)                         |
| Understand how parts of it are built       | [How it works](How-it-works)                         |

## Links

| What                         | Where                                                                                                                                            |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 🌐 Website                   | [bot.mangospaws.com](https://bot.mangospaws.com/): the landing page, the docs and the source code                                                |
| 🖥️ Dashboard                 | [bot.mangospaws.com/guilds](https://bot.mangospaws.com/guilds): sign in with Discord and pick a server                                           |
| ➕ Add the bot               | [Invite mangdroid](https://discord.com/oauth2/authorize?client_id=1570841136975712276&permissions=1374821936374&scope=bot+applications.commands) |
| 📈 Status                    | [bot.mangospaws.com/status](https://bot.mangospaws.com/status): whether the bot is up, and 30 days of history                                    |
| 📖 Docs                      | [bot.mangospaws.com/docs](https://bot.mangospaws.com/docs), or the [README](https://github.com/Trixzyy/mangdroid/blob/main/README.md)            |
| 📋 Every command             | [bot.mangospaws.com/docs/commands](https://bot.mangospaws.com/docs/commands)                                                                     |
| 💬 Support server            | [discord.gg/mangospaws](https://discord.gg/mangospaws): ask the people who run the bot                                                           |
| 🐳 Docker image              | [ghcr.io/trixzyy/mangdroid](https://github.com/Trixzyy/mangdroid/pkgs/container/mangdroid)                                                       |
| 🏷️ Releases                  | [GitHub Releases](https://github.com/Trixzyy/mangdroid/releases)                                                                                 |
| 🐛 Report a bug              | [Open an issue](https://github.com/Trixzyy/mangdroid/issues/new/choose)                                                                          |
| 🔒 Report a security problem | Privately, as [`docs/security.md`](https://github.com/Trixzyy/mangdroid/blob/main/docs/security.md) describes. Never in a public issue           |

## The two ways to have mangdroid

- **Use the public bot.** Invite it with the link above. Nothing to install: its owners keep it running and up to date,
  and the dashboard at [bot.mangospaws.com](https://bot.mangospaws.com/) works with it straight away.
- **Run your own copy.** The code is MIT licensed, so you can host it yourself, change it, rename it and switch off
  what you don't want. It runs on Windows, macOS and Linux, or in Docker on x86 and ARM. Start at
  [Self-hosting](Self-hosting).
