import { describeWithMongo } from "../helpers/mongo";
import { purgeGuild } from "@database/repositories/guildRepository";
import { getWordFilter, saveWordFilter } from "@database/repositories/wordFilterRepository";
import { WORD_FILTER_DEFAULTS } from "@testify/shared";

const GUILD = "900000000000000001";
const OTHER = "900000000000000002";

describeWithMongo("wordFilterRepository", () => {
	it("starts every server on the defaults, keeps each server's change to itself, and forgets it on leaving", async () => {
		expect(await getWordFilter(GUILD)).toEqual(WORD_FILTER_DEFAULTS);

		const saved = await saveWordFilter(GUILD, { profanity: true, customWords: ["kiwi"] }, "100000000000000001");
		expect(saved).toMatchObject({ profanity: true, customWords: ["kiwi"], slurs: true });
		expect(await getWordFilter(OTHER)).toEqual(WORD_FILTER_DEFAULTS);

		await purgeGuild(GUILD);
		expect(await getWordFilter(GUILD)).toEqual(WORD_FILTER_DEFAULTS);
	});
});
