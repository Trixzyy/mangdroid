# Channels levelling ignores

A server can stop channels, whole categories and roles earning XP, from `/levelling ignored` or the dashboard. The list
starts empty. `ignoredChannels.util.ts` holds what a pick covers, shared with the
[audit log's list](audit-ignores.md), and `earnsXp` applies it to messages and to voice time alike.

- **An ignored category covers every channel in it and their threads**, now and later. It is how a server keeps tickets
  from earning XP, since each ticket is a new channel.
- **A category is stored in `ignoredChannelIds` beside the channels**, so records from before it need no change and it
  counts once towards the limit.
- **A dashboard write keeps ignored channels its reader cannot see** and forgets deleted ones.
- **The Discord menu offers every type the dashboard does, and never has a deleted channel picked**, because Discord
  refuses the whole panel otherwise.
