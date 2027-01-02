import {
	type GiftChoice,
	GIVEAWAY_LIMITS,
	GIVEAWAY_POST,
	type GiveawayRequirement,
	REQUIREMENT_ALWAYS,
	requirementHeading,
	requirementText,
	type RoleSummary,
	splitRequirements,
} from "@testify/shared";
import { CalendarClock, Gift, Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { LeaveGuard } from "@/app/LeaveGuard";
import { useUndo } from "@/app/undo";
import {
	FieldGroup,
	Refusal,
	RowActions,
	SavingIndicator,
	savingStateOf,
	SettingRows,
	Warning,
} from "@/components/form";
import {
	Button,
	Card,
	DiscordPreview,
	EmptyState,
	PageHeader,
	SectionHeading,
	Skeleton,
	Summary,
} from "@/components/primitives";
import { useBotLook } from "@/features/auth/useBot";
import { useMe } from "@/features/auth/useMe";
import { GiveawayFields } from "@/features/giveaways/components/GiveawayFields";
import { GiveawayRow } from "@/features/giveaways/components/GiveawayRow";
import {
	durationMsOf,
	EMPTY_DRAFT,
	giveawaySummary,
	type GiveawayDraft,
	newProblem,
	openCount,
	startOf,
} from "@/features/giveaways/giveaways.utils";
import {
	useDeleteGiveaway,
	useGiveawayAction,
	useGiveaways,
	useStartGiveaway,
} from "@/features/giveaways/useGiveaways";
import { useGuildOverview } from "@/features/guild-overview/useGuildOverview";
import { useChannels, useRoles } from "@/features/levelling/useLevelling";
import { MarkedText } from "@/features/welcome/components/PostPreview";
import { usePageTitle } from "@/hooks/usePageTitle";
import { BUILT_IN_BOT_NAME } from "@/lib/brand";
import { cn } from "@/lib/cn";
import { ahead } from "@/lib/datetime";
import { giftText } from "@/lib/gifts";
import { problemText } from "@/lib/problemText";
import { markupWarning } from "@/lib/sanitise";

export function GiveawaysPage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "" } = useParams();
	const overview = useGuildOverview(guildId);
	usePageTitle(t("giveaways.title"), overview.data?.name);
	const list = useGiveaways(guildId);
	const channels = useChannels(guildId);
	const roles = useRoles(guildId);
	const start = useStartGiveaway(guildId);
	const action = useGiveawayAction(guildId);
	const remove = useDeleteGiveaway(guildId);
	const undo = useUndo();

	const [draft, setDraft] = useState<GiveawayDraft>(EMPTY_DRAFT);
	const [later, setLater] = useState(false);

	if (list.isPending) return <Skeleton className="h-96 w-full" />;
	if (list.isLoadingError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;

	const keyOf = (id: string): string => `giveaway:${guildId}:${id}`;
	const rows = list.data.giveaways.filter((row) => !undo.isHidden(keyOf(row.id)));
	const open = openCount(list.data.giveaways);
	const full = open >= GIVEAWAY_LIMITS.maxOpen;
	const blocked =
		problemText(newProblem(draft, later, new Date(), list.data.gifts ?? []), t) ??
		markupWarning(draft.prize) ??
		markupWarning(draft.description);
	const busy = start.isPending || action.isPending || remove.isPending;
	const typed = draft.prize !== "" || draft.description !== "" || draft.requirements.length > 0;

	function create(): void {
		const body = startOf(draft, later);
		if (blocked !== null || full || body === null) return;
		start.mutate(body, {
			onSuccess: () =>
				setDraft((was) => ({ ...was, prize: "", description: "", startsAt: "", gift: null, requirements: [] })),
		});
	}

	return (
		<>
			<LeaveGuard when={typed && !start.isPending} />
			<PageHeader
				server={overview.data}
				title={t("giveaways.title")}
				subtitle={t("giveaways.subtitle")}
				action={<SavingIndicator state={savingStateOf(busy, start.isSuccess || action.isSuccess)} />}
			/>

			<Summary>{giveawaySummary(rows, t)}</Summary>

			<SettingRows title={t("giveaways.start")} description={t("giveaways.startBody")}>
				<GiveawayFields
					id="giveaway"
					value={draft}
					channels={channels.data ?? []}
					onChange={setDraft}
					later={later}
					onLater={setLater}
					gifts={list.data.gifts}
					roles={roles.data ?? []}
					unavailable={list.data.unavailable}
				/>

				<FieldGroup label={t("common.preview")}>
					<Preview draft={draft} gifts={list.data.gifts ?? []} roles={roles.data ?? []} />
				</FieldGroup>

				{full && <Warning>{t("giveaways.full", { limit: GIVEAWAY_LIMITS.maxOpen })}</Warning>}
				{blocked !== null && typed && <Warning>{blocked}</Warning>}
				<Refusal error={start.error} />

				<RowActions>
					<Button disabled={blocked !== null || full || busy} onClick={create}>
						{later ? <CalendarClock size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
						{t(later ? "giveaways.scheduleIt" : "giveaways.startIt")}
					</Button>
				</RowActions>
			</SettingRows>

			<section aria-labelledby="giveaways-heading" className="flex flex-col gap-3">
				<SectionHeading
					as="h2"
					id="giveaways-heading"
					count={t("giveaways.openCount", { used: open, limit: GIVEAWAY_LIMITS.maxOpen })}
				>
					{t("giveaways.inThisServer")}
				</SectionHeading>

				{rows.length === 0 ? (
					<Card>
						<EmptyState icon={<Gift size={28} />} title={t("giveaways.emptyTitle")} body={t("giveaways.emptyBody")} />
					</Card>
				) : (
					<ul className="flex flex-col gap-3">
						{rows.map((row) => (
							<GiveawayRow
								key={row.id}
								row={row}
								channels={channels.data ?? []}
								roles={roles.data ?? []}
								unavailable={list.data.unavailable}
								busy={busy}
								error={
									(action.variables?.id === row.id ? action.error : null) ??
									(remove.variables === row.id ? remove.error : null)
								}
								onAct={(next, onSuccess) => action.mutate(next, onSuccess === undefined ? {} : { onSuccess })}
								onDelete={() => {
									undo.schedule({
										key: keyOf(row.id),
										label: t("undo.giveaway", { prize: row.prize }),
										commit: () => remove.mutateAsync(row.id),
									});
								}}
							/>
						))}
					</ul>
				)}
			</section>
		</>
	);
}

/** The post as members see it, in the words the bot sends whatever language this page is in. */
function Preview({
	draft,
	gifts,
	roles,
}: {
	draft: GiveawayDraft;
	gifts: readonly GiftChoice[];
	roles: readonly RoleSummary[];
}): React.JSX.Element {
	const { t } = useTranslation();
	const bot = useBotLook();
	const me = useMe();
	const host = me.data?.user.username;
	const facts = [
		...(draft.byBot && draft.gift !== null ? [[GIVEAWAY_POST.gift, giftText(draft.gift, gifts, t)]] : []),
		[GIVEAWAY_POST.ends, ahead(durationMsOf(draft.amount, draft.unit))],
		[GIVEAWAY_POST.winners, String(draft.winnerCount)],
		[GIVEAWAY_POST.entries, "0"],
		...(host === undefined ? [] : [[GIVEAWAY_POST.hostedBy, `@${host}`]]),
	];
	const { needed, always, any } = splitRequirements(draft.requirements, draft.anyRequirement);
	const roleName = (id: string): string => `@${roles.find((role) => role.id === id)?.name ?? id}`;

	return (
		<DiscordPreview name={bot.name ?? BUILT_IN_BOT_NAME} avatarUrl={bot.avatarUrl}>
			<div className="border-primary bg-card rounded-r-field mt-2 flex flex-col gap-3 border-l-4 p-3 text-sm wrap-anywhere">
				<p className={cn("font-semibold", draft.prize.trim() === "" && "text-muted-foreground")}>
					{draft.prize.trim() === "" ? t("giveaways.prizePlaceholder") : draft.prize}
				</p>
				<p className="whitespace-pre-wrap">
					<MarkedText text={draft.description.trim() === "" ? GIVEAWAY_POST.invite : draft.description} />
				</p>
				<ul className="flex flex-col gap-1">
					{facts.map(([label, value]) => (
						<li key={label}>
							<strong>{label}</strong> {value}
						</li>
					))}
				</ul>
				<Needs title={requirementHeading(any)} entries={needed} roleName={roleName} />
				<Needs title={REQUIREMENT_ALWAYS} entries={always} roleName={roleName} />
				<span className="bg-success/15 text-success rounded-field inline-flex w-fit items-center gap-2 px-3 py-1.5 font-medium">
					<Gift size={15} aria-hidden="true" />
					{GIVEAWAY_POST.enter}
				</span>
			</div>
		</DiscordPreview>
	);
}

function Needs({
	title,
	entries,
	roleName,
}: {
	title: string;
	entries: readonly GiveawayRequirement[];
	roleName: (id: string) => string;
}): React.JSX.Element | null {
	if (entries.length === 0) return null;
	return (
		<div className="flex flex-col gap-1">
			<strong>{title}</strong>
			<ul className="flex flex-col gap-1">
				{entries.map((entry) => (
					<li key={entry.kind}>
						<MarkedText text={requirementText(entry, roleName)} />
					</li>
				))}
			</ul>
		</div>
	);
}
