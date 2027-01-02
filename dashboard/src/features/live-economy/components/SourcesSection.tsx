import { LIVE_ECONOMY, type LiveDay, type LiveEconomy, type LiveSource } from "@testify/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Card, SectionHeading, SegmentedControl, UsageBars } from "@/components/primitives";
import { SOURCE_LABELS } from "@/features/money/money.labels";
import { type TranslationKey } from "@/i18n";
import { calendarDate } from "@/lib/datetime";
import { formatNumber, formatPercent } from "@/lib/intl";

const PERIODS = ["latest", "week", "month"] as const;

type Period = (typeof PERIODS)[number];

const PERIOD_LABELS: Record<Period, TranslationKey> = {
	latest: "liveEconomy.latestDay",
	week: "liveEconomy.windowWeek",
	month: "liveEconomy.windowMonth",
};

const PERIOD_DAYS: Record<Period, number> = { latest: 1, week: 7, month: 30 };

const SIDES: readonly { of: "earnedFrom" | "spentOn"; name: TranslationKey; empty: TranslationKey }[] = [
	{ of: "earnedFrom", name: "liveEconomy.cameFrom", empty: "money.noneIn" },
	{ of: "spentOn", name: "liveEconomy.spentOn", empty: "money.noneOut" },
];

function addedUp(daily: readonly LiveDay[], of: "earnedFrom" | "spentOn"): LiveSource[] {
	const sums = new Map<string, number>();
	for (const { source, amount } of daily.flatMap((day) => day[of])) sums.set(source, (sums.get(source) ?? 0) + amount);
	return [...sums]
		.map(([source, amount]) => ({ source, amount }))
		.filter(({ amount }) => amount > 0)
		.sort((one, other) => other.amount - one.amount);
}

export function SourcesSection({ economy }: { economy: LiveEconomy }): React.JSX.Element {
	const { t } = useTranslation();
	const [period, setPeriod] = useState<Period>("latest");
	const days = economy.daily.slice(-PERIOD_DAYS[period]);
	const few = economy.now.accounts < LIVE_ECONOMY.leastAccounts;
	const reopened = days.find(({ day }) => day === economy.openedOn);
	const latest = days.at(-1);

	return (
		<section aria-labelledby="live-sources" className="flex flex-col gap-3">
			<div className="flex flex-wrap items-end justify-between gap-3">
				<SectionHeading as="h2" id="live-sources">
					{t("liveEconomy.sourcesTitle")}
				</SectionHeading>
				{!few && days.length > 0 && (
					<SegmentedControl
						label={t("liveEconomy.windowLabel")}
						segments={PERIODS.map((value) => ({ value, label: t(PERIOD_LABELS[value]) }))}
						value={period}
						onChange={setPeriod}
					/>
				)}
			</div>
			<p className="text-muted-foreground max-w-prose text-sm">{t("liveEconomy.sourcesBody")}</p>
			{few || latest === undefined ? (
				<Card>
					<p className="text-muted-foreground text-sm">{t(few ? "liveEconomy.sourcesFew" : "liveEconomy.noDays")}</p>
				</Card>
			) : (
				<>
					{period === "latest" && <p className="text-sm font-medium">{calendarDate(latest.day)}</p>}
					{reopened !== undefined && (
						<p className="max-w-prose text-sm">
							{t("liveEconomy.sourcesRestarted", { day: calendarDate(reopened.day) })}
						</p>
					)}
					<div className="grid items-start gap-4 lg:grid-cols-2 [&>*]:min-w-0">
						{SIDES.map(({ of, name, empty }) => (
							<Sources key={of} name={t(name)} empty={t(empty)} rows={addedUp(days, of)} />
						))}
					</div>
				</>
			)}
		</section>
	);
}

function Sources({ name, empty, rows }: { name: string; empty: string; rows: LiveSource[] }): React.JSX.Element {
	const { t } = useTranslation();
	const total = rows.reduce((sum, { amount }) => sum + amount, 0);

	return (
		<Card className="flex flex-col gap-3">
			<div>
				<h3 className="text-sm font-semibold">{name}</h3>
				<p className="text-muted-foreground text-sm tabular-nums">
					{t("liveEconomy.total", { total: formatNumber(total) })}
				</p>
			</div>
			<UsageBars
				empty={empty}
				rows={rows.map(({ source, amount }) => {
					const label = SOURCE_LABELS[source];
					return {
						id: source,
						label: label === undefined ? source : t(label),
						sub: formatPercent(amount, total),
						count: amount,
					};
				})}
			/>
		</Card>
	);
}
