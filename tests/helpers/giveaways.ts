import { Collection, DiscordAPIError, type Guild, PermissionsBitField } from "discord.js";
import { TimerRegistry, type TestifyClient } from "@core/client";

/** A Discord with one server and one channel that remembers what was posted, for the giveaway suites. */

export const GUILD = "900000000000000001";
export const CHANNEL = "400000000000000001";
export const HOST = "100000000000000001";

export const discordError = (code: number, status = 404): DiscordAPIError =>
	new DiscordAPIError({ message: "refused", code }, code, status, "GET", "https://discord.test", {});

/** Snowflakes for `count` different people. */
export const people = (count: number, from = 0): string[] =>
	Array.from({ length: count }, (_, index) => `2${String(from + index).padStart(17, "0")}`);

export interface FakeDiscord {
	client: TestifyClient;
	guild: Guild;
	send: jest.Mock;
	edit: jest.Mock;
	remove: jest.Mock;
	patch: jest.Mock;
	dm: jest.Mock;
	/** People who have left the server. */
	left: Set<string>;
	/** User ids by reaction on the post; null when it has none. */
	reacted: string[] | null;
	/** What the next channel lookups fail with. */
	channelError: Error | null;
	memberError: Error | null;
}

export function fakeDiscord(): FakeDiscord {
	let posted = 0;
	const fake = {
		left: new Set<string>(),
		reacted: null as string[] | null,
		channelError: null as Error | null,
		memberError: null as Error | null,
		send: jest.fn(() => {
			posted += 1;
			return Promise.resolve({ id: `7${String(posted).padStart(17, "0")}` });
		}),
		edit: jest.fn(() => Promise.resolve()),
		remove: jest.fn(() => Promise.resolve()),
		patch: jest.fn(() => Promise.resolve()),
		dm: jest.fn(() => Promise.resolve()),
	};

	const reaction = {
		emoji: { name: "🎉" },
		users: {
			fetch: ({ limit, after }: { limit: number; after?: string }) => {
				const all = fake.reacted ?? [];
				const start = after === undefined ? 0 : all.indexOf(after) + 1;
				return Promise.resolve(
					new Collection(all.slice(start, start + limit).map((id) => [id, { id, bot: id === "bot" }])),
				);
			},
			remove: (userId: string) => {
				fake.reacted = (fake.reacted ?? []).filter((id) => id !== userId);
				return Promise.resolve();
			},
		},
	};
	const channel = {
		id: CHANNEL,
		isTextBased: () => true,
		isSendable: () => true,
		isDMBased: () => false,
		isThread: () => false,
		toString: () => `<#${CHANNEL}>`,
		permissionsFor: () => new PermissionsBitField(PermissionsBitField.All),
		guild: { members: { me: { id: "bot", isCommunicationDisabled: () => false } } },
		send: fake.send,
		messages: {
			edit: fake.edit,
			delete: fake.remove,
			fetch: () =>
				Promise.resolve({ reactions: { cache: new Collection(fake.reacted === null ? [] : [["🎉", reaction]]) } }),
		},
	};
	const fetchChannel = () =>
		fake.channelError === null ? Promise.resolve(channel) : Promise.reject(fake.channelError);
	const guild = {
		id: GUILD,
		available: true,
		channels: { fetch: fetchChannel, cache: new Collection([[CHANNEL, channel]]) },
		members: {
			fetch: ({ user }: { user: string }) => {
				if (fake.memberError !== null) return Promise.reject(fake.memberError);
				return fake.left.has(user)
					? Promise.reject(discordError(10_007))
					: Promise.resolve({ user: { id: user, bot: false } });
			},
		},
	} as unknown as Guild;
	const client = {
		guilds: { cache: new Collection([[GUILD, guild]]) },
		channels: { fetch: fetchChannel },
		users: { send: fake.dm, cache: new Collection() },
		rest: { patch: fake.patch },
		featuresOff: new Set(),
		timers: new TimerRegistry(),
		logger: { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() },
	} as unknown as TestifyClient;

	return Object.assign(fake, { client, guild });
}

/** Everything a posted or edited message says, so a test can look for a word in it. */
export const saidIn = (call: unknown): string => JSON.stringify(call);
