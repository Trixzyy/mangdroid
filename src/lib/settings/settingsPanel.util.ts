import { type ActionRowBuilder, ButtonStyle, type MessageActionRowComponentBuilder } from "discord.js";
import { type Category } from "@config/categories";
import type { IconName } from "@config/icons";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { button, disableAll, row } from "@lib/discord/components.util";
import { type RenderedScreen } from "@lib/discord/discord.types";
import { embed } from "@lib/discord/embeds.util";

/** A config screen: current values on the left, one button per editable field. */

interface SettingsField {
	label: string;
	value: string;
	inline?: boolean;
}

interface SettingsAction {
	/** Becomes the action part of the custom ID. */
	action: string;
	label: string;
	style?: ButtonStyle;
	icon?: IconName;
	disabled?: boolean;
}

interface SettingsPanelOptions {
	id: string;
	category: Category;
	icon?: IconName;
	title: string;
	description?: string;
	fields: SettingsField[];
	/** Up to five per row; they are wrapped automatically. */
	actions: SettingsAction[];
	/** Trailing args on every button, so the handler knows what it is editing. */
	args?: (string | number)[];
	footer?: string;
	/** Greys everything out — for a panel that has been superseded. */
	disabled?: boolean;
}

export function settingsPanel(options: SettingsPanelOptions): RenderedScreen {
	const rows: ActionRowBuilder<MessageActionRowComponentBuilder>[] = [];

	for (let index = 0; index < options.actions.length; index += 5) {
		rows.push(
			row(
				...options.actions.slice(index, index + 5).map((action) =>
					button({
						id: customId(options.id, action.action, ...(options.args ?? [])),
						label: action.label,
						style: action.style ?? ButtonStyle.Secondary,
						...(action.icon !== undefined ? { icon: action.icon } : {}),
						...(action.disabled !== undefined ? { disabled: action.disabled } : {}),
					}),
				),
			),
		);
	}

	return {
		embeds: [
			embed({
				category: options.category,
				icon: options.icon,
				title: options.title,
				...(options.description !== undefined ? { description: options.description } : {}),
				fields: options.fields.map((field) => ({
					name: field.label,
					value: field.value,
					inline: field.inline ?? true,
				})),
				...(options.footer !== undefined ? { footer: options.footer } : {}),
			}),
		],
		components: options.disabled === true ? disableAll(rows) : rows,
	};
}

/** The on or off icon beside the word, so status reads at a glance. */
export function statusValue(enabled: boolean): string {
	return enabled ? `${icon("on")} Enabled` : `${icon("off")} Disabled`;
}
