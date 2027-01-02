import { ButtonStyle, type ModalBuilder } from "discord.js";
import { HOUR_MS, MINUTE_MS } from "@config/constants";
import { customId } from "@core/button";
import { type TestifyClient } from "@core/client";
import { icon } from "@core/emoji";
import { type StoredGiveaway } from "@database/repositories/giveawayRepository";
import { card } from "@lib/discord/card.util";
import { channelSelect, modalForm, option, row, select } from "@lib/discord/components.util";
import { withoutPings } from "@lib/discord/containers.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { giftWords } from "@lib/economy/gifts.util";
import { discordTime, escapeMarkdown, formatDurationLong, formatNumber, truncate } from "@lib/format/format.util";
import { canReroll } from "@lib/giveaways/giveawayActions.util";
import { entriesOf } from "@lib/giveaways/giveawayEntries.util";
import { requirementsSummary } from "@lib/giveaways/giveawayRequirementsPanel.util";
import { GIVEAWAY_EDIT_ID } from "@lib/giveaways/giveaways.constants";
import { type ScreenAction, type ScreenRow, settingsScreen } from "@lib/settings/settingsScreen.util";
import { GIVEAWAY_LIMITS } from "@testify/shared";

/** `/giveaway edit`: one giveaway and what staff can still do to it, each change applied on the press. */

export type Confirming = "end" | "delete" | "reroll";

interface EditorState {
	giveaway: StoredGiveaway;
	entries: number;
	canReroll: boolean;
	/** The winners' names by id, for the menu that replaces one, since a menu cannot show a mention. */
	names?: ReadonlyMap<string, string>;
	note?: string | undefined;
	confirming?: Confirming | undefined;
}

const mentions = (ids: readonly string[]): string => ids.map((id) => `<@${id}>`).join(", ");

const when = (at: Date): string => `${discordTime(at, "f")} (${discordTime(at, "R")})`;

const QUESTIONS: Record<Confirming, { ask: string; yes: string; no: string }> = {
	end: { ask: "End it now and draw the winners? This cannot be undone.", yes: "End and draw", no: "Keep it running" },
	delete: { ask: "Delete this giveaway, its post and who entered? Nobody wins.", yes: "Delete it", no: "Keep it" },
	reroll: {
		ask: "Draw every winner again? The winners it has now lose their place.",
		yes: "Draw again",
		no: "Keep them",
	},
};

/** What a question leaves out when the prize is already in somebody's account, or still waiting for them. */
function questionOf(giveaway: StoredGiveaway, confirming: Confirming): string {
	const { ask } = QUESTIONS[confirming];
	if (giveaway.gift === null || giveaway.status !== "ended") return ask;
	if (confirming === "reroll")
		return `${ask} They keep what they were already given, and the new winners get theirs too.`;
	return giveaway.prizeWaitingIds.length === 0
		? "Delete this giveaway, its post and who entered? The winners keep what they were given."
		: `Delete this giveaway? ${mentions(giveaway.prizeWaitingIds)} has not collected the pet yet, and would lose it.`;
}

function statusOf(giveaway: StoredGiveaway): string {
	switch (giveaway.status) {
		case "draft":
			return `${icon("clock")} Not posted yet. Choose who can enter, then press **Start now** to post it in <#${giveaway.channelId}>.`;
		case "scheduled":
			return `${icon("clock")} Scheduled. It will be posted in <#${giveaway.channelId}>.`;
		case "running":
			return `${icon("on")} Running in <#${giveaway.channelId}>. Changes show on its post straight away.`;
		case "ended":
			return `${icon("off")} Ended in <#${giveaway.channelId}>.`;
		case "failed":
			return `${icon("warning")} Not started, because I could not post in <#${giveaway.channelId}>. Fix that or pick another channel, then set a new start time.`;
	}
}

function rowsOf({ giveaway, entries }: EditorState): ScreenRow[] {
	const args = [giveaway.id];
	const ended = giveaway.status === "ended";
	const change = (action: string, label = "Change"): Pick<ScreenRow, "action"> =>
		ended ? {} : { action: { action, label, args } };

	const words: ScreenRow[] = [
		{ label: "Prize", value: escapeMarkdown(giveaway.prize), ...change("words", "Edit") },
		{ label: "Details", value: giveaway.description === "" ? "None" : truncate(giveaway.description, 700) },
		...(giveaway.gift === null ? [] : [{ label: "Handed over by me", value: giftWords(giveaway.gift) }]),
		{ label: "Winners", value: String(giveaway.winnerCount), ...change("winners") },
		...(giveaway.countsReactions
			? []
			: [{ label: "Who can enter", value: requirementsSummary(giveaway), ...change("needs", "Choose") }]),
	];

	if (ended) {
		return [
			...words,
			{ label: "Entries", value: formatNumber(entries) },
			{ label: "Ended", value: giveaway.endedAt === null ? "Not known" : when(giveaway.endedAt) },
			{
				label: "Won by",
				value: giveaway.winnerIds.length === 0 ? "Nobody" : mentions(giveaway.winnerIds),
			},
			...(giveaway.prizeWaitingIds.length === 0
				? []
				: [{ label: "Still to collect", value: mentions(giveaway.prizeWaitingIds) }]),
		];
	}
	if (giveaway.status === "running" && giveaway.endAt !== null) {
		return [
			...words,
			{ label: "Ends", value: when(giveaway.endAt), ...change("time") },
			{ label: "Entries", value: formatNumber(entries) },
		];
	}
	return [
		...words,
		{
			label: "Starts",
			value: giveaway.status === "draft" ? "When you press Start now" : when(giveaway.startAt),
			...change("time"),
		},
		{ label: "Runs for", value: formatDurationLong(giveaway.durationMs) },
	];
}

