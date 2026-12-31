import {
	type ActionRowBuilder,
	type AttachmentBuilder,
	ButtonStyle,
	type Guild,
	type MessageActionRowComponentBuilder,
} from "discord.js";
import { type IconName } from "@config/icons";
import { customId } from "@core/button";
import { renderBoardImage } from "@lib/canvas/boardCard.util";
import { type BoardRow } from "@lib/canvas/canvas.types";
import { button, row } from "@lib/discord/components.util";
import { MAX_ALT_TEXT } from "@lib/discord/containers.util";
import {
	type BoardEntry,
	boardEntries,
	type BoardView,
	decorateRows,
	SERVER_TOTALS,
	standingOnBoard,
} from "@lib/economy/boards.util";
import { LEADERBOARD_ID } from "@lib/economy/economy.constants";
import { type BoardKind } from "@lib/economy/economy.types";
import { drawnLook, looksOf } from "@lib/economy/looks.util";
import { formatNumber, ordinal, truncate } from "@lib/format/format.util";
import { cardRolesIn } from "@lib/levelling/cardRole.util";
import { BOARD_SCOPES, type BoardScope, MONEY_SORT_LABELS, MONEY_SORTS, type MoneySort } from "@testify/shared";

/** The leaderboards as one picture: the top ten, the reader's own place, and buttons to change what is ranked. */

export const BOARD_SIZE = 10;

/** Which board, and for money, ranked by what and over which servers. */
export interface BoardState {
	kind: BoardKind;
	sort: MoneySort;
	scope: BoardScope;
}

function boardTitle(state: BoardState): string {
	if (state.kind === "levels") return "Top levels";
	return state.sort === "total" ? "Richest members" : MONEY_SORT_LABELS[state.sort].heading;
}

export function boardSubtitle(state: BoardState, guildName: string): string {
	if (state.kind === "levels") return `${guildName} · Ranked by level`;

	const where = state.scope === "global" ? "Every server" : guildName;
	return `${where} · Ranked by ${state.sort === "total" ? "wallet and bank together" : state.sort}`;
}

function emptyMessage(kind: BoardKind, scope: BoardScope = "server"): string {
	if (kind === "levels") return "Nobody has earned any XP here yet.";
	return scope === "global" ? "Nobody has an account anywhere yet." : "Nobody has an account here yet.";
}

function unrankedMessage(kind: BoardKind): string {
	return kind === "levels"
		? "You are not on this board yet. Chat here to earn XP."
		: "You are not on this board yet. Claim your /daily to get started.";
}

function footerText(kind: BoardKind, scope: BoardScope, total: number): string {
	if (kind === "levels") return `${formatNumber(total)} ${total === 1 ? "member" : "members"} ranked`;
	if (scope === "global")
		return `${formatNumber(total)} ${total === 1 ? "person" : "people"} ranked across every server`;
	return `${formatNumber(total)} ${total === 1 ? "account" : "accounts"} ranked`;
}

function describe(kind: BoardKind, entry: BoardEntry, sort: MoneySort): Pick<BoardRow, "primary" | "secondary"> {
	if (kind === "levels") {
		return { primary: `Level ${formatNumber(entry.primary)}`, secondary: `${formatNumber(entry.secondary)} XP` };
	}

	return {
		primary: formatNumber(entry.primary),
		secondary: `${formatNumber(entry.secondary)} ${sort === "bank" ? "in wallet" : "banked"}`,
	};
}

const SCOPE_BUTTONS: Record<BoardScope, { label: string; icon: IconName }> = {
	server: { label: "This server", icon: "home" },
	global: { label: "Every server", icon: "globe" },
};

const SORT_BUTTONS: Record<MoneySort, { label: string; icon: IconName }> = {
	total: { label: "Total", icon: "mesos" },
	wallet: { label: "Wallet", icon: "wallet" },
	bank: { label: "Bank", icon: "bank" },
};

