import { type ApplicationSettings, type ApplicationSettingsPatch } from "@testify/shared";
import { type TFunction } from "i18next";
import { ClipboardList, Gavel, ListChecks, Settings2, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useParams, useSearchParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { Refusal, SavingIndicator, savingStateOf } from "@/components/form";
import { PageHeader, Skeleton, Summary, TabBar, TabContent, type TabDefinition } from "@/components/primitives";
import { EligibilityTab } from "@/features/applications/settings/EligibilityTab";
import { GeneralTab } from "@/features/applications/settings/GeneralTab";
import { QuestionsTab } from "@/features/applications/settings/QuestionsTab";
import { ReviewTab } from "@/features/applications/settings/ReviewTab";
import { useApplicationSettings, useSaveApplicationSettings } from "@/features/applications/useApplications";
import { useGuildOverview } from "@/features/guild-overview/useGuildOverview";
import { useChannels, useRoles } from "@/features/levelling/useLevelling";
import { usePageTitle } from "@/hooks/usePageTitle";

const TABS = ["general", "questions", "eligibility", "review"] as const;

type Tab = (typeof TABS)[number];

const TAB_DEFINITIONS: readonly TabDefinition<Tab>[] = [
	{ key: "general", label: "applications.tabGeneral", icon: Settings2 },
	{ key: "questions", label: "applications.tabQuestions", icon: ListChecks },
	{ key: "eligibility", label: "applications.tabEligibility", icon: ShieldCheck },
	{ key: "review", label: "applications.tabReview", icon: Gavel },
];

export function tabFrom(value: string | null): Tab {
	return TABS.find((tab) => tab === value) ?? "general";
}

export function applicationsSummary(settings: ApplicationSettings, t: TFunction): string {
	if (!settings.enabled) return t("applications.summaryOff");
	if (settings.closed) return t("applications.summaryClosed", { count: settings.waiting });
	return t("applications.summaryOn", { questions: settings.questions.length, count: settings.waiting });
}

export function ApplicationSettingsPage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "" } = useParams();
	const [params, setParams] = useSearchParams();
	const tab = tabFrom(params.get("tab"));

	const settings = useApplicationSettings(guildId);
	const save = useSaveApplicationSettings(guildId);
	const overview = useGuildOverview(guildId);
	const channels = useChannels(guildId);
	const roles = useRoles(guildId);

	usePageTitle(t("applications.title"), overview.data?.name);

	if (settings.isLoadingError) return <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />;
	if (settings.isPending) return <Skeleton className="h-96 w-full" />;

	const write = (patch: ApplicationSettingsPatch): void => {
		save.mutate(patch);
	};
	const shared = { guildId, settings: settings.data, saving: save.isPending };

	return (
		<>
			<PageHeader
				server={overview.data}
				title={t("applications.title")}
				subtitle={t("applications.subtitle")}
				action={<SavingIndicator state={savingStateOf(save.isPending, save.isSuccess)} />}
			/>

			<Summary>
				{applicationsSummary(settings.data, t)}{" "}
				{settings.data.enabled && (
					<Link className="text-accent inline-flex items-center gap-1 underline" to={`/applications/${guildId}`}>
						<ClipboardList size={14} aria-hidden="true" />
						{t("applications.openInbox")}
					</Link>
				)}
			</Summary>

			<TabBar
				label={t("applications.tabsLabel")}
				tabs={TAB_DEFINITIONS}
				active={tab}
				onSelect={(next) => {
					setParams({ tab: next });
				}}
			/>

			<Refusal error={save.error} />

			<TabContent label={t("applications.tabsLabel")} active={tab}>
				{tab === "general" && (
					<GeneralTab {...shared} channels={channels.data ?? []} roles={roles.data ?? []} write={write} />
				)}
				{tab === "questions" && <QuestionsTab guildId={guildId} settings={settings.data} />}
				{tab === "eligibility" && (
					<EligibilityTab
						{...shared}
						write={(eligibility) => {
							write({ eligibility });
						}}
					/>
				)}
				{tab === "review" && <ReviewTab settings={settings.data} saving={save.isPending} write={write} />}
			</TabContent>
		</>
	);
}
