import { randomInt } from "node:crypto";
import { defineButton } from "@core/button";
import { icon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import { getOrCreateAccount } from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { bagScreen, finishScout, GATHER_PANEL_ID, scoutDoneScreen, scoutText, sellBag, sellStack } from "@lib/economy";
import { formatMesos, formatNumber } from "@lib/format";

const roll = (): number => randomInt(1_000_000) / 1_000_000;

function soldNote(sold: number, coins: number): string {
	return sold === 0
		? "Nothing left to sell there."
		: `${icon("moneybag")} Sold ${formatNumber(sold)} for ${formatMesos(coins, { bold: true })}.`;
}

export default defineButton({
	id: GATHER_PANEL_ID,
	ownerOnly: true,

	async run(interaction, context) {
		if (interaction.guild === null || !interaction.isButton()) return;
		const guildId = interaction.guild.id;
		const userId = interaction.user.id;

		const redrawBag = async (page: number, note: string): Promise<void> => {
			const account = await getOrCreateAccount(guildId, userId);
			const { gatherRate } = await getTuning(guildId);
			await interaction.update(bagScreen(account.bag, gatherRate, userId, page, note, account.bait ?? 0));
		};

		switch (context.action) {
			case "go": {
				const [placeId = "", rawAt = ""] = context.args;
				const at = Number.parseInt(rawAt, 10);
				if (!Number.isFinite(at)) throw new UserFacingError("That trip has expired. `/gather scout` starts another.");
				const result = await finishScout(guildId, userId, placeId, new Date(at), roll);
				await interaction.update(scoutDoneScreen(scoutText(result)));
				return;
			}

			case "sell": {
				const [itemId = "", rawPage = "0"] = context.args;
				const { sold, coins } = await sellStack(guildId, userId, itemId);
				await redrawBag(Number.parseInt(rawPage, 10) || 0, soldNote(sold, coins));
				return;
			}

			case "sellall": {
				const { sold, coins } = await sellBag(guildId, userId);
				await redrawBag(0, soldNote(sold, coins));
				return;
			}

			case "page": {
				const [rawPage = "0"] = context.args;
				const account = await getOrCreateAccount(guildId, userId);
				const { gatherRate } = await getTuning(guildId);
				await interaction.update(
					bagScreen(account.bag, gatherRate, userId, Number.parseInt(rawPage, 10) || 0, undefined, account.bait ?? 0),
				);
				return;
			}

			default:
				return;
		}
	},
});
