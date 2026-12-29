import { PermissionFlagsBits } from "discord.js";
import { defineButton } from "@core/button";
import { UserFacingError } from "@core/errors";
import { resetGuild } from "@database/repositories/economyRepository";
import { resetGuildLevels } from "@database/repositories/levelRepository";
import { successEmbed } from "@lib/discord";
import { formatNumber } from "@lib/format";
import { recordStaffChange } from "@lib/settings";

const counted = (count: number, one: string, many: string): string =>
	`**${formatNumber(count)}** ${count === 1 ? one : many}`;

export default defineButton({
	id: "reset",
	ownerOnly: true,

	async run(interaction, context) {
		if (!interaction.isButton()) return;

		const { guild } = interaction;
		if (guild === null) throw new UserFacingError("This only works inside a server.");

		if (context.action.endsWith("-no")) {
			await interaction.update({ embeds: [successEmbed("Cancelled. Nothing was deleted.")], components: [] });
			return;
		}

		// Asked again on the press, since the confirmation can sit open while somebody's roles change.
		if (interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) !== true) {
			throw new UserFacingError("You need the Administrator permission to reset this server.");
		}

		if (context.action === "economy-yes") {
			// Every account's last totals are written before it goes, which takes a large server past Discord's three seconds.
			await interaction.deferUpdate();
			const removed = await resetGuild(guild.id);
			await recordStaffChange(guild, interaction.user, {
				action: "economy.reset",
				summary: `Deleted every economy account, ${formatNumber(removed)} in all`,
			});
			await interaction.editReply({
				embeds: [successEmbed(`Deleted ${counted(removed, "economy account", "economy accounts")}.`)],
				components: [],
			});
			return;
		}

		if (context.action === "levels-yes") {
			const removed = await resetGuildLevels(guild.id);
			await recordStaffChange(guild, interaction.user, {
				action: "levelling.reset",
				summary: `Reset every member's level, ${formatNumber(removed)} in all`,
			});
			await interaction.update({
				embeds: [successEmbed(`Reset ${counted(removed, "member's level", "members' levels")} to zero.`)],
				components: [],
			});
		}
	},
});