/** The money board's switches, each carrying the whole state it leads to; the levels board has none. */
export function boardControls(state: BoardState, userId: string): ActionRowBuilder<MessageActionRowComponentBuilder>[] {
	if (state.kind === "levels") return [];

	// One action per row, since the current scope and sort both lead here and Discord refuses a repeated id.
	const choice = (
		action: "scope" | "sort",
		sort: MoneySort,
		scope: BoardScope,
		current: boolean,
		look: { label: string; icon: IconName },
	) =>
		button({
			id: customId(LEADERBOARD_ID, action, sort, scope, userId),
			label: look.label,
			icon: look.icon,
			// The board already showing is marked by being the one that cannot be pressed.
			style: current ? ButtonStyle.Primary : ButtonStyle.Secondary,
			disabled: current,
		});

	return [
		row(
			...BOARD_SCOPES.map((scope) => choice("scope", state.sort, scope, scope === state.scope, SCOPE_BUTTONS[scope])),
		),
		row(...MONEY_SORTS.map((sort) => choice("sort", sort, state.scope, sort === state.sort, SORT_BUTTONS[sort]))),
	];
}

interface BoardMessage {
	files: AttachmentBuilder[];
	components: ActionRowBuilder<MessageActionRowComponentBuilder>[];
}

/** The picture's alt text, which is also everything a screen reader gets. */
export function boardDescription(
	state: BoardState,
	guildName: string,
	rows: readonly BoardRow[],
	rank: number | null,
	total: number,
): string {
	const where = rank === null ? "You are not on it yet." : `You are ${ordinal(rank)} of ${formatNumber(total)}.`;
	const people = rows.map(
		(row) =>
			`${ordinal(row.rank)}: ${row.displayName}${row.title === undefined ? "" : `, ${row.title}`}, ${row.primary}, ${row.secondary}.`,
	);
	return truncate(
		[`${boardTitle(state)}, ${boardSubtitle(state, guildName)}. ${where}`, ...people].join(" "),
		MAX_ALT_TEXT,
	);
}

/** One board; the bot-wide board adds up the servers in `guildIds`, which come from the client and never a request. */
export async function boardMessage(
	guild: Guild,
	state: BoardState,
	viewerId: string,
	guildIds: readonly string[],
	showLooks = true,
): Promise<BoardMessage> {
	const view: BoardView = state.kind === "economy" ? { sort: state.sort, scope: state.scope, guildIds } : SERVER_TOTALS;
	const scope = view.scope;
	const [{ entries, total }, standing] = await Promise.all([
		boardEntries(guild.id, state.kind, { limit: BOARD_SIZE, skip: 0 }, view),
		standingOnBoard(guild.id, state.kind, viewerId, view),
	]);

	// Looks are this server's own, on the board of every server too: what somebody wears elsewhere stays there.
	const [decorated, looks] = await Promise.all([
		decorateRows(guild, entries, 1, scope),
		looksOf(guild.id, showLooks ? [...entries.map((entry) => entry.userId), viewerId] : []),
	]);
	const roles = await cardRolesIn(guild, [...entries.map((entry) => entry.userId), viewerId]);
	const rows: BoardRow[] = decorated.map((person, index) => ({
		rank: person.rank,
		displayName: person.displayName,
		avatarUrl: person.avatarUrl ?? "",
		...describe(state.kind, entries[index]!, state.sort),
		you: person.userId === viewerId,
		...drawnLook(looks.get(person.userId), roles.get(person.userId)),
	}));

	const onBoard = rows.some((entry) => entry.you === true);
	let viewer: BoardRow | null = null;
	if (standing !== null && !onBoard) {
		const [person] = await decorateRows(guild, [standing.entry], standing.rank, scope);
		if (person !== undefined) {
			viewer = {
				rank: standing.rank,
				displayName: person.displayName,
				avatarUrl: person.avatarUrl ?? "",
				...describe(state.kind, standing.entry, state.sort),
				you: true,
				...drawnLook(looks.get(viewerId), roles.get(viewerId)),
			};
		}
	}

	const image = await renderBoardImage({
		theme: state.kind === "levels" ? "levels" : "money",
		title: boardTitle(state),
		subtitle: boardSubtitle(state, guild.name),
		rows,
		viewer,
		// An empty board already says nobody is on it, so it does not say it twice.
		unranked: standing === null && rows.length > 0 ? unrankedMessage(state.kind) : null,
		empty: emptyMessage(state.kind, scope),
		footer: footerText(state.kind, scope, total),
	});
	image.setDescription(boardDescription(state, guild.name, rows, standing?.rank ?? null, total));

	return { files: [image], components: boardControls(state, viewerId) };
}
