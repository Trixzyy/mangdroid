import { Collection, PermissionsBitField } from "discord.js";
import { Hono } from "hono";
import { answerLikeTheApp, withSession } from "../helpers/apiHarness";
import { type ApiBindings } from "@api/context";
import { antiNuke } from "@api/routes/antiNuke";
import { type TestifyClient } from "@core/client";
import { findIncident } from "@database/repositories/antiNukeIncidentRepository";
import { getAntiNukeSettings, saveAntiNukeSettings } from "@database/repositories/antiNukeRepository";
import { recordAudit } from "@database/repositories/dashboardAuditRepository";
import { readAntiNukeHealth } from "@lib/antiNuke/health.util";
import { undoIncident } from "@lib/antiNuke/undo.util";
import { watch } from "@lib/antiNuke/watchdog.util";
import { DEFAULT_ANTI_NUKE } from "@testify/shared";

jest.mock("@database/repositories/antiNukeRepository", () => ({
	getAntiNukeSettings: jest.fn(() => Promise.resolve(null)),
	saveAntiNukeSettings: jest.fn(() => Promise.resolve()),
}));
jest.mock("@database/repositories/antiNukeIncidentRepository", () => ({
	listIncidents: jest.fn(() => Promise.resolve([])),
	findIncident: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@lib/antiNuke/undo.util", () => ({
	...jest.requireActual<object>("@lib/antiNuke/undo.util"),
	undoIncident: jest.fn(() => Promise.resolve({ kind: "refused" })),
}));
jest.mock("@lib/antiNuke/health.util", () => ({
	...jest.requireActual<object>("@lib/antiNuke/health.util"),
	readAntiNukeHealth: jest.fn(() => Promise.resolve({ worst: "ok", checks: [] })),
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
		fetchOwner: () => Promise.resolve(null),
	};
	const client = {
		guilds: { cache: new Collection<string, unknown>([[GUILD, guild]]) },
		isOwner: (id: string) => id === OWNER,
		logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn() },
	} as unknown as TestifyClient;

	const instance = new Hono<ApiBindings>();
	withSession(instance, client, { userId: OWNER, username: "someone" });
	instance.route("/guilds/:guildId/anti-nuke", antiNuke);
	answerLikeTheApp(instance);
	return instance;
}

async function send(method: string, body?: unknown, path = ""): Promise<Response> {
	return app().request(`/guilds/${GUILD}/anti-nuke${path}`, {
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
			botMissing: ["KickMembers", "BanMembers", "ManageChannels", "ManageWebhooks", "ModerateMembers"],
			incidents: [],
		});
	});

	/** Reading the health check changes nothing, so anybody who can open the screen may read it. */
	it("reads the health check of the server in the path", async () => {
		const response = await send("GET", undefined, "/health");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ worst: "ok", checks: [] });
		expect(jest.mocked(readAntiNukeHealth).mock.calls[0]?.[1]).toMatchObject({ id: GUILD });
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

	describe("undo", () => {
		const INCIDENT = "e".repeat(24);
		const stored = (status: string) => ({
			id: INCIDENT,
			guildId: GUILD,
			executorName: "rogue",
			status,
			items: [{ type: "ban", targetId: "1", name: "a", data: null, at: new Date(0) }],
		});

		it("previews what would come back without doing it, and refuses an id that is not one", async () => {
			jest.mocked(findIncident).mockResolvedValueOnce(stored("contained") as never);
			const preview = await send("GET", undefined, `/incidents/${INCIDENT}/plan`);
			expect(preview.status).toBe(200);
			expect(await preview.json()).toMatchObject({ plan: { unban: 1 }, undoable: true });
			expect(undoIncident).not.toHaveBeenCalled();

			expect((await send("GET", undefined, "/incidents/nope/plan")).status).toBe(400);
			expect((await send("GET", undefined, `/incidents/${INCIDENT}/plan`)).status).toBe(404);
		});

		/** The answer cannot wait for an undo that may take minutes, so it is accepted and run on. */
		it("accepts an undo, runs it and writes it down, and refuses one already done", async () => {
			jest.mocked(findIncident).mockResolvedValueOnce(stored("contained") as never);
			const accepted = await send("POST", undefined, `/incidents/${INCIDENT}/undo`);
			expect(accepted.status).toBe(202);
			expect(undoIncident).toHaveBeenCalledWith(expect.anything(), expect.anything(), INCIDENT, {
				id: OWNER,
				name: "someone",
			});
			expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "antinuke.undo" }));

			jest.mocked(findIncident).mockResolvedValueOnce(stored("undone") as never);
			expect((await send("POST", undefined, `/incidents/${INCIDENT}/undo`)).status).toBe(409);
			expect(undoIncident).toHaveBeenCalledTimes(1);
		});
	});

	it("stands a raised alarm down, writes it down, and refuses when there is none", async () => {
		expect((await send("POST", undefined, "/alarm/end")).status).toBe(409);

		const strict = { ...DEFAULT_ANTI_NUKE, tier: "strict" as const };
		const deleted = {
			executorId: OWNER,
			kind: "instant" as const,
			detail: "x",
			item: { type: "bot" as const, targetId: null, name: null, data: null },
		};
		watch.judge(GUILD, deleted, strict, Date.now());
		watch.judge(GUILD, { ...deleted, executorId: "100000000000000302" }, strict, Date.now());
		expect((await send("GET")).status).toBe(200);

		const ended = await send("POST", undefined, "/alarm/end");
		expect(ended.status).toBe(200);
		expect(await ended.json()).toMatchObject({ alarmUntil: null });
		expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "antinuke.alarm" }));
	});
});
