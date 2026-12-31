import { inviteUrl, type ManageableGuild } from "@testify/shared";
import { ClipboardList, Lock, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Avatar, Badge, Card, CARD_ROW, cardClass, HoverChevron, Tooltip } from "@/components/primitives";
import { type GuildGroupKey } from "@/features/guilds/guilds.utils";

export function GuildCard({
	guild,
	group,
	clientId,
	waiting = 0,
}: {
	guild: ManageableGuild;
	group: GuildGroupKey;
	clientId: string | undefined;
	/** Applications here for the reader to review. */
	waiting?: number;
}): React.JSX.Element {
	const { t } = useTranslation();
	const body = (
		<>
			<Avatar name={guild.name} url={guild.iconUrl} seed={guild.id} />
			<span className="min-w-0 flex-1">
				<span className="block font-medium wrap-anywhere">{guild.name}</span>
				<span className="text-muted-foreground block text-xs tabular-nums">
					{guild.memberCount === null ? t("guilds.notHereYet") : t("common.memberCount", { count: guild.memberCount })}
				</span>
			</span>
		</>
	);

	if (group === "configurable" || group === "granted") {
		return (
			<Link to={`/guilds/${guild.id}`} className={cardClass("compact", CARD_ROW, "hover:border-input group")}>
				{body}
				{waiting > 0 && (
					<Badge tone="warning">
						<span className="flex items-center gap-1 whitespace-nowrap">
							<ClipboardList size={12} aria-hidden="true" />
							<span className="sr-only">{t("nav.applications")}</span>
							{t("applications.waitingCount", { count: waiting })}
						</span>
					</Badge>
				)}
				<HoverChevron />
			</Link>
		);
	}

	if (group === "invitable" && clientId !== undefined) {
		return (
			<a
				href={inviteUrl(clientId, guild.id)}
				target="_blank"
				rel="noreferrer"
				className={cardClass("compact", CARD_ROW, "hover:border-primary group")}
			>
				{body}
				<span className="text-accent flex shrink-0 items-center gap-2 text-sm font-medium">
					<Plus size={15} aria-hidden="true" />
					{t("guilds.add")}
				</span>
			</a>
		);
	}

	return (
		<Card padding="compact" className={`${CARD_ROW} border-dashed`}>
			{body}
			<Tooltip label={t("guilds.noPermissionHint")}>
				<span tabIndex={0} className="text-muted-foreground flex shrink-0 items-center gap-2 rounded-full text-xs">
					<Lock size={14} aria-hidden="true" />
					{t("guilds.noPermission")}
				</span>
			</Tooltip>
		</Card>
	);
}
