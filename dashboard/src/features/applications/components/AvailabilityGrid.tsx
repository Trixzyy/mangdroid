import { WEEKDAYS, type Weekday, type WeeklyAvailability } from "@testify/shared";
import { Check, Minus, Moon, Sun, Sunrise, Sunset } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { nextCell } from "@/components/primitives/ChartReadout";
import { WEEKDAY_LABEL } from "@/features/applications/applications.utils";
import {
	type Block,
	BLOCK_LABEL,
	BLOCKS,
	blockState,
	type BlockState,
	blockTimes,
	toggledBlock,
} from "@/features/applications/availability.utils";
import { cn } from "@/lib/cn";
import { weekdayName } from "@/lib/datetime";

const BLOCK_ICON = { morning: Sunrise, afternoon: Sun, evening: Sunset, late: Moon } as const;

const CELL: Readonly<Record<BlockState, string>> = {
	on: "bg-primary text-primary-foreground border-primary",
	part: "bg-accent-wash text-accent border-accent",
	off: "bg-muted border-border hover:border-input",
};

const PRESSED = { on: true, part: "mixed", off: false } as const;

/** Seven days by four parts of the day, one tap each; one stop for the Tab key, with the arrows moving inside it. */
export function AvailabilityGrid({
	label,
	week,
	onChange,
}: {
	label: string;
	week: WeeklyAvailability;
	onChange: (week: WeeklyAvailability, day: Weekday) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const [at, setAt] = useState(0);
	const cells = useRef<(HTMLButtonElement | null)[]>([]);

	const onKeyDown = (event: React.KeyboardEvent): void => {
		const next = nextCell({ at, count: WEEKDAYS.length * BLOCKS.length, columns: BLOCKS.length, key: event.key });
		if (next === null) return;
		event.preventDefault();
		setAt(next);
		cells.current[next]?.focus();
	};

	const cellName = (day: Weekday, block: Block): string =>
		t("applications.blockCell", { day: t(WEEKDAY_LABEL[day]), block: t(BLOCK_LABEL[block]), ...blockTimes(block) });

	return (
		<table role="grid" aria-label={label} onKeyDown={onKeyDown} className="w-full max-w-lg table-fixed">
			<thead>
				<tr>
					<td className="w-10" />
					{BLOCKS.map((block) => {
						const Icon = BLOCK_ICON[block];
						const { start, end } = blockTimes(block);
						return (
							<th key={block} scope="col" className="p-0.5 pb-1 text-center align-top text-xs font-medium">
								<Icon size={16} aria-hidden="true" className="text-muted-foreground mx-auto mb-0.5" />
								<span className="block wrap-normal hyphens-auto max-[22rem]:sr-only">{t(BLOCK_LABEL[block])}</span>
								<span className="text-muted-foreground block font-normal tabular-nums">
									{t("applications.period", { start: start.slice(0, 2), end: end.slice(0, 2) })}
								</span>
							</th>
						);
					})}
				</tr>
			</thead>
			<tbody>
				{WEEKDAYS.map((day, row) => (
					<tr key={day}>
						<th scope="row" className="text-left text-sm font-medium">
							<span aria-hidden="true">{weekdayName(row + 1)}</span>
							<span className="sr-only">{t(WEEKDAY_LABEL[day])}</span>
						</th>
						{BLOCKS.map((block, column) => {
							const index = row * BLOCKS.length + column;
							const state = blockState(week, day, block);
							return (
								<td key={block} className="p-0.5">
									<button
										ref={(node) => {
											cells.current[index] = node;
										}}
										type="button"
										aria-label={cellName(day, block)}
										aria-pressed={PRESSED[state]}
										tabIndex={index === at ? 0 : -1}
										onFocus={() => {
											setAt(index);
										}}
										onClick={() => {
											onChange(toggledBlock(week, day, block), day);
										}}
										className={cn(
											"rounded-field flex min-h-11 w-full items-center justify-center border",
											"transition-colors duration-150",
											CELL[state],
										)}
									>
										{state === "on" && <Check size={18} aria-hidden="true" />}
										{state === "part" && <Minus size={18} aria-hidden="true" />}
									</button>
								</td>
							);
						})}
					</tr>
				))}
			</tbody>
		</table>
	);
}
