import { ButtonStyle, type ModalBuilder } from "discord.js";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { type StoredGiveaway } from "@database/repositories/giveawayRepository";
import { modalForm, option, roleSelect, row, select } from "@lib/discord/components.util";
import { withoutPings } from "@lib/discord/containers.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { escapeMarkdown, truncate } from "@lib/format/format.util";
import { REQUIREMENT_ICONS, requirementLine } from "@lib/giveaways/giveawayPost.util";
import { GIVEAWAY_EDIT_ID } from "@lib/giveaways/giveaways.constants";
import { type ScreenAction, settingsScreen } from "@lib/settings/settingsScreen.util";
import {
	COUNT_KINDS,
	type CountKind,
	type GiveawayRequirement,
	isCountKind,
	isSwitchKind,
	isWindowKind,
	REQUIREMENT_KINDS,
	REQUIREMENT_LIMITS,
	type RequirementKind,
	type RoleKind,
	splitRequirements,
	WINDOW_KINDS,
	type WindowKind,
} from "@testify/shared";

/** Who can enter a giveaway, set from `/giveaway edit`; every press saves and shows on the post. */

type Panel = ContainerMessage & { allowedMentions: { parse: [] } };

const OFFERED: Record<RequirementKind, { label: string; about: string }> = {
	level: { label: "Level", about: "Has reached a level from chatting here" },
	messages: { label: "Messages", about: "Has sent so many messages here lately" },
	activeDays: { label: "Active days", about: "Has chatted here on several different days" },
	roles: { label: "Role", about: "Has a role, including one from Twitch, YouTube or Ko-fi" },
	notRoles: { label: "Not with a role", about: "Keeps out everybody who has a role" },
	booster: { label: "Server booster", about: "Is boosting this server" },
	serverTag: { label: "Server tag", about: "Wears this server's tag beside their name" },
	memberFor: { label: "Time in this server", about: "Joined at least so many days ago" },
	accountAge: { label: "Account age", about: "Keeps out accounts made for the giveaway" },
	invites: { label: "Invites", about: "Has invited people who stayed" },
	streak: { label: "Daily streak", about: "Has claimed /daily several days in a row" },
	quests: { label: "Quests", about: "Has finished quests in the economy" },
	prestige: { label: "Prestige", about: "Has reached a prestige in the economy" },
	catches: { label: "Collection", about: "Has found different kinds of catch fishing or hunting" },
	noWin: { label: "No recent win", about: "Gives people who have not won lately a turn" },
	cleanRecord: { label: "Clean record", about: "Has no recent warnings, timeouts, kicks or bans" },
	question: { label: "A question", about: "Knows the answer, such as a code word from a stream or a video" },
};

export function requirementsSummary({ requirements, anyRequirement }: StoredGiveaway): string {
	if (requirements.length === 0) return "Anybody can enter";
	const { any } = splitRequirements(requirements, anyRequirement);
	return requirements.length === 1
		? requirementLine(requirements[0]!)
		: `${String(requirements.length)} requirements, ${any ? "any one is enough" : "all needed"}`;
}

/** An answer is shown only here, to the staff who set it. */
function valueOf(entry: GiveawayRequirement): string {
	const line = `${icon(REQUIREMENT_ICONS[entry.kind])} ${requirementLine(entry)}`;
	if (entry.kind !== "question") return line;
	return `${line}\n-# ${escapeMarkdown(truncate(entry.question, 200))} · Answer: ${escapeMarkdown(truncate(entry.answers.join(" or "), 200))}`;
}

function statusOf(giveaway: StoredGiveaway): string {
	const { requirements, anyRequirement, prize } = giveaway;
	const shown = `For **${escapeMarkdown(truncate(prize, 100))}**.`;
	if (requirements.length === 0) return `${shown} Anybody can enter. Add a requirement below to change that.`;
	const { any, always } = splitRequirements(requirements, anyRequirement);
	if (!any) return `${shown} Members need **all** of these to enter.`;
	return `${shown} Members need **any one** of these to enter.${always.length === 0 ? "" : " The ones that keep people out always count."}`;
}

