# Channels the audit log ignores

A server can leave channels and whole categories out of its audit log, from `/audit-logging` or the dashboard.
`ignoredChannels.util.ts` holds what a pick covers and `writeAuditLog` applies it, so an event says where it happened in
`channelIds` and never checks the list itself.

- **An ignored channel covers its threads, and an ignored category covers everything in it**, now and later.
- **Messages, threads, voice activity and channel changes are left out.** Deleting an ignored channel is still logged,
  as are invites to it: both change the server rather than happen in the channel. A channel made or deleted inside an
  ignored category is left out, which is what keeps join-to-create channels quiet.
- **A voice move is left out only when both ends are ignored**, or somebody arriving in a watched channel would be lost.
- **Anti-nuke, moderation cases and Discord's own audit log are not affected.** Only the log channel's posts are.
- **Media copies are never made there**, whatever the media setting says, since nothing would post them.
- **A dashboard write keeps ignored channels its reader cannot see.** It has its own route rather than a field of the main form,
  because `requireReach` refuses a body naming a deleted or hidden channel, and one such id would block every save.
- **The panels name what is not watched and every change is recorded in Changes**, because a log that leaves something out
  without saying so reads as nothing having happened.
