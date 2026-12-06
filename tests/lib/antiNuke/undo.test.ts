import { ChannelType, Collection, type Guild } from "discord.js";
import { type IncidentItem } from "@database/models/antiNukeIncident.schema";
import { claimUndo, findSnapshot, setIncidentStatus } from "@database/repositories/antiNukeIncidentRepository";
import { remapGuildIds } from "@database/repositories/guildRepository";
import { lostLines, planLines, planUndo, runUndo, undoIncident } from "@lib/antiNuke/undo.util";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/repositories/antiNukeIncidentRepository", () => ({
	claimUndo: jest.fn(),
	findSnapshot: jest.fn(() => Promise.resolve(null)),
	setIncidentStatus: jest.fn(() => Promise.resolve()),
}));
jest.mock("@database/repositories/guildRepository", () => ({ remapGuildIds: jest.fn(() => Promise.resolve(2)) }));

const GUILD = "900000000000000001";
const OLD_ROLE = "300000000000000001";
const OLD_CATEGORY = "400000000000000001";
const OLD_CHANNEL = "400000000000000002";
const at = new Date(0);

const item = (
	type: IncidentItem["type"],
	targetId: string,
	name: string,
	data: Record<string, unknown> | null = null,
) => ({ type, targetId, name, data, at }) as IncidentItem;

const ITEMS: IncidentItem[] = [
	item("ban", "1", "a"),
	item("ban", "1", "a"),
	item("ban", "2", "b"),
	item("kick", "3", "c"),
	item("role", OLD_ROLE, "Mods", { name: "Mods", permissions: "8", color: 255, position: 3 }),
	item("channel", OLD_CHANNEL, "general", {
		name: "general",
		type: ChannelType.GuildText,
		parent_id: OLD_CATEGORY,
		permission_overwrites: [{ id: OLD_ROLE, type: 0, allow: "1024", deny: "0" }],
	}),
	item("channel", OLD_CATEGORY, "Chat", { name: "Chat", type: ChannelType.GuildCategory }),
	item("webhook", "5", "hook"),
];

function scene() {
	let next = 1;
	const roles = new Collection<string, unknown>();
	const created: { kind: string; options: Record<string, unknown> }[] = [];
	const guild = {
		id: GUILD,
		members: {
			me: { permissions: { bitfield: 0xffffn & ~8n } },
			addRole: jest.fn(() => Promise.resolve()),
		},
		roles: {
			cache: roles,
			create: jest.fn((options: Record<string, unknown>) => {
				const id = `30000000000000009${String(next++)}`;
				roles.set(id, {});
				created.push({ kind: "role", options });
				return Promise.resolve({ id, name: options.name });
			}),
		},
		channels: {
			cache: new Collection(),
			create: jest.fn((options: Record<string, unknown>) => {
				created.push({ kind: "channel", options });
				return Promise.resolve({ id: `40000000000000009${String(next++)}`, name: options.name });
			}),
		},
		bans: {
			remove: jest.fn((id: string) =>
				id === "2" ? Promise.reject(Object.assign(new Error("gone"), { code: 10_026 })) : Promise.resolve(),
			),
		},
	};
	const client = createMockClient({ deleteWebhook: jest.fn(() => Promise.resolve()) });
	return { guild: guild as unknown as Guild & typeof guild, client, created };
}

beforeEach(() => jest.clearAllMocks());

describe("planUndo", () => {
	it("counts each thing once and says what cannot come back", () => {
		const plan = planUndo({ items: ITEMS });
		expect(plan).toEqual({
			unban: 2,
			roles: ["Mods"],
			channels: ["general", "Chat"],
			webhooks: 1,
			kicks: 1,
			pruned: false,
		});
		expect(planLines(plan).join(" ")).toMatch(/Unban 2 members.*Mods.*general, Chat.*1 webhook/);
		expect(lostLines(plan).join(" ")).toMatch(/gone for good.*1 removed member.*new IDs/);
		expect(lostLines(planUndo({ items: [item("prune", null as never, "x")] }))).toEqual([
			"Pruned members would need a new invite.",
		]);
	});
});

describe("runUndo", () => {
	/** A recreated channel's overwrites and category name the old ids, so roles and categories come back first. */
	it("makes roles, then categories, then channels pointing at them, and never more power than the bot has", async () => {
		const { guild, client, created } = scene();
		const lines = await runUndo(
			client,
			guild,
			{ items: ITEMS },
			{
				holders: [{ roleId: OLD_ROLE, memberIds: ["7", "8"] }],
				channels: [],
				takenAt: at,
				pausedUntil: null,
			},
		);

		expect(created.map((each) => `${each.kind}:${String(each.options.name)}`)).toEqual([
			"role:Mods",
			"channel:Chat",
			"channel:general",
		]);
		expect(created[0]?.options.permissions).toBe(0n);
		const general = created[2]?.options as { parent: string; permissionOverwrites: { id: string }[] };
		expect(general.parent).toMatch(/^40000000000000009/);
		expect(general.permissionOverwrites[0]?.id).toMatch(/^30000000000000009/);
		expect(guild.members.addRole).toHaveBeenCalledTimes(2);

		expect(guild.bans.remove).toHaveBeenCalledTimes(2);
		expect(client.deleteWebhook).toHaveBeenCalledWith("5", expect.anything());
		expect(remapGuildIds).toHaveBeenCalledWith(GUILD, expect.any(Map));
		expect(lines.join("\n")).toMatch(
			/gave it back to 2 of 2.*\n.*Chat.*\n.*general.*\nUnbanned 1 member\.\n.*1 webhook.*\n.*2 of my settings/,
		);
	});

	it("says so when there was nothing to put back", async () => {
		const { guild, client } = scene();
		expect(await runUndo(client, guild, { items: [] }, null)).toEqual(["There was nothing to put back."]);
	});
});

describe("undoIncident", () => {
	const by = { id: "100000000000000001", name: "kit" };

	it("runs only for whoever claims it, and records the outcome", async () => {
		const { guild, client } = scene();
		jest.mocked(claimUndo).mockResolvedValueOnce(null);
		expect(await undoIncident(client, guild, "a".repeat(24), by)).toEqual({ kind: "refused" });
		expect(findSnapshot).not.toHaveBeenCalled();

		jest.mocked(claimUndo).mockResolvedValueOnce({ items: [item("webhook", "5", "hook")] } as never);
		const done = await undoIncident(client, guild, "a".repeat(24), by);
		expect(done.kind).toBe("done");
		expect(setIncidentStatus).toHaveBeenCalledWith("a".repeat(24), "undone", expect.any(Array));
	});

	/** A failure partway leaves the incident pressable again rather than stuck as running. */
	it("hands a run that failed partway back to be pressed again", async () => {
		const { guild, client } = scene();
		jest.mocked(claimUndo).mockResolvedValueOnce({ items: [] } as never);
		jest.mocked(findSnapshot).mockRejectedValueOnce(new Error("database down"));
		const outcome = await undoIncident(client, guild, "a".repeat(24), by);
		expect(outcome).toEqual({ kind: "done", lines: ["Undo stopped partway. Press Undo again to try the rest."] });
		expect(setIncidentStatus).toHaveBeenCalledWith("a".repeat(24), "interrupted", expect.any(Array));
	});
});
