import { keepPreviousData, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { type MoneyReport, type MoneyWindow } from "@testify/shared";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";

export function useMoney(guildId: string, days: MoneyWindow): UseQueryResult<MoneyReport> {
	return useQuery({
		queryKey: keys.guild(guildId).money(days),
		queryFn: () => api.get<MoneyReport>(`/guilds/${guildId}/money?days=${String(days)}`),
		placeholderData: keepPreviousData,
	});
}
