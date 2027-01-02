import { PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { Hono } from "hono";
import { answerLikeTheApp, withSession } from "../helpers/apiHarness";
import { type ApiBindings } from "@api/context";
import { guildAppeals } from "@api/routes/guildAppeals";
import { type TestifyClient } from "@core/client";
import { listAppeals } from "@database/repositories/appealRepository";
import { findAccess } from "@database/repositories/dashboardAccessRepository";
import { getStaffSettings } from "@database/repositories/staffRepository";
import { findSuspension } from "@database/repositories/staffRequestRepository";
import { decideOnAppeal } from "@lib/appeals";
import { DEFAULT_STAFF } from "@testify/shared";
import { mockCollection } from "@tests/helpers/mocks";

jest.mock("@database/repositories/dashboardAccessRepository", () => ({ findAccess: jest.fn() }));
jest.mock("@database/repositories/dashboardAuditRepository", () => ({ recordAudit: jest.fn(() => Promise.resolve()) }));
jest.mock("@database/repositories/staffRepository", () => ({ getStaffSettings: jest.fn() }));
jest.mock("@database/repositories/staffRequestRepository", () => ({ findSuspension: jest.fn() }));
jest.mock("@database/repositories/appealRepository", () => ({
	...jest.requireActual<object>("@database/repositories/appealRepository"),
	listAppeals: jest.fn(() => Promise.resolve({ items: [], total: 0 })),
}));
jest.mock("@lib/appeals", () => ({
	...jest.requireActual<object>("@lib/appeals"),
	decideOnAppeal: jest.fn(),
	toAppealRow: jest.fn(() => ({})),
}));

const GUILD = "900000000000000001";
const STAFF = "100000000000000010";
const SENIORS = "300000000000000003";
const ID = "64b000000000000000000001";

function app(roleIds: string[], permissions: bigint[] = []): Hono<ApiBindings> {
	const guild = { id: GUILD, ownerId: "100000000000000020", members: { fetch: jest.fn() } };
	const member = {
		id: STAFF,
		guild,
		permissions: new PermissionsBitField(permissions),
		roles: { cache: mockCollection(roleIds.map((id) => [id, { id }])) },
	};
	guild.members.fetch.mockResolvedValue(member);
	const client = {
		guilds: { cache: mockCollection([[GUILD, guild]]) },
		featuresOff: new Set(),
		isOwner: () => false,
		logger: { error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
	} as unknown as TestifyClient;

	const instance = new Hono<ApiBindings>();
	withSession(instance, client, { userId: STAFF, username: "rook" });
	instance.route("/guilds/:guildId/appeals", guildAppeals);
	answerLikeTheApp(instance);
	return instance;
}

const read = (instance: Hono<ApiBindings>) => instance.request(`/guilds/${GUILD}/appeals`);
const decide = (instance: Hono<ApiBindings>) =>
	instance.request(`/guilds/${GUILD}/appeals/${ID}/decision`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ status: "refused", reason: "Spam is spam" }),
	});
const codeOf = async (response: Response) =>
	((await response.json()) as { error?: { code: string } }).error?.code ?? null;

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(findAccess).mockResolvedValue({ areas: ["appeals"] } as never);
	jest.mocked(findSuspension).mockResolvedValue(null);
	jest.mocked(decideOnAppeal).mockResolvedValue({ status: "refused", username: "kate" } as never);
	jest.mocked(getStaffSettings).mockResolvedValue({
		...DEFAULT_STAFF,
		enabled: true,
		levels: { ...DEFAULT_STAFF.levels, senior: [SENIORS] },
	});
});

describe("staff's side of ban appeals on the dashboard", () => {
	it("lets a level that may unban read and decide them without Ban Members", async () => {
		expect((await read(app([SENIORS]))).status).toBe(200);
		expect((await decide(app([SENIORS]))).status).toBe(200);
		expect(decideOnAppeal).toHaveBeenCalledTimes(1);
	});

	it("refuses a manager with neither the permission nor the level", async () => {
		const manager = app([], [PermissionFlagsBits.ManageGuild]);

		expect(await codeOf(await read(manager))).toBe("missing_permission");
		expect(await codeOf(await decide(manager))).toBe("missing_permission");
		expect(listAppeals).not.toHaveBeenCalled();
		expect(decideOnAppeal).not.toHaveBeenCalled();
	});

	/** A level stands in for a Discord permission; which screens somebody has stays for the server's admins to give. */
	it("opens nothing to a level that was not given the screen", async () => {
		jest.mocked(findAccess).mockResolvedValue(null);

		expect(await codeOf(await decide(app([SENIORS])))).toBe("missing_manage_guild");
	});

	it("refuses somebody suspended", async () => {
		jest.mocked(findSuspension).mockResolvedValue({ userId: STAFF } as never);

		expect(await codeOf(await read(app([SENIORS])))).toBe("staff_suspended");
		expect(await codeOf(await decide(app([], [PermissionFlagsBits.Administrator])))).toBe("staff_suspended");
		expect(decideOnAppeal).not.toHaveBeenCalled();
	});
});
