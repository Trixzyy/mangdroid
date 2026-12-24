import {
	answerable,
	type ApplicationSettings,
	type ApplicationSettingsPatch,
	type ChannelSummary,
} from "@testify/shared";
import { Check, Circle } from "lucide-react";
import { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { ChannelPicker, Warning } from "@/components/form";
import { RowLayout } from "@/components/form/rowLayout";
import { Button, Card, CARD_HEADING } from "@/components/primitives";
import { INLINE_TARGET } from "@/components/primitives/targetStyles";
import { cn } from "@/lib/cn";

/** What a server has to do before anybody can apply, in order, with the two one-tap steps done right here. */
export function SetupSteps({
	guildId,
	settings,
	channels,
	saving,
	write,
}: {
	guildId: string;
	settings: ApplicationSettings;
	channels: ChannelSummary[];
	saving: boolean;
	write: (patch: ApplicationSettingsPatch) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const tab = (key: string): string => `/guilds/${guildId}/applications?tab=${key}`;
	const written = settings.questions.length > 0;
	const heard = settings.reviewChannelId !== null;
	const link = cn(INLINE_TARGET, "text-accent w-fit text-sm underline");

	return (
		<section aria-labelledby="app-setup">
			<Card className="flex flex-col gap-4">
				<div className="flex flex-col gap-1">
					<h2 id="app-setup" className={CARD_HEADING}>
						{t("applications.setup")}
					</h2>
					<p className="text-muted-foreground text-sm">{t("applications.setupBody")}</p>
				</div>
				{settings.applyUrl === null && <Warning>{t("applications.noWebsite")}</Warning>}
				<ol className="flex flex-col gap-4">
					<Step done={written} title={t("applications.setupForm")}>
						<p className="text-muted-foreground text-sm">
							{written
								? t("applications.setupFormDone", { count: settings.questions.filter(answerable).length })
								: t("applications.setupFormBody")}
						</p>
						<Link className={link} to={tab("questions")}>
							{written ? t("applications.setupFormLook") : t("applications.setupFormOpen")}
						</Link>
					</Step>
					<Step done={heard} title={t("applications.setupChannel")}>
						<RowLayout.Provider value={false}>
							<ChannelPicker
								label={t("applications.reviewChannel")}
								hint={t("applications.reviewChannelHint")}
								channels={channels}
								value={settings.reviewChannelId}
								allowNone={false}
								onChange={(reviewChannelId) => {
									write({ reviewChannelId });
								}}
							/>
						</RowLayout.Provider>
						{heard && !settings.canPostReview && <Warning>{t("applications.cannotPostReview")}</Warning>}
					</Step>
					<Step done={settings.staffEnabled} title={t("applications.setupStaff")}>
						<p className="text-muted-foreground text-sm">
							{settings.staffEnabled ? t("applications.setupStaffDone") : t("applications.staffOff")}
						</p>
						<Link className={link} to={settings.staffEnabled ? tab("review") : `/guilds/${guildId}/staff`}>
							{settings.staffEnabled ? t("applications.setupStaffLook") : t("applications.staffOffLink")}
						</Link>
					</Step>
					<Step done={settings.enabled} title={t("applications.setupOn")}>
						{!settings.enabled && (
							<div className="flex flex-col gap-2">
								<div>
									<Button
										disabled={saving || !written || !heard || settings.applyUrl === null}
										onClick={() => {
											write({ enabled: true });
										}}
									>
										{t("applications.setupStart")}
									</Button>
								</div>
								{(!written || !heard) && (
									<p className="text-muted-foreground text-sm">{t("applications.setupNotYet")}</p>
								)}
							</div>
						)}
					</Step>
					<Step done={settings.panelMessageUrl !== null} title={t("applications.setupTell")}>
						<p className="text-muted-foreground text-sm">{t("applications.setupTellBody")}</p>
						{settings.applyUrl !== null && settings.enabled && (
							<a className="text-accent text-sm break-all underline" href={settings.applyUrl}>
								{settings.applyUrl}
							</a>
						)}
						<Link className={link} to={tab("general")}>
							{t("applications.setupTellOpen")}
						</Link>
					</Step>
				</ol>
			</Card>
		</section>
	);
}

function Step({ done, title, children }: { done: boolean; title: string; children: ReactNode }): React.JSX.Element {
	const { t } = useTranslation();
	const Icon = done ? Check : Circle;

	return (
		<li className="flex gap-3">
			<Icon
				size={18}
				aria-hidden="true"
				className={cn("mt-0.5 shrink-0", done ? "text-success" : "text-muted-foreground")}
			/>
			<div className="flex min-w-0 flex-1 flex-col gap-2">
				<h3 className="text-sm font-semibold">
					{title}
					<span className="sr-only"> ({done ? t("applications.setupDone") : t("applications.setupToDo")})</span>
				</h3>
				{children}
			</div>
		</li>
	);
}
