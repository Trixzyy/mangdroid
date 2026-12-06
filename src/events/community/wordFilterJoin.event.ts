import { Events, type GuildMember } from "discord.js";
import { type TestifyClient } from "@core/client";
import { defineEvent } from "@core/event";
import { filterName } from "@lib/wordFilter";

export default defineEvent({
	name: Events.GuildMemberAdd,
	async run(client: TestifyClient, member: GuildMember) {
		await filterName(member, client);
	},
});
