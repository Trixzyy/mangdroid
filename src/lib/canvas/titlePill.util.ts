import { type SKRSContext2D } from "@napi-rs/canvas";
import { roundedRect } from "@lib/canvas/canvas.util";
import { drawText, measureText } from "@lib/canvas/text.util";
import { contrastRatio } from "@testify/shared";

const LIGHT = "#ffffff";
const DARK = "#16181d";
const PLAIN = "rgba(255, 255, 255, 0.12)";

/** Whichever of light and dark reads better on a member's colour. */
export function inkOn(colour: string): string {
	return contrastRatio(colour, LIGHT) >= contrastRatio(colour, DARK) ? LIGHT : DARK;
}

/** A worn title as a pill in its owner's colour, centred on `middle`; answers how wide it came out. */
export function titlePill(
	draw: SKRSContext2D,
	title: string,
	at: { x: number; middle: number; size: number; colour?: string | undefined },
): number {
	const style = { size: at.size, weight: 700, colour: at.colour === undefined ? LIGHT : inkOn(at.colour) } as const;
	const height = Math.round(at.size * 1.7);
	const width = measureText(draw, title, style) + height;
	draw.fillStyle = at.colour ?? PLAIN;
	roundedRect(draw, at.x, at.middle - height / 2, width, height, height / 2);
	draw.fill();
	drawText(draw, title, at.x + width / 2, at.middle + 1, { ...style, align: "center" });
	return width;
}
