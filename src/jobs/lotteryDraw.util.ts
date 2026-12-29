import { randomInt } from "node:crypto";
import { type EmbedBuilder, PermissionFlagsBits } from "discord.js";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { withGuildTheme } from "@core/theme";
import { type LotteryRecord, type LotteryWinner } from "@database/models/lottery.schema";
import { adjustWallet } from "@database/repositories/economyRepository";
import { claimDueDraw, recordDraw } from "@database/repositories/lotteryRepository";
import { canPostNow, embed, groupsOf, iconFact, linesOf } from "@lib/discord";
import { discordTime, formatMesos, formatNumber } from "@lib/format";

const DRAWS_PER_RUN = 10;

/** Different people picked by ticket, so more tickets is a better chance but never a second prize. */
function pickWinners(lottery: LotteryRecord): LotteryWinner[] {
	const people = new Map<string, { userTag: string; tickets: number }>();
	for (const { userId, userTag, tickets } of lottery.entries)
		if (tickets > 0) people.set(userId, { userTag, tickets: (people.get(userId)?.tickets ?? 0) + tickets });

	const count = Math.min(lottery.maxWinners, people.size);
	// Divided between the people who actually win, so a pot with fewer entrants than prizes is still paid out whole.
	const share = Math.floor(lottery.prizePool / count);
	const winners: LotteryWinner[] = [];

	while (winners.length < count) {
		// Walked by weight rather than laid out one by one, so a million tickets cost no more than ten.
		let left = randomInt([...people.values()].reduce((total, person) => total + person.tickets, 0));
		for (const [userId, { userTag, tickets }] of people) {
			left -= tickets;
			if (left >= 0) continue;
			winners.push({ userId, userTag, prizeAmount: share });
			people.delete(userId);
			break;
		}
	}

	return winners;
}

function drawEmbed(lottery: LotteryRecord, winners: readonly LotteryWinner[], tickets: number): EmbedBuilder {
	const next = iconFact("clock", "Next draw", discordTime(lottery.nextDrawTime, "R"));
	const look = { category: "economy", icon: "ticket", title: "Lottery draw" } as const;

	if (winners.length === 0) {
		return embed({ ...look, description: groupsOf("Nobody entered this round, so the prize pool rolls over.", next) });
	}

	const [first] = winners;
	const headline =
		winners.length === 1 && first !== undefined
			? `<@${first.userId}> won ${formatMesos(first.prizeAmount, { bold: true, icon: "animated" })}.`
			: `${String(winners.length)} winners shared ${formatMesos(lottery.prizePool, { bold: true, icon: "animated" })}.`;
	return embed({
		...look,
		description: groupsOf(
			headline,
			winners.length > 1 &&
				linesOf(...winners.map((winner) => `<@${winner.userId}> · ${formatMesos(winner.prizeAmount, { bold: true })}`)),
			linesOf(iconFact("ticket", "Tickets sold", formatNumber(tickets)), next),
		),
	});
}

export async function runLotteryDraws(client: TestifyClient): Promise<void> {
	for (let processed = 0; processed < DRAWS_PER_RUN; processed += 1) {
		const lottery = await claimDueDraw();
		if (!lottery) return;

		const sold = lottery.entries.reduce((total, entry) => total + entry.tickets, 0);
		const winners = pickWinners(lottery);

		// The pot and the drawn tickets go first, so a payout that fails part-way cannot leave them to be paid again.
		const recorded = await recordDraw(lottery, {
			drawTime: new Date(),
			totalPrizePool: lottery.prizePool,
			totalTickets: sold,
			winners,
		});
		if (!recorded) continue;
		for (const winner of winners) {
			await adjustWallet(lottery.guildId, winner.userId, winner.prizeAmount, "lottery-prize").catch(
				(error: unknown) => {
					client.logger.error(
						{ err: toError(error), guildId: lottery.guildId, ...winner },
						"[LOTTERY] Could not pay a winner. Hand the prize over with /give currency.",
					);
				},
			);
		}

		const channel = await client.channels.fetch(lottery.announcementChannelId).catch(() => null);
		if (channel?.isSendable() && canPostNow(channel, [PermissionFlagsBits.EmbedLinks])) {
			await withGuildTheme(lottery.guildId, async () => {
				await channel.send({ embeds: [drawEmbed(lottery, winners, sold)] });
			}).catch((error: unknown) => {
				client.logger.warn(
					{ err: toError(error), guildId: lottery.guildId, channelId: lottery.announcementChannelId },
					"[LOTTERY] Drawn and paid, but the result could not be posted.",
				);
			});
		}
	}
}
