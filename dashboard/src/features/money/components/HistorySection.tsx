import { type MoneyCount, type MoneyReport } from "@testify/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
	Badge,
	Button,
	CELL,
	CELL_NUM,
	DataTable,
	SectionHeading,
	TH,
	TH_NUM,
	WIDE_ONLY,
} from "@/components/primitives";
import { booksMatch } from "@/features/money/money.utils";
import { cn } from "@/lib/cn";
import { calendarDate } from "@/lib/datetime";
import { formatChange, formatNumber } from "@/lib/intl";

const SHOWN_FIRST = 10;

export function HistorySection({ report: { daily, countedSince } }: { report: MoneyReport }): React.JSX.Element {
	const { t } = useTranslation();
	const [all, setAll] = useState(false);
	const newest = [...daily].reverse();
	const shown = all ? newest : newest.slice(0, SHOWN_FIRST);

	return (
		<section aria-labelledby="money-history" className="flex flex-col gap-3">
			<SectionHeading as="h2" id="money-history">
				{t("money.historyTitle")}
			</SectionHeading>
			<p className="text-muted-foreground max-w-prose text-sm">
				{countedSince === null ? t("money.emptyBody") : t("money.historyBody", { start: calendarDate(countedSince) })}
			</p>
			<DataTable
				caption={t("money.historyTitle")}
				head={
					<>
						<th scope="col" className={TH}>
							{t("money.day")}
						</th>
						<th scope="col" className={cn(TH_NUM, "w-28 sm:w-36")}>
							{t("money.liquid")}
						</th>
						<th scope="col" className={cn(TH_NUM, WIDE_ONLY)}>
							{t("money.held")}
						</th>
						<th scope="col" className={cn(TH_NUM, WIDE_ONLY)}>
							{t("money.property")}
						</th>
						<th scope="col" className={cn(TH, WIDE_ONLY)}>
							{t("money.check")}
						</th>
					</>
				}
			>
				{shown.map(({ day, count }) => (
					<tr key={day}>
						<th scope="row" className={cn(CELL, "text-left align-top font-medium")}>
							{calendarDate(day)}
							<div className="mt-1 flex flex-col items-start gap-1 text-xs font-normal sm:hidden">
								{count !== null && (
									<>
										<span className="text-muted-foreground tabular-nums">
											{t("money.held")}: {formatNumber(count.figures.held)}
										</span>
										<span className="text-muted-foreground tabular-nums">
											{t("money.property")}: {formatNumber(count.figures.property)}
										</span>
									</>
								)}
								<Check count={count} />
							</div>
						</th>
						<td className={cn(CELL_NUM, "align-top")}>{shownFigure(count?.figures.liquid)}</td>
						<td className={cn(CELL_NUM, WIDE_ONLY, "align-top")}>{shownFigure(count?.figures.held)}</td>
						<td className={cn(CELL_NUM, WIDE_ONLY, "align-top")}>{shownFigure(count?.figures.property)}</td>
						<td className={cn(CELL, WIDE_ONLY, "align-top")}>
							<Check count={count} />
						</td>
					</tr>
				))}
			</DataTable>
			{newest.length > SHOWN_FIRST && (
				<Button
					variant="secondary"
					className="w-fit"
					onClick={() => {
						setAll((was) => !was);
					}}
				>
					{t(all ? "money.showFewer" : "money.showAll")}
				</Button>
			)}
		</section>
	);
}

const shownFigure = (value: number | undefined): string => (value === undefined ? "–" : formatNumber(value));

function Check({ count }: { count: MoneyCount | null }): React.JSX.Element {
	const { t } = useTranslation();
	if (count === null) return <Badge>{t("money.notCounted")}</Badge>;
	const { comparison } = count;
	if (comparison === null) return <Badge>{t("money.startingPoint")}</Badge>;
	if (booksMatch(count) === true) return <Badge tone="success">{t("money.matches")}</Badge>;

	const { unreconciled, undelivered } = comparison;
	const parts = [
		{ name: t("money.liquid"), value: unreconciled.liquid },
		{ name: t("money.held"), value: unreconciled.held },
		{ name: t("money.property"), value: unreconciled.property },
		{ name: t("money.undelivered"), value: undelivered },
	].filter(({ value }) => value !== 0);
	return (
		<span className="flex flex-col items-start gap-1">
			<Badge tone="warning">{t("money.mismatch")}</Badge>
			{parts.map(({ name, value }) => (
				<span key={name} className="text-xs tabular-nums">
					{name}: {formatChange(value)}
				</span>
			))}
		</span>
	);
}
