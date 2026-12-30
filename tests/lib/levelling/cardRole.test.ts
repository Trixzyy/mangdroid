import { Collection, type Guild } from "discord.js";
import { getLevelSettings } from "@database/repositories/levelRepository";
import { cardRoleOf, cardRolesIn, memberCardRole, roleColours } from "@lib/levelling/cardRole.util";

jest.mock("@database/repositories/levelRepository", () => ({ getLevelSettings: jest.fn() }));

const role = (id: string, position: number, primary: number, secondary: number | null = null) => ({
	id,
	name: `Role ${id}`,
	position,
	colors: { primaryColor: primary, secondaryColor: secondary, tertiaryColor: null },
});

const SUNSET = role("1", 5, 0xff5fa2, 0xffb347);
const PLAIN = role("2", 3, 0x0000ff);
const COLOURLESS = role("3", 9, 0);

function guildWith(members: Record<string, ReturnType<typeof role>[]>): Guild {
	const guild = { id: "900000000000000001" };
	const cache = new Collection(
		Object.entries(members).map(([id, roles]) => [
			id,
			{ id, guild, roles: { cache: new Collection(roles.map((entry) => [entry.id, entry])) } },
		]),
	);
	return Object.assign(guild, { members: { cache } }) as unknown as Guild;
}

const choose = (cardRoleIds: string[] | undefined) => {
	jest.mocked(getLevelSettings).mockResolvedValue({ cardRoleIds } as never);
};

describe("roleColours", () => {
	it("gives one, two or three colours in order, and none for a role without one", () => {
		expect(roleColours(PLAIN)).toEqual(["#0000ff"]);
		expect(roleColours(SUNSET)).toEqual(["#ff5fa2", "#ffb347"]);
		expect(
			roleColours({ colors: { primaryColor: 11127295, secondaryColor: 16759788, tertiaryColor: 16761760 } }),
		).toEqual(["#a9c9ff", "#ffbbec", "#ffc3a0"]);
		expect(roleColours(COLOURLESS)).toEqual([]);
	});
});

describe("cardRoleOf", () => {
	it("reads only a role staff chose, however high the others are", () => {
		expect(cardRoleOf([SUNSET, PLAIN], [])).toBeNull();
		expect(cardRoleOf([SUNSET, PLAIN], ["2"])).toEqual({ name: "Role 2", colours: ["#0000ff"] });
	});

	it("takes the highest of several, passing over one with no colour", () => {
		expect(cardRoleOf([PLAIN, COLOURLESS, SUNSET], ["1", "2", "3"])?.name).toBe("Role 1");
		expect(cardRoleOf([COLOURLESS], ["3"])).toBeNull();
	});
});

describe("a member's card role", () => {
	const guild = guildWith({ a: [SUNSET], b: [PLAIN] });

	it("is there for its holders alone, on the card and on a board", async () => {
		choose(["1"]);
		const found = await cardRolesIn(guild, ["a", "b", "somebody not here"]);

		expect([...found.keys()]).toEqual(["a"]);
		expect(await memberCardRole(guild.id, guild.members.cache.get("a")!)).toEqual(found.get("a"));
		expect(await memberCardRole(guild.id, guild.members.cache.get("b")!)).toBeNull();
		expect(await memberCardRole(guild.id, null)).toBeNull();
	});

	/** Every server set up before this has no such field. */
	it("is nobody's in a server that never chose a role", async () => {
		choose(undefined);
		expect((await cardRolesIn(guild, ["a", "b"])).size).toBe(0);
	});
});
