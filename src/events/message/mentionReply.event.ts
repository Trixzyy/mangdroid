import { instanceConfig } from "@config/instance";
import { botName } from "@core/brand";
import { defineMessageHandler } from "@core/message";
import { getPrefix } from "@database/repositories/prefixRepository";
import { projectLinkButtons } from "@lib/bot";
import { canReplyWithEmbed, embed, row } from "@lib/discord";
import { inlineCode } from "@lib/format";

/** Replies when someone mentions the bot on its own, and nothing else. */
export default defineMessageHandler({
	name: "mentionReply",
	order: 5,
	async run(message, client) {
		const botId = client.user?.id;
		if (botId === undefined) return;
		if (!new RegExp(`^<@!?${botId}>$`).test(message.content.trim())) return;
		if (!canReplyWithEmbed(message)) return true;

		const prefix = message.guild === null ? instanceConfig().defaultPrefix : await getPrefix(message.guild.id);

		await message.reply({
			embeds: [
				embed({
					category: "info",
					icon: "mango",
					title: `Hello, I am ${botName()}`,
					description: `My prefix here is ${inlineCode(prefix)}.\n\nUse \`/help\` or ${inlineCode(`${prefix}help`)} to see everything I can do, or ask me how something works with \`/ask\`.`,
					thumbnail: client.user?.displayAvatarURL(),
				}),
			],
			components: [row(...projectLinkButtons("Support"))],
		});

		return true;
	},
});
