import { describeWithMongo } from "../helpers/mongo";
import { AntiNukeSettingsConfig } from "@database/models/antiNuke.schema";
import { StarboardSettingsConfig } from "@database/models/starboard.schema";
import { remapGuildIds, remappablePaths } from "@database/repositories/guildRepository";

const GUILD = "900000000000000001";
const OTHER = "900000000000000002";
const OLD = "200000000000000001";
const NEW = "200000000000000009";

describe("remappablePaths", () => {
	/** Found by name rather than listed, so a feature added later is moved too. */
	it("finds every channel and role field of a server's records, single and listed", () => {
		const found = remappablePaths().map(({ model, path, list }) => `${model.modelName}.${path}${list ? "[]" : ""}`);
		expect(found).toEqual(
			expect.arrayContaining(["antinukesettings.alertChannelId", "antinukesettings.trustedRoleIds[]"]),
		);
		expect(found.some((each) => /userId|guildId/i.test(each))).toBe(false);
	});
});

describeWithMongo("remapGuildIds", () => {
	it("points this server's settings at the new id and leaves other servers alone", async () => {
		await AntiNukeSettingsConfig.create({ guildId: GUILD, alertChannelId: OLD, trustedRoleIds: ["1", OLD] });
		await AntiNukeSettingsConfig.create({ guildId: OTHER, alertChannelId: OLD });
		await StarboardSettingsConfig.create({ guildId: GUILD, channelId: OLD });

		const changed = await remapGuildIds(GUILD, new Map([[OLD, NEW]]));

		expect(changed).toBe(2 + 1);
		const mine = await AntiNukeSettingsConfig.findOne({ guildId: GUILD }).lean();
		expect(mine?.alertChannelId).toBe(NEW);
		expect(mine?.trustedRoleIds).toEqual(["1", NEW]);
		expect((await AntiNukeSettingsConfig.findOne({ guildId: OTHER }).lean())?.alertChannelId).toBe(OLD);
	});
});
