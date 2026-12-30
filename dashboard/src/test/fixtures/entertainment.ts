import { giftChoices } from "@/test/fixtures/gifts";
import { type GiveawayList, type MusicSettings } from "@testify/shared";

export const musicSettings: MusicSettings = {
	enabled: true,
	djRoleIds: [],
	configured: true,
};

const hoursAway = (hours: number): string => new Date(Date.now() + hours * 3_600_000).toISOString();

export const giveawayList: GiveawayList = {
	giveaways: [
		{
			id: "a".repeat(24),
			messageId: "700000000000000001",
			channelId: "400000000000000001",
			prize: "A copy of the game",
			description: "The key is sent in a private message.",
			winnerCount: 2,
			status: "running",
			startAt: hoursAway(-3),
			endAt: hoursAway(45),
			durationMs: 48 * 3_600_000,
			entries: 214,
			winners: [],
			canReroll: false,
			hostedBy: "100000000000000001",
			gift: null,
			waiting: [],
		},
		{
			id: "b".repeat(24),
			messageId: null,
			channelId: "400000000000000001",
			prize: "Nitro",
			description: "",
			winnerCount: 1,
			status: "scheduled",
			startAt: hoursAway(20),
			endAt: hoursAway(44),
			durationMs: 24 * 3_600_000,
			entries: 0,
			winners: [],
			canReroll: false,
			hostedBy: "100000000000000001",
			gift: null,
			waiting: [],
		},
		{
			id: "c".repeat(24),
			messageId: "700000000000000002",
			channelId: "400000000000000001",
			prize: "Server boost",
			description: "",
			winnerCount: 1,
			status: "ended",
			startAt: "2026-08-01T10:00:00.000Z",
			endAt: "2026-08-02T10:00:00.000Z",
			durationMs: 24 * 3_600_000,
			entries: 31,
			winners: [{ id: "100000000000000002", tag: "winner#0001" }],
			canReroll: true,
			hostedBy: "100000000000000001",
			gift: null,
			waiting: [],
		},
	],
	gifts: giftChoices,
};
