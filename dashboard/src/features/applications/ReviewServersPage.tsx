import { ClipboardList } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, Navigate } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import {
	Avatar,
	Badge,
	Card,
	CARD_ROW,
	cardClass,
	EmptyState,
	HoverChevron,
	PageHeader,
	Skeleton,
} from "@/components/primitives";
import { useReviewableServers } from "@/features/applications/useApplications";
import { usePageTitle } from "@/hooks/usePageTitle";

/** The choice between servers, for whoever reviews in several; with one it is skipped. */
export function ReviewServersPage(): React.JSX.Element {
	const { t } = useTranslation();
	const servers = useReviewableServers();

	usePageTitle(t("applications.reviewTitle"));

	const only = servers.data?.length === 1 ? servers.data[0] : undefined;
	if (only !== undefined) return <Navigate to={`/applications/${only.id}`} replace />;

	return (
		<>
			<PageHeader title={t("applications.reviewTitle")} subtitle={t("applications.reviewSubtitle")} />
			{servers.isError ? (
				<ErrorState as="h2" error={servers.error} onRetry={() => void servers.refetch()} />
			) : servers.isPending ? (
				<Skeleton className="h-48 w-full" />
			) : servers.data.length === 0 ? (
				<Card>
					<EmptyState
						icon={<ClipboardList size={28} aria-hidden="true" />}
						title={t("applications.reviewNone")}
						body={t("applications.reviewNoneBody")}
					/>
				</Card>
			) : (
				<ul className="flex flex-col gap-3 [&>li]:min-w-0">
					{servers.data.map((server) => (
						<li key={server.id}>
							<Link
								to={`/applications/${server.id}`}
								className={cardClass("compact", CARD_ROW, "hover:border-input group")}
							>
								<Avatar name={server.name} url={server.iconUrl} seed={server.id} />
								<span className="min-w-0 grow font-medium wrap-anywhere">{server.name}</span>
								{server.waiting > 0 && (
									<Badge tone="warning">{t("applications.waitingCount", { count: server.waiting })}</Badge>
								)}
								<HoverChevron />
							</Link>
						</li>
					))}
				</ul>
			)}
		</>
	);
}
