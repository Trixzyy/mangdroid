import { ButtonStyle, type MessageMentionOptions } from "discord.js";
import { customId } from "@core/button";
import { type StoredGiveaway } from "@database/repositories/giveawayRepository";
import { card, factsInline, iconFact } from "@lib/discord/card.util";
import { button, row } from "@lib/discord/components.util";
import { withoutPings } from "@lib/discord/containers.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { discordTime, escapeMarkdown, formatNumber } from "@lib/format/format.util";
import { GIVEAWAY_ID } from "@lib/giveaways/giveaways.constants";
import { DELETED_USER_ID, DELETED_USER_NAME, GIVEAWAY_POST } from "@testify/shared";

type QuietMessage = ContainerMessage & { allowedMentions: { parse: [] } };

const mention = (userId: string): string => (userId === DELETED_USER_ID ? DELETED_USER_NAME : `<@${userId}>`);

const mentions = (userIds: readonly string[]): string => userIds.map(mention).join(", ");

const prizeOf = (giveaway: Pick<StoredGiveaway, "prize">): string => `**${escapeMarkdown(giveaway.prize)}**`;

const inTime = (at: Date | null): string | null => (at === null ? null : discordTime(at, "R"));

/** The message members enter from, and what it becomes once it is drawn. */
export function giveawayPost(giveaway: StoredGiveaway, entries: number): QuietMessage {
	return withoutPings(giveaway.status === "ended" ? endedPost(giveaway, entries) : runningPost(giveaway, entries));
}

function runningPost(giveaway: StoredGiveaway, entries: number): ContainerMessage {
	const { endAt } = giveaway;
	return card({
		category: "giveaway",
		icon: "gift",
		title: escapeMarkdown(giveaway.prize),
		headline: [giveaway.description === "" ? GIVEAWAY_POST.invite : giveaway.description],
		sections: [
			{
				lines: [
					iconFact(
						"clock",
						GIVEAWAY_POST.ends,
						endAt === null ? null : factsInline(discordTime(endAt, "R"), discordTime(endAt, "f")),
					),
					iconFact("trophy", GIVEAWAY_POST.winners, giveaway.winnerCount),
					iconFact("ticket", GIVEAWAY_POST.entries, formatNumber(entries)),
					iconFact("community", GIVEAWAY_POST.hostedBy, giveaway.hostedBy === null ? null : mention(giveaway.hostedBy)),
				],
			},
		],
		hint: giveaway.countsReactions && "If you reacted to this post before it had a button, you are already in.",
		controls: [
			row(
				button({
					id: customId(GIVEAWAY_ID, "enter", giveaway.id),
					label: GIVEAWAY_POST.enter,
					style: ButtonStyle.Success,
					icon: "gift",
				}),
			),
		],
	});
}

/** Why nobody won, which is not always that nobody entered. */
function noWinner(entries: number): string {
	return entries === 0
		? "Nobody entered, so there is no winner."
		: "Nobody who entered is still in the server, so there is no winner.";
}

function endedPost(giveaway: StoredGiveaway, entries: number): ContainerMessage {
	const { winnerIds } = giveaway;
	return card({
		accent: "Grey",
		icon: "gift",
		title: escapeMarkdown(giveaway.prize),
		headline: [winnerIds.length === 0 ? noWinner(entries) : `Won by ${mentions(winnerIds)}`],
		sections: [
			{
				lines: [
					iconFact("clock", "Ended", inTime(giveaway.endedAt)),
					iconFact("ticket", GIVEAWAY_POST.entries, formatNumber(entries)),
					iconFact("community", GIVEAWAY_POST.hostedBy, giveaway.hostedBy === null ? null : mention(giveaway.hostedBy)),
				],
			},
		],
		controls: [row(button({ id: customId(GIVEAWAY_ID, "enter", giveaway.id), label: "Ended", disabled: true }))],
	});
}

function titleOfResult(winners: number, again: boolean): string {
	if (winners === 0) return "Giveaway ended";
	if (again) return winners === 1 ? "We have a new winner" : "We have new winners";
	return winners === 1 ? "We have a winner" : "We have winners";
}

/** The message that tells the winners, which pings them and nobody the prize happens to name. */
export function winnersPost(
	giveaway: StoredGiveaway,
	winnerIds: readonly string[],
	again: boolean,
): ContainerMessage & { allowedMentions: MessageMentionOptions } {
	const entries = giveaway.entryCount ?? 0;
	const won = winnerIds.length > 0;
	return {
		...card({
			category: "giveaway",
			icon: won ? "trophy" : "gift",
			title: titleOfResult(winnerIds.length, again),
			headline: won
				? [`Congratulations ${mentions(winnerIds)}, you won ${prizeOf(giveaway)}!`]
				: [`The giveaway for ${prizeOf(giveaway)} is over.`, noWinner(entries)],
			sections: [
				{
					lines: [
						iconFact("ticket", GIVEAWAY_POST.entries, formatNumber(entries)),
						iconFact(
							"community",
							GIVEAWAY_POST.hostedBy,
							giveaway.hostedBy === null ? null : mention(giveaway.hostedBy),
						),
					],
				},
			],
		}),
		allowedMentions: { parse: [], users: winnerIds.filter((id) => id !== DELETED_USER_ID), repliedUser: false },
	};
}

/** What only the person who pressed sees. */
export function enteredCard(giveaway: StoredGiveaway, already: boolean): QuietMessage {
	return withoutPings(
		card({
			category: "giveaway",
			icon: "check",
			title: already ? "You are already in" : "You are in",
			headline: [`You have entered the giveaway for ${prizeOf(giveaway)}.`],
			sections: [
				{
					lines: [
						iconFact("clock", GIVEAWAY_POST.ends, inTime(giveaway.endAt)),
						iconFact("trophy", GIVEAWAY_POST.winners, giveaway.winnerCount),
					],
				},
			],
			hint: "One entry each. If you win, you are pinged in that channel.",
			controls: [row(button({ id: customId(GIVEAWAY_ID, "leave", giveaway.id), label: "Leave the giveaway" }))],
		}),
	);
}

export function leftCard(giveaway: StoredGiveaway, reactionStays: boolean): QuietMessage {
	return withoutPings(
		card({
			category: "giveaway",
			icon: "reply",
			title: "You left the giveaway",
			headline: [`You are no longer in the draw for ${prizeOf(giveaway)}.`],
			hint: reactionStays && "Take your reaction off the post as well, or it still counts as an entry.",
			controls: [
				row(
					button({
						id: customId(GIVEAWAY_ID, "rejoin", giveaway.id),
						label: "Enter again",
						style: ButtonStyle.Success,
						icon: "gift",
					}),
				),
			],
		}),
	);
}