function actionsOf({ giveaway, canReroll: rerolls, confirming }: EditorState): ScreenAction[] {
	const args = [giveaway.id];
	if (confirming !== undefined) {
		const { yes, no } = QUESTIONS[confirming];
		return [
			{ action: `${confirming}-yes`, label: yes, style: ButtonStyle.Danger, args },
			{ action: "open", label: no, args },
		];
	}

	const remove: ScreenAction = { action: "delete", label: "Delete", style: ButtonStyle.Danger, icon: "trash", args };
	if (giveaway.status === "running") {
		return [
			{ action: "shift", label: "Add 10 minutes", args: [...args, 10] },
			{ action: "shift", label: "Add 1 hour", args: [...args, HOUR_MS / MINUTE_MS] },
			{ action: "end", label: "End now", style: ButtonStyle.Primary, args },
			remove,
		];
	}
	if (giveaway.status === "ended") {
		return [
			{ action: "reroll", label: "Draw all again", style: ButtonStyle.Primary, disabled: !rerolls, args },
			remove,
		];
	}
	return [{ action: "start", label: "Start now", style: ButtonStyle.Success, args }, remove];
}

export function giveawayEditor(
	state: EditorState,
	ownerId: string,
): ContainerMessage & { allowedMentions: { parse: [] } } {
	const { giveaway, confirming, names } = state;
	const waiting = ["draft", "scheduled", "failed"].includes(giveaway.status);

	return withoutPings(
		settingsScreen({
			id: GIVEAWAY_EDIT_ID,
			ownerId,
			category: "giveaway",
			icon: "gift",
			title: "Edit giveaway",
			status: confirming === undefined ? statusOf(giveaway) : questionOf(giveaway, confirming),
			...(state.note === undefined ? {} : { note: state.note }),
			rows: rowsOf(state),
			pickers: [
				...(waiting
					? [
							{
								label: "Posted in",
								control: row(
									channelSelect({
										id: customId(GIVEAWAY_EDIT_ID, "channel", giveaway.id, ownerId),
										placeholder: "Channel to post in…",
										defaultChannelIds: [giveaway.channelId],
									}),
								),
							},
						]
					: []),
				...(state.canReroll && giveaway.winnerIds.length > 0
					? [
							{
								label: "Replace one winner",
								hint:
									giveaway.gift === null
										? "Draws somebody new in their place. The other winners keep theirs."
										: "Draws somebody new, who gets the prize too. Whoever was given it already keeps it.",
								control: row(
									select({
										id: customId(GIVEAWAY_EDIT_ID, "replace", giveaway.id, ownerId),
										placeholder: "Who to replace…",
										options: giveaway.winnerIds.map((id) => option({ label: names?.get(id) ?? id, value: id })),
									}),
								),
							},
						]
					: []),
			],
			actions: actionsOf(state),
		}),
	);
}

/** The editor for one giveaway, with everything it shows read afresh. */
export async function giveawayPanel(
	client: TestifyClient,
	giveaway: StoredGiveaway,
	ownerId: string,
	state: Pick<EditorState, "note" | "confirming"> = {},
): Promise<ReturnType<typeof giveawayEditor>> {
	const names = new Map(
		giveaway.winnerIds.map((id) => [id, client.users.cache.get(id)?.username ?? `Member ${id}`] as const),
	);
	return giveawayEditor(
		{ giveaway, entries: await entriesOf(giveaway), canReroll: canReroll(giveaway), names, ...state },
		ownerId,
	);
}

export function deletedPanel(prize: string): ReturnType<typeof giveawayEditor> {
	return withoutPings(
		card({
			category: "giveaway",
			icon: "trash",
			title: "Giveaway deleted",
			headline: [`The giveaway for **${escapeMarkdown(prize)}** is gone, and nobody was drawn.`],
		}),
	);
}

export function wordsForm(giveaway: StoredGiveaway, ownerId: string): ModalBuilder {
	return modalForm({
		id: GIVEAWAY_EDIT_ID,
		action: "save-words",
		args: [giveaway.id, ownerId],
		title: "What is being given away",
		fields: [
			{ id: "prize", label: "Prize", maxLength: GIVEAWAY_LIMITS.maxPrize, value: giveaway.prize },
			{
				id: "description",
				label: "Details, if any",
				paragraph: true,
				required: false,
				maxLength: GIVEAWAY_LIMITS.maxDescription,
				value: giveaway.description,
			},
		],
	});
}

export function winnersForm(giveaway: StoredGiveaway, ownerId: string): ModalBuilder {
	return modalForm({
		id: GIVEAWAY_EDIT_ID,
		action: "save-winners",
		args: [giveaway.id, ownerId],
		title: "How many winners",
		fields: [
			{
				id: "winners",
				label: `Winners, up to ${String(GIVEAWAY_LIMITS.maxWinners)}`,
				maxLength: 2,
				value: String(giveaway.winnerCount),
			},
		],
	});
}

export function timeForm(giveaway: StoredGiveaway, ownerId: string): ModalBuilder {
	const running = giveaway.status === "running";
	return modalForm({
		id: GIVEAWAY_EDIT_ID,
		action: running ? "save-end" : "save-start",
		args: [giveaway.id, ownerId],
		title: running ? "When it ends" : "When it starts",
		fields: running
			? [
					{
						id: "end",
						label: "How long from now, or + and - to shift it",
						placeholder: "2h ends in two hours, +1d a day later, -30m sooner",
					},
				]
			: [
					{ id: "start", label: "Starts in", required: false, placeholder: "2h or 3d. Empty leaves it as it is" },
					{ id: "length", label: "Runs for", required: false, placeholder: "1h or 3d. Empty leaves it as it is" },
				],
	});
}
