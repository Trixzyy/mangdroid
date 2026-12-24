import { type ApplicationDetail, UNDER_REVIEW } from "@testify/shared";
import { ArrowDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { Refusal, Warning } from "@/components/form";
import { Badge, Card, CARD_HEADING, PageHeader, Skeleton } from "@/components/primitives";
import { INLINE_TARGET } from "@/components/primitives/targetStyles";
import { STATUS_LABEL, STATUS_TONE } from "@/features/applications/applications.utils";
import { AnswerSummary } from "@/features/applications/components/AnswerSummary";
import { ApplicantCard } from "@/features/applications/components/ApplicantCard";
import { DecisionCard } from "@/features/applications/components/DecisionCard";
import { ReviewCard } from "@/features/applications/components/ReviewCard";
import { Timeline } from "@/features/applications/components/Timeline";
import {
	reviewerImageUrl,
	type ReviewStep,
	useApplicationDetail,
	useReviewStep,
} from "@/features/applications/useApplications";
import { usePageTitle } from "@/hooks/usePageTitle";
import { isRefusal } from "@/lib/api";
import { cn } from "@/lib/cn";
import { dateAndTime, readerTimeZone } from "@/lib/datetime";
import { personName } from "@/lib/people";

export function ApplicationDetailPage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "", applicationId = "" } = useParams();
	const detail = useApplicationDetail(guildId, applicationId);
	const back = {
		// A manager reviews from their server's own screen; staff without Manage Server cannot open that one.
		to: detail.data?.you.manager === true ? `/guilds/${guildId}/applications` : `/applications/${guildId}`,
		label: t("applications.backToInbox"),
	};

	usePageTitle(detail.data === undefined ? t("applications.detailTitle") : detail.data.reference);

	// A reviewer who loses the role loses the page, while a dropped connection leaves a half-written note alone.
	if (detail.isLoadingError || isRefusal(detail.error)) {
		return (
			<>
				<PageHeader title={t("applications.detailTitle")} back={back} />
				<ErrorState as="h2" error={detail.error} onRetry={() => void detail.refetch()} />
			</>
		);
	}
	if (detail.isPending) return <Skeleton className="h-96 w-full" />;

	return <Detail guildId={guildId} detail={detail.data} stale={detail.isError} back={back} />;
}

function Detail({
	guildId,
	detail,
	stale,
	back,
}: {
	guildId: string;
	detail: ApplicationDetail;
	/** The last refresh failed, so what is shown may be behind. */
	stale: boolean;
	back: { to: string; label: string };
}): React.JSX.Element {
	const { t } = useTranslation();
	const step = useReviewStep(guildId, detail.id);
	const open = UNDER_REVIEW.includes(detail.status);
	const [openAtFirst] = useState(open);
	const [settledHere, setSettledHere] = useState(false);
	const settledElsewhere = openAtFirst && !open && !settledHere;

	async function send(steps: readonly ReviewStep[]): Promise<boolean> {
		try {
			for (const next of steps) {
				const after = await step.mutateAsync(next);
				if (!UNDER_REVIEW.includes(after.status) && next.kind !== "note") setSettledHere(true);
			}
			return true;
		} catch {
			// Shown beside the review as the step's own error.
			return false;
		}
	}

	return (
		<>
			<PageHeader
				title={detail.username}
				subtitle={t("applications.detailSubtitle", {
					reference: detail.reference,
					when: detail.submittedAt === null ? "" : dateAndTime(detail.submittedAt),
				})}
				back={back}
				action={<Badge tone={STATUS_TONE[detail.status]}>{t(STATUS_LABEL[detail.status])}</Badge>}
			/>

			<div className="flex flex-wrap items-center justify-between gap-3">
				<nav aria-label={t("applications.besideLabel")} className="flex flex-wrap gap-4 text-sm">
					{detail.previous !== null && (
						<Link
							to={`/applications/${guildId}/${detail.previous}`}
							className={cn(INLINE_TARGET, "text-accent gap-1 underline")}
						>
							<ChevronLeft size={14} aria-hidden="true" />
							{t("applications.previousApplication")}
						</Link>
					)}
					{detail.next !== null && (
						<Link
							to={`/applications/${guildId}/${detail.next}`}
							className={cn(INLINE_TARGET, "text-accent gap-1 underline")}
						>
							{t("applications.nextApplication")}
							<ChevronRight size={14} aria-hidden="true" />
						</Link>
					)}
				</nav>
				<a href="#your-review" className={cn(INLINE_TARGET, "text-accent gap-1 text-sm underline lg:hidden")}>
					{t("applications.jumpToReview")}
					<ArrowDown size={14} aria-hidden="true" />
				</a>
			</div>

			{settledElsewhere && (
				<div role="status" className="border-warning/40 rounded-card border px-4 py-3 text-sm">
					<p className="font-medium">
						{detail.decision?.byName === null || detail.decision === null
							? t("applications.settledMeanwhile", { status: t(STATUS_LABEL[detail.status]) })
							: t("applications.decidedMeanwhile", {
									name: personName(detail.decision.byName, t),
									status: t(STATUS_LABEL[detail.status]),
								})}
					</p>
					<p className="text-muted-foreground">{t("applications.meanwhileBody")}</p>
				</div>
			)}
			{stale && <Warning>{t("applications.notLive")}</Warning>}

			<div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_23rem] lg:items-start">
				<div className="flex min-w-0 flex-col gap-6">
					<ApplicantCard detail={detail} />
					<section aria-labelledby="app-answers">
						<Card className="flex flex-col gap-4">
							<h2 id="app-answers" className={CARD_HEADING}>
								{t("applications.answers")}
							</h2>
							{detail.score !== null && (
								<p className="text-sm">
									{t("applications.score", { right: detail.score.right, total: detail.score.total })}
								</p>
							)}
							<AnswerSummary
								questions={detail.questions}
								answers={detail.answers}
								timezone={detail.timezone}
								readerZone={readerTimeZone()}
								imageUrl={(imageId) => reviewerImageUrl(guildId, imageId)}
								cover={detail.cover}
							/>
						</Card>
					</section>
				</div>

				<div className="flex min-w-0 flex-col gap-6">
					<Refusal error={step.error} />
					<ReviewCard guildId={guildId} detail={detail} open={open} busy={step.isPending} send={send} />
					<DecisionCard detail={detail} open={open} busy={step.isPending} send={send} />
					<Timeline detail={detail} />
				</div>
			</div>
		</>
	);
}
