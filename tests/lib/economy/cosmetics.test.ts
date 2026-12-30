import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CATCH_SETS } from "@lib/economy/collection.util";
import {
	COSMETICS,
	findCosmetic,
	ownsCosmetic,
	PRESTIGE_TITLES,
	SET_TITLES,
	wornLook,
} from "@lib/economy/cosmetics.util";

const NOBODY = { cosmetics: [], prestige: 0 };
const logOf = (setId: string) =>
	Object.fromEntries(CATCH_SETS.find((set) => set.id === setId)!.ids.map((id) => [id, { count: 1, best: 1 }]));

describe("titles and styles", () => {
	it("each have their own id, and are either for sale or earned", () => {
		expect(new Set(COSMETICS.map((entry) => entry.id)).size).toBe(COSMETICS.length);
		expect(COSMETICS.filter((entry) => (entry.price === undefined) === (entry.how === undefined))).toEqual([]);
	});

	it("are nobody's until bought or earned", () => {
		expect(COSMETICS.filter((entry) => ownsCosmetic(NOBODY, entry))).toEqual([]);
		expect(ownsCosmetic({ ...NOBODY, prestige: 1 }, findCosmetic("started_over")!)).toBe(true);
		expect(ownsCosmetic({ ...NOBODY, catchLog: logOf("fish") }, findCosmetic("fish_whisperer")!)).toBe(true);
		expect(ownsCosmetic({ ...NOBODY, catchLog: logOf("fish") }, findCosmetic("trail_legend")!)).toBe(false);
	});

	/** The ids are in members' records, so a new name must not come with a new id. */
	it("name each collection for what it is, under the id it has always had", () => {
		expect(CATCH_SETS.map(({ id, name }) => [id, name])).toEqual([
			["fish", "Fishing collection"],
			["game", "Hunting collection"],
			["junk", "Junk collection"],
			["spots", "Angler's collection"],
		]);
	});

	it("say how each set's and each prestige's own title is earned", () => {
		for (const set of CATCH_SETS) {
			const title = findCosmetic(SET_TITLES[set.id], "title")!;
			expect(title.how).toBe(`finish the ${set.name}`);
			expect(ownsCosmetic({ ...NOBODY, catchLog: logOf(set.id) }, title)).toBe(true);
		}
		for (const [level, id] of Object.entries(PRESTIGE_TITLES)) {
			const title = findCosmetic(id, "title")!;
			expect(title.how).toBe(`reach prestige ${level}`);
			expect(ownsCosmetic({ ...NOBODY, prestige: Number(level) }, title)).toBe(true);
			expect(ownsCosmetic({ ...NOBODY, prestige: Number(level) - 1 }, title)).toBe(false);
		}
	});

	it("show only what is worn and still theirs", () => {
		const owner = { cosmetics: ["leaf", "fruit_picker"], title: "fruit_picker", style: "leaf" };
		expect(wornLook(owner)).toEqual({ title: "Fruit Picker", icon: "mango", colour: "#4caf50" });
		expect(wornLook({ ...owner, cosmetics: [] })).toEqual({});
		expect(wornLook({ cosmetics: ["leaf"], title: "leaf", style: "gone" })).toEqual({});
	});

	/** The shop shows a colour by its icon, so a colour changed in one place only would sell the wrong one. */
	it("have a swatch of exactly the colour each style is", () => {
		const palette = JSON.parse(readFileSync(join(__dirname, "../../../assets/emoji/palette.json"), "utf8")) as {
			tile: Record<string, string>;
		};
		const styles = COSMETICS.flatMap((entry) => (entry.slot === "style" ? [entry] : []));
		expect(styles.map((entry) => entry.icon)).toEqual(styles.map((entry) => `swatch_${entry.id}`));
		expect(styles.map((entry) => palette.tile[entry.id]?.toLowerCase())).toEqual(styles.map((entry) => entry.colour));
	});
});
