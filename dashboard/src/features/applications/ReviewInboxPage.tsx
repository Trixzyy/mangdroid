import { REVIEW_FILTERS, type ReviewFilter, type ReviewInbox } from "@testify/shared";
import { CheckCircle2, ClipboardList, Clock, Gavel, Inbox, Settings2, Timer, Vote, XCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useParams, useSearchParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { Field, SELECT } from "@/components/form";
import {
	Avatar,
	Badge,
	Card,
	CARD_ROW,
	cardClass,
	EmptyState,
	HoverChevron,
	PageHeader,
	Pager,
	Skeleton,
	StatTile,
} from "@/components/primitives";
import { FILTER_LABEL, STATUS_LABEL, STATUS_TONE, VOTE_LABEL } from "@/features/applications/applications.utils";
import { useReviewInbox } from "@/features/applications/useApplications";
import { LEVEL_LABELS } from "@/features/staff/staff.utils";
import { usePageTitle } from "@/hooks/usePageTitle";
import { since } from "@/lib/datetime";
import { formatUnit } from "@/lib/intl";

export function filterFrom(value: string | null): ReviewFilter {
	return REVIEW_FILTERS.find((filter) => filter === value) ?? "waiting";
}

export function ReviewInboxPage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "" } = useParams();
	const [params, setParams] = useSearchParams();
	const status = filterFrom(params.get("status"));
	const page = Math.max(1, Number(params.get("page")) || 1);
	const inbox = useReviewInbox(guildId, status, page);

	usePageTitle(t("applications.inboxTitle"), inbox.data?.server.name);

	if (inbox.isError) {
		return (
			<>
				<PageHeader
					title={t("applications.inboxTitle")}
					back={{ to: "/applications", label: t("applications.backToServers") }}
				/>
				<ErrorState as="h2" error={inbox.error} onRetry={() => void inbox.refetch()} />
			</>
		);
	}
	if (inbox.isPending) return <Skeleton className="h-96 w-full" />;

	return (
		<InboxView
			guildId={guildId}
			inbox={inbox.data}
			status={status}
			onStatus={(next) => {
				setParams({ status: next });
			}}
			onPage={(next) => {
				setParams({ status, page: String(next) });
			}}
		/>
	);
}

function InboxView({
	guildId,
	inbox,
	status,
	onStatus,
	onPage,
}: {
	guildId: string;
	inbox: ReviewInbox;
	status: ReviewFilter;
	onStatus: (status: ReviewFilter) => void;
	onPage: (page: number) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const { stats, applications, you } = inbox;
	const pages = Math.max(1, Math.ceil(applications.total / applications.perPage));

	return (
		<>
			<PageHeader
				title={t("applications.inboxTitle")}
				subtitle={inbox.server.name}
				back={{ to: "/applications", label: t("applications.backToServers") }}
				action={
					you.manager ? (
						<Link
							className="text-accent inline-flex items-center gap-1 text-sm underline"
							to={`/guilds/${guildId}/applications`}
						>
							<Settings2 size={14} aria-hidden="true" />
							{t("applications.settingsLink")}
						</Link>
					) : undefined
				}
			/>

			<p className="text-muted-foreground text-sm">
				{you.manager
					? t("applications.youManager")
					: t("applications.youLevel", { level: you.level === null ? "" : t(LEVEL_LABELS[you.level]) })}
			</p>

			<div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7 [&>*]:min-w-0">
				<StatTile label={t("applications.statReceived")} value={stats.received} icon={Inbox} />
				<StatTile label={t("applications.statWaiting")} value={stats.waiting} icon={Clock} tint="text-hue-amber" />
				<StatTile label={t("applications.statAwaitingVotes")} value={stats.awaitingVotes} icon={Vote} />
				<StatTile label={t("applications.statAwaitingDecision")} value={stats.awaitingDecision} icon={Gavel} />
				<StatTile
					label={t("applications.statAccepted")}
					value={stats.accepted}
					icon={CheckCircle2}
					tint="text-hue-green"
				/>
				<StatTile label={t("applications.statRejected")} value={stats.rejected} icon={XCircle} tint="text-hue-red" />
				<StatTile
					label={t("applications.statAverage")}
					value={
						stats.averageHours === null ? "—" : formatUnit(stats.averageHours, "hour", { digits: 1, display: "long" })
					}
					icon={Timer}
				/>
			</div>

			<Field label={t("applications.filter")} htmlFor="review-filter">
				<select
					id="review-filter"
					className={SELECT}
					value={status}
					onChange={(event) => {
						onStatus(filterFrom(event.target.value));
					}}
				>
					{REVIEW_FILTERS.map((filter) => (
						<option key={filter} value={filter}>
							{t(FILTER_LABEL[filter])}
						</option>
					))}
				</select>
			</Field>

			{applications.items.length === 0 ? (
				<Card>
					<EmptyState
						icon={<ClipboardList size={28} aria-hidden="true" />}
						title={t("applications.inboxEmpty")}
						body={t("applications.inboxEmptyBody")}
					/>
				</Card>
			) : (
				<ul className="flex flex-col gap-3 [&>li]:min-w-0">
					{applications.items.map((item) => (
						<li key={item.id}>
							<Link
								to={`/applications/${guildId}/${item.id}`}
								className={cardClass("compact", CARD_ROW, "hover:border-input group")}
							>
								<Avatar name={item.username} url={item.avatarUrl} seed={item.userId} />
								<span className="flex min-w-0 grow flex-col gap-1">
									<span className="font-medium wrap-anywhere">{item.username}</span>
									<span className="text-muted-foreground text-xs tabular-nums">
										{item.reference}
										{item.submittedAt !== null && ` · ${since(item.submittedAt)}`}
										{" · "}
										{t("applications.tallyShort", {
											approve: item.tally.approve,
											reject: item.tally.reject,
											count: item.tally.reviewers,
										})}
										{item.myVote !== null && ` · ${t("applications.yourVote", { vote: t(VOTE_LABEL[item.myVote]) })}`}
									</span>
								</span>
								<Badge tone={STATUS_TONE[item.status]}>{t(STATUS_LABEL[item.status])}</Badge>
								<HoverChevron />
							</Link>
						</li>
					))}
				</ul>
			)}

			<Pager page={applications.page} pages={pages} onChange={onPage} label={t("applications.pagerLabel")} />
		</>
	);
}
