import { MONEY_MEASURES, type MoneyDaySummary, type MoneyLine, type MoneyMeasure } from "@testify/shared";
import { TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LABEL, SELECT } from "@/components/form/fieldStyles";
import { Card, CARD_HEADING, SectionHeading, SegmentedControl, UsageBars } from "@/components/primitives";
import { KIND_LABELS, MEASURE_LABELS, SOURCE_LABELS } from "@/features/money/money.labels";
import { flowsOf, WHOLE_PERIOD } from "@/features/money/money.utils";
import { calendarDate } from "@/lib/datetime";
import { formatChange } from "@/lib/intl";

export function FlowsSection({ daily }: { daily: MoneyDaySummary[] }): React.JSX.Element {
	const { t } = useTranslation();
	const [picked, setPicked] = useState<string | null>(null);
	const [measure, setMeasure] = useState<MoneyMeasure>("liquid");

	const newest = [...daily].reverse();
	const known = picked === WHOLE_PERIOD || newest.some(({ day }) => day === picked);
	const chosen = known && picked !== null ? picked : (newest.find(({ flows }) => flows !== null)?.day ?? WHOLE_PERIOD);
	const flows = flowsOf(daily, chosen, measure);

	return (
		<section aria-labelledby="money-flows" className="flex flex-col gap-4">
			<SectionHeading as="h2" id="money-flows">
				{t("money.flowsTitle")}
			</SectionHeading>
			<div className="flex flex-wrap items-end justify-between gap-3">
				<div className="flex w-full flex-col gap-2 sm:w-64">
					<label htmlFor="money-day" className={LABEL}>
						{t("money.dayLabel")}
					</label>
					<select
						id="money-day"
						value={chosen}
						onChange={(event) => {
							setPicked(event.target.value);
						}}
						className={SELECT}
					>
						<option value={WHOLE_PERIOD}>{t("money.wholePeriod")}</option>
						{newest.map(({ day }) => (
							<option key={day} value={day}>
								{calendarDate(day)}
							</option>
						))}
					</select>
				</div>
				<SegmentedControl
					label={t("money.measureLabel")}
					segments={MONEY_MEASURES.map((value) => ({ value, label: t(MEASURE_LABELS[value].name) }))}
					value={measure}
					onChange={setMeasure}
				/>
			</div>
			<p className="text-muted-foreground max-w-prose text-sm">{t(MEASURE_LABELS[measure].flows)}</p>
			{flows === null ? (
				<Card>
					<p className="text-muted-foreground text-sm">{t("money.noRecord")}</p>
				</Card>
			) : (
				<>
					{flows.missing > 0 && (
						<p className="flex items-start gap-2 text-sm">
							<TriangleAlert size={18} aria-hidden="true" className="text-warning shrink-0" />
							<span>{t("money.missingDays", { count: flows.missing })}</span>
						</p>
					)}
					<p className="text-sm font-medium tabular-nums">{t("money.net", { change: formatChange(flows.net) })}</p>
					<div className="grid items-start gap-4 lg:grid-cols-2 [&>*]:min-w-0">
						<Lines title={t("money.cameIn")} empty={t("money.noneIn")} lines={flows.into} />
						<Lines title={t("money.wentOut")} empty={t("money.noneOut")} lines={flows.out} />
					</div>
				</>
			)}
		</section>
	);
}

function Lines({ title, empty, lines }: { title: string; empty: string; lines: MoneyLine[] }): React.JSX.Element {
	const { t } = useTranslation();
	const total = lines.reduce((sum, { amount }) => sum + amount, 0);

	return (
		<Card className="flex flex-col gap-3">
			<div className="flex items-baseline justify-between gap-3 px-2">
				<h3 className={CARD_HEADING}>{title}</h3>
				{lines.length > 0 && <span className="text-sm font-semibold tabular-nums">{formatChange(total)}</span>}
			</div>
			<UsageBars
				empty={empty}
				rows={lines.map(({ source, kind, amount }) => {
					const label = SOURCE_LABELS[source];
					return {
						id: source,
						label: label === undefined ? source : t(label),
						...(kind === null ? {} : { sub: t(KIND_LABELS[kind]) }),
						count: Math.abs(amount),
						value: formatChange(amount),
					};
				})}
			/>
		</Card>
	);
}
