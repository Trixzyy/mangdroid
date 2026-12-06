import { useQuery, type UseMutationResult, type UseQueryResult } from "@tanstack/react-query";
import { type WordFilterPatch, type WordFilterSettings } from "@testify/shared";
import { useOptimisticMutation } from "@/hooks/useOptimisticMutation";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";

function applyPatch(current: WordFilterSettings, patch: WordFilterPatch): WordFilterSettings {
	const next = { ...current };
	for (const [key, value] of Object.entries(patch)) {
		if (value !== undefined) Object.assign(next, { [key]: value });
	}
	return next;
}

export function useWordFilter(guildId: string): UseQueryResult<WordFilterSettings> {
	return useQuery({
		queryKey: keys.guild(guildId).wordFilter(),
		queryFn: () => api.get<WordFilterSettings>(`/guilds/${guildId}/word-filter`),
	});
}

export function useUpdateWordFilter(guildId: string): UseMutationResult<WordFilterSettings, Error, WordFilterPatch> {
	return useOptimisticMutation(
		keys.guild(guildId).wordFilter(),
		(patch: WordFilterPatch) => api.patch<WordFilterSettings>(`/guilds/${guildId}/word-filter`, patch),
		applyPatch,
		[keys.guild(guildId).overview()],
	);
}
