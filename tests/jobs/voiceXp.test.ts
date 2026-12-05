import { awardPassiveVoiceXp } from "@jobs/voiceXp.util";
import { createMockClient, mockCollection } from "@tests/helpers/mocks";

jest.mock("@database/repositories/levelRepository", () => ({
	awardVoiceXp: jest.fn(),
	getLevelSettings: jest.fn(),
}));
jest.mock("@database/repositories/tuningRepository", () => ({ getTuning: jest.fn() }));

describe("the voice XP job", () => {
	it("returns immediately while the bot is paused", async () => {
		const client = createMockClient({ paused: true });
		await awardPassiveVoiceXp(client);
		expect(client.guilds.cache.size).toBe(0);
	});

	it("does not award XP when a guild has not enabled the setting", async () => {
		const mocks = jest.requireMock<{
			getLevelSettings: jest.Mock;
			awardVoiceXp: jest.Mock;
		}>("@database/repositories/levelRepository");
		const { getLevelSettings, awardVoiceXp } = mocks;
		getLevelSettings.mockResolvedValue({ isDisabled: false, voiceXp: false });
		const guild = {
			id: "1",
			afkChannelId: null,
			channels: { cache: mockCollection() },
			voiceStates: { cache: mockCollection() },
		};
		const client = createMockClient({ paused: false, guilds: { cache: mockCollection([[guild.id, guild]]) } as never });

		await awardPassiveVoiceXp(client);
		expect(awardVoiceXp).not.toHaveBeenCalled();
	});
});
