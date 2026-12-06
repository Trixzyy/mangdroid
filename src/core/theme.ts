import { AsyncLocalStorage } from "node:async_hooks";
import { CACHE } from "@config/constants";
import { hostTheme } from "@config/instance";
import { databaseConnected } from "@database/connection";
import { getServerTheme } from "@database/repositories/themeRepository";
import { type ResolvedTheme } from "@testify/shared";

const storage = new AsyncLocalStorage<ResolvedTheme>();

// A theme is decoration, so a slow or absent database costs the colours and never the reply's deadline.
async function themeFor(guildId: string): Promise<ResolvedTheme> {
	if (!databaseConnected()) return hostTheme();
	let timer: NodeJS.Timeout | undefined;
	const late = new Promise<ResolvedTheme>((done) => {
		timer = setTimeout(() => done(hostTheme()), CACHE.themeReadMs);
		timer.unref();
	});
	try {
		return await Promise.race([getServerTheme(guildId).catch(() => hostTheme()), late]);
	} finally {
		clearTimeout(timer);
	}
}

export async function withGuildTheme<T>(guildId: string | null | undefined, run: () => Promise<T>): Promise<T> {
	const theme = guildId ? await themeFor(guildId) : hostTheme();
	return storage.run(theme, run);
}

export function resolvedTheme(): ResolvedTheme {
	return storage.getStore() ?? hostTheme();
}
