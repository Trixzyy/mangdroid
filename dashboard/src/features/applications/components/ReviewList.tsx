import { REVIEW_FILTERS, type ReviewFilter, type ReviewInbox } from "@testify/shared";
import { type TFunction } from "i18next";
import { ClipboardList, Clock, Gavel, type LucideIcon, Vote } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { Field, SELECT, Warning } from "@/components/form";
import {
	Avatar,
	Badge,
	Card,
	CARD_ROW,
	cardClass,
	EmptyState,
	HoverChevron,
	Pager,
	Skeleton,
} from "@/components/primitives";
import { FILTER_LABEL, STATUS_LABEL, STATUS_TONE, VOTE_LABEL } from "@/features/applications/applications.utils";
import { useReviewInbox } from "@/features/applications/useApplications";
import { ApiError, isRefusal } from "@/lib/api";
import { cn } from "@/lib/cn";
import { since } from "@/lib/datetime";
import { formatNumber, formatUnit } from "@/lib/intl";

export function filterFrom(value: string | null): ReviewFilter {
	return REVIEW_FILTERS.find((filter) => filter === value) ?? "waiting";
}

/** A server's applications for whoever reviews them: the server's own screen and the staff page draw the same list. */
export function ReviewList({ guildId }: { guildId: string }): React.JSX.Element {
	const { t } = useTranslation();
	const [params, setParams] = useSearchParams();
	const status = filterFrom(params.get("status"));
	const page = Math.max(1, Number(params.get("page")) || 1);
	const inbox = useReviewInbox(guildId, status, page);

	if (inbox.error instanceof ApiError && inbox.error.code === "not_reviewer") {
		return (
			<Card>
				<EmptyState
					icon={<ClipboardList size={28} aria-hidden="true" />}
					title={t("applications.notReviewer")}
					body={t("applications.notReviewerBody")}
				/>
			</Card>
		);
	}
	if (inbox.isLoadingError || isRefusal(inbox.error)) {
		return <ErrorState as="h2" error={inbox.error} onRetry={() => void inbox.refetch()} />;
	}
	if (inbox.isPending) return <Skeleton className="h-96 w-full" />;

	const { stats, applications, you } = inbox.data;
	const pages = Math.max(1, Math.ceil(applications.total / applications.perPage));

	return (
		<div className="flex flex-col gap-6">
			{inbox.isError && <Warning>{t("applications.notLive")}</Warning>}

			<div className="flex flex-col gap-2">
				<dl className={cardClass("compact", "grid gap-3 sm:grid-cols-3")}>
					<Figure label={t("applications.statWaiting")} value={stats.waiting} icon={Clock} tint="text-hue-amber" />
					<Figure
						label={you.can.vote ? t("applications.statNeedYou") : t("applications.statNoVote")}
						value={you.can.vote ? stats.needYou : null}
						icon={Vote}
						tint="text-hue-blue"
					/>
					<Figure label={t("applications.statReady")} value={stats.ready} icon={Gavel} tint="text-hue-green" />
				</dl>
				<p className="text-muted-foreground text-xs">{soFar(stats, t)}</p>
			</div>

			<Field label={t("applications.filter")} htmlFor="review-filter">
				<select
					id="review-filter"
					className={SELECT}
					value={status}
					onChange={(event) => {
						setParams({ status: filterFrom(event.target.value) });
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
						title={status === "waiting" ? t("applications.waitingEmpty") : t("applications.inboxEmpty")}
						body={status === "waiting" ? t("applications.waitingEmptyBody") : t("applications.inboxEmptyBody")}
					/>
				</Card>
			) : (
				<ul className="flex flex-col gap-3 [&>li]:min-w-0">
					{applications.items.map((item) => (
						<Row key={item.id} guildId={guildId} item={item} mayVote={you.can.vote} />
					))}
				</ul>
			)}

			<Pager
				page={applications.page}
				pages={pages}
				onChange={(next) => {
					setParams({ status, page: String(next) });
				}}
				label={t("applications.pagerLabel")}
			/>
		</div>
	);
}

/** A line of its own on a phone, where three tiles side by side do not hold a German word. */
function Figure({
	label,
	value,
	icon: Icon,
	tint,
}: {
	label: string;
	value: number | null;
	icon: LucideIcon;
	tint: string;
}): React.JSX.Element {
	return (
		<div className="flex min-w-0 items-center justify-between gap-3 sm:flex-col sm:items-start sm:gap-1">
			<dt className="text-muted-foreground flex min-w-0 items-center gap-2 text-xs">
				<Icon size={14} aria-hidden="true" className={cn("shrink-0", tint)} />
				{label}
			</dt>
			<dd className="text-lg leading-tight font-semibold tabular-nums sm:text-[1.625rem]">
				{value === null ? "—" : formatNumber(value)}
			</dd>
		</div>
	);
}

function soFar(stats: ReviewInbox["stats"], t: TFunction): string {
	const figures = { count: stats.received, accepted: stats.accepted, rejected: stats.rejected };
	return stats.averageHours === null
		? t("applications.soFar", figures)
		: t("applications.soFarWithTime", {
				...figures,
				time: formatUnit(stats.averageHours, "hour", { digits: 1, display: "long" }),
			});
}

function Row({
	guildId,
	item,
	mayVote,
}: {
	guildId: string;
	item: ReviewInbox["applications"]["items"][number];
	mayVote: boolean;
}): React.JSX.Element {
	const { t } = useTranslation();
	const waiting = item.decidedAt === null && item.status !== "withdrawn" && item.status !== "expired";
	const details = [
		item.reference,
		...(item.submittedAt === null ? [] : [since(item.submittedAt)]),
		t("applications.tallyShort", {
			approve: item.tally.approve,
			reject: item.tally.reject,
			count: item.tally.reviewers,
		}),
		...(item.myVote === null ? [] : [t("applications.yourVote", { vote: t(VOTE_LABEL[item.myVote]) })]),
	];

	return (
		<li>
			<Link
				to={`/applications/${guildId}/${item.id}`}
				className={cardClass("compact", CARD_ROW, "hover:border-input group")}
			>
				<Avatar name={item.username} url={item.avatarUrl} seed={item.userId} />
				<span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
					<span className="flex min-w-0 grow basis-40 flex-col gap-1">
						<span className="font-medium wrap-anywhere">{item.username}</span>
						<span className="text-muted-foreground text-xs tabular-nums">{details.join(" · ")}</span>
					</span>
					<span className="flex shrink-0">
						{waiting && mayVote && item.myVote === null ? (
							<Badge tone="warning">{t("applications.needsYourVote")}</Badge>
						) : (
							<Badge tone={waiting ? "muted" : STATUS_TONE[item.status]}>{t(STATUS_LABEL[item.status])}</Badge>
						)}
					</span>
				</span>
				<HoverChevron />
			</Link>
		</li>
	);
}
