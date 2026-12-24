import { PermissionsBitField } from "discord.js";
import { allowedText, deniedText } from "@lib/info/permissionText.util";

const of = (...flags: ConstructorParameters<typeof PermissionsBitField>[0][]): PermissionsBitField =>
	new PermissionsBitField(flags.flat() as never);

describe("what a member may do", () => {
	it("says an administrator can do everything, in one line and with nothing refused", () => {
		expect(allowedText(of("Administrator"))).toBe("**Administrator**, so everything.");
		expect(deniedText(of("Administrator"))).toBe("");
	});

	it("puts staff powers before everyday ones", () => {
		expect(allowedText(of("SendMessages", "BanMembers"))).toBe("**Staff** ban members\n**Everyday** send messages");
	});

	it("does not spell out every staff power a member never had", () => {
		expect(deniedText(of("SendMessages"))).toContain("**Staff** none of it");
		expect(deniedText(of("BanMembers"))).toMatch(/\*\*Staff\*\* kick members,/);
	});

	it("names a permission once, though discord.js has two names for it", () => {
		const all = deniedText(of());
		expect(all.match(/share their screen/g)).toHaveLength(1);
		expect(allowedText(of("ManageGuildExpressions"))).toBe("**Staff** manage emojis and stickers");
	});
});
