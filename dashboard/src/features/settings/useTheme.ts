import { useQuery, type UseMutationResult, type UseQueryResult } from "@tanstack/react-query";
import { type ResolvedTheme, type ThemePatch } from "@testify/shared";
import { useDocumentMutation } from "@/hooks/useDocumentMutation";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";

export function useTheme(guildId: string): UseQueryResult<ResolvedTheme> {
	return useQuery({
		queryKey: [...keys.guild(guildId).settings(), "theme"] as const,
		queryFn: () => api.get<ResolvedTheme>(`/guilds/${guildId}/theme`),
	});
}

export function useSaveTheme(guildId: string): UseMutationResult<ResolvedTheme, Error, ThemePatch | { reset: true }> {
	return useDocumentMutation([...keys.guild(guildId).settings(), "theme"] as const, (patch) =>
		"reset" in patch
			? api.delete<ResolvedTheme>(`/guilds/${guildId}/theme`)
			: api.patch<ResolvedTheme>(`/guilds/${guildId}/theme`, patch),
	);
}