const idOf = (action: string, giveaway: StoredGiveaway, ownerId: string): string =>
	customId(GIVEAWAY_EDIT_ID, action, giveaway.id, ownerId);

export function requirementsScreen(
	giveaway: StoredGiveaway,
	unavailable: readonly RequirementKind[],
	ownerId: string,
	note?: string,
): Panel {
	const { requirements, anyRequirement } = giveaway;
	const args = [giveaway.id];
	const has = (kind: RequirementKind): boolean => requirements.some((entry) => entry.kind === kind);
	const full = requirements.length >= REQUIREMENT_LIMITS.maxPerGiveaway;
	const offered = REQUIREMENT_KINDS.filter(
		// A switch has nothing to change once it is on, and is taken off in the menu below.
		(kind) => (has(kind) && !isSwitchKind(kind)) || (!full && !has(kind) && !unavailable.includes(kind)),
	);
	const choosesAny =
		requirements.filter((entry) => splitRequirements(requirements, true).needed.includes(entry)).length > 1;
	const actions: ScreenAction[] = [
		...(choosesAny
			? [
					{
						action: anyRequirement ? "needs-all" : "needs-any",
						label: anyRequirement ? "Ask for all of them" : "Let any one be enough",
						args,
					},
				]
			: []),
		{ action: "open", label: "Back", icon: "previous", args },
	];

	return withoutPings(
		settingsScreen({
			id: GIVEAWAY_EDIT_ID,
			ownerId,
			category: "giveaway",
			icon: "lock",
			title: "Who can enter",
			status: [statusOf(giveaway), ...requirements.map(valueOf)].join("\n"),
			...(note === undefined ? {} : { note }),
			pickers: [
				...(offered.length === 0
					? []
					: [
							{
								label: full ? "Change a requirement" : "Add or change a requirement",
								...(unavailable.length === 0
									? {}
									: {
											hint: `Not offered while they are off here: ${unavailable.map((kind) => OFFERED[kind].label).join(", ")}.`,
										}),
								control: row(
									select({
										id: idOf("need-pick", giveaway, ownerId),
										placeholder: "Choose what to ask for…",
										options: offered.map((kind) =>
											option({
												label: has(kind) ? `${OFFERED[kind].label} (change)` : OFFERED[kind].label,
												value: kind,
												description: OFFERED[kind].about,
											}),
										),
									}),
								),
							},
						]),
				...(requirements.length === 0
					? []
					: [
							{
								label: "Take one off",
								control: row(
									select({
										id: idOf("need-drop", giveaway, ownerId),
										placeholder: "Stop asking for…",
										options: requirements.map(({ kind }) => option({ label: OFFERED[kind].label, value: kind })),
									}),
								),
							},
						]),
			],
			actions,
			footer:
				giveaway.status === "running"
					? "Changes decide who can enter from now on. Whoever is already in stays in."
					: "A role, a boost or the server tag is checked again when the winners are drawn.",
		}),
	);
}

