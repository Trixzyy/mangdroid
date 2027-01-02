import { MONEY_WINDOWS, type MoneyWindow } from "@testify/shared";
import { Landmark } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { Card, EmptyState, PageHeader, SegmentedControl, Skeleton, Summary } from "@/components/primitives";
import { useGuildOverview } from "@/features/guild-overview/useGuildOverview";
import { BooksSection } from "@/features/money/components/BooksSection";
import { FlowsSection } from "@/features/money/components/FlowsSection";
import { HistorySection } from "@/features/money/components/HistorySection";
import { HoldingsSection } from "@/features/money/components/HoldingsSection";
import { MONEY_WINDOW_LABELS } from "@/features/money/money.labels";
import { totalOf } from "@/features/money/money.utils";
import { useMoney } from "@/features/money/useMoney";
import { usePageTitle } from "@/hooks/usePageTitle";
import { calendarDate } from "@/lib/datetime";
import { formatNumber } from "@/lib/intl";
import { currentData } from "@/lib/queries";

export function MoneyPage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "" } = useParams();
	const overview = useGuildOverview(guildId);
	const [days, setDays] = useState<MoneyWindow>(30);
	const money = useMoney(guildId, days);

	usePageTitle(t("money.title"), overview.data?.name);

	const report = currentData(money);
	const empty = report?.latest === null && report.daily.length === 0;

	return (
		<>
			<PageHeader
				server={overview.data}
				title={t("money.title")}
				subtitle={t("money.subtitle")}
				action={
					empty ? undefined : (
						<SegmentedControl
							label={t("money.windowLabel")}
							segments={MONEY_WINDOWS.map((value) => ({ value, label: t(MONEY_WINDOW_LABELS[value]) }))}
							value={days}
							onChange={setDays}
						/>
					)
				}
			/>
			{money.isError ? (
				<ErrorState as="h2" error={money.error} onRetry={() => void money.refetch()} />
			) : report === undefined ? (
				<Skeleton className="h-96 w-full" />
			) : empty ? (
				<Card>
					<EmptyState icon={<Landmark size={20} />} title={t("money.emptyTitle")} body={t("money.emptyBody")} />
				</Card>
			) : (
				<>
					<Summary>
						{report.latest === null
							? t("money.emptyBody")
							: t("money.summary", {
									total: formatNumber(totalOf(report.latest)),
									day: calendarDate(report.latest.day),
								})}
					</Summary>
					{report.openedOn !== null && (
						<p className="text-muted-foreground max-w-prose text-sm">
							{t("money.restarted", { day: calendarDate(report.openedOn) })}
						</p>
					)}
					<HoldingsSection report={report} />
					<BooksSection report={report} />
					<FlowsSection daily={report.daily} />
					<HistorySection report={report} />
				</>
			)}
		</>
	);
}
