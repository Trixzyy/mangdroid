import { MONEY_MEASURES, type MoneyMeasure, type MoneyReport } from "@testify/shared";
import { House, type LucideIcon, Vault, Wallet } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Card, SectionHeading } from "@/components/primitives";
import { TrendChart } from "@/features/money/components/TrendChart";
import { MEASURE_LABELS } from "@/features/money/money.labels";
import { calendarDate } from "@/lib/datetime";
import { formatChange, formatNumber } from "@/lib/intl";

const ICONS: Record<MoneyMeasure, LucideIcon> = { liquid: Wallet, held: Vault, property: House };

export function HoldingsSection({ report }: { report: MoneyReport }): React.JSX.Element {
	const { t } = useTranslation();
	const { latest, daily } = report;
	const first = daily.find(({ count }) => count !== null)?.count ?? null;

	return (
		<section aria-labelledby="money-holds" className="flex flex-col gap-3">
			<SectionHeading as="h2" id="money-holds">
				{t("money.holdsTitle")}
			</SectionHeading>
			<div className="grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
				{MONEY_MEASURES.map((measure) => {
					const Icon = ICONS[measure];
					const { name, hint } = MEASURE_LABELS[measure];
					return (
						<Card key={measure} className="flex flex-col justify-between gap-4">
							<div className="flex flex-col gap-1">
								<h3 className="flex items-center gap-2 text-sm font-medium">
									<Icon size={16} aria-hidden="true" className="text-hue-amber shrink-0" />
									{t(name)}
								</h3>
								<p className="text-[1.625rem] leading-tight font-semibold tabular-nums wrap-anywhere">
									{latest === null ? t("money.notCounted") : formatNumber(latest.figures[measure])}
								</p>
								{latest !== null && first !== null && first.day < latest.day && (
									<p className="text-muted-foreground text-sm">
										{t("money.changeSince", {
											change: formatChange(latest.figures[measure] - first.figures[measure]),
											day: calendarDate(first.day),
										})}
									</p>
								)}
								<p className="text-muted-foreground text-sm">{t(hint)}</p>
							</div>
							<TrendChart daily={daily} measure={measure} />
						</Card>
					);
				})}
			</div>
		</section>
	);
}
