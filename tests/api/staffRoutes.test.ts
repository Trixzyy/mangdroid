import { Collection, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { Hono } from "hono";
import { answerLikeTheApp, withSession } from "../helpers/apiHarness";
import { type ApiBindings } from "@api/context";
import { staff } from "@api/routes/staff";
import { type TestifyClient } from "@core/client";
import { recordAudit } from "@database/repositories/dashboardAuditRepository";
import { getStaffSettings, saveStaffSettings } from "@database/repositories/staffRepository";

jest.mock("@database/repositories/staffRepository", () => ({
	getStaffSettings: jest.fn(() => Promise.resolve(null)),
	saveStaffSettings: jest.fn(() => Promise.resolve({})),
}));
jest.mock("@database/repositories/dashboardAuditRepository", () => ({ recordAudit: jest.fn(() => Promise.resolve()) }));

const GUILD = "900000000000000001";
const OWNER = "100000000000000001";
const MODS = "300000000000000001";
const BOT_ROLE = "300000000000000009";

function app(): Hono<ApiBindings> {
	const roles = new Map<string, unknown>([
		[
			MODS,
			{
				id: MODS,
				name: "Mods",
				position: 2,
				managed: false,
				permissions: new PermissionsBitField([PermissionFlagsBits.BanMembers]),
			},
		],
		[BOT_ROLE, { id: BOT_ROLE, name: "Bot", position: 5, managed: true, permissions: new PermissionsBitField() }],
	]);
	const guild = {
		id: GUILD,
		name: "Test Server",
		roles: { cache: roles },
		members: { me: { roles: { highest: { position: 5 } }, permissions: new PermissionsBitField() } },
	};
	const client = {
		guilds: { cache: new Collection<string, unknown>([[GUILD, guild]]) },
		isOwner: (id: string) => id === OWNER,
		logger: { error: jest.fn() },
	} as unknown as TestifyClient;

	const instance = new Hono<ApiBindings>();
	withSession(instance, client, { userId: OWNER, username: "someone" });
	instance.route("/guilds/:guildId/staff", staff);
	answerLikeTheApp(instance);
	return instance;
}

async function send(method: string, body?: unknown): Promise<Response> {
	return app().request(`/guilds/${GUILD}/staff`, {
		method,
		headers: { "content-type": "application/json" },
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(getStaffSettings).mockResolvedValue(null);
});

describe("the staff level routes", () => {
	it("reads the defaults for a server that set nothing, off", async () => {
		const response = await send("GET");

		expect(response.status).toBe(200);
		expect(await response.json()).toMatchObject({ enabled: false, actions: { ban: "senior", warn: "helper" } });
	});

	it("refuses to turn on with no staff roles, and writes nothing", async () => {
		const response = await send("PATCH", { enabled: true });

		expect(response.status).toBe(400);
		expect(JSON.stringify(await response.json())).toContain("Give at least one level a role");
		expect(saveStaffSettings).not.toHaveBeenCalled();
		expect(recordAudit).not.toHaveBeenCalled();
	});

	/** A bot's own managed role cannot be given to anybody, so it would make nobody staff. */
	it("refuses an integration's role, an unknown level and an action no list offers", async () => {
		expect((await send("PATCH", { levels: { senior: [BOT_ROLE] } })).status).toBe(400);
		expect((await send("PATCH", { levels: { owner: [MODS] } })).status).toBe(400);
		expect((await send("PATCH", { actions: { eval: "admin" } })).status).toBe(400);
		expect((await send("PATCH", { actions: { ban: "owner" } })).status).toBe(400);
		expect(saveStaffSettings).not.toHaveBeenCalled();
	});

	it("saves a level's roles and an action's level, and writes it down", async () => {
		const response = await send("PATCH", { levels: { senior: [MODS] }, actions: { kick: "helper" }, enabled: true });

		expect(response.status).toBe(200);
		expect(saveStaffSettings).toHaveBeenCalledWith(
			GUILD,
			expect.objectContaining({
				enabled: true,
				levels: expect.objectContaining({ senior: [MODS] }) as unknown,
				actions: expect.objectContaining({ kick: "helper", ban: "senior" }) as unknown,
			}),
			OWNER,
		);
		expect(recordAudit).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "staff.update",
				summary: expect.stringContaining("Turned staff levels on") as unknown,
			}),
		);
	});
});
