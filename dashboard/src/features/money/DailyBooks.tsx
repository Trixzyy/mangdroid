import { MONEY_WINDOWS, type MoneyWindow } from "@testify/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ErrorState } from "@/app/ErrorState";
import { Card, Disclosure, SegmentedControl, Skeleton } from "@/components/primitives";
import { BooksSection } from "@/features/money/components/BooksSection";
import { FlowsSection } from "@/features/money/components/FlowsSection";
import { HistorySection } from "@/features/money/components/HistorySection";
import { MONEY_WINDOW_LABELS } from "@/features/money/money.labels";
import { totalOf } from "@/features/money/money.utils";
import { useMoney } from "@/features/money/useMoney";
import { calendarDate } from "@/lib/datetime";
import { formatNumber } from "@/lib/intl";
import { currentData } from "@/lib/queries";

/** The finished days behind the live figures, folded away because most people come for what is happening now. */
export function DailyBooks({ guildId }: { guildId: string }): React.JSX.Element {
	const { t } = useTranslation();
	const [days, setDays] = useState<MoneyWindow>(30);
	const money = useMoney(guildId, days);
	const report = currentData(money);

	return (
		<Disclosure label={t("liveEconomy.booksTitle")} defaultOpen={false}>
			{money.isError ? (
				<ErrorState as="h2" error={money.error} onRetry={() => void money.refetch()} />
			) : report === undefined ? (
				<Skeleton className="h-48 w-full" />
			) : report.latest === null && report.daily.length === 0 ? (
				<Card>
					<p className="text-muted-foreground text-sm">{t("money.emptyBody")}</p>
				</Card>
			) : (
				<div className="flex flex-col gap-6">
					<div className="flex flex-wrap items-center justify-between gap-3">
						<p className="max-w-prose text-sm">
							{report.latest === null
								? t("money.emptyBody")
								: t("money.summary", {
										total: formatNumber(totalOf(report.latest)),
										day: calendarDate(report.latest.day),
									})}
						</p>
						<SegmentedControl
							label={t("money.windowLabel")}
							segments={MONEY_WINDOWS.map((value) => ({ value, label: t(MONEY_WINDOW_LABELS[value]) }))}
							value={days}
							onChange={setDays}
						/>
					</div>
					<BooksSection report={report} />
					<FlowsSection daily={report.daily} />
					<HistorySection report={report} />
				</div>
			)}
		</Disclosure>
	);
}
