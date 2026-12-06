import { Collection, PermissionsBitField } from "discord.js";
import { Hono } from "hono";
import { answerLikeTheApp, withSession } from "../helpers/apiHarness";
import { type ApiBindings } from "@api/context";
import { antiNuke } from "@api/routes/antiNuke";
import { type TestifyClient } from "@core/client";
import { getAntiNukeSettings, saveAntiNukeSettings } from "@database/repositories/antiNukeRepository";
import { recordAudit } from "@database/repositories/dashboardAuditRepository";

jest.mock("@database/repositories/antiNukeRepository", () => ({
	getAntiNukeSettings: jest.fn(() => Promise.resolve(null)),
	saveAntiNukeSettings: jest.fn(() => Promise.resolve()),
}));
jest.mock("@database/repositories/dashboardAuditRepository", () => ({ recordAudit: jest.fn(() => Promise.resolve()) }));

const GUILD = "900000000000000001";
const OWNER = "100000000000000001";
const MODS = "300000000000000001";

function app(): Hono<ApiBindings> {
	const guild = {
		id: GUILD,
		name: "Test Server",
		roles: {
			cache: new Map([
				[MODS, { id: MODS }],
				[GUILD, { id: GUILD }],
			]),
		},
		channels: { cache: new Map() },
		members: { me: { permissions: new PermissionsBitField(["ViewAuditLog", "ManageRoles"]) } },
	};
	const client = {
		guilds: { cache: new Collection<string, unknown>([[GUILD, guild]]) },
		isOwner: (id: string) => id === OWNER,
		logger: { error: jest.fn() },
	} as unknown as TestifyClient;

	const instance = new Hono<ApiBindings>();
	withSession(instance, client, { userId: OWNER, username: "someone" });
	instance.route("/guilds/:guildId/anti-nuke", antiNuke);
	answerLikeTheApp(instance);
	return instance;
}

async function send(method: string, body?: unknown): Promise<Response> {
	return app().request(`/guilds/${GUILD}/anti-nuke`, {
		method,
		headers: { "content-type": "application/json" },
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});
}

beforeEach(() => {
	jest.clearAllMocks();
});

describe("the anti-nuke routes", () => {
	/** Every server, existing ones included, is watched at Balanced without anybody setting it up. */
	it("reads a server that set nothing as on at Balanced, and names what the bot is missing", async () => {
		const response = await send("GET");

		expect(response.status).toBe(200);
		expect(await response.json()).toMatchObject({
			enabled: true,
			tier: "balanced",
			botMissing: ["KickMembers", "ManageWebhooks", "ModerateMembers"],
		});
	});

	it("refuses an unknown tier, a channel from elsewhere and trusting @everyone, and writes nothing", async () => {
		expect((await send("PATCH", { tier: "nuclear" })).status).toBe(400);
		expect((await send("PATCH", { alertChannelId: "200000000000000009" })).status).toBe(400);
		expect((await send("PATCH", { trustedRoleIds: [GUILD] })).status).toBe(400);
		expect((await send("PATCH", {})).status).toBe(400);
		expect(saveAntiNukeSettings).not.toHaveBeenCalled();
	});

	it("saves the tier and the trusted list, and writes it down", async () => {
		jest.mocked(getAntiNukeSettings).mockResolvedValueOnce(null);
		const response = await send("PATCH", { tier: "strict", trustedRoleIds: [MODS], trustedUserIds: [OWNER, OWNER] });

		expect(response.status).toBe(200);
		expect(saveAntiNukeSettings).toHaveBeenCalledWith(
			GUILD,
			expect.objectContaining({ tier: "strict", trustedRoleIds: [MODS], trustedUserIds: [OWNER], enabled: true }),
			OWNER,
		);
		expect(recordAudit).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "antinuke.update",
				summary: expect.stringContaining("Set anti-nuke to strict") as unknown,
			}),
		);
	});
});
