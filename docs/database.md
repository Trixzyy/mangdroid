# 🗄️ The database on your own machine

How to run mangdroid's MongoDB beside the bot, move the data to it, back it up, and open it from your own computer.
Everything here also works the other way round, so nothing is a one-way street.

[Before you start](#before-you-start) · [Set it up](#1-set-it-up) · [Practise the move](#2-practise-the-move) ·
[Move](#3-move) · [Backups](#4-backups) · [Open it with Compass](#5-open-it-from-your-own-computer) ·
[When something is wrong](#when-something-is-wrong)

| Command              | What it does                                                              | Changes the live data |
| -------------------- | ------------------------------------------------------------------------- | --------------------- |
| `npm run db:local`   | Starts MongoDB on this machine, with logins of its own. Safe to run again | No                    |
| `npm run db:move`    | Practises the move with the bot running. `-- --switch` does it            | Only with `--switch`  |
| `npm run db:backup`  | Makes a backup, tries it, thins out old ones, copies it elsewhere         | No                    |
| `npm run db:restore` | Lists the backups, and puts one beside the live data or in its place      | Only if you choose it |
| `npm run db:compass` | Prints the address to open the database with from your own computer       | No                    |

None of them prints a password or an address with one in it, apart from `npm run db:compass -- --password`, which is asked for.

## Before you start

- A Raspberry Pi 5 or any other 64-bit machine with [Docker](https://docs.docker.com/engine/install/). A Raspberry Pi 4 is
  too old for every MongoDB that still gets security fixes, and the setup says so.
- Node 24 and `npm ci` in the bot's folder, **also when the bot itself runs in Docker**, because these commands run beside it.
- An SSD if you can. A database wears an SD card out, and the setup warns when the data would live on one.
- Run every command in the bot's own folder, as the account that runs the bot.

## 1. Set it up

```bash
npm run db:local
```

On a machine with a separate drive, say where the data goes: `npm run db:local -- --data /mnt/ssd/mangdroid-db`.

It downloads a tested version of MongoDB, watches it run for over a minute, and only then uses it. MongoDB 8 stops or
crashes on some Linux versions (6.19 up to 7.0.13) and has been reported to crash on some Raspberry Pi 5s. Where that
happens the setup uses MongoDB 7.0 instead, which our data has been restored into and compared, record by record.

Your bot is not touched. It ends with a file called `.env.database`. **Copy that file to your password manager**, because it has the only
copy of the passwords.

## 2. Practise the move

```bash
npm run db:move
```

The bot keeps running. This copies everything into a throwaway database, compares every record, index and setting with the
original, deletes the copy, and says how long the bot would be off. Records that changed while it was copying are counted
separately, and are fine.

Go on when it says **The copy matched**. Anything in red means stop, and nothing has changed.

## 3. Move

Pick a quiet moment. Members can do nothing with the bot for about two minutes.

1. Make sure no other copy of the bot runs anywhere, your own computer included.
2. Run it, and answer yes:

   ```bash
   npm run db:move -- --switch
   ```

3. If the bot runs in Docker, as a service or in pm2, it is stopped and started for you. If you start it by hand, this asks you to at the
   right moment. A service asks for your `sudo` password.
4. Wait for **The bot has moved**, then try `/balance` in Discord.
5. Set up the backups straight away: `npm run db:backup -- --install`.

If any step fails, or you press Ctrl+C, the old address is put back and the bot starts on the old database again. It also
stops if anything still writes to the old database, because two bots on two databases each lose what the other saves.

**Leave Atlas alone afterwards.** It is only ever read, and it is the way back:

| You want                                     | Run                                         |
| -------------------------------------------- | ------------------------------------------- |
| Atlas again, as it was when you moved        | `npm run db:move -- --back`                 |
| Atlas again, with everything done since then | `npm run db:move -- --switch --to previous` |
| Another server, whose address you paste in   | `npm run db:move -- --switch --to ask`      |

The first leaves behind what members did since the move. The second replaces what Atlas holds, so it asks you to type the
database's name, and keeps a copy of what was there.

## 4. Backups

```bash
npm run db:backup -- --install
```

This makes one now and one every night at 04:30. Every backup is restored into an empty database and counted before it is
kept. All of the last two days are kept, then one a day for 7 days, one a week for 4 weeks and one a month for 3 months.

**Give them a second home**, or they are lost with the machine. Choose one:

- **Another disk**, such as a USB stick: `npm run db:backup -- --copy-to /mnt/usb/mangdroid`
- **Your own computer or a cloud drive**, with [rclone](https://rclone.org/docs/): install it, run `rclone config` once, then
  `npm run db:backup -- --copy-to rclone:name:mangdroid`. Backups hold members' data, so for a cloud drive add rclone's
  [crypt](https://rclone.org/crypt/) on top, which encrypts them before they leave.

When a night fails, every owner gets a message on Discord. If they stop altogether for a day and a half, the bot itself
notices and tells you, and the owner console shows it under **Runtime**, **Hosting checks**.
`npm run db:backup -- --uninstall` ends the nightly ones.

### Putting one back

```bash
npm run db:restore
```

- **Beside the live data** is the safe one. Open it in Compass to look, or to copy one record back. Then
  `npm run db:restore -- --forget`.
- **In place of the live data** stops the bot, keeps a copy of what is there, and undoes itself if anything goes wrong. Everything since the
  backup is undone. That includes **Delete my data**: ask anybody who used it since then to do it again.

Try the first one once, now, while nothing is wrong.

### On a new machine

1. Stop the bot on the old one, run `npm run db:backup` there, and copy the two newest files in `backups/`, `.env` and
   `.env.database` to the bot's folder on the new one.
2. There, run `npm run db:local`, then `npm run db:restore -- --file backups/mangdroid-….archive.gz`, and choose **in
   place**.
3. Start the bot.

## 5. Open it from your own computer

This uses [Tailscale](https://tailscale.com/download), a private network between your own devices. The database is never
on the internet. **Do not use Tailscale Funnel, a port on your router or the Cloudflare Tunnel for this**: any of them would
let strangers try passwords against it.

### Once

1. Install Tailscale on the bot's machine and on your computer, and sign in to the same account on both.
2. On the bot's machine: `sudo tailscale serve --bg --tcp=27017 tcp://localhost:27017`. It stays on after a restart.
3. `npm run db:compass` there checks all of that and prints an address. Copy it.
4. On your computer, install [MongoDB Compass](https://www.mongodb.com/try/download/compass). Click **Add New Connection** and paste the
   address.
5. Open **Advanced Connection Options**, then **Authentication**. The name is filled in. For the password, run
   `npm run db:compass -- --password` on the bot's machine.
6. Name it "mangdroid (look only)" and click **Save & Connect**.

That login can only look, so nothing can go wrong with it. For the one that can change things, repeat steps 3 to 6 with
`npm run db:compass -- --edit` and give it a red colour. Use it only when you mean to change something.

**Check that nobody else gets in.** Turn Tailscale off on your computer and connect again: it must fail. Then turn it back on.

### Find somebody's economy record

1. In Discord, right-click the person and choose **Copy User ID** (Settings, Advanced, Developer Mode shows it).
2. In Compass open your database, then **economies**.
3. In the filter, type `{ userId: "123456789012345678" }` with their ID, and click **Find**. With more than one server, add `guildId` the same way.

### Change it safely

First ask whether the dashboard or a command can do it. They check what you enter, tell the bot, and leave a record of who did it.
Settings, warnings, tickets, roles and shop items should always be changed there. If you keep changing the same thing by
hand, it belongs in the owner console instead.

1. `npm run db:backup` first.
2. Hover over the record and click the copy button, then paste it in a note. That is your undo.
3. Click the pencil, change only the value, and leave its type (the word on the right, such as Int32) as it is. Mesos are whole numbers.
4. Click **Update**.

Never change `_id`, `guildId` or `userId`, and never delete or rename a collection.

| What you changed                                                                                         | When the bot sees it                               |
| -------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| A member's record: economy, levels, warnings, profile                                                    | The next time it is used                           |
| A server's settings: prefix, theme, filters, staff levels, invites, mod mail, economy rates, who is away | Within about 5 minutes, or at once after a restart |

### Undo a mistake

- **You have the old value:** put it back the same way.
- **You do not:** run `npm run db:restore`, choose the newest backup and **beside the live data**. In Compass open the database ending in
  `_restored`, find the record, and copy the values over.

## Good to know

- **Starting and stopping.** The database starts with the machine. `docker stop mangdroid-mongo` and `docker start
mangdroid-mongo` do it by hand. The bot waits, and carries on by itself.
- **Updating it.** The version is fixed on purpose, and `docker compose pull` does not touch it. A newer one is chosen here, after testing.
- **Moving the data to another drive.** Back up and stop the bot, then:

  ```bash
  docker rm -f mangdroid-mongo
  docker run --rm -v mangdroid-mongo-data:/from -v /mnt/ssd/mangdroid-db:/to mongo:8.0.40-noble cp -a /from/. /to/
  echo "MONGO_DATA=/mnt/ssd/mangdroid-db" >> .env.database
  npm run db:local
  ```

  Start the bot and check it before deleting the old volume.

- **A password got out.** Change `MONGO_VIEWER_PASSWORD` or `MONGO_EDITOR_PASSWORD` in `.env.database` and run `npm run db:local`. For
  `MONGO_BOT_PASSWORD`, change it in `.env` too and restart the bot.

## When something is wrong

| What you see                               | What to do                                                                              |
| ------------------------------------------ | --------------------------------------------------------------------------------------- |
| `Docker is not ready`                      | It says which part. Usually `sudo usermod -aG docker $USER`, then sign out and in       |
| `Port 27017 is in use`                     | Another MongoDB runs here. Use the port it suggests                                     |
| `Something else is using the old database` | Another copy of the bot runs somewhere. Stop it, then try again                         |
| `The bot did not come up`                  | Everything is back as it was. The bot's own log says why it would not start             |
| `Another database command is running`      | A backup or a move is not finished. Wait for it                                         |
| Compass cannot connect                     | Tailscale is on, on both? `npm run db:compass` checks the rest                          |
| Compass says `Authentication failed`       | The password was not filled in, or belongs to the other login                           |
| The nightly backup never ran               | `backups/backup.log` has what happened. `crontab -l` should show one line for mangdroid |
