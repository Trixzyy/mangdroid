import { type MoneyDaySummary, type MoneyMeasure } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { ChartReadout } from "@/components/primitives";
import { MEASURE_LABELS } from "@/features/money/money.labels";
import { trendOf, trendPath } from "@/features/money/money.utils";
import { cn } from "@/lib/cn";
import { calendarDate, dayAndMonth } from "@/lib/datetime";
import { formatNumber } from "@/lib/intl";

export function TrendChart({ daily, measure }: { daily: MoneyDaySummary[]; measure: MoneyMeasure }): React.JSX.Element {
	const { t } = useTranslation();
	const points = trendOf(daily, measure);
	const counted = points.flatMap(({ value }) => (value === null ? [] : [value]));

	if (counted.length < 2) return <p className="text-muted-foreground text-sm">{t("money.trendLater")}</p>;

	const alone = (index: number): boolean =>
		[index - 1, index + 1].every((beside) => typeof points[beside]?.y !== "number");

	return (
		<figure className="flex flex-col gap-2">
			<div className="relative">
				<ChartReadout
					label={t("money.trend", { name: t(MEASURE_LABELS[measure].name) })}
					column
					slide
					className="border-border flex h-24 border-b"
				>
					{points.map(({ day, value, y }, index) => (
						<span
							key={day}
							data-readout={
								value === null
									? t("money.dayNotCounted", { day: calendarDate(day) })
									: `${calendarDate(day)}: ${formatNumber(value)}`
							}
							className="group hover:bg-muted data-active:bg-muted relative flex-1"
						>
							{y !== null && (
								<span
									className={cn(
										"bg-accent absolute left-1/2 size-2 -translate-x-1/2 translate-y-1/2 rounded-full",
										!alone(index) &&
											index !== points.length - 1 &&
											"opacity-0 group-hover:opacity-100 group-data-active:opacity-100",
									)}
									style={{ bottom: `${String(y)}%` }}
								/>
							)}
						</span>
					))}
				</ChartReadout>
				<svg
					viewBox="0 0 100 100"
					preserveAspectRatio="none"
					aria-hidden="true"
					className="text-accent pointer-events-none absolute inset-0 h-full w-full"
				>
					<path
						d={trendPath(points)}
						fill="none"
						stroke="currentColor"
						strokeWidth={2}
						strokeLinejoin="round"
						strokeLinecap="round"
						vectorEffect="non-scaling-stroke"
					/>
				</svg>
			</div>
			<div className="text-muted-foreground flex justify-between text-xs" aria-hidden="true">
				<span>{dayAndMonth(points[0]?.day ?? "")}</span>
				<span>{dayAndMonth(points.at(-1)?.day ?? "")}</span>
			</div>
			<figcaption className="text-muted-foreground text-xs">
				{t("money.lowHigh", { low: formatNumber(Math.min(...counted)), high: formatNumber(Math.max(...counted)) })}
				<span className="sr-only"> {t("money.tableBelow")}</span>
			</figcaption>
		</figure>
	);
}
