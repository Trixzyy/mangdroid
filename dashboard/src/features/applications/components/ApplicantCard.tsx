import { type ApplicationDetail } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { Avatar, Card } from "@/components/primitives";
import { EligibilityList } from "@/features/applications/components/EligibilityList";
import { shortDate, timeInZone } from "@/lib/datetime";
import { formatNumber } from "@/lib/intl";

/** Who is asking, in one strip above their answers. */
export function ApplicantCard({ detail }: { detail: ApplicationDetail }): React.JSX.Element {
	const { t } = useTranslation();
	const { applicant, eligibility } = detail;
	const unmet = eligibility.checks.filter((check) => check.state === "fail" || check.state === "unknown").length;

	const facts = [
		{
			label: t("applications.joined"),
			value:
				applicant.inServer && applicant.joinedAt !== null
					? shortDate(applicant.joinedAt)
					: t("applications.notInServer"),
		},
		{ label: t("applications.accountCreated"), value: shortDate(applicant.accountCreatedAt) },
		...(applicant.level === null ? [] : [{ label: t("applications.level"), value: formatNumber(applicant.level) }]),
		{
			label: t("applications.zoneLabel"),
			value: t("applications.zoneNow", { zone: detail.timezone, time: timeInZone(detail.timezone) }),
		},
		...(detail.ageConfirmed ? [{ label: t("applications.age"), value: t("applications.ageConfirmed") }] : []),
	];

	return (
		<section aria-label={t("applications.applicant")}>
			<Card className="flex flex-col gap-4">
				<div className="flex items-center gap-3">
					<Avatar name={detail.username} url={detail.avatarUrl} seed={detail.userId} />
					<span className="min-w-0 font-medium wrap-anywhere">
						{detail.username}
						<span className="text-muted-foreground block text-xs font-normal tabular-nums">{detail.userId}</span>
					</span>
				</div>
				<dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 [&>*]:min-w-0">
					{facts.map(({ label, value }) => (
						<div key={label}>
							<dt className="text-muted-foreground text-xs">{label}</dt>
							<dd className="text-sm wrap-anywhere">{value}</dd>
						</div>
					))}
				</dl>
				{eligibility.checks.length > 0 && (
					<details open={unmet > 0}>
						<summary className="text-muted-foreground cursor-pointer py-1 text-sm">
							{unmet === 0 ? t("applications.rulesMet") : t("applications.rulesUnmet", { count: unmet })}
						</summary>
						<div className="mt-3">
							<EligibilityList checks={eligibility.checks} label={t("applications.eligibilityAtSending")} />
						</div>
					</details>
				)}
			</Card>
		</section>
	);
}
