import { getWordFilter } from "@database/repositories/wordFilterRepository";
import edits from "@events/community/wordFilterEdit.event";
import joins from "@events/community/wordFilterJoin.event";
import names from "@events/community/wordFilterNames.event";
import messages from "@events/message/wordFilter.event";
import { filterMessage, filterName } from "@lib/wordFilter";
import { WORD_FILTER_DEFAULTS } from "@testify/shared";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/repositories/wordFilterRepository", () => ({ getWordFilter: jest.fn() }));
jest.mock("@lib/wordFilter", () => ({
	...jest.requireActual<object>("@lib/wordFilter"),
	filterMessage: jest.fn(() => Promise.resolve(true)),
	filterName: jest.fn(() => Promise.resolve(null)),
}));

const client = createMockClient();

beforeEach(() => {
	jest.mocked(getWordFilter).mockResolvedValue({ ...WORD_FILTER_DEFAULTS });
});

describe("the word filter's events", () => {
	/** A caught message is deleted, so the prefix commands and everything after must not answer it. */
	it("stops the message chain once a message is caught", async () => {
		expect(await messages.run({} as never, client)).toBe(true);
	});

	it("checks an edit only when the text changed and the server checks edits", async () => {
		const message = { guildId: "1", content: "new", partial: false };

		await edits.run(client, { content: "new" } as never, message as never);
		expect(filterMessage).not.toHaveBeenCalled();

		await edits.run(client, { content: "old" } as never, message as never);
		expect(filterMessage).toHaveBeenCalledTimes(1);

		jest.mocked(getWordFilter).mockResolvedValue({ ...WORD_FILTER_DEFAULTS, checkEdits: false });
		await edits.run(client, { content: "old" } as never, message as never);
		expect(filterMessage).toHaveBeenCalledTimes(1);
	});

	it("checks a member's names on joining, and again only when a name changed", async () => {
		const user = { globalName: "a", username: "a" };
		const member = { nickname: "n", user };

		await joins.run(client, member as never);
		await names.run(client, { partial: false, nickname: "n", user } as never, member as never);
		await names.run(client, { partial: false, nickname: "old", user } as never, member as never);

		expect(filterName).toHaveBeenCalledTimes(2);
	});
});
