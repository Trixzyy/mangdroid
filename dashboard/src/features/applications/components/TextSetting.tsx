import { Field, FIELD } from "@/components/form";
import { useDraft } from "@/hooks/useDraft";
import { cn } from "@/lib/cn";
import { sanitiseInput } from "@/lib/sanitise";

/** A text setting written when it is left, and only when it changed; an emptied required one goes back to what was saved. */
export function TextSetting({
	id,
	label,
	hint,
	value,
	max,
	rows,
	required = true,
	disabled = false,
	onSave,
}: {
	id: string;
	label: string;
	hint?: string;
	value: string;
	max: number;
	rows?: number;
	required?: boolean;
	disabled?: boolean;
	onSave: (value: string) => void;
}): React.JSX.Element {
	const [draft, setDraft] = useDraft(value);
	const leave = (): void => {
		const cleaned = sanitiseInput(draft).trim();
		if (cleaned === value) return;
		if (cleaned === "" && required) {
			setDraft(value);
			return;
		}
		onSave(cleaned);
	};
	const shared = {
		id,
		value: draft,
		maxLength: max,
		disabled,
		onBlur: leave,
	};

	return (
		<Field label={label} htmlFor={id} {...(hint === undefined ? {} : { hint })}>
			{rows === undefined ? (
				<input
					{...shared}
					type="text"
					onChange={(event) => {
						setDraft(event.target.value);
					}}
					className={FIELD}
				/>
			) : (
				<textarea
					{...shared}
					rows={rows}
					onChange={(event) => {
						setDraft(event.target.value);
					}}
					className={cn(FIELD, "resize-y")}
				/>
			)}
		</Field>
	);
}
