import { describeWithMongo } from "../helpers/mongo";
import { getAuditIgnored, setAuditIgnored, setAuditLogConfig } from "@database/repositories/auditLogRepository";
import {
	countingChannel,
	disableCounting,
	purgeCounting,
	setCounting,
} from "@database/repositories/countingRepository";
import { deleteLevelSettings, getLevelSettings, saveLevelSettings } from "@database/repositories/levelRepository";
import { getTreasureConfig, purgeTreasure, saveTreasureConfig } from "@database/repositories/treasureRepository";

const GUILD = "900000000000000001";
const ACTOR = "100000000000000001";

/** Each is read on every message and remembered, so a write that did not forget would not be felt until it ran out. */
describeWithMongo("a setting remembered between messages", () => {
	it("follows the counting channel", async () => {
		expect(await countingChannel(GUILD)).toBeNull();
		await setCounting(GUILD, "400000000000000001", 100);
		expect(await countingChannel(GUILD)).toBe("400000000000000001");
		await disableCounting(GUILD);
		expect(await countingChannel(GUILD)).toBeNull();
		await setCounting(GUILD, "400000000000000002", 100);
		await purgeCounting(GUILD);
		expect(await countingChannel(GUILD)).toBeNull();
	});

	it("follows the treasure settings", async () => {
		expect(await getTreasureConfig(GUILD)).toBeNull();
		await saveTreasureConfig(GUILD, { isEnabled: true, lastModifiedBy: ACTOR });
		expect((await getTreasureConfig(GUILD))?.isEnabled).toBe(true);
		await saveTreasureConfig(GUILD, { isEnabled: false, lastModifiedBy: ACTOR });
		expect((await getTreasureConfig(GUILD))?.isEnabled).toBe(false);
		await purgeTreasure(GUILD);
		expect(await getTreasureConfig(GUILD)).toBeNull();
	});

	it("follows the channels the audit log ignores, through a save of the rest", async () => {
		expect(await getAuditIgnored(GUILD)).toBeNull();
		expect(await setAuditIgnored(GUILD, ["400000000000000001"])).toBeNull();
		await setAuditLogConfig(GUILD, "400000000000000009", ["all"]);
		expect(await getAuditIgnored(GUILD)).toEqual([]);
		await setAuditIgnored(GUILD, ["400000000000000001"]);
		await setAuditLogConfig(GUILD, "400000000000000008", ["banAdd"]);
		expect(await getAuditIgnored(GUILD)).toEqual(["400000000000000001"]);
	});

	it("follows the levelling settings", async () => {
		expect(await getLevelSettings(GUILD)).toBeNull();
		await saveLevelSettings(GUILD, { levelUpChannelId: "400000000000000001" });
		expect((await getLevelSettings(GUILD))?.levelUpChannelId).toBe("400000000000000001");
		await deleteLevelSettings(GUILD);
		expect(await getLevelSettings(GUILD)).toBeNull();
	});
});
