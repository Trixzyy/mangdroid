import { emojiName, forgetIcons, rememberIcons } from "@core/emoji";
import { threadName } from "@lib/modmail/modmailPanel.util";

describe("threadName", () => {
	afterEach(forgetIcons);

	/** Discord draws no custom emoji in a thread's name, so staff read its raw code in the channel list. */
	it("keeps the uploaded icon's code out of the name", () => {
		rememberIcons([{ id: "123456789012345678", name: emojiName("mail"), animated: false }]);

		expect(threadName("mango")).toMatch(/ mango$/);
		expect(threadName("mango")).not.toContain("<");
		expect(threadName("m".repeat(200))).toHaveLength(100);
	});
});
