import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { PageHeader, Skeleton, Summary } from "@/components/primitives";
import { NeedsPermissionPanel } from "@/features/guild-overview/components/NeedsPermission";
import { useGuildOverview } from "@/features/guild-overview/useGuildOverview";
import { useLacksSetting, useMayAct } from "@/features/guild-overview/useLacks";
import { PunishmentsCard } from "@/features/warnings/components/PunishmentsCard";
import { WarningsListCard } from "@/features/warnings/components/WarningsListCard";
import { WarnMemberCard } from "@/features/warnings/components/WarnMemberCard";
import { usePunishments } from "@/features/warnings/useWarnings";
import { warningsSummary } from "@/features/warnings/warnings.utils";
import { usePageTitle } from "@/hooks/usePageTitle";

export function WarningsPage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "" } = useParams();
	const overview = useGuildOverview(guildId);
	const punishments = usePunishments(guildId);
	const ladderBlocked = useLacksSetting(guildId)("warn");
	const mayWarn = useMayAct(guildId, "warn");

	usePageTitle(t("warnings.title"), overview.data?.name);

	return (
		<>
			<PageHeader server={overview.data} title={t("warnings.title")} subtitle={t("warnings.subtitle")} />
			{punishments.data !== undefined && <Summary>{warningsSummary(punishments.data, t)}</Summary>}
			{/* A step can time out, kick or ban, so changing them asks what `/warn punishments` asks; the summary still reads them. */}
			{ladderBlocked ? (
				<NeedsPermissionPanel title={t("warnings.punishmentsTitle")} permission="ModerateMembers" />
			) : (
				<PunishmentsCard guildId={guildId} />
			)}
			{mayWarn === false ? (
				<>
					<NeedsPermissionPanel title={t("warnings.warnTitle")} permission="ModerateMembers" orLevel />
					<NeedsPermissionPanel title={t("warnings.recentTitle")} permission="ModerateMembers" orLevel />
				</>
			) : mayWarn === true ? (
				<>
					<WarnMemberCard guildId={guildId} />
					<WarningsListCard guildId={guildId} />
				</>
			) : (
				<Skeleton className="h-48 w-full" />
			)}
		</>
	);
}
