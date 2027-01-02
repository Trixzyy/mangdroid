import { randomInt } from "node:crypto";
import { GuildMember, type User } from "discord.js";
import { defineButton } from "@core/button";
import { icon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import { lookAtAccount } from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { sayInPublic } from "@lib/discord";
import {
	announceContract,
	announceGoal,
	bagScreen,
	chooseSpot,
	collectionScreen,
	finishScout,
	gather,
	gatherText,
	GATHER_PANEL_ID,
	scoutDoneScreen,
	scoutText,
	sellBag,
	sellStack,
	spotScreen,
	takeBoat,
	visitNews,
	wearTitlesRow,
} from "@lib/economy";
import { discordTime, escapeMarkdown, mesosText, formatNumber } from "@lib/format";

const roll = (): number => randomInt(1_000_000) / 1_000_000;

function soldNote({ sold, coins, note }: Awaited<ReturnType<typeof sellBag>>): string {
	return sold === 0
		? "Nothing left to sell there."
		: `${icon("moneybag")} Sold ${formatNumber(sold)} for **${mesosText(coins)}**.${note === "" ? "" : `\n${note}`}`;
}

/** The name members see, with nothing in it that could ping or format. */
function nameOf(interaction: { user: User; member: unknown }): string {
	const { member, user } = interaction;
	return escapeMarkdown(member instanceof GuildMember ? member.displayName : user.displayName);
}

export default defineButton({
	id: GATHER_PANEL_ID,
	ownerOnly: true,

	async run(interaction, context) {
		if (interaction.guild === null || !interaction.isButton()) return;
		const guildId = interaction.guild.id;
		const userId = interaction.user.id;

		const redrawBag = async (page: number, note?: string): Promise<void> => {
			const account = await lookAtAccount(guildId, userId);
			const { gatherRate } = await getTuning(guildId);
			await interaction.update(bagScreen(account.bag, gatherRate, userId, page, note, account.bait ?? 0));
		};

		const redrawSpots = async (note: string): Promise<void> => {
			await interaction.update(spotScreen(await lookAtAccount(guildId, userId), userId, Date.now(), note));
		};

		switch (context.action) {
			case "go": {
				const [placeId = "", rawAt = ""] = context.args;
				const at = Number.parseInt(rawAt, 10);
				if (!Number.isFinite(at)) throw new UserFacingError("That trip has expired. `/gather scout` starts another.");
				const result = await finishScout(guildId, userId, placeId, new Date(at), roll);
				await interaction.update(
					scoutDoneScreen(
						scoutText(result, roll()),
						result.place,
						result.titles === undefined ? undefined : wearTitlesRow(result.titles, userId),
					),
				);
				if (result.visit !== undefined) {
					await sayInPublic(context.client, interaction.channel, visitNews(nameOf(interaction), result.visit));
				}
				await announceGoal(context.client, interaction.channel, result.news?.goalReached);
				await announceContract(context.client, interaction.channel, result.news?.contract);
				return;
			}

			case "spot": {
				const [spotId = ""] = context.args;
				const spot = await chooseSpot(guildId, userId, spotId);
				await redrawSpots(`${spot.emoji} You are fishing ${spot.where} now.`);
				return;
			}

			case "boat": {
				const until = await takeBoat(guildId, userId);
				await redrawSpots(`${icon("ticket")} All aboard. You can fish at sea until ${discordTime(until, "f")}.`);
				return;
			}

			case "cast": {
				const result = await gather(guildId, userId, "fish", roll);
				const { gatherRate } = await getTuning(guildId);
				await redrawSpots(`${gatherText(result, gatherRate)}\n\nNext: ${discordTime(result.readyAt, "R")}`);
				await announceGoal(context.client, interaction.channel, result.news?.goalReached);
				await announceContract(context.client, interaction.channel, result.news?.contract);
				return;
			}

			case "log": {
				const account = await lookAtAccount(guildId, userId);
				await interaction.update(collectionScreen(account, userId));
				return;
			}

			case "bag":
				await redrawBag(0);
				return;

			case "sell": {
				const [itemId = "", rawPage = "0"] = context.args;
				const sale = await sellStack(guildId, userId, itemId);
				await redrawBag(Number.parseInt(rawPage, 10) || 0, soldNote(sale));
				return;
			}

			case "sellall": {
				const sale = await sellBag(guildId, userId);
				await redrawBag(0, soldNote(sale));
				return;
			}

			case "page": {
				const [rawPage = "0"] = context.args;
				const account = await lookAtAccount(guildId, userId);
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
