import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CATEGORIES } from "@config/categories";
import { ICON_COLOURS, ICON_NAMES, ICONS } from "@config/icons";
import { theme } from "@config/theme";
import {
	animatedIcon,
	emojiName,
	expectedEmojiNames,
	icon,
	iconData,
	loadIcons,
	missingIcons,
	plainIcon,
	rememberIcons,
} from "@core/emoji";
import { formatMesos, mesosText } from "@lib/format/format.util";

const ROOT = join(__dirname, "..", "..", "assets", "emoji");

describe("the icon registry", () => {
	it("draws every icon from one SVG and the palette, and names every colour the palette has", () => {
		const palette = JSON.parse(readFileSync(join(ROOT, "palette.json"), "utf8")) as Record<string, string>;
		expect(Object.keys(palette).sort()).toEqual([...ICON_COLOURS].sort());
		const missing = ICON_NAMES.filter((name) => !existsSync(join(ROOT, "src", `${emojiName(name)}.svg`)));
		expect(missing).toEqual([]);
	});

	it("names every emoji Discord will accept", () => {
		expect(expectedEmojiNames().filter((name) => !/^md_[a-z0-9_]{1,29}$/.test(name))).toEqual([]);
		expect(new Set(expectedEmojiNames()).size).toBe(expectedEmojiNames().length);
	});

	it("gives every category an icon", () => {
		for (const look of Object.values(CATEGORIES)) expect(ICONS[look.icon]).toBeDefined();
	});
});

describe("icon lookups", () => {
	it("stand in with the Unicode emoji until the icons are fetched", () => {
		expect(icon("check")).toBe("✅");
		expect(iconData("check")).toEqual({ name: "✅" });
		expect(animatedIcon("mesos")).toBe("🪙");
		expect(missingIcons()).toContain("md_check");
	});

	/** theme.emoji is read when it is used, so a module loaded before the icons arrive still shows them. */
	it("use the uploaded emoji once known, everywhere, and never one outside md_", async () => {
		const before = theme.emoji.success;
		const emojis = new Map([
			["1", { id: "1", name: "md_check", animated: false }],
			["2", { id: "2", name: "md_mesos_anim", animated: true }],
			["3", { id: "3", name: "party_check", animated: false }],
		]);
		const loaded = await loadIcons({ application: { emojis: { fetch: () => Promise.resolve(emojis) } } });

		expect(loaded.found).toBe(2);
		expect(before).toBe("✅");
		expect(theme.emoji.success).toBe("<:md_check:1>");
		expect(iconData("check")).toEqual({ id: "1", name: "md_check", animated: false });
		expect(animatedIcon("mesos")).toBe("<a:md_mesos_anim:2>");
		expect(animatedIcon("star")).toBe("⭐");
		expect(plainIcon("check")).toBe("✅");
		expect(loaded.missing).not.toContain("md_check");
	});

	it("reports every icon missing when the application is not known yet", async () => {
		rememberIcons([]);
		expect((await loadIcons({ application: null })).missing).toEqual(expectedEmojiNames());
	});
});

describe("mesos", () => {
	it("names one meso and many mesos, with the icon where it can show", () => {
		expect(formatMesos(1)).toBe("🪙 1 meso");
		expect(formatMesos(1_250, { bold: true })).toBe("🪙 **1,250** mesos");
		expect(mesosText(0)).toBe("0 mesos");
	});
});
