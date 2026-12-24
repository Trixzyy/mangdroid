import { type CoverHours, shiftAvailability, WEEKDAYS, weekFromSpans, type WeeklyAvailability } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { ChartReadout } from "@/components/primitives";
import { WEEKDAY_LABEL } from "@/features/applications/applications.utils";
import { coverage, type HourCell, hourCells, hoursText, spansInZone } from "@/features/applications/availability.utils";
import { type TranslationKey } from "@/i18n";
import { cn } from "@/lib/cn";
import { weekdayName } from "@/lib/datetime";
import { formatNumber, formatUnit } from "@/lib/intl";

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const MARKED = new Set([0, 6, 12, 18]);

const FILL: Readonly<Record<HourCell["free"], string>> = { none: "bg-muted", some: "bg-primary/45", all: "bg-primary" };

const SAID: Readonly<Record<HourCell["free"], TranslationKey>> = {
	none: "applications.cellAway",
	some: "applications.cellPartly",
	all: "applications.cellAround",
};

const EDGE = "ring-foreground/70 ring-1 ring-inset";

const hours = (value: number): string => formatUnit(value, "hour", { digits: 1, display: "long" });

/** A week written in the applicant's zone, drawn in the reader's, over the hours the team wants covered. */
export function AvailabilityView({
	week,
	from,
	to,
	cover = null,
}: {
	week: WeeklyAvailability;
	from: string;
	to: string;
	cover?: CoverHours | null;
}): React.JSX.Element {
	const { t } = useTranslation();
	const shifted = shiftAvailability(week, from, to);
	const free = spansInZone(week, from, to);
	const wanted = cover === null ? [] : spansInZone(cover.week, cover.timezone, to);
	const covered = coverage(free, wanted);

	if (shifted.length === 0) return <p className="text-sm">{t("applications.noTimes")}</p>;

	const cells = hourCells(free, wanted);

	return (
		<figure className="flex max-w-xl flex-col gap-2">
			<p className="text-sm font-medium">{hoursText(weekFromSpans(free), t)}</p>
			<ChartReadout
				label={t("applications.weekChart")}
				columns={HOURS.length}
				slide
				className="grid grid-cols-[2.75rem_repeat(24,minmax(0,1fr))] gap-px text-xs"
			>
				{WEEKDAYS.map((day, row) => (
					<div key={day} className="contents">
						<span className="text-muted-foreground self-center">{weekdayName(row + 1)}</span>
						{HOURS.map((hour) => {
							const cell = cells[row * HOURS.length + hour];
							if (cell === undefined) return null;
							const said = [
								`${weekdayName(row + 1)} ${String(hour).padStart(2, "0")}:00`,
								t(SAID[cell.free]),
								...(cell.wanted ? [t("applications.cellWanted")] : []),
							].join(" · ");
							return (
								<span
									key={hour}
									data-readout={said}
									className={cn("rounded-chip h-4", FILL[cell.free], cell.wanted && EDGE)}
								/>
							);
						})}
					</div>
				))}
				<span />
				{HOURS.map((hour) => (
					<span key={hour} className="text-muted-foreground text-center whitespace-nowrap">
						{MARKED.has(hour) ? formatNumber(hour) : ""}
					</span>
				))}
			</ChartReadout>

			<p aria-hidden="true" className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs">
				<span className="inline-flex items-center gap-2">
					<span className="bg-primary rounded-chip size-3" />
					{t("applications.cellAround")}
				</span>
				{covered !== null && (
					<span className="inline-flex items-center gap-2">
						<span className={cn("bg-muted rounded-chip size-3", EDGE)} />
						{t("applications.cellWanted")}
					</span>
				)}
			</p>

			<figcaption className="flex flex-col gap-1 text-sm">
				{covered !== null && (
					<span>
						{t("applications.covers", {
							covered: formatNumber(Math.round(covered.covered * 10) / 10),
							wanted: hours(covered.wanted),
						})}
					</span>
				)}
				<span className="text-muted-foreground text-xs">
					{from === to ? t("applications.zoneSame", { zone: to }) : t("applications.zoneShifted", { from, to })}
				</span>
			</figcaption>

			<details className="text-sm">
				<summary className="text-muted-foreground cursor-pointer">{t("applications.exactTimes")}</summary>
				<dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
					{WEEKDAYS.filter((day) => shifted.some((period) => period.day === day)).map((day) => (
						<div key={day} className="contents">
							<dt className="font-medium">{t(WEEKDAY_LABEL[day])}</dt>
							<dd className="tabular-nums">
								{shifted
									.filter((period) => period.day === day)
									.map((period) => t("applications.period", { start: period.start, end: period.end }))
									.join(t("common.listSeparator"))}
							</dd>
						</div>
					))}
				</dl>
			</details>
		</figure>
	);
}
