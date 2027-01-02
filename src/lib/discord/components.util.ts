import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelSelectMenuBuilder,
	ChannelType,
	LabelBuilder,
	MentionableSelectMenuBuilder,
	type MessageActionRowComponentBuilder,
	ModalBuilder,
	RoleSelectMenuBuilder,
	StringSelectMenuBuilder,
	StringSelectMenuOptionBuilder,
	TextDisplayBuilder,
	TextInputBuilder,
	TextInputStyle,
} from "discord.js";
import type { IconName } from "@config/icons";
import { customId } from "@core/button";
import { buttonIcon, iconData } from "@core/emoji";
import { truncate } from "@lib/format/format.util";

/** Discord's caps on component text; discord.js throws on anything longer, which fails the whole message. */
const CAPS = { buttonLabel: 80, placeholder: 150, optionText: 100, modalText: 45, inputPlaceholder: 100 } as const;

interface ButtonOptions {
	id: string;
	label?: string;
	style?: ButtonStyle;
	/** One of the bot's icons, drawn in the version that suits the button's colour. */
	icon?: IconName;
	/** A thing's own Unicode emoji, such as a pet's; an interface symbol is an `icon`. */
	emoji?: string;
	disabled?: boolean;
}

export function button(options: ButtonOptions): ButtonBuilder {
	const style = options.style ?? ButtonStyle.Secondary;
	const builder = new ButtonBuilder()
		.setCustomId(options.id)
		.setStyle(style)
		.setDisabled(options.disabled ?? false);

	if (options.label !== undefined) builder.setLabel(truncate(options.label, CAPS.buttonLabel));
	if (options.icon !== undefined) builder.setEmoji(buttonIcon(options.icon, style));
	else if (options.emoji !== undefined) builder.setEmoji(options.emoji);
	return builder;
}

export function linkButton(label: string, url: string, icon?: IconName): ButtonBuilder {
	const builder = new ButtonBuilder()
		.setStyle(ButtonStyle.Link)
		.setLabel(truncate(label, CAPS.buttonLabel))
		.setURL(url);
	if (icon !== undefined) builder.setEmoji(buttonIcon(icon, ButtonStyle.Link));
	return builder;
}

const ROW_BUTTONS = 5;

/** Discord refuses the whole message for a row it cannot hold, so it is refused here, where any test that draws it fails. */
export function row(
	...components: MessageActionRowComponentBuilder[]
): ActionRowBuilder<MessageActionRowComponentBuilder> {
	const most = components.every((component) => component instanceof ButtonBuilder) ? ROW_BUTTONS : 1;
	if (components.length === 0 || components.length > most) {
		throw new Error(`An action row holds 1 to 5 buttons or one menu, not ${String(components.length)} controls.`);
	}
	return new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(...components);
}

export function selectRow(menu: StringSelectMenuBuilder): ActionRowBuilder<MessageActionRowComponentBuilder> {
	return new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(menu);
}

export function select(options: {
	id: string;
	placeholder?: string;
	options: StringSelectMenuOptionBuilder[];
	minValues?: number;
	maxValues?: number;
	disabled?: boolean;
}): StringSelectMenuBuilder {
	if (options.options.length === 0) throw new Error(`The menu ${options.id} has nothing to choose from.`);

	const builder = new StringSelectMenuBuilder()
		.setCustomId(options.id)
		.addOptions(...options.options)
		.setMinValues(options.minValues ?? 1)
		// Discord refuses a menu that lets somebody pick more than it lists.
		.setMaxValues(Math.min(options.maxValues ?? 1, options.options.length))
		.setDisabled(options.disabled ?? false);

	if (options.placeholder !== undefined) builder.setPlaceholder(truncate(options.placeholder, CAPS.placeholder));
	return builder;
}

