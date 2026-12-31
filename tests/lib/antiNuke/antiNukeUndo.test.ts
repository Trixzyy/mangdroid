import { PermissionFlagsBits, PermissionsBitField } from "discord.js";
import undoButton from "@buttons/antiNukeUndo";
import { parseCustomId } from "@core/button";
import { UserFacingError } from "@core/errors";
import { findIncident } from "@database";
import { standDown, tell, undoIncident } from "@lib/antiNuke";

jest.mock("@database", () => ({ ...jest.requireActual<object>("@database"), findIncident: jest.fn() }));
jest.mock("@lib/antiNuke", () => ({
	...jest.requireActual<object>("@lib/antiNuke"),
	readAntiNuke: jest.fn(() => Promise.resolve({})),
	tell: jest.fn(() => Promise.resolve()),
	standDown: jest.fn(() => Promise.resolve(true)),
	undoIncident: jest.fn(() => Promise.resolve({ kind: "done", lines: ["Unbanned 2 members."] })),
}));

const GUILD = "900000000000000001";
const OWNER = "100000000000000099";
const ADMIN = "100000000000000002";
const MOD = "100000000000000003";
const INCIDENT = "b".repeat(24);

const incident = (status = "contained") => ({
	id: INCIDENT,
	guildId: GUILD,
	status,
	undoneByName: null,
	items: [
		{ type: "ban", targetId: "1", name: "a", data: null },
		{ type: "ban", targetId: "2", name: "b", data: null },
		{ type: "channel", targetId: "3", name: "general", data: {} },
	],
});

function press(userId: string) {
	const guild = {
		id: GUILD,
		name: "Mango Central",
		ownerId: OWNER,
		members: {
			fetch: jest.fn((id: string) =>
				Promise.resolve({
					permissions: new PermissionsBitField(id === ADMIN ? [PermissionFlagsBits.Administrator] : []),
				}),
			),
		},
	};
	const client = { guilds: { cache: new Map([[GUILD, guild]]) }, logger: { warn: jest.fn() } };
	const interaction = {
		user: { id: userId, username: "kit" },
		isButton: () => true,
		reply: jest.fn((_message: unknown) => Promise.resolve()),
		update: jest.fn((_message: unknown) => Promise.resolve()),
	};
	const run = (action: string, guildId = GUILD) =>
		undoButton.run(interaction as never, { client: client as never, action, args: [guildId, INCIDENT] });
	return { interaction, run, guild };
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(findIncident).mockResolvedValue(incident() as never);
});

describe("the undo button", () => {
	/** The alert also goes to the owner's direct messages, where Discord gives no permissions to read. */
	it("lets only the owner or an administrator of that server in, wherever they press", async () => {
		await expect(press(MOD).run("plan")).rejects.toThrow(UserFacingError);
		await expect(press(OWNER).run("plan", "900000000000000009")).rejects.toThrow(/no longer in that server/);
		expect(findIncident).not.toHaveBeenCalled();

		const admin = press(ADMIN);
		await admin.run("plan");
		expect(admin.interaction.reply).toHaveBeenCalled();
	});

	it("previews privately, naming what cannot come back, before anything is done", async () => {
		const { interaction, run } = press(OWNER);
		await run("plan");
		const sent = JSON.stringify(interaction.reply.mock.calls[0]);
		expect(sent).toContain("In **Mango Central**");
		expect(sent).toContain("Unban 2 members");
		expect(sent).toContain("general");
		expect(sent).toContain("gone for good");
		expect(undoIncident).not.toHaveBeenCalled();

		const [message] = interaction.reply.mock.calls[0] as unknown as [{ components: { toJSON(): unknown }[] }];
		const ids = JSON.stringify(message.components.map((each) => each.toJSON()));
		const runId = /antiundo:run:[^"]+/.exec(ids)?.[0] ?? "";
		expect(parseCustomId(runId).args).toEqual([GUILD, INCIDENT]);
	});

	it("runs after answering the press and posts what it did", async () => {
		const { interaction, run } = press(OWNER);
		await run("run");
		expect(JSON.stringify(interaction.update.mock.calls[0])).toContain("**Mango Central**");
		await new Promise((resolve) => setImmediate(resolve));
		expect(undoIncident).toHaveBeenCalledWith(expect.anything(), expect.anything(), INCIDENT, {
			id: OWNER,
			name: "kit",
		});
		expect(tell).toHaveBeenCalled();
	});

	it("refuses an incident already undone, still running or gone", async () => {
		jest.mocked(findIncident).mockResolvedValueOnce({ ...incident("undone"), undoneByName: "sam" } as never);
		await expect(press(OWNER).run("run")).rejects.toThrow(/already undone by sam/);
		jest.mocked(findIncident).mockResolvedValueOnce(incident("undoing") as never);
		await expect(press(OWNER).run("run")).rejects.toThrow(/still dealing/);
		jest.mocked(findIncident).mockResolvedValueOnce(null);
		await expect(press(OWNER).run("plan")).rejects.toThrow(/expired/);
		expect(undoIncident).not.toHaveBeenCalled();
	});

	it("stands the alarm down for the owner or an administrator only", async () => {
		await expect(press(MOD).run("calm")).rejects.toThrow(UserFacingError);
		expect(standDown).not.toHaveBeenCalled();

		const { interaction, run } = press(ADMIN);
		await run("calm");
		expect(standDown).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: GUILD }), "kit");
		expect(JSON.stringify(interaction.reply.mock.calls[0])).toContain("The alarm in **Mango Central** is stood down");
		expect(findIncident).not.toHaveBeenCalled();
	});
});
