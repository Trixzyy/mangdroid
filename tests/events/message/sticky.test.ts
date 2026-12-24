import { PermissionsBitField } from "discord.js";
import { bumpSticky, hasSticky, swapStickyMessageId } from "@database/repositories/stickyRepository";
import handler from "@events/message/sticky.event";
import { createMockChannel, createMockClient, createMockMessage } from "@tests/helpers/mocks";

jest.mock("@database/repositories/stickyRepository", () => ({
	hasSticky: jest.fn(() => Promise.resolve(true)),
	bumpSticky: jest.fn(() => Promise.resolve({ lastMessageId: "old", message: "Read the rules" })),
	swapStickyMessageId: jest.fn(() => Promise.resolve({ lastMessageId: "newer" })),
}));

describe("reposting a sticky", () => {
	it("writes nothing for a message in a channel without one", async () => {
		jest.mocked(bumpSticky).mockClear();
		jest.mocked(hasSticky).mockResolvedValueOnce(false);

		await handler.run(createMockMessage(), createMockClient());

		expect(bumpSticky).not.toHaveBeenCalled();
	});

	/** The old one was deleted before the new one was refused, so the channel was left with neither. */
	it("keeps the old one where the bot may not post the new one", async () => {
		const remove = jest.fn(() => Promise.resolve());
		const channel = createMockChannel({
			messages: { delete: remove } as never,
			permissionsFor: () => new PermissionsBitField(),
		});

		await handler.run(createMockMessage({ overrides: { channel } }), createMockClient());

		expect(bumpSticky).toHaveBeenCalled();
		expect(remove).not.toHaveBeenCalled();
		expect(channel.send).not.toHaveBeenCalled();
		expect(swapStickyMessageId).not.toHaveBeenCalled();
	});

	it("deletes the post that is on record once the new one is up, not the one read before it", async () => {
		const remove = jest.fn(() => Promise.resolve());
		const channel = createMockChannel({ messages: { delete: remove } as never });

		await handler.run(createMockMessage({ overrides: { channel } }), createMockClient());

		expect(remove).toHaveBeenCalledTimes(1);
		expect(remove).toHaveBeenCalledWith("newer");
	});
});
