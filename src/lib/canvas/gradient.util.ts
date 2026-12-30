import { type CanvasGradient, type SKRSContext2D } from "@napi-rs/canvas";
import { contrastRatio, hexRgb } from "@testify/shared";

/** A role's one, two or three colours as a card draws them, moved lighter or darker only as far as being seen takes. */

const LIGHT = "#ffffff";
const DARK = "#16181d";

/** What WCAG asks of text; a shape beside its own label needs only to be seen. */
const TEXT_CONTRAST = 4.5;
const SHAPE_CONTRAST = 1.6;

const STEPS = 25;
/** A blend of two colours can be darker than both, so what is checked is the whole run and not its ends. */
const SAMPLES_BETWEEN = 8;

function mix(from: string, to: string, amount: number): string {
	const a = hexRgb(from);
	const b = hexRgb(to);
	const channel = (start: number, end: number): string =>
		Math.round(start + (end - start) * amount)
			.toString(16)
			.padStart(2, "0");
	return `#${channel(a.r, b.r)}${channel(a.g, b.g)}${channel(a.b, b.b)}`;
}

function samples(stops: readonly string[]): string[] {
	return stops.flatMap((stop, index) => {
		const next = stops[index + 1];
		if (next === undefined) return [stop];
		return Array.from({ length: SAMPLES_BETWEEN }, (_, step) => mix(stop, next, step / SAMPLES_BETWEEN));
	});
}

/** The least contrast anywhere along a gradient with one flat colour. */
export function worstContrast(stops: readonly string[], flat: string): number {
	return Math.min(...samples(stops).map((colour) => contrastRatio(colour, flat)));
}

/** The same gradient, each colour moved away from `flat` until the whole run stands out from it by `ratio`. */
function standOut(stops: readonly string[], flat: string, ratio: number): string[] {
	const away = contrastRatio(flat, LIGHT) >= contrastRatio(flat, "#000000") ? LIGHT : "#000000";
	const moved = (target: number): string[] =>
		stops.map((stop) => {
			for (let step = 0; step < STEPS; step += 1) {
				const candidate = mix(stop, away, step / STEPS);
				if (contrastRatio(candidate, flat) >= target) return candidate;
			}
			return away;
		});

	let target = ratio;
	let result = moved(target);
	while (worstContrast(result, flat) < ratio && result.some((stop) => stop !== away)) {
		target += 0.25;
		result = moved(target);
	}
	return result;
}

export function readableAsText(stops: readonly string[], behind: string): string[] {
	return standOut(stops, behind, TEXT_CONTRAST);
}

export function visibleAsShape(stops: readonly string[], behind: string): string[] {
	return standOut(stops, behind, SHAPE_CONTRAST);
}

/** A gradient to write on, with the ink that reads along all of it. */
export function writableOn(stops: readonly string[]): { stops: string[]; ink: string } {
	const ink = worstContrast(stops, LIGHT) >= worstContrast(stops, DARK) ? LIGHT : DARK;
	return { stops: standOut(stops, ink, TEXT_CONTRAST), ink };
}

/** The colours from left to right between `from` and `to`; one colour is itself. */
export function gradientFill(
	draw: SKRSContext2D,
	stops: readonly string[],
	from: number,
	to: number,
): string | CanvasGradient {
	if (stops.length === 1) return stops[0]!;
	const fill = draw.createLinearGradient(from, 0, to, 0);
	for (const [index, stop] of stops.entries()) fill.addColorStop(index / (stops.length - 1), stop);
	return fill;
}
