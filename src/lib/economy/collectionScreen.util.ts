import { LUCK } from "@config/constants";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { type EconomyAccount } from "@database/models/economy.schema";
import { card, factsInline, iconFact } from "@lib/discord/card.util";
import { button, row } from "@lib/discord/components.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { CATCH_SETS, collectionLuck, foundIn, setDone, sizeText } from "@lib/economy/collection.util";
import { GATHER_PANEL_ID } from "@lib/economy/economy.constants";
import { CATCHES, findCatch } from "@lib/economy/gathering.util";
import { guideLink } from "@lib/economy/guide.util";
import { luckOf } from "@lib/economy/luck.util";
import { findItem } from "@lib/economy/shop.util";
import { formatNumber } from "@lib/format/format.util";

/** A longer set than this only counts what is missing, which keeps the card inside what one message can hold. */
const LISTED = 10;

function stillToFind(ids: readonly string[], log: Collector["catchLog"]): string | undefined {
	const left = ids.filter((id) => foundIn(log, id) === undefined).length;
	return left === 0
		? undefined
		: `${icon("todo")} **${String(left)} still to find** at the other spots: \`/gather spots\``;
}

type Collector = Pick<EconomyAccount, "catchLog" | "luckBoost">;

function drinkOf({ luckBoost }: Collector): string | undefined {
	if (luckBoost === null || luckBoost === undefined || luckBoost.left <= 0) return undefined;
	const item = findItem(luckBoost.itemId);
	return `+${String(luckBoost.luck)} for ${formatNumber(luckBoost.left)} more ${luckBoost.left === 1 ? "cast or hunt" : "casts or hunts"}, from your ${item?.name ?? "drink"}`;
}

/** `/gather collection`: every catch found, the biggest of each, the gaps left to fill, and the luck it adds up to. */
export function collectionScreen(account: Collector, ownerId: string): ContainerMessage {
	const log = account.catchLog;
	const found = CATCHES.filter((entry) => foundIn(log, entry.id) !== undefined).length;
	const lasting = collectionLuck(log);
	const boost = account.luckBoost?.left ? account.luckBoost.luck : 0;

	return card({
		category: "economy",
		icon: "trophy",
		title: "Your collection",
		headline: [
			`**${String(found)} of ${String(CATCHES.length)}** catches found`,
			iconFact("star", "Luck", `${String(luckOf(lasting, boost))} of ${String(LUCK.cap)}`),
			iconFact("trophy", "From finished sets", `+${String(lasting)}, for good`),
			iconFact("clock", "From a drink", drinkOf(account)),
		],
		sections: CATCH_SETS.map((set) => ({
			icon: setDone(set, log) ? ("check" as const) : ("todo" as const),
			title: `${set.name} · ${setDone(set, log) ? "finished" : set.luck > 0 ? `finish it for +${String(set.luck)} luck` : "finish it for a title"}`,
			lines: [
				...(set.ids.length > LISTED ? [stillToFind(set.ids, log)] : []),
				...set.ids.map((id) => {
					const entry = findCatch(id);
					const mine = foundIn(log, id);
					if (entry === undefined || (mine === undefined && set.ids.length > LISTED)) return undefined;
					return mine === undefined
						? `${icon("todo")} **???** · ${entry.rarity}`
						: `${entry.emoji} **${entry.name}** ×${formatNumber(mine.count)} · biggest ${sizeText(id, mine.best)}`;
				}),
			],
		})),
		hint: factsInline("Luck makes better catches likelier when you fish or hunt, and nothing else.", guideLink("luck")),
		controls: [row(button({ id: customId(GATHER_PANEL_ID, "bag", ownerId), label: "Back to bag", icon: "previous" }))],
	});
}
