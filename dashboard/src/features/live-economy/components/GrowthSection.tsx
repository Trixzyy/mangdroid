import { GROWTH_WINDOWS, type GrowthWindow, LIVE_ECONOMY, type LiveEconomy } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { Card, SectionHeading, SegmentedControl } from "@/components/primitives";
import { SeriesChart } from "@/features/live-economy/components/SeriesChart";
import { type TranslationKey } from "@/i18n";
import { dateAndTime, dayAndMonth, timeOfDay } from "@/lib/datetime";
import { formatNumber } from "@/lib/intl";

const WINDOW_LABELS: Record<GrowthWindow, TranslationKey> = {
	day: "liveEconomy.windowDay",
	week: "liveEconomy.windowWeek",
	month: "liveEconomy.windowMonth",
};

export function GrowthSection({
	economy,
	window,
	onWindow,
}: {
	economy: LiveEconomy;
	window: GrowthWindow;
	onWindow: (window: GrowthWindow) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const { growth } = economy;
	const first = growth[0]?.at ?? "";
	const counted = growth.flatMap(({ value }) => (value === null ? [] : [value]));
	const few = economy.now.accounts < LIVE_ECONOMY.leastAccounts;

	return (
		<section aria-labelledby="live-growth" className="flex flex-col gap-3">
			<div className="flex flex-wrap items-end justify-between gap-3">
				<SectionHeading as="h2" id="live-growth">
					{t("liveEconomy.growthTitle")}
				</SectionHeading>
				<SegmentedControl
					label={t("liveEconomy.windowLabel")}
					segments={GROWTH_WINDOWS.map((value) => ({ value, label: t(WINDOW_LABELS[value]) }))}
					value={window}
					onChange={onWindow}
				/>
			</div>
			<p className="text-muted-foreground max-w-prose text-sm">{t("liveEconomy.growthBody")}</p>
			<Card className="flex flex-col gap-2">
				{growth.length < 2 ? (
					<p className="text-muted-foreground text-sm">
						{t(few ? "liveEconomy.growthFew" : "liveEconomy.growthLater")}
					</p>
				) : (
					<>
						<SeriesChart
							label={t("liveEconomy.growthTitle")}
							kind="line"
							className="h-48"
							points={growth.map(({ at, value }, index) => ({
								key: at,
								label: index === growth.length - 1 ? t("liveEconomy.now") : dateAndTime(at),
								value,
							}))}
							ends={[
								economy.window === "day" ? timeOfDay(first) : dayAndMonth(first.slice(0, 10)),
								t("liveEconomy.now"),
							]}
						/>
						<p className="text-muted-foreground text-xs">
							{t("money.lowHigh", {
								low: formatNumber(Math.min(...counted)),
								high: formatNumber(Math.max(...counted)),
							})}
						</p>
					</>
				)}
			</Card>
		</section>
	);
}