export function requirementRolesScreen(giveaway: StoredGiveaway, kind: RoleKind, ownerId: string): Panel {
	const now = giveaway.requirements.find((entry) => entry.kind === kind);
	const chosen = now !== undefined && "roleIds" in now ? now.roleIds : [];
	const all = now?.kind === "roles" && now.all;
	const args = [giveaway.id];
	return withoutPings(
		settingsScreen({
			id: GIVEAWAY_EDIT_ID,
			ownerId,
			category: "giveaway",
			icon: "tag",
			title: kind === "roles" ? "Roles that can enter" : "Roles that cannot enter",
			status: now === undefined ? "No role picked yet." : requirementLine(now),
			pickers: [
				{
					label: "Roles",
					hint:
						kind === "roles"
							? "Discord gives Twitch subscribers, YouTube members and Ko-fi supporters a role when those are connected, so picking it asks for that."
							: "Anybody with one of these is turned away, whatever else they have.",
					control: row(
						roleSelect({
							id: customId(GIVEAWAY_EDIT_ID, "need-roles", giveaway.id, kind, ownerId),
							placeholder: "Pick the roles…",
							minValues: 0,
							maxValues: REQUIREMENT_LIMITS.maxRoles,
							defaultRoleIds: chosen,
						}),
					),
				},
			],
			actions: [
				...(kind === "roles" && chosen.length > 1
					? [
							{
								action: all ? "need-one" : "need-every",
								label: all ? "Any one role is enough" : "Ask for every role",
								args,
							},
						]
					: []),
				{ action: "needs", label: "Done", style: ButtonStyle.Success, args },
			],
		}),
	);
}

const COUNT_LABELS: Record<CountKind | WindowKind, string> = {
	level: "Lowest level that can enter",
	messages: "How many messages",
	activeDays: "How many different days",
	memberFor: "Days in this server",
	accountAge: "Days since the account was made",
	invites: "How many people they invited",
	streak: "Days in a row",
	quests: "How many quests",
	prestige: "Lowest prestige that can enter",
	catches: "How many kinds of catch",
	noWin: "Days since they last won here",
	cleanRecord: "Days without a warning or timeout",
};

/** The form for a kind that asks for more than a press, filled in with what is set now. */
export function requirementForm(
	giveaway: StoredGiveaway,
	kind: CountKind | WindowKind | "question",
	ownerId: string,
): ModalBuilder {
	const now = giveaway.requirements.find((entry) => entry.kind === kind);
	const form = {
		id: GIVEAWAY_EDIT_ID,
		action: "need-save",
		args: [giveaway.id, kind, ownerId],
		title: OFFERED[kind].label,
	};
	if (kind === "question") {
		const set = now?.kind === "question" ? now : undefined;
		return modalForm({
			...form,
			fields: [
				{
					id: "question",
					label: "Question",
					maxLength: REQUIREMENT_LIMITS.maxQuestion,
					placeholder: "What was the code word in tonight's stream?",
					...(set === undefined ? {} : { value: set.question }),
				},
				{
					id: "answers",
					label: "Right answers, one on each line",
					paragraph: true,
					placeholder: "Capitals, accents, spaces and punctuation do not matter",
					...(set === undefined ? {} : { value: set.answers.join("\n") }),
				},
			],
		});
	}

	const { max, start } = isWindowKind(kind) ? WINDOW_KINDS[kind] : COUNT_KINDS[kind];
	return modalForm({
		...form,
		fields: [
			{
				id: "count",
				label: COUNT_LABELS[kind],
				placeholder: `From 1 to ${String(max)}`,
				maxLength: String(max).length,
				value: String(now !== undefined && "count" in now ? now.count : start),
			},
			...(isWindowKind(kind)
				? [
						{
							id: "days",
							label: "In the last how many days",
							placeholder: `From 1 to ${String(REQUIREMENT_LIMITS.maxWindowDays)}, counting today`,
							maxLength: 2,
							value: String(now !== undefined && "days" in now ? now.days : WINDOW_KINDS[kind].days),
						},
					]
				: []),
		],
	});
}

/** What was typed in the form; a number that is not one comes out as NaN, which saving it refuses. */
export function requirementFrom(kind: string, typed: (field: string) => string): GiveawayRequirement | null {
	const number = (field: string): number => Number(typed(field) || Number.NaN);
	if (kind === "question") {
		const answers = typed("answers")
			.split("\n")
			.map((answer) => answer.trim());
		return { kind, question: typed("question"), answers: answers.filter((answer) => answer !== "") };
	}
	if (isWindowKind(kind)) return { kind, count: number("count"), days: number("days") };
	if (isCountKind(kind)) return { kind, count: number("count") };
	return null;
}
