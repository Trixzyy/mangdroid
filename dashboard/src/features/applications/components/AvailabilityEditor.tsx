import { APPLICATION_LIMITS, isWholePeriod, type TimePeriod, WEEKDAYS, type WeeklyAvailability } from "@testify/shared";
import { Plus, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { FIELD } from "@/components/form";
import { Button } from "@/components/primitives";
import {
	changedPeriod,
	nextPeriod,
	WEEKDAY_LABEL,
	withoutPeriod,
	withPeriod,
} from "@/features/applications/applications.utils";
import { cn } from "@/lib/cn";

/** A week of times an applicant is usually around, written in their own zone. */
export function AvailabilityEditor({
	id,
	week,
	onChange,
}: {
	id: string;
	week: WeeklyAvailability;
	onChange: (week: WeeklyAvailability) => void;
}): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<ul className="flex flex-col gap-3">
			{WEEKDAYS.map((day) => {
				const periods = week[day];
				const dayName = t(WEEKDAY_LABEL[day]);
				const next = nextPeriod(week, day);
				const setPeriod = (index: number, period: TimePeriod): void => {
					onChange(changedPeriod(week, day, index, period));
				};
				return (
					<li key={day} className="flex flex-col gap-2 sm:flex-row sm:items-start">
						<span className="w-28 shrink-0 pt-2 text-sm font-medium">{dayName}</span>
						<div className="flex min-w-0 grow flex-col gap-2">
							{periods.length === 0 && (
								<span className="text-muted-foreground pt-2 text-sm">{t("applications.dayFree")}</span>
							)}
							{periods.map((period, index) => (
								<div key={`${day}-${String(index)}`} className="flex flex-wrap items-center gap-2">
									<label htmlFor={`${id}-${day}-${String(index)}-start`} className="sr-only">
										{t("applications.periodStart", { day: dayName, number: index + 1 })}
									</label>
									<input
										id={`${id}-${day}-${String(index)}-start`}
										type="time"
										value={period.start}
										onChange={(event) => {
											setPeriod(index, { ...period, start: event.target.value });
										}}
										className={cn(FIELD, "w-32 tabular-nums")}
									/>
									<span aria-hidden="true">–</span>
									<label htmlFor={`${id}-${day}-${String(index)}-end`} className="sr-only">
										{t("applications.periodEnd", { day: dayName, number: index + 1 })}
									</label>
									<input
										id={`${id}-${day}-${String(index)}-end`}
										type="time"
										value={period.end}
										onChange={(event) => {
											setPeriod(index, { ...period, end: event.target.value });
										}}
										className={cn(FIELD, "w-32 tabular-nums")}
									/>
									{isWholePeriod(period) && period.end <= period.start && (
										<span className="text-muted-foreground text-xs">{t("applications.nextDay")}</span>
									)}
									<Button
										variant="ghost"
										aria-label={t("applications.removePeriod", { day: dayName, number: index + 1 })}
										onClick={() => {
											onChange(withoutPeriod(week, day, index));
										}}
									>
										<Trash2 size={15} aria-hidden="true" />
									</Button>
								</div>
							))}
						</div>
						<Button
							variant="ghost"
							className="self-start"
							disabled={next === null || periods.length >= APPLICATION_LIMITS.periodsPerDay}
							onClick={() => {
								if (next !== null) onChange(withPeriod(week, day, next));
							}}
						>
							<Plus size={15} aria-hidden="true" />
							{t("applications.addPeriod", { day: dayName })}
						</Button>
					</li>
				);
			})}
		</ul>
	);
}