export function channelSelect(options: {
	id: string;
	placeholder?: string;
	channelTypes?: ChannelType[];
	disabled?: boolean;
	minValues?: number;
	maxValues?: number;
	/** Pre-ticks these, which is what turns the menu into an editable list. */
	defaultChannelIds?: string[];
}): ChannelSelectMenuBuilder {
	const builder = new ChannelSelectMenuBuilder()
		.setCustomId(options.id)
		.setChannelTypes(options.channelTypes ?? [ChannelType.GuildText, ChannelType.GuildAnnouncement])
		.setDisabled(options.disabled ?? false)
		.setMinValues(options.minValues ?? 1)
		.setMaxValues(options.maxValues ?? 1);

	if (options.placeholder !== undefined) builder.setPlaceholder(truncate(options.placeholder, CAPS.placeholder));
	if (options.defaultChannelIds !== undefined) builder.setDefaultChannels(options.defaultChannelIds);
	return builder;
}

export function roleSelect(options: {
	id: string;
	placeholder?: string;
	disabled?: boolean;
	minValues?: number;
	maxValues?: number;
	defaultRoleIds?: string[];
}): RoleSelectMenuBuilder {
	const builder = new RoleSelectMenuBuilder()
		.setCustomId(options.id)
		.setDisabled(options.disabled ?? false)
		.setMinValues(options.minValues ?? 1)
		.setMaxValues(options.maxValues ?? 1);

	if (options.placeholder !== undefined) builder.setPlaceholder(truncate(options.placeholder, CAPS.placeholder));
	if (options.defaultRoleIds !== undefined) builder.setDefaultRoles(options.defaultRoleIds);
	return builder;
}

/** Searches the whole server for people and roles; pre-ticked, it is the list itself. */
export function mentionableSelect(options: {
	id: string;
	placeholder?: string;
	minValues?: number;
	maxValues?: number;
	defaultUserIds?: string[];
	defaultRoleIds?: string[];
}): MentionableSelectMenuBuilder {
	const builder = new MentionableSelectMenuBuilder()
		.setCustomId(options.id)
		.setMinValues(options.minValues ?? 1)
		.setMaxValues(options.maxValues ?? 1);

	if (options.placeholder !== undefined) builder.setPlaceholder(truncate(options.placeholder, CAPS.placeholder));
	if (options.defaultUserIds !== undefined && options.defaultUserIds.length > 0) {
		builder.addDefaultUsers(options.defaultUserIds);
	}
	if (options.defaultRoleIds !== undefined && options.defaultRoleIds.length > 0) {
		builder.addDefaultRoles(options.defaultRoleIds);
	}
	return builder;
}

/** An option for `select()`; `selected` shows it as already chosen. */
export function option(config: {
	label: string;
	value: string;
	description?: string;
	/** One of the bot's icons, drawn as its coloured glyph. */
	icon?: IconName;
	/** A thing's own Unicode emoji, such as a pet's. */
	emoji?: string;
	selected?: boolean;
}): StringSelectMenuOptionBuilder {
	const builder = new StringSelectMenuOptionBuilder()
		.setLabel(truncate(config.label, CAPS.optionText))
		.setValue(config.value)
		.setDefault(config.selected ?? false);

	if (config.description !== undefined && config.description.trim() !== "") {
		builder.setDescription(truncate(config.description, CAPS.optionText));
	}
	if (config.icon !== undefined) builder.setEmoji(iconData(config.icon));
	else if (config.emoji !== undefined) builder.setEmoji(config.emoji);
	return builder;
}

export function confirmRow(
	id: string,
	action: string,
	ownerId: string,
	...args: string[]
): ActionRowBuilder<MessageActionRowComponentBuilder> {
	return row(
		button({ id: customId(id, `${action}-yes`, ...args, ownerId), label: "Confirm", style: ButtonStyle.Success }),
		button({ id: customId(id, `${action}-no`, ...args, ownerId), label: "Cancel", style: ButtonStyle.Secondary }),
	);
}

