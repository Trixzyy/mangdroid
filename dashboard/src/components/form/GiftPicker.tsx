import { type Gift, GIFT_KINDS, GIFT_LIMITS, type GiftBlock, type GiftChoice, MESOS_GIFT_ID } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { Field } from "@/components/form/Field";
import { FIELD, SELECT } from "@/components/form/fieldStyles";
import { type TranslationKey } from "@/i18n";
import { cn } from "@/lib/cn";
import { keyOfGift, maxOfGift } from "@/lib/gifts";

const GROUPS: Record<GiftChoice["kind"], TranslationKey> = {
	title: "gifts.titles",
	colour: "gifts.colours",
	pet: "gifts.pets",
	item: "gifts.items",
};

const BLOCKED: Record<GiftBlock, TranslationKey> = {
	owned: "gifts.owned",
	hasPet: "gifts.hasPet",
	full: "gifts.full",
};

const FIRST_MESOS = 10_000;
const MESOS_KEY = keyOfGift({ kind: "mesos", id: MESOS_GIFT_ID });

/** One thing from the economy, and how many of it. `withMesos` is left out where money has a card of its own. */
export function GiftPicker({
	id,
	choices,
	value,
	onChange,
	withMesos = false,
}: {
	id: string;
	choices: readonly GiftChoice[];
	value: Gift | null;
	onChange: (gift: Gift | null) => void;
	withMesos?: boolean;
}): React.JSX.Element {
	const { t } = useTranslation();
	const max = value === null ? 1 : maxOfGift(value, choices);

	function pick(key: string): void {
		if (key === MESOS_KEY) {
			onChange({ kind: "mesos", id: MESOS_GIFT_ID, amount: FIRST_MESOS });
			return;
		}
		const choice = choices.find((entry) => keyOfGift(entry) === key);
		onChange(choice === undefined ? null : { kind: choice.kind, id: choice.id, amount: 1 });
	}

	return (
		<>
			<Field htmlFor={`${id}-gift`} label={t("gifts.pick")}>
				<select
					id={`${id}-gift`}
					className={SELECT}
					value={value === null ? "" : keyOfGift(value)}
					onChange={(event) => {
						pick(event.target.value);
					}}
				>
					<option value="" disabled>
						{t("gifts.pickOne")}
					</option>
					{withMesos && <option value={MESOS_KEY}>{t("gifts.mesos")}</option>}
					{GIFT_KINDS.filter((kind) => kind !== "mesos").map((kind) => (
						<optgroup key={kind} label={t(GROUPS[kind])}>
							{choices
								.filter((choice) => choice.kind === kind)
								.map((choice) => (
									<option key={choice.id} value={keyOfGift(choice)} disabled={choice.blocked !== undefined}>
										{choice.blocked === undefined
											? choice.name
											: t("gifts.unavailable", { name: choice.name, why: t(BLOCKED[choice.blocked]) })}
									</option>
								))}
						</optgroup>
					))}
				</select>
			</Field>

			{value !== null && max > 1 && (
				<Field
					htmlFor={`${id}-gift-amount`}
					label={t(value.kind === "mesos" ? "gifts.howMuch" : "gifts.howMany")}
					hint={value.kind === "mesos" ? undefined : t("gifts.upTo", { max })}
				>
					<input
						id={`${id}-gift-amount`}
						type="number"
						inputMode="numeric"
						min={1}
						max={value.kind === "mesos" ? GIFT_LIMITS.maxMesos : max}
						value={value.amount === 0 ? "" : value.amount}
						onChange={(event) => {
							onChange({ ...value, amount: Number(event.target.value) });
						}}
						className={cn(FIELD, "max-w-48 tabular-nums")}
					/>
				</Field>
			)}
		</>
	);
}
