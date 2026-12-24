import { EMPTY_WEEK, WEEKDAYS, type Weekday, type WeeklyAvailability } from "@testify/shared";
import { Clock, Copy, Eraser, Grid3x3 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/primitives";
import { WEEKDAY_LABEL } from "@/features/applications/applications.utils";
import { copiedToEveryDay, hoursText, onlyBlocks, withBlocks } from "@/features/applications/availability.utils";
import { AvailabilityGrid } from "@/features/applications/components/AvailabilityGrid";
import { ExactTimes } from "@/features/applications/components/ExactTimes";
import { ZoneLine } from "@/features/applications/components/ZoneLine";

const WORKDAYS = WEEKDAYS.slice(0, 5);
const WEEKEND = WEEKDAYS.slice(5);

/** A week somebody is usually around: tapped in parts of the day, or set to the minute by whoever asks to. */
export function AvailabilityEditor({
	id,
	label,
	week,
	onChange,
	zone,
	onZone,
	empty,
}: {
	id: string;
	label: string;
	week: WeeklyAvailability;
	onChange: (week: WeeklyAvailability) => void;
	zone: string;
	onZone: (zone: string) => void;
	/** Said while nothing is marked; the applicant's own words when left out. */
	empty?: string;
}): React.JSX.Element {
	const { t } = useTranslation();
	const [exact, setExact] = useState(() => !onlyBlocks(week));
	const [touched, setTouched] = useState<Weekday | null>(null);
	const hours = hoursText(week, t);
	const copyable =
		touched !== null && week[touched].length > 0 ? touched : (WEEKDAYS.find((day) => week[day].length > 0) ?? null);

	return (
		<div className="flex flex-col gap-3">
			<ZoneLine zone={zone} onChange={onZone} />

			<div className="flex flex-wrap gap-2">
				<Button
					variant="secondary"
					onClick={() => {
						onChange(withBlocks(week, WORKDAYS, ["evening"]));
					}}
				>
					{t("applications.quickEvenings")}
				</Button>
				<Button
					variant="secondary"
					onClick={() => {
						onChange(withBlocks(week, WEEKEND, ["morning", "afternoon", "evening"]));
					}}
				>
					{t("applications.quickWeekends")}
				</Button>
				{copyable !== null && (
					<>
						<Button
							variant="secondary"
							onClick={() => {
								onChange(copiedToEveryDay(week, copyable));
							}}
						>
							<Copy size={15} aria-hidden="true" />
							{t("applications.quickCopy", { day: t(WEEKDAY_LABEL[copyable]) })}
						</Button>
						<Button
							variant="ghost"
							onClick={() => {
								onChange(EMPTY_WEEK);
							}}
						>
							<Eraser size={15} aria-hidden="true" />
							{t("applications.quickClear")}
						</Button>
					</>
				)}
			</div>

			{exact ? (
				<ExactTimes id={id} week={week} onChange={onChange} />
			) : (
				<AvailabilityGrid
					label={label}
					week={week}
					onChange={(next, day) => {
						setTouched(day);
						onChange(next);
					}}
				/>
			)}

			<p className="text-sm font-medium" aria-live="polite">
				{hours ?? empty ?? t("applications.hoursNone")}
			</p>

			<div>
				<Button
					variant="ghost"
					onClick={() => {
						setExact(!exact);
					}}
				>
					{exact ? <Grid3x3 size={15} aria-hidden="true" /> : <Clock size={15} aria-hidden="true" />}
					{exact ? t("applications.useGrid") : t("applications.useExact")}
				</Button>
			</div>
		</div>
	);
}
