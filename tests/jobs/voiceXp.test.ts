import { ChannelType } from "discord.js";
import { awardVoiceXp, getLevelSettings } from "@database/repositories/levelRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { awardPassiveVoiceXp, awardVoiceXpForGuild } from "@jobs/voiceXp.util";
import { DEFAULT_TUNING } from "@testify/shared";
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

	it("gives nobody XP in a voice channel whose category is ignored, and still does elsewhere", async () => {
		jest.mocked(getLevelSettings).mockResolvedValue({ voiceXp: true, ignoredChannelIds: ["category"] } as never);
		jest.mocked(getTuning).mockResolvedValue(DEFAULT_TUNING);
		jest.mocked(awardVoiceXp).mockResolvedValue({ levelledUp: false } as never);
		const talking = (id: string, channelId: string) => ({
			channelId,
			member: { id, user: { bot: false }, communicationDisabledUntilTimestamp: null, roles: { cache: new Map() } },
		});
		const voice = (id: string, parentId: string) => ({ id, parentId, type: ChannelType.GuildVoice });
		const guild = {
			id: "1",
			afkChannelId: null,
			channels: {
				cache: new Map([
					["quiet", voice("quiet", "category")],
					["lounge", voice("lounge", "other")],
				]),
			},
			voiceStates: {
				cache: new Map(
					[talking("a", "quiet"), talking("b", "quiet"), talking("c", "lounge"), talking("d", "lounge")].map(
						(state) => [state.member.id, state],
					),
				),
			},
		};

		await awardVoiceXpForGuild(guild as never, createMockClient());

		expect(jest.mocked(awardVoiceXp).mock.calls.map((call) => call[1])).toEqual(["c", "d"]);
	});
});
