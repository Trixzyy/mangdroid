import { type ActionRowBuilder, type ColorResolvable, type MessageActionRowComponentBuilder } from "discord.js";
import { type Category, categoryIcon } from "@config/categories";
import { type IconName } from "@config/icons";
import { icon as tileOf, inlineIcon } from "@core/emoji";
import {
	container,
	containerMessage,
	divider,
	gallery,
	sectionWithThumbnail,
	text,
} from "@lib/discord/containers.util";
import { type ContainerMessage, type ContainerPart } from "@lib/discord/discord.types";

/** The bot's one shape for a reply: a headline fact, then grouped detail, then the next step. See docs/conventions/replies.md. */

/** A line that is left out when there is nothing to say on it. */
type Line = string | null | undefined | false;

interface CardSection {
	icon?: IconName;
	title?: string;
	lines: readonly Line[];
}

interface CardPicture {
	url: string;
	description: string;
}

interface CardOptions {
	category?: Category;
	accent?: ColorResolvable;
	/** The category's own icon when left out. */
	icon?: IconName;
	/** A thing's own emoji, such as a pet's, in place of an icon. */
	emoji?: string;
	title: string;
	/** What just happened, above everything else, on a card redrawn by a button. */
	note?: string | undefined;
	/** The one fact the card is for, then a gap, then what belongs right beside it. */
	headline: readonly Line[];
	thumbnail?: CardPicture | undefined;
	image?: CardPicture | undefined;
	/** A section with nothing left to say is dropped with its title. */
	sections?: readonly CardSection[];
	/** One small line at the end. */
	hint?: Line;
	controls?: readonly ActionRowBuilder<MessageActionRowComponentBuilder>[];
}

/** Joins the lines that say something. */
export function linesOf(...lines: Line[]): string {
	return lines.filter(says).join("\n");
}

/** Groups of lines with a gap between them, for an embed; an empty group leaves no gap. */
export function groupsOf(...groups: Line[]): string {
	return groups.filter(says).join("\n\n");
}

/** `**Label** value`, or nothing at all when there is no value, so a card never has a row reading "None". */
export function fact(label: string, value: Line | number): string | undefined {
	const shown = typeof value === "number" ? String(value) : value;
	return says(shown) ? `**${label}** ${shown}` : undefined;
}

/** A fact led by its icon's glyph: the row `/balance` is made of, one to a line. */
export function iconFact(icon: IconName, label: string, value: Line | number): string | undefined {
	const row = fact(label, value);
	return row === undefined ? undefined : `${inlineIcon(icon)} ${row}`;
}

/** Short facts that read as one line, for detail that does not each deserve its own. */
export function factsInline(...facts: Line[]): string | undefined {
	const shown = facts.filter(says);
	return shown.length === 0 ? undefined : shown.join(" · ");
}

/** One fact with a heading of its own, for a screen where each deserves space. */
export interface FactBlock {
	icon: IconName;
	title: string;
	lines: readonly string[];
	small?: string;
}

/** Each block is a text part of its own, because Discord leaves a gap between parts and none between lines. */
export function factPart({ icon, title, lines, small }: FactBlock): ContainerPart {
	return text(linesOf(`${tileOf(icon)} **${title}**`, ...lines, small !== undefined && `-# ${small}`));
}

export function card(options: CardOptions): ContainerMessage {
	const [lead, ...beside] = options.headline.filter(says);
	const head = linesOf(`## ${markOf(options)}${options.title}`, groupsOf(lead, linesOf(...beside)));

	const parts: ContainerPart[] = [];
	if (options.note !== undefined) parts.push(text(options.note), divider());
	parts.push(
		options.thumbnail === undefined
			? text(head)
			: sectionWithThumbnail(head, options.thumbnail.url, options.thumbnail.description),
	);

	for (const section of options.sections ?? []) {
		const body = linesOf(...section.lines);
		if (body !== "") parts.push(divider(), text(linesOf(titleOf(section), body)));
	}

	if (options.image !== undefined) parts.push(gallery(options.image.url, options.image.description));
	if (says(options.hint)) parts.push(text(`-# ${options.hint}`));
	if (options.controls !== undefined && options.controls.length > 0) parts.push(divider(), ...options.controls);

	return containerMessage(
		container({
			...(options.category === undefined ? {} : { category: options.category }),
			...(options.accent === undefined ? {} : { accent: options.accent }),
			parts,
		}),
	);
}

function markOf({ icon, emoji, category }: CardOptions): string {
	if (icon !== undefined) return `${tileOf(icon)} `;
	if (emoji !== undefined) return `${emoji} `;
	return category === undefined ? "" : `${tileOf(categoryIcon(category))} `;
}

function titleOf(section: CardSection): string | undefined {
	if (section.title === undefined) return undefined;
	return `### ${section.icon === undefined ? "" : `${tileOf(section.icon)} `}${section.title}`;
}

function says(line: Line): line is string {
	return typeof line === "string" && line.trim() !== "";
}
