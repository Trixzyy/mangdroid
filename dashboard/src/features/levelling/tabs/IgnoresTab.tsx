import { LEVEL_LIMITS } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { ErrorState } from "@/app/ErrorState";
import { IgnoredChannelList, RoleChecklist, savingStateOf, Refusal } from "@/components/form";
import { Skeleton } from "@/components/primitives";
import { TabPanel } from "@/features/levelling/components/TabPanel";
import { type TabProps } from "@/features/levelling/levelling.types";
import { stillExists } from "@/features/levelling/levelling.utils";
import { useLevellingIgnored, useUpdateIgnores } from "@/features/levelling/useLevelling";

export function IgnoresTab({
	guildId,
	roles,
	channelIds,
	roleIds,
}: Omit<TabProps, "channels"> & { channelIds: string[]; roleIds: string[] }): React.JSX.Element {
	const { t } = useTranslation();
	const update = useUpdateIgnores(guildId);
	const read = useLevellingIgnored(guildId);

	if (read.isLoadingError) return <ErrorState as="h2" error={read.error} onRetry={() => void read.refetch()} />;
	if (read.isPending) return <Skeleton className="h-64 w-full" />;

	const { channels, hidden } = read.data;
	const ignored = {
		channelIds: channelIds.filter((id) => stillExists(id, channels)),
		roleIds: roleIds.filter((id) => stillExists(id, roles)),
	};

	return (
		<TabPanel description={t("levelling.ignoresBody")} saving={savingStateOf(update.isPending, update.isSuccess)}>
			<IgnoredChannelList
				label={t("levelling.ignoredChannels")}
				ignored={{ channelIds: ignored.channelIds, channels, hidden }}
				max={LEVEL_LIMITS.maxIgnoredChannels}
				onChange={(ids) => {
					update.mutate({ ...ignored, channelIds: ids });
				}}
			/>

			<RoleChecklist
				label={t("levelling.ignoredRoles")}
				roles={roles}
				value={ignored.roleIds}
				max={LEVEL_LIMITS.maxIgnoredRoles}
				onChange={(next) => {
					update.mutate({ ...ignored, roleIds: next });
				}}
			/>

			<Refusal error={update.error} />
		</TabPanel>
	);
}
