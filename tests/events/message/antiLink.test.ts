import { Collection } from "discord.js";
import { createMockClient, createMockMessage } from "../../helpers/mocks";
import { getAntiLink } from "@database/repositories/antiLinkRepository";
import { getStaffSettings } from "@database/repositories/staffRepository";
import editHandler from "@events/community/antiLinkEdit.event";
import handler from "@events/message/antiLink.event";
import prefixCommands from "@events/message/prefixCommands.event";
import { issueWarning } from "@lib/moderation/warnActions.util";
import { DEFAULT_STAFF } from "@testify/shared";

jest.mock("@database/repositories/antiLinkRepository", () => ({ getAntiLink: jest.fn() }));
jest.mock("@database/repositories/staffRepository", () => ({ getStaffSettings: jest.fn(() => Promise.resolve(null)) }));
jest.mock("@lib/moderation/warnActions.util", () => ({
	...jest.requireActual<object>("@lib/moderation/warnActions.util"),
	issueWarning: jest.fn(() => Promise.resolve({ outcome: { count: 1 } })),
}));

function linked(deletes: boolean, roleIds: string[] = []) {
	return createMockMessage({
		content: "see https://example.com",
		overrides: {
			member: { permissions: { has: () => false }, roles: { cache: new Map(roleIds.map((id) => [id, { id }])) } },
			delete: jest.fn(() => (deletes ? Promise.resolve() : Promise.reject(new Error("Missing Permissions")))),
			channel: { isSendable: () => false },
		} as never,
	});
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(getAntiLink).mockResolvedValue({ bypassPermission: "ManageMessages" } as never);
});

describe("the link filter", () => {
	/** A link the bot could not delete is still warned for, but only one it took down counts as a deletion. */
	it("counts a link it deleted, and not one Discord would not let it delete", async () => {
		const track = jest.fn();
		const client = createMockClient({ shardlens: { track } } as never);

		await handler.run(linked(true), client);
		await handler.run(linked(false), client);

		expect(track.mock.calls).toEqual([["link_deleted", {}, { guildId: expect.any(String) as string }]]);
		expect(issueWarning).toHaveBeenCalledTimes(2);
	});

	/** Staff whose Manage Messages was taken off for a level had their own links removed and were warned for them. */
	it("leaves a link from a staff level that stands in for the permission", async () => {
		const STAFF = "300000000000000001";
		const staffed = (level: "helper" | "moderator") => ({
			...DEFAULT_STAFF,
			enabled: true,
			levels: { ...DEFAULT_STAFF.levels, [level]: [STAFF] },
		});

		jest.mocked(getStaffSettings).mockResolvedValueOnce(staffed("moderator"));
		const kept = linked(true, [STAFF]);
		await handler.run(kept, createMockClient());
		expect(kept.delete).not.toHaveBeenCalled();

		jest.mocked(getStaffSettings).mockResolvedValueOnce(staffed("helper"));
		const removed = linked(true, [STAFF]);
		await handler.run(removed, createMockClient());
		expect(removed.delete).toHaveBeenCalled();
	});

	it("reads the words of a forwarded message as it reads typed ones", async () => {
		const forwarded = linked(true);
		const messageSnapshots = new Collection([["9", { content: forwarded.content }]]);

		await handler.run(Object.assign(forwarded, { content: "", messageSnapshots }), createMockClient());

		expect(forwarded.delete).toHaveBeenCalledTimes(1);
	});

	/** The prefix commands stop the chain, so `t?ping https://…` kept its link while the filter never saw it. */
	it("reads a message before the prefix commands can stop the chain", () => {
		expect(handler.order ?? 100).toBeLessThan(prefixCommands.order ?? 100);
	});

	it("reads a message its author has just edited, and not one Discord only redrew", async () => {
		const edited = (editedTimestamp: number | null) => Object.assign(linked(true), { editedTimestamp }) as never;
		const now = Date.now();

		await editHandler.run(createMockClient(), edited(null), edited(null));
		await editHandler.run(createMockClient(), edited(null), edited(now - 3_600_000));
		await editHandler.run(createMockClient(), edited(now), edited(now));
		expect(issueWarning).not.toHaveBeenCalled();

		await editHandler.run(createMockClient(), edited(null), edited(now));
		expect(issueWarning).toHaveBeenCalledTimes(1);
	});
});
