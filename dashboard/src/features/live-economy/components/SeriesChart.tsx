import { useTranslation } from "react-i18next";
import { ChartReadout } from "@/components/primitives";
import { barWidth } from "@/components/primitives/UsageBars";
import { placed, trendPath } from "@/features/money/money.utils";
import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/intl";

export interface SeriesPoint {
	key: string;
	label: string;
	value: number | null;
}

/** One line of figures over time, or a bar for each, read by hover, touch or the arrow keys. */
export function SeriesChart({
	label,
	points,
	ends,
	kind,
	className,
}: {
	label: string;
	points: readonly SeriesPoint[];
	/** What stands under the first and the last point. */
	ends: [string, string];
	kind: "line" | "bars";
	className?: string;
}): React.JSX.Element {
	const { t } = useTranslation();
	const marks = placed(points.map(({ value }) => value));
	const most = Math.max(0, ...points.map(({ value }) => value ?? 0));
	const alone = (index: number): boolean =>
		[index - 1, index + 1].every((beside) => typeof marks[beside]?.y !== "number");
	const spoken = ({ label: when, value }: SeriesPoint): string =>
		value === null ? t("liveEconomy.notCounted", { when }) : `${when}: ${formatNumber(value)}`;

	return (
		<figure className="flex flex-col gap-2">
			<div className="relative">
				<ChartReadout label={label} column slide className={cn("border-border flex h-28 border-b", className)}>
					{points.map((point, index) => {
						const y = marks[index]?.y ?? null;
						return (
							<span
								key={point.key}
								data-readout={spoken(point)}
								className="group hover:bg-muted data-active:bg-muted relative flex-1"
							>
								{kind === "bars" ? (
									<span
										className="bg-accent absolute inset-x-[15%] bottom-0 mx-auto max-w-10 rounded-t-chip"
										style={{ height: `${String(barWidth(point.value ?? 0, most))}%` }}
									/>
								) : (
									y !== null && (
										<span
											className={cn(
												"bg-accent absolute left-1/2 size-2 -translate-x-1/2 translate-y-1/2 rounded-full",
												!alone(index) &&
													index !== points.length - 1 &&
													"opacity-0 group-hover:opacity-100 group-data-active:opacity-100",
											)}
											style={{ bottom: `${String(y)}%` }}
										/>
									)
								)}
							</span>
						);
					})}
				</ChartReadout>
				{kind === "line" && (
					<svg
						viewBox="0 0 100 100"
						preserveAspectRatio="none"
						aria-hidden="true"
						className="text-accent pointer-events-none absolute inset-0 h-full w-full"
					>
						<path
							d={trendPath(marks)}
							fill="none"
							stroke="currentColor"
							strokeWidth={2}
							strokeLinejoin="round"
							strokeLinecap="round"
							vectorEffect="non-scaling-stroke"
						/>
					</svg>
				)}
			</div>
			<div className="text-muted-foreground flex justify-between text-xs" aria-hidden="true">
				<span>{ends[0]}</span>
				{points.length > 1 && <span>{ends[1]}</span>}
			</div>
			<figcaption className="sr-only">
				<ul>
					{points.map((point) => (
						<li key={point.key}>{spoken(point)}</li>
					))}
				</ul>
			</figcaption>
		</figure>
	);
}
