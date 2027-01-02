import { keepPreviousData, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { type GrowthWindow, LIVE_ECONOMY, type LiveEconomy } from "@testify/shared";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";

/** Asked again while the page is open; TanStack Query stops by itself while the tab is hidden. */
export function useLiveEconomy(guildId: string, window: GrowthWindow): UseQueryResult<LiveEconomy> {
	return useQuery({
		queryKey: keys.guild(guildId).liveEconomy(window),
		queryFn: () => api.get<LiveEconomy>(`/guilds/${guildId}/live-economy?window=${window}`),
		placeholderData: keepPreviousData,
		refetchInterval: LIVE_ECONOMY.refreshMs,
	});
}
