import {
	type ActionRowBuilder,
	ButtonStyle,
	type MessageActionRowComponentBuilder,
	type MessageMentionOptions,
} from "discord.js";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { type StoredGiveaway } from "@database/repositories/giveawayRepository";
import { card, factsInline, iconFact } from "@lib/discord/card.util";
import { button, row } from "@lib/discord/components.util";
import { withoutPings } from "@lib/discord/containers.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { giftIcon, giftPrice, giftWords } from "@lib/economy/gifts.util";
import { findPet, petLook } from "@lib/economy/pets.util";
import { discordTime, escapeMarkdown, formatMesos, formatNumber } from "@lib/format/format.util";
import { type HandedOut, type PetChoice } from "@lib/giveaways/giveawayPrizes.util";
import { GIVEAWAY_ID } from "@lib/giveaways/giveaways.constants";
import { DELETED_USER_ID, DELETED_USER_NAME, GIVEAWAY_POST } from "@testify/shared";

type QuietMessage = ContainerMessage & { allowedMentions: { parse: [] } };

const mention = (userId: string): string => (userId === DELETED_USER_ID ? DELETED_USER_NAME : `<@${userId}>`);

const mentions = (userIds: readonly string[]): string => userIds.map(mention).join(", ");

const prizeOf = (giveaway: Pick<StoredGiveaway, "prize">): string => `**${escapeMarkdown(giveaway.prize)}**`;

/** What the bot hands over by itself, under the prize as staff worded it. */
const giftFact = ({ gift }: StoredGiveaway): ReturnType<typeof iconFact> | null =>
	gift === null ? null : iconFact(giftIcon(gift), GIVEAWAY_POST.gift, giftWords(gift));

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
					giftFact(giveaway),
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
					giftFact(giveaway),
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
	handed: HandedOut = { paid: [], waiting: [], late: [] },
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
				{ lines: won ? prizeLines(giveaway, winnerIds, handed) : [] },
			],
			controls: won ? prizeControls(giveaway, handed) : [],
		}),
		allowedMentions: { parse: [], users: winnerIds.filter((id) => id !== DELETED_USER_ID), repliedUser: false },
	};
}

/** Where the prize is now, for everybody it differs for. */
function prizeLines(giveaway: StoredGiveaway, winnerIds: readonly string[], handed: HandedOut): (string | false)[] {
	const { gift } = giveaway;
	if (gift === null) return [];
	const { paid, waiting, late } = handed;
	const elsewhere = [...paid, ...waiting, ...late];
	const has = winnerIds.filter((id) => !elsewhere.includes(id));
	const several = (ids: readonly string[], one: string, more: string): string => (ids.length === 1 ? one : more);
	return [
		has.length > 0 &&
			`${icon("check")} ${winnerIds.length === 1 ? "It is already yours" : `${mentions(has)} already ${several(has, "has", "have")} it`}.`,
		paid.length > 0 &&
			`${icon("moneybag")} ${mentions(paid)} already had it, so ${formatMesos(giftPrice(gift), { bold: true })} went to their wallet instead.`,
		waiting.length > 0 &&
			`${icon("clock")} ${mentions(waiting)} already ${several(waiting, "has", "have")} a pet. Press **Collect** to swap it, or keep the one you have.`,
		late.length > 0 && `${icon("clock")} The prize for ${mentions(late)} is on its way and arrives by itself.`,
	];
}

function prizeControls(
	giveaway: StoredGiveaway,
	handed: HandedOut,
): ActionRowBuilder<MessageActionRowComponentBuilder>[] {
	const { gift, id } = giveaway;
	if (gift?.kind === "title" || gift?.kind === "colour") {
		return [
			row(
				button({ id: customId(GIVEAWAY_ID, "wear", id), label: "Wear it", style: ButtonStyle.Success, icon: "star" }),
			),
		];
	}
	if (handed.waiting.length === 0) return [];
	return [
		row(
			button({ id: customId(GIVEAWAY_ID, "collect", id), label: "Collect", style: ButtonStyle.Success, icon: "gift" }),
		),
	];
}

/** Only the winner sees it: the pet they won, the one they would give up, and what that pays. */
export function petChoiceCard({ giveaway, won, current, refund }: PetChoice): QuietMessage {
	const kind = findPet(won);
	const name = `${kind?.emoji ?? ""} **${kind?.name ?? "your pet"}**`;
	const mine = current === null ? "" : `${petLook(current).emoji} **${escapeMarkdown(petLook(current).name)}**`;
	const onTrip = current?.trip?.welcomed === false;
	return withoutPings(
		card({
			category: "giveaway",
			icon: "gift",
			title: "The pet you won",
			headline: [
				current === null
					? `${name} is ready to come home with you.`
					: `You can look after one pet at a time. Swap ${mine} for ${name}?`,
			],
			sections: [
				{
					lines: [
						iconFact("chart", "Raises your pay by", kind === undefined ? null : `${String(kind.boost)}%`),
						onTrip && `${icon("clock")} It is on a trip, and what it brings is lost if you swap now.`,
						current !== null &&
							iconFact(
								"home",
								"Rehoming yours",
								refund === 0
									? "pays nothing, since it was a gift"
									: `pays ${formatMesos(refund, { bold: true })}, half of what it costs`,
							),
					],
				},
			],
			hint: current !== null && "A pet that was rehomed cannot come back. Not sure? The one you won waits for you.",
			controls: [
				row(
					button({
						id: customId(GIVEAWAY_ID, "take", giveaway.id, current?.petId ?? ""),
						label: current === null ? "Bring it home" : "Swap them",
						style: current === null ? ButtonStyle.Success : ButtonStyle.Danger,
					}),
				),
			],
		}),
	);
}

export function petHomeCard(won: string): QuietMessage {
	const kind = findPet(won);
	return withoutPings(
		card({
			category: "giveaway",
			icon: "check",
			title: `${kind?.name ?? "Your pet"} is home`,
			headline: ["`/pet view` shows what it does for you, and `/pet feed` and `/pet walk` keep it happy."],
		}),
	);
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
