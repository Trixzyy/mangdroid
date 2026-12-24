import { earningPage } from "./earning";
import { gatheringPage } from "./gathering";
import { guidePage } from "./guide";
import { type EconomyPage } from "./text";
import { togetherPage } from "./together";

/** The economy guide, a small wiki of four pages with every number read from the code. */
export function economyPages(): EconomyPage[] {
	return [guidePage(), earningPage(), gatheringPage(), togetherPage()];
}
