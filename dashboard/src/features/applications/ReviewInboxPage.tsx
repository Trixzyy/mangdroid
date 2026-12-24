import { Settings2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { PageHeader } from "@/components/primitives";
import { INLINE_TARGET } from "@/components/primitives/targetStyles";
import { mayOpen } from "@/config/navigation";
import { ReviewList } from "@/features/applications/components/ReviewList";
import { useReviewableServers } from "@/features/applications/useApplications";
import { useMe } from "@/features/auth/useMe";
import { usePageTitle } from "@/hooks/usePageTitle";
import { cn } from "@/lib/cn";

/** The staff side's own way in, for reviewers who may open nothing else of the server. */
export function ReviewInboxPage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "" } = useParams();
	const servers = useReviewableServers().data ?? [];
	const here = servers.find((server) => server.id === guildId);
	const listed = useMe().data?.guilds.find((guild) => guild.id === guildId);
	const setsUp = listed !== undefined && mayOpen(`/guilds/${guildId}/applications`, guildId, listed.areas);

	usePageTitle(t("applications.inboxTitle"), here?.name);

	return (
		<>
			<PageHeader
				title={t("applications.inboxTitle")}
				{...(here === undefined ? {} : { subtitle: here.name })}
				{...(servers.length > 1 ? { back: { to: "/applications", label: t("applications.backToServers") } } : {})}
				action={
					setsUp ? (
						<Link
							className={cn(INLINE_TARGET, "text-accent gap-1 text-sm underline")}
							to={`/guilds/${guildId}/applications?tab=questions`}
						>
							<Settings2 size={14} aria-hidden="true" />
							{t("applications.settingsLink")}
						</Link>
					) : undefined
				}
			/>
			<ReviewList guildId={guildId} />
		</>
	);
}
