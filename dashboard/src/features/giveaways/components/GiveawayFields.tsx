import {
	type ChannelSummary,
	type GiftChoice,
	GIVEAWAY_LIMITS,
	type RequirementKind,
	type RoleSummary,
} from "@testify/shared";
import { useTranslation } from "react-i18next";
import { ChannelPicker, Field, FIELD, FieldGroup, GiftPicker, SELECT } from "@/components/form";
import { SegmentedControl } from "@/components/primitives";
import { RequirementFields } from "@/features/giveaways/components/RequirementFields";
import { DURATION_UNITS, type GiveawayDraft } from "@/features/giveaways/giveaways.utils";
import { toLocalInput } from "@/features/scheduled-messages/scheduledMessages.utils";
import { cn } from "@/lib/cn";
import { giftText } from "@/lib/gifts";
import { oneOf } from "@/lib/oneOf";

const UNITS = DURATION_UNITS.map((entry) => entry.value);

const inMs = (ms: number): string => toLocalInput(new Date(Date.now() + ms));

/** A running giveaway has a channel and a start already, so it is offered an end instead. */
export function GiveawayFields({
	id,
	value,
	channels,
	onChange,
	running = false,
	later = true,
	onLater,
	gifts = null,
	roles = [],
	unavailable = [],
	takesRequirements = true,
}: {
	id: string;
	value: GiveawayDraft;
	channels: ChannelSummary[];
	onChange: (next: GiveawayDraft) => void;
	running?: boolean;
	/** Whether it starts at a set time rather than now. */
	later?: boolean;
	onLater?: (later: boolean) => void;
	/** What the bot can hand over itself, offered only on a new one. */
	gifts?: GiftChoice[] | null;
	roles?: RoleSummary[];
	/** What nobody could meet here while that part of the bot is off. */
	unavailable?: readonly RequirementKind[];
	takesRequirements?: boolean;
}): React.JSX.Element {
	const { t } = useTranslation();
	const worded = value.prize.trim().toLowerCase();
	// A prize typed as a word is only a word, which cost a winner their pet when nobody was told.
	const nameable = value.byBot ? undefined : gifts?.find(({ name }) => name.toLowerCase() === worded);
	const startTime = (
		<input
			id={`${id}-start`}
			type="datetime-local"
			aria-label={t("giveaways.startsAt")}
			value={value.startsAt}
			min={inMs(GIVEAWAY_LIMITS.minDurationMs)}
			max={inMs(GIVEAWAY_LIMITS.maxAheadDays * 86_400_000)}
			onChange={(event) => onChange({ ...value, startsAt: event.target.value })}
			className={cn(FIELD, "max-w-80")}
		/>
	);

	return (
		<>
			{!running && (
				<ChannelPicker
					label={t("giveaways.channel")}
					channels={channels}
					value={value.channelId}
					onChange={(channelId) => onChange({ ...value, channelId })}
					allowNone={false}
				/>
			)}

			{gifts !== null && (
				<FieldGroup label={t("giveaways.handedBy")} hint={t("giveaways.handedByHint")}>
					<SegmentedControl
						label={t("giveaways.handedBy")}
						className="w-fit"
						segments={[
							{ value: "staff", label: t("giveaways.byStaff") },
							{ value: "bot", label: t("giveaways.byBot") },
						]}
						value={value.byBot ? "bot" : "staff"}
						onChange={(next) => onChange({ ...value, byBot: next === "bot" })}
					/>
				</FieldGroup>
			)}
			{gifts !== null && value.byBot && (
				<GiftPicker
					id={id}
					choices={gifts}
					value={value.gift}
					withMesos
					onChange={(gift) => {
						const was = value.gift === null ? "" : giftText(value.gift, gifts, t);
						const named = value.prize.trim() !== "" && value.prize !== was;
						// The prize follows what is picked until somebody words it themselves.
						onChange({ ...value, gift, prize: named || gift === null ? value.prize : giftText(gift, gifts, t) });
					}}
				/>
			)}

			<Field
				htmlFor={`${id}-prize`}
				label={t("giveaways.prize")}
				hint={nameable === undefined ? undefined : t("giveaways.couldHandOver", { name: nameable.name })}
			>
				<input
					id={`${id}-prize`}
					value={value.prize}
					maxLength={GIVEAWAY_LIMITS.maxPrize}
					autoComplete="off"
					placeholder={t("giveaways.prizePlaceholder")}
					onChange={(event) => onChange({ ...value, prize: event.target.value })}
					className={FIELD}
				/>
			</Field>

			<Field htmlFor={`${id}-details`} label={t("giveaways.details")} hint={t("giveaways.detailsHint")}>
				<textarea
					id={`${id}-details`}
					rows={3}
					value={value.description}
					maxLength={GIVEAWAY_LIMITS.maxDescription}
					onChange={(event) => onChange({ ...value, description: event.target.value })}
					className={cn(FIELD, "resize-y")}
				/>
			</Field>

			<Field htmlFor={`${id}-winners`} label={t("giveaways.winners")}>
				<input
					id={`${id}-winners`}
					type="number"
					inputMode="numeric"
					min={GIVEAWAY_LIMITS.minWinners}
					max={GIVEAWAY_LIMITS.maxWinners}
					value={value.winnerCount}
					onChange={(event) => onChange({ ...value, winnerCount: Number(event.target.value) })}
					className={cn(FIELD, "max-w-32 tabular-nums")}
				/>
			</Field>

			{takesRequirements && (
				<RequirementFields
					id={id}
					value={value}
					roles={roles}
					unavailable={unavailable}
					running={running}
					onChange={onChange}
				/>
			)}

			{running ? (
				<Field htmlFor={`${id}-end`} label={t("giveaways.endsAt")} hint={t("giveaways.endsAtHint")}>
					<input
						id={`${id}-end`}
						type="datetime-local"
						value={value.endsAt}
						min={inMs(GIVEAWAY_LIMITS.minDurationMs)}
						max={inMs(GIVEAWAY_LIMITS.maxDurationMs)}
						onChange={(event) => onChange({ ...value, endsAt: event.target.value })}
						className={cn(FIELD, "max-w-80")}
					/>
				</Field>
			) : (
				<>
					{onLater === undefined ? (
						<Field htmlFor={`${id}-start`} label={t("giveaways.startsAt")}>
							{startTime}
						</Field>
					) : (
						<FieldGroup label={t("giveaways.starts")}>
							<SegmentedControl
								label={t("giveaways.starts")}
								className="w-fit"
								segments={[
									{ value: "now", label: t("giveaways.startsNow") },
									{ value: "later", label: t("giveaways.startsLater") },
								]}
								value={later ? "later" : "now"}
								onChange={(next) => onLater(next === "later")}
							/>
							{later && startTime}
						</FieldGroup>
					)}

					<Field htmlFor={`${id}-amount`} label={t("giveaways.runsFor")}>
						<div className="flex max-w-80 gap-2">
							<input
								id={`${id}-amount`}
								type="number"
								inputMode="numeric"
								min={1}
								value={value.amount}
								onChange={(event) => onChange({ ...value, amount: Number(event.target.value) })}
								className={cn(FIELD, "tabular-nums")}
							/>
							<select
								aria-label={t("giveaways.durationUnit")}
								value={value.unit}
								onChange={(event) => onChange({ ...value, unit: oneOf(UNITS, event.target.value, "hours") })}
								className={SELECT}
							>
								{DURATION_UNITS.map((entry) => (
									<option key={entry.value} value={entry.value}>
										{t(entry.labelKey)}
									</option>
								))}
							</select>
						</div>
					</Field>
				</>
			)}
		</>
	);
}
