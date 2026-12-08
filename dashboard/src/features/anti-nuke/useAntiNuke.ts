import {
	useMutation,
	useQuery,
	useQueryClient,
	type UseMutationResult,
	type UseQueryResult,
} from "@tanstack/react-query";
import { type AntiNukeHealth, type AntiNukeOverview, type AntiNukePatch, type UndoPlan } from "@testify/shared";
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

export interface UndoPreview {
	plan: UndoPlan;
	undoable: boolean;
}

/** Read only once somebody opens the preview, since it asks Administrator. */
export function useUndoPreview(guildId: string, incidentId: string, open: boolean): UseQueryResult<UndoPreview> {
	return useQuery({
		queryKey: [...keys.guild(guildId).antiNuke(), "plan", incidentId],
		queryFn: () => api.get<UndoPreview>(`/guilds/${guildId}/anti-nuke/incidents/${incidentId}/plan`),
		enabled: open,
	});
}

export function useUndoIncident(guildId: string): UseMutationResult<unknown, Error, string> {
	const client = useQueryClient();
	return useMutation({
		mutationFn: (incidentId: string) => api.post(`/guilds/${guildId}/anti-nuke/incidents/${incidentId}/undo`),
		onSettled: () => client.invalidateQueries({ queryKey: keys.guild(guildId).antiNuke() }),
	});
}

export function useStandDown(guildId: string): UseMutationResult<AntiNukeOverview, Error, void> {
	const client = useQueryClient();
	return useMutation({
		mutationFn: () => api.post<AntiNukeOverview>(`/guilds/${guildId}/anti-nuke/alarm/end`),
		onSuccess: (saved) => {
			client.setQueryData(keys.guild(guildId).antiNuke(), saved);
		},
		onSettled: () => client.invalidateQueries({ queryKey: keys.guild(guildId).antiNuke() }),
	});
}

export function useAntiNukeHealth(guildId: string): UseQueryResult<AntiNukeHealth> {
	return useQuery({
		queryKey: [...keys.guild(guildId).antiNuke(), "health"],
		queryFn: () => api.get<AntiNukeHealth>(`/guilds/${guildId}/anti-nuke/health`),
	});
}
