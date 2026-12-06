import { DEFAULT_ANTI_NUKE } from "@testify/shared";
import { patched, trustedIdFrom } from "@/features/anti-nuke/antiNuke.utils";

describe("the anti-nuke rules", () => {
	it("applies a patch as the server would, keeping what it does not name", () => {
		const current = { ...DEFAULT_ANTI_NUKE, alertChannelId: "200000000000000001", botMissing: [] };
		expect(patched(current, { alertChannelId: null, tier: "strict" })).toEqual({
			...current,
			alertChannelId: null,
			tier: "strict",
		});
		expect(patched(current, { enabled: false }).alertChannelId).toBe("200000000000000001");
	});

	it("reads an id or a mention once, and nothing else", () => {
		expect(trustedIdFrom(" <@100000000000000004> ", [])).toBe("100000000000000004");
		expect(trustedIdFrom("100000000000000004", ["100000000000000004"])).toBeNull();
		expect(trustedIdFrom("rogue", [])).toBeNull();
	});
});
