import { type ApplicationDetail } from "@testify/shared";
import { Gavel, type LucideIcon, MessageSquare, MessagesSquare, Send, Star, Vote } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, type BadgeTone, Card, CARD_HEADING, DataList } from "@/components/primitives";
import { criterionName, RATING_LABEL, STATUS_LABEL, VOTE_LABEL } from "@/features/applications/applications.utils";
import { type TimelineEntry, timelineOf } from "@/features/applications/timeline.utils";
import { LEVEL_LABELS } from "@/features/staff/staff.utils";
import { cn } from "@/lib/cn";
import { dateAndTime, since } from "@/lib/datetime";
import { personName } from "@/lib/people";

const ICON: Readonly<Record<TimelineEntry["kind"], LucideIcon>> = {
	sent: Send,
	vote: Vote,
	assessment: Star,
	note: MessageSquare,
	interview: MessagesSquare,
	decision: Gavel,
};

const VOTE_TONE: Readonly<Record<"approve" | "reject" | "interview" | "abstain", BadgeTone>> = {
	approve: "success",
	reject: "danger",
	interview: "warning",
	abstain: "muted",
};

/** What staff and the applicant did, oldest first; a line that arrives while the page is open is marked and read out. */
export function Timeline({ detail }: { detail: ApplicationDetail }): React.JSX.Element {
	const { t } = useTranslation();
	const entries = timelineOf(detail);
	const [seen] = useState(() => new Set(entries.map((entry) => entry.key)));

	return (
		<section aria-labelledby="app-timeline">
			<Card className="flex flex-col gap-4">
				<div className="flex flex-col gap-1">
					<h2 id="app-timeline" className={CARD_HEADING}>
						{t("applications.timeline")}
					</h2>
					<p className="text-muted-foreground text-xs">{t("applications.timelinePrivate")}</p>
				</div>
				<div role="log" aria-labelledby="app-timeline">
					<ol className="flex flex-col gap-4">
						{entries.map((entry) => (
							<Line
								key={entry.key}
								entry={entry}
								detail={detail}
								fresh={!seen.has(entry.key) && entry.who?.id !== detail.yourId}
							/>
						))}
					</ol>
				</div>
			</Card>
		</section>
	);
}

function Line({
	entry,
	detail,
	fresh,
}: {
	entry: TimelineEntry;
	detail: ApplicationDetail;
	fresh: boolean;
}): React.JSX.Element {
	const { t } = useTranslation();
	const Icon = ICON[entry.kind];

	return (
		<li className="flex gap-3 text-sm">
			<Icon size={16} aria-hidden="true" className="text-muted-foreground mt-0.5 shrink-0" />
			<div className="flex min-w-0 flex-1 flex-col gap-1">
				<p className="flex flex-wrap items-center gap-x-2 gap-y-1">
					<Heading entry={entry} detail={detail} />
					{fresh && <Badge tone="warning">{t("applications.newLine")}</Badge>}
				</p>
				<time dateTime={entry.at} title={dateAndTime(entry.at)} className="text-muted-foreground text-xs">
					{entry.kind === "vote" &&
						`${entry.level === "manager" ? t("applications.manager") : t(LEVEL_LABELS[entry.level])} · `}
					{since(entry.at)}
				</time>
				<Body entry={entry} detail={detail} />
			</div>
		</li>
	);
}

function Heading({ entry, detail }: { entry: TimelineEntry; detail: ApplicationDetail }): React.JSX.Element {
	const { t } = useTranslation();
	const name = entry.who === null ? "" : personName(entry.who.name, t);
	const strong = "min-w-0 font-medium wrap-anywhere";

	switch (entry.kind) {
		case "sent":
			return <span className={strong}>{t("applications.lineSent", { name: detail.username })}</span>;
		case "vote":
			return (
				<>
					<span className={strong}>{name}</span>
					<span className={cn(entry.replaced && "line-through")}>
						<Badge tone={entry.replaced ? "muted" : VOTE_TONE[entry.vote]}>{t(VOTE_LABEL[entry.vote])}</Badge>
					</span>
					{entry.replaced && <span className="text-muted-foreground text-xs">{t("applications.lineReplaced")}</span>}
				</>
			);
		case "assessment":
			return <span className={strong}>{t("applications.lineRated", { name })}</span>;
		case "note":
			return <span className={strong}>{name}</span>;
		case "interview":
			return <span className={strong}>{t("applications.lineInterview", { name })}</span>;
		case "decision":
			return (
				<span className={strong}>
					{entry.who === null
						? t(STATUS_LABEL[entry.decision.status])
						: t("applications.lineDecided", { name, status: t(STATUS_LABEL[entry.decision.status]) })}
				</span>
			);
	}
}

function Said({ children }: { children: string }): React.JSX.Element | null {
	return children === "" ? null : <p className="whitespace-pre-line wrap-anywhere">{children}</p>;
}

function ToApplicant({ message }: { message: string }): React.JSX.Element | null {
	const { t } = useTranslation();
	if (message === "") return null;
	return (
		<div className="border-border flex flex-col gap-1 border-l-2 pl-3">
			<p className="text-muted-foreground text-xs">{t("applications.toldApplicant")}</p>
			<Said>{message}</Said>
		</div>
	);
}

function Body({ entry, detail }: { entry: TimelineEntry; detail: ApplicationDetail }): React.JSX.Element | null {
	const { t } = useTranslation();

	switch (entry.kind) {
		case "sent":
			return null;
		case "vote":
			return <Said>{entry.comment}</Said>;
		case "note":
			return <Said>{entry.text}</Said>;
		case "assessment":
			return (
				<>
					<details>
						<summary className="text-muted-foreground cursor-pointer">{t("applications.seeRatings")}</summary>
						<DataList
							dense
							className="mt-2"
							rows={detail.rubric.flatMap((criterion) => {
								const rating = entry.ratings[criterion.id];
								return rating === undefined
									? []
									: [{ label: criterionName(criterion, t), value: t(RATING_LABEL[rating]) }];
							})}
						/>
					</details>
					<Said>{entry.comment}</Said>
				</>
			);
		case "interview":
			return <ToApplicant message={entry.message} />;
		case "decision":
			return (
				<>
					<ToApplicant message={entry.decision.message} />
					{entry.decision.override && (
						<p className="wrap-anywhere">
							<span className="font-medium">{t("applications.overrideReason")} </span>
							<span className="whitespace-pre-line">{entry.decision.explanation}</span>
						</p>
					)}
				</>
			);
	}
}
