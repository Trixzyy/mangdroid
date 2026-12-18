import { shiftAvailability, WEEKDAYS, type WeeklyAvailability } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { WEEKDAY_LABEL } from "@/features/applications/applications.utils";

/** A week written in the applicant's zone, read in the reader's, with both zones named. */
export function AvailabilityView({
	week,
	from,
	to,
}: {
	week: WeeklyAvailability;
	from: string;
	to: string;
}): React.JSX.Element {
	const { t } = useTranslation();
	const shifted = shiftAvailability(week, from, to);

	return (
		<div className="flex flex-col gap-2">
			<p className="text-muted-foreground text-xs">
				{from === to ? t("applications.zoneSame", { zone: to }) : t("applications.zoneShifted", { from, to })}
			</p>
			{shifted.length === 0 ? (
				<p className="text-sm">{t("applications.noTimes")}</p>
			) : (
				<dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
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
			)}
		</div>
	);
}
