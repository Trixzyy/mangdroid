import { ButtonStyle } from "discord.js";
import { KITS } from "@config/constants";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import { type EconomyAccount } from "@database/models/economy.schema";
import { lookAtAccount, repairTool, returnKit, takeKit } from "@database/repositories/economyRepository";
import { button } from "@lib/discord/components.util";
import {
	container,
	containerMessage,
	divider,
	sectionWithButton,
	text,
	withoutPings,
} from "@lib/discord/containers.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { REPAIR_ID } from "@lib/economy/economy.constants";
import { questDay } from "@lib/economy/quests.util";
import { repairOf, type ToolState, toolStates } from "@lib/economy/repairs.util";
import { escapeMarkdown } from "@lib/format/format.util";

/** Using a Mechanic's repair kit on your own tool or a friend's, from `/gather repair` and from a shift. */

const kitsText = (kits: number): string => `**${String(kits)}** of ${String(KITS.held)} repair kits`;

/** Whose tools the panel shows. */
export interface Workbench {
	userId: string;
	/** Their name, when it is not the person holding the kits. */
	name?: string;
	tools: Pick<EconomyAccount, "inventory" | "repairedOn">;
}

export function repairScreen(
	kits: number,
	{ userId, name, tools }: Workbench,
	ownerId: string,
	now: number,
	note?: string,
): ContainerMessage {
	const states = toolStates(tools, questDay(now));
	const whose = name === undefined ? "Your tools" : `${escapeMarkdown(name)}'s tools`;
	const empty =
		name === undefined
			? "You have no rod or rifle to repair. A kit works on a friend's too: `/gather repair` and their name."
			: "They have no rod or rifle to repair.";
	return withoutPings(
		containerMessage(
			container({
				category: "economy",
				parts: [
					...(note === undefined ? [] : [text(`${icon("check")} ${note}`), divider()]),
					text(
						`## ${icon("wrench")} ${whose}\nYou hold ${kitsText(kits)}.\n-# ` +
							(kits === 0
								? "A shift as a Mechanic brings one"
								: "A kit gives a rod 10 casts back, or a rifle 3 hunts. Everybody's tools can be repaired once a day"),
					),
					divider(),
					...(states.length === 0 ? [text(empty)] : []),
					...states.map((state) =>
						sectionWithButton(
							`**${state.emoji} ${state.name}** · ${String(state.left)} of ${String(state.full)} left\n-# ${state.problem ?? `A kit brings it to ${String(state.left + state.gives)}`}`,
							button({
								id: customId(REPAIR_ID, "use", state.itemId, userId, ownerId),
								label: "Repair",
								style: ButtonStyle.Success,
								disabled: kits === 0 || state.problem !== undefined,
							}),
						),
					),
				],
			}),
		),
	);
}

/** The kit goes first, and comes back if the tool could not be repaired after all. */
export async function useKit(
	guildId: string,
	mechanicId: string,
	targetId: string,
	itemId: string,
	now = Date.now(),
): Promise<ToolState> {
	const repair = repairOf(itemId);
	const day = questDay(now);
	const state = toolStates(await lookAtAccount(guildId, targetId), day).find((tool) => tool.itemId === itemId);
	if (repair === undefined || state === undefined) throw new UserFacingError("That tool is not there any more.");
	if (state.problem !== undefined) throw new UserFacingError(`${state.name}: ${state.problem}.`);

	if (!(await takeKit(guildId, mechanicId))) {
		throw new UserFacingError("You have no repair kit. A shift as a Mechanic brings one.");
	}
	let repaired = false;
	try {
		repaired = await repairTool(guildId, targetId, { itemId, ...repair }, day);
	} finally {
		if (!repaired) await returnKit(guildId, mechanicId);
	}
	if (!repaired) throw new UserFacingError("Somebody was there before you, so you kept your kit.");
	return { ...state, left: state.left + repair.gives };
}
