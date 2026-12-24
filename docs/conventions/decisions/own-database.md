# The database on the owner's machine

Read before changing `scripts/database/` or the `db:*` commands. The guide for people is [`docs/database.md`](../../database.md).

- **It is a stack of its own**, `docker-compose.database.yml`, so a bot outside Docker can use it and `docker compose down`
  for the bot never stops it. A bot in Docker reaches it through `docker-compose.local-db.yml`, which a move adds to
  `COMPOSE_FILE` in `.env`.
- **The version is pinned and proved, not assumed.** `IMAGES` in `machine.ts` names two tested ones. MongoDB 8 can run for a
  minute on a broken kernel before it stops, so the soak test is longer than that, and a kernel known to be broken is not tried.
- **The bundled `mongo:8` in `docker-compose.yml` is left as it is.** Data a newer 8.x has opened does not open in 8.0, so
  pinning it would stop the bot of anybody whose volume is newer.
- **It listens on `127.0.0.1` only.** Other devices come in through `tailscale serve`, never Funnel, a router or the tunnel.
- **An address never reaches an argument, a log or the screen.** The tools read it from a file in a folder that is deleted
  again, and everything a program says goes through `withoutSecrets`.
- **A move compares every record byte for byte**, not counts, with the original read on both sides of the copy. A record
  that changed in between is the bot's own work in a rehearsal, and a second bot in a switch.
- **Whatever a move or a restore does is pushed on an undo list first.** Ctrl+C is noted and obeyed between two steps.
- **Two never run at once** (`onlyOne`): the nightly backup would otherwise read a database half way through a restore.
- **The old database is read and never written**, until somebody types its name.
- **A backup counts once it was restored.** Thinning counts backups rather than days, so a machine that was off does not delete what it
  has left, and the copy elsewhere is only ever added to and thinned, never mirrored: an empty folder here must not empty that one.
- **The bot watches the backups**, since a backup that never ran cannot say so. `backuprecords` holds one record, no
  member's data, and is written by the script without Mongoose.
