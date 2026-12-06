import { Events, type GuildMember, type PartialGuildMember } from "discord.js";
import { type TestifyClient } from "@core/client";
import { defineEvent } from "@core/event";
import { filterName, namesChanged } from "@lib/wordFilter";

export default defineEvent({
	name: Events.GuildMemberUpdate,
	async run(client: TestifyClient, before: GuildMember | PartialGuildMember, after: GuildMember) {
		if (!before.partial && !namesChanged(before, after)) return;
		await filterName(after, client);
	},
});
