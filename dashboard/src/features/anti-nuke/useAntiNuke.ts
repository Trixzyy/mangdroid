import { useQuery, type UseMutationResult, type UseQueryResult } from "@tanstack/react-query";
import { type AntiNukeOverview, type AntiNukePatch } from "@testify/shared";
import { patched } from "@/features/anti-nuke/antiNuke.utils";
import { useOptimisticMutation } from "@/hooks/useOptimisticMutation";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";

export function useAntiNuke(guildId: string): UseQueryResult<AntiNukeOverview> {
	return useQuery({
		queryKey: keys.guild(guildId).antiNuke(),
		queryFn: () => api.get<AntiNukeOverview>(`/guilds/${guildId}/anti-nuke`),
	});
}

export function useUpdateAntiNuke(guildId: string): UseMutationResult<AntiNukeOverview, Error, AntiNukePatch> {
	return useOptimisticMutation(
		keys.guild(guildId).antiNuke(),
		(patch: AntiNukePatch) => api.patch<AntiNukeOverview>(`/guilds/${guildId}/anti-nuke`, patch),
		patched,
		[keys.guild(guildId).overview()],
	);
}
