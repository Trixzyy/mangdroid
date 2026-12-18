import { Field, FIELD } from "@/components/form";
import { useDraft } from "@/hooks/useDraft";
import { cn } from "@/lib/cn";

/** A whole number written when it is left; blank means no rule where `optional` allows it. */
export function NumberSetting({
	id,
	label,
	hint,
	value,
	min,
	max,
	optional,
	disabled = false,
	onSave,
}: {
	id: string;
	label: string;
	hint?: string;
	value: number | null;
	min: number;
	max: number;
	optional: boolean;
	disabled?: boolean;
	onSave: (value: number | null) => void;
}): React.JSX.Element {
	const [draft, setDraft] = useDraft(value === null ? "" : String(value));
	const leave = (): void => {
		const text = draft.trim();
		const next = text === "" ? null : Number(text);
		const usable = next === null ? optional : Number.isInteger(next) && next >= min && next <= max;
		if (!usable) {
			setDraft(value === null ? "" : String(value));
			return;
		}
		if (next !== value) onSave(next);
	};

	return (
		<Field label={label} htmlFor={id} {...(hint === undefined ? {} : { hint })}>
			<input
				id={id}
				type="number"
				inputMode="numeric"
				min={min}
				max={max}
				value={draft}
				disabled={disabled}
				onChange={(event) => {
					setDraft(event.target.value);
				}}
				onBlur={leave}
				className={cn(FIELD, "max-w-32 tabular-nums")}
			/>
		</Field>
	);
}
