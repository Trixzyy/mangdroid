import { CATCH_SETS } from "@lib/economy/collection.util";
import { COSMETICS, findCosmetic, ownsCosmetic, wornLook } from "@lib/economy/cosmetics.util";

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

	it("show only what is worn and still theirs", () => {
		const owner = { cosmetics: ["leaf", "fruit_picker"], title: "fruit_picker", style: "leaf" };
		expect(wornLook(owner)).toEqual({ title: "Fruit Picker", icon: "mango", colour: "#4caf50" });
		expect(wornLook({ ...owner, cosmetics: [] })).toEqual({});
		expect(wornLook({ cosmetics: ["leaf"], title: "leaf", style: "gone" })).toEqual({});
	});
});
