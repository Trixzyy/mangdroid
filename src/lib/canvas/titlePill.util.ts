import { type SKRSContext2D } from "@napi-rs/canvas";
import { roundedRect } from "@lib/canvas/canvas.util";
import { gradientFill, writableOn } from "@lib/canvas/gradient.util";
import { drawText, measureText } from "@lib/canvas/text.util";
import { contrastRatio } from "@testify/shared";

const LIGHT = "#ffffff";
const DARK = "#16181d";
const PLAIN = "rgba(255, 255, 255, 0.12)";

/** Whichever of light and dark reads better on a member's colour. */
export function inkOn(colour: string): string {
	return contrastRatio(colour, LIGHT) >= contrastRatio(colour, DARK) ? LIGHT : DARK;
}

/** A worn title as a pill in its owner's colour or role gradient, centred on `middle`; answers how wide it came out. */
export function titlePill(
	draw: SKRSContext2D,
	title: string,
	at: {
		x: number;
		middle: number;
		size: number;
		colour?: string | undefined;
		gradient?: readonly string[] | undefined;
	},
): number {
	const painted = at.gradient === undefined ? null : writableOn(at.gradient);
	const ink = painted?.ink ?? (at.colour === undefined ? LIGHT : inkOn(at.colour));
	const style = { size: at.size, weight: 700, colour: ink } as const;
	const height = Math.round(at.size * 1.7);
	const width = measureText(draw, title, style) + height;
	draw.fillStyle = painted === null ? (at.colour ?? PLAIN) : gradientFill(draw, painted.stops, at.x, at.x + width);
	roundedRect(draw, at.x, at.middle - height / 2, width, height, height / 2);
	draw.fill();
	drawText(draw, title, at.x + width / 2, at.middle + 1, { ...style, align: "center" });
	return width;
}
