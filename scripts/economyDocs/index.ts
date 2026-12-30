import { earningPage } from "./earning";
import { gatheringPage } from "./gathering";
import { goalsPage } from "./goals";
import { guidePage } from "./guide";
import { ownersPage } from "./owners";
import { petsPage } from "./pets";
import { spendingPage } from "./spending";
import { type EconomyPage } from "./text";
import { togetherPage } from "./together";

/** The economy guide, a small wiki with every number read from the code. */
export function economyPages(): EconomyPage[] {
	return [
		guidePage(),
		earningPage(),
		spendingPage(),
		gatheringPage(),
		petsPage(),
		togetherPage(),
		goalsPage(),
		ownersPage(),
	];
}
