import { ButtonStyle } from "discord.js";
import { strings } from "@config/strings";
import { customId } from "@core/button";
import { icon, inlineIcon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import { type LotteryRecord } from "@database/models/lottery.schema";
import { lookAtAccount, placeMoney } from "@database/repositories/economyRepository";
import { addEntry, getLottery, sameLottery } from "@database/repositories/lotteryRepository";
import { card, factsInline, iconFact } from "@lib/discord/card.util";
import { button, row } from "@lib/discord/components.util";
import { withoutPings } from "@lib/discord/containers.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { LOTTERY_ID } from "@lib/economy/economy.constants";
import { guideLink } from "@lib/economy/guide.util";
import { discordTime, formatMesos, formatNumber } from "@lib/format/format.util";

/** How many tickets each button buys. */
export const LOTTERY_BUNDLES = [1, 10] as const;

export const NO_LOTTERY = "No lottery is set up in this server.";

function ticketsOf(count: number): string {
	return `${formatNumber(count)} ${count === 1 ? "ticket" : "tickets"}`;
}

/** `/lottery info`: the pot first, and buttons that buy tickets while entries are open. */
export function lotteryCard(lottery: LotteryRecord, viewerId: string): ContainerMessage {
	const open = lottery.isActive && !lottery.isFrozen;
	const sold = lottery.entries.reduce((total, entry) => total + entry.tickets, 0);
	const mine = lottery.entries.find((entry) => entry.userId === viewerId)?.tickets ?? 0;

	return withoutPings(
		card({
			category: "economy",
			icon: "ticket",
			title: "Server lottery",
			headline: [
				`${formatMesos(lottery.prizePool, { bold: true, icon: true })} to win`,
				lottery.isActive
					? `Drawn ${discordTime(lottery.nextDrawTime, "R")}, then ${lottery.frequency}`
					: `${icon("off")} It is not running right now.`,
				lottery.isActive && lottery.isFrozen && `${icon("pause")} Frozen, so nobody can enter for now.`,
			],
			sections: [
				{
					lines: [
						iconFact("ticket", "Ticket", `${formatMesos(lottery.entryFee)} each`),
						iconFact("chart", "Sold", formatNumber(sold)),
						iconFact("trophy", "Winners", formatNumber(lottery.maxWinners)),
						mine > 0 && `${inlineIcon("community")} <@${viewerId}> holds **${ticketsOf(mine)}**`,
					],
				},
			],
			hint: factsInline(open && "`/lottery enter` buys any number up to 100.", guideLink("lottery")),
			controls: open
				? [
						row(
							...LOTTERY_BUNDLES.map((count) =>
								button({
									id: customId(LOTTERY_ID, "buy", lottery.entryFee, viewerId, count),
									label: `Buy ${formatNumber(count)} for ${formatNumber(lottery.entryFee * count)}`,
									icon: "ticket",
									style: ButtonStyle.Success,
								}),
							),
						),
					]
				: [],
		}),
	);
}

/** Takes the price, which comes back if the lottery closed, was replaced or changed its price meanwhile; answers with what the buyer is told. */
export async function buyTickets(
	guildId: string,
	buyer: { id: string; username: string },
	tickets: number,
	/** The price a button showed, so nobody pays a price set after they read it. */
	shownFee?: number,
): Promise<string> {
	const lottery = await getLottery(guildId);
	if (!lottery) throw new UserFacingError(NO_LOTTERY);
	if (!lottery.isActive) throw new UserFacingError("The lottery is not running right now.");
	if (lottery.isFrozen) throw new UserFacingError("The lottery is frozen and not accepting entries.");
	if (shownFee !== undefined && shownFee !== lottery.entryFee) {
		throw new UserFacingError(
			`The price of a ticket is now ${formatMesos(lottery.entryFee, { bold: true })}. Nothing was taken. Run \`/lottery info\` again.`,
		);
	}

	const cost = lottery.entryFee * tickets;
	const account = await lookAtAccount(guildId, buyer.id);
	const only = sameLottery(lottery);
	const bought = await placeMoney(
		{
			guildId,
			userId: buyer.id,
			amount: cost,
			into: "lottery",
			only,
			out: "lottery-ticket",
			back: "lottery-ticket-back",
		},
		(on) => addEntry(guildId, { userId: buyer.id, userTag: buyer.username, tickets }, cost, on, only),
	);
	if (bought.outcome === "short") throw new UserFacingError(strings.economy.insufficientWallet(cost - account.wallet));
	if (bought.outcome === "refused") {
		throw new UserFacingError("The lottery closed or changed before your entry landed. You have been refunded.");
	}

	return `You bought ${ticketsOf(tickets)} for ${formatMesos(cost, { bold: true })}. The prize pool is now ${formatMesos(bought.record.prizePool, { bold: true })}.`;
}