export function navRow(
	id: string,
	page: number,
	total: number,
	ownerId: string,
	key = "-",
): ActionRowBuilder<MessageActionRowComponentBuilder> {
	const atStart = page <= 0;
	const atEnd = page >= total - 1;
	const goto = (slot: string, target: number): string => customId(id, "goto", key, target, slot, ownerId);

	return row(
		button({ id: goto("first", 0), icon: "first", disabled: atStart }),
		button({ id: goto("prev", Math.max(0, page - 1)), icon: "previous", disabled: atStart }),
		button({
			id: customId(id, "noop", key, page, "at", ownerId),
			label: `${page + 1} / ${Math.max(1, total)}`,
			disabled: true,
		}),
		button({ id: goto("next", Math.min(total - 1, page + 1)), icon: "next", disabled: atEnd }),
		button({ id: goto("last", Math.max(0, total - 1)), icon: "last", disabled: atEnd }),
	);
}

export function disableAll(
	rows: ActionRowBuilder<MessageActionRowComponentBuilder>[],
): ActionRowBuilder<MessageActionRowComponentBuilder>[] {
	for (const actionRow of rows) {
		for (const component of actionRow.components) {
			if (component instanceof ButtonBuilder && component.data.style !== ButtonStyle.Link) component.setDisabled(true);
			else if (component instanceof StringSelectMenuBuilder) component.setDisabled(true);
		}
	}
	return rows;
}

/** `[25%] [50%] [All] [Custom…]` for an amount the user would otherwise type. */
export function quickAmountRow(
	id: string,
	action: string,
	max: number,
	ownerId: string,
	format: (amount: number) => string = String,
): ActionRowBuilder<MessageActionRowComponentBuilder> {
	const quarter = Math.floor(max * 0.25);
	const half = Math.floor(max * 0.5);

	// The slot goes after the amount because equal amounts on a small balance would give duplicate custom IDs.
	const amount = (slot: string, value: number): string => customId(id, action, value, slot, ownerId);

	return row(
		button({ id: amount("quarter", quarter), label: `25% — ${format(quarter)}`, disabled: quarter <= 0 }),
		button({ id: amount("half", half), label: `50% — ${format(half)}`, disabled: half <= 0 }),
		button({
			id: amount("all", max),
			label: `All — ${format(max)}`,
			style: ButtonStyle.Success,
			disabled: max <= 0,
		}),
		button({ id: customId(id, `${action}-custom`, ownerId), label: "Custom…", style: ButtonStyle.Secondary }),
	);
}

interface ModalField {
	id: string;
	label: string;
	paragraph?: boolean;
	required?: boolean;
	placeholder?: string;
	maxLength?: number;
	value?: string;
}

/** A modal whose custom ID carries its own state, so the submit handler knows what it is editing. */
export function modalForm(options: {
	id: string;
	action: string;
	args?: (string | number)[];
	title: string;
	/** Said above the fields, for anything too long for a label. */
	intro?: string;
	fields: ModalField[];
}): ModalBuilder {
	const modal = new ModalBuilder()
		.setCustomId(customId(options.id, options.action, ...(options.args ?? [])))
		.setTitle(truncate(options.title, CAPS.modalText));

	if (options.intro !== undefined) {
		modal.addTextDisplayComponents(new TextDisplayBuilder().setContent(options.intro));
	}
	modal.addLabelComponents(
		options.fields.map((field) => {
			const input = new TextInputBuilder()
				.setCustomId(field.id)
				.setStyle(field.paragraph === true ? TextInputStyle.Paragraph : TextInputStyle.Short)
				.setRequired(field.required ?? true);

			if (field.placeholder !== undefined) input.setPlaceholder(truncate(field.placeholder, CAPS.inputPlaceholder));
			if (field.maxLength !== undefined) input.setMaxLength(field.maxLength);
			// Words saved under a longer limit would have Discord refuse the form, and so never be edited again.
			if (field.value !== undefined && field.value !== "") input.setValue(field.value.slice(0, field.maxLength));

			return new LabelBuilder().setLabel(truncate(field.label, CAPS.modalText)).setTextInputComponent(input);
		}),
	);

	return modal;
}
