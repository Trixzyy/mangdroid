import { useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, SELECT } from "@/components/form";
import { INLINE_TARGET } from "@/components/primitives/targetStyles";
import { zoneCity, zonesByRegion } from "@/features/applications/availability.utils";
import { cn } from "@/lib/cn";
import { timeInZone } from "@/lib/datetime";

/** The zone the times are in, as a guess to glance at, with a list to pick another from only when it is wrong. */
export function ZoneLine({ zone, onChange }: { zone: string; onChange: (zone: string) => void }): React.JSX.Element {
	const { t } = useTranslation();
	const id = useId();
	const [changing, setChanging] = useState(false);

	return (
		<div className="flex flex-col gap-2">
			<p className="text-muted-foreground text-sm">
				{t("applications.zoneGuess", { city: zoneCity(zone), time: timeInZone(zone) })}{" "}
				<button
					type="button"
					aria-expanded={changing}
					aria-controls={id}
					onClick={() => {
						setChanging(!changing);
					}}
					className={cn(INLINE_TARGET, "text-accent underline")}
				>
					{changing ? t("applications.zoneDone") : t("applications.zoneChange")}
				</button>
			</p>
			<div id={id} hidden={!changing}>
				{changing && <ZoneSelect id={`${id}-zone`} zone={zone} onChange={onChange} />}
			</div>
		</div>
	);
}

function ZoneSelect({
	id,
	zone,
	onChange,
}: {
	id: string;
	zone: string;
	onChange: (zone: string) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const regions = useMemo(() => zonesByRegion(zone), [zone]);

	return (
		<Field label={t("applications.zone")} hint={t("applications.zoneHint")} htmlFor={id}>
			<select
				id={id}
				autoFocus
				className={cn(SELECT, "max-w-80")}
				value={zone}
				onChange={(event) => {
					onChange(event.target.value);
				}}
			>
				{regions.map(({ region, zones }) => (
					<optgroup key={region} label={region}>
						{zones.map((each) => (
							<option key={each} value={each}>
								{zoneCity(each)}
							</option>
						))}
					</optgroup>
				))}
			</select>
		</Field>
	);
}
