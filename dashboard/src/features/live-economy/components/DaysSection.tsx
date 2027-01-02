import { type LiveDay } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { Card, SectionHeading } from "@/components/primitives";
import { SeriesChart } from "@/features/live-economy/components/SeriesChart";
import { type TranslationKey } from "@/i18n";
import { calendarDate, dayAndMonth } from "@/lib/datetime";
import { formatNumber } from "@/lib/intl";

const MEASURES: readonly { of: "earned" | "spent" | "between"; name: TranslationKey }[] = [
	{ of: "earned", name: "liveEconomy.earned" },
	{ of: "spent", name: "liveEconomy.spent" },
	{ of: "between", name: "liveEconomy.between" },
];

export function DaysSection({ daily }: { daily: LiveDay[] }): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<section aria-labelledby="live-days" className="flex flex-col gap-3">
			<SectionHeading as="h2" id="live-days">
				{t("liveEconomy.perDayTitle")}
			</SectionHeading>
			<p className="text-muted-foreground max-w-prose text-sm">{t("liveEconomy.perDayBody")}</p>
			{daily.length === 0 ? (
				<Card>
					<p className="text-muted-foreground text-sm">{t("liveEconomy.noDays")}</p>
				</Card>
			) : (
				<div className="grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
					{MEASURES.map(({ of, name }) => (
						<Card key={of} className="flex flex-col gap-4">
							<div>
								<h3 className="text-sm font-medium">{t(name)}</h3>
								<p className="text-muted-foreground text-sm tabular-nums">
									{t("liveEconomy.total", { total: formatNumber(daily.reduce((sum, day) => sum + day[of], 0)) })}
								</p>
							</div>
							<SeriesChart
								label={t(name)}
								kind="bars"
								points={daily.map((day) => ({ key: day.day, label: calendarDate(day.day), value: day[of] }))}
								ends={[dayAndMonth(daily[0]?.day ?? ""), dayAndMonth(daily.at(-1)?.day ?? "")]}
							/>
						</Card>
					))}
				</div>
			)}
		</section>
	);
}
