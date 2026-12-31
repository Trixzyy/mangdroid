import { AUDIT_IGNORE_LIMIT } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { ErrorState } from "@/app/ErrorState";
import { IgnoredChannelList, Refusal, SettingRows, Warning } from "@/components/form";
import { Skeleton } from "@/components/primitives";
import { useAuditIgnored, useSaveAuditIgnored } from "@/features/audit-log/useAuditLog";

export function IgnoredChannels({ guildId }: { guildId: string }): React.JSX.Element {
	const { t } = useTranslation();
	const read = useAuditIgnored(guildId);
	const save = useSaveAuditIgnored(guildId);

	if (read.isLoadingError) return <ErrorState as="h2" error={read.error} onRetry={() => void read.refetch()} />;
	if (read.isPending) return <Skeleton className="h-64 w-full" />;

	const { available } = read.data;

	return (
		<SettingRows title={t("auditLog.ignoredTitle")} description={t("auditLog.ignoredBody")}>
			{!available && <Warning>{t("auditLog.ignoredNeedsLog")}</Warning>}

			<IgnoredChannelList
				label={t("auditLog.ignoredList")}
				ignored={read.data}
				max={AUDIT_IGNORE_LIMIT}
				locked={!available || save.isPending}
				onChange={(next) => {
					save.mutate({ channelIds: next });
				}}
			/>

			<Refusal error={save.error} />
		</SettingRows>
	);
}
