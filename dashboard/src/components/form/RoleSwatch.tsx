/** A bordered dot, never the name's colour, which could be invisible on this background. */
export function RoleSwatch({
	name,
	colour,
	gradient,
}: {
	name: string;
	colour: string | null;
	gradient?: string[];
}): React.JSX.Element {
	const fill =
		gradient !== undefined
			? { backgroundImage: `linear-gradient(to right,${gradient.join()})` }
			: colour === null
				? undefined
				: { backgroundColor: colour };

	return (
		<span className="flex min-w-0 items-center gap-2">
			<span
				aria-hidden="true"
				// Longer for a gradient, since two colours in a dot this small read as one.
				className={`border-input forced-color-adjust-none h-2.5 shrink-0 rounded-full border ${gradient === undefined ? "w-2.5" : "w-6"}`}
				style={fill}
			/>
			<span className="min-w-0 wrap-anywhere">{name}</span>
		</span>
	);
}
