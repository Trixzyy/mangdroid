import { AUDIT_IGNORE_LIMIT } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { ErrorState } from "@/app/ErrorState";
import { CheckList, Refusal, SettingRows, Warning } from "@/components/form";
import { Skeleton } from "@/components/primitives";
import { useAuditIgnored, useSaveAuditIgnored } from "@/features/audit-log/useAuditLog";

export function IgnoredChannels({ guildId }: { guildId: string }): React.JSX.Element {
	const { t } = useTranslation();
	const read = useAuditIgnored(guildId);
	const save = useSaveAuditIgnored(guildId);

	if (read.isLoadingError) return <ErrorState as="h2" error={read.error} onRetry={() => void read.refetch()} />;
	if (read.isPending) return <Skeleton className="h-64 w-full" />;

	const { available, channelIds, channels, hidden } = read.data;
	const locked = !available || save.isPending;

	return (
		<SettingRows title={t("auditLog.ignoredTitle")} description={t("auditLog.ignoredBody")}>
			{!available && <Warning>{t("auditLog.ignoredNeedsLog")}</Warning>}

			<CheckList
				label={t("auditLog.ignoredList")}
				hint={t("auditLog.ignoredHint")}
				items={channels.map((channel) => {
					const covered =
						channel.parentId !== null && channelIds.includes(channel.parentId) && !channelIds.includes(channel.id);
					const name = channel.category ? t("auditLog.ignoredCategory", { name: channel.name }) : `#${channel.name}`;
					return {
						id: channel.id,
						// Under the name rather than beside it, where a phone leaves the name one letter wide.
						label: covered ? (
							<>
								<span className="block">{name}</span>
								<span className="text-muted-foreground block text-xs">{t("auditLog.ignoredCovered")}</span>
							</>
						) : (
							name
						),
						blocked: locked || covered,
					};
				})}
				value={channelIds}
				max={AUDIT_IGNORE_LIMIT - hidden}
				onChange={(next) => {
					save.mutate({ channelIds: next });
				}}
			/>

			{hidden > 0 && <p className="text-muted-foreground text-xs">{t("auditLog.ignoredHidden", { total: hidden })}</p>}
			<Refusal error={save.error} />
		</SettingRows>
	);
}
