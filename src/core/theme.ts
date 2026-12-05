import { AsyncLocalStorage } from "node:async_hooks";
import { hostTheme } from "@config/instance";
import { getServerTheme } from "@database/repositories/themeRepository";
import { type ResolvedTheme } from "@testify/shared";

const storage = new AsyncLocalStorage<ResolvedTheme>();

export async function withGuildTheme<T>(guildId: string | null | undefined, run: () => Promise<T>): Promise<T> {
	const theme = guildId ? await getServerTheme(guildId) : hostTheme();
	return storage.run(theme, run);
}

export function resolvedTheme(): ResolvedTheme {
	return storage.getStore() ?? hostTheme();
}
