import { type AttachmentBuilder } from "discord.js";
import { resolvedTheme } from "@core/theme";
import { drawAvatarOrInitial, roundedRect, toAttachment } from "@lib/canvas/canvas.util";
import { gradientFill, readableAsText, visibleAsShape, writableOn } from "@lib/canvas/gradient.util";
import { createCanvas } from "@lib/canvas/native.util";
import { DISPLAY, drawText } from "@lib/canvas/text.util";
import { titlePill } from "@lib/canvas/titlePill.util";
import { formatNumber, ordinal } from "@lib/format/format.util";

/** The `/rank` card. */

const WIDTH = 934;
const HEIGHT = 282;

export interface RankCardData {
	displayName: string;
	avatarUrl: string;
	level: number;
	/** `null` when the member is not on the board yet. */
	rank: number | null;
	xp: number;
	progress: number;
	needed: number;
	/** Anything above 1 draws a boost badge. */
	multiplier?: number;
	/** The title and colour they wear; the colour stands in for the bot's own on the ring and the bar. */
	title?: string;
	colour?: string;
	/** The colours of a role staff chose, one to three of them, in place of a worn colour. */
	gradient?: readonly string[];
}

interface RankCardText {
	name: string;
	level: string;
	rank: string;
	xp: string;
	badge: string | null;
}

function rankCardText(data: RankCardData): RankCardText {
	return {
		name: data.displayName,
		level: `LEVEL ${formatNumber(data.level)}`,
		rank: data.rank === null ? "UNRANKED" : `RANK ${ordinal(data.rank)}`,
		xp: `${formatNumber(data.progress)} / ${formatNumber(data.needed)} XP`,
		badge: (data.multiplier ?? 1) > 1 ? `×${data.multiplier} XP` : null,
	};
}

export function barFill(progress: number, needed: number, trackWidth: number): number {
	if (needed <= 0) return trackWidth;

	const fraction = Math.max(0, Math.min(1, progress / needed));
	return Math.round(trackWidth * fraction);
}

export async function renderRankCard(data: RankCardData): Promise<AttachmentBuilder> {
	const canvas = createCanvas(WIDTH, HEIGHT);
	const draw = canvas.getContext("2d");
	const copy = rankCardText(data);

	const palette = resolvedTheme();
	const own = data.colour ?? palette.brand;
	const role = data.gradient === undefined ? null : visibleAsShape(data.gradient, palette.surface);
	const paint = (from: number, to: number) => (role === null ? own : gradientFill(draw, role, from, to));

	const backdrop = draw.createLinearGradient(0, 0, WIDTH, HEIGHT);
	backdrop.addColorStop(0, palette.backgroundFrom);
	backdrop.addColorStop(1, palette.backgroundTo);
	draw.fillStyle = backdrop;
	draw.fillRect(0, 0, WIDTH, HEIGHT);

	draw.fillStyle = palette.surface;
	roundedRect(draw, 24, 24, WIDTH - 48, HEIGHT - 48, 24);
	draw.fill();
	if (role !== null) {
		draw.lineWidth = 3;
		draw.strokeStyle = paint(24, WIDTH - 24);
		roundedRect(draw, 24, 24, WIDTH - 48, HEIGHT - 48, 24);
		draw.stroke();
	}

	const avatarSize = 160;
	const avatarX = 56;
	const avatarY = (HEIGHT - avatarSize) / 2;

	draw.beginPath();
	draw.arc(avatarX + avatarSize / 2, avatarY + avatarSize / 2, avatarSize / 2 + 5, 0, Math.PI * 2);
	draw.fillStyle = paint(avatarX - 5, avatarX + avatarSize + 5);
	draw.fill();

	const initial = data.gradient === undefined ? null : writableOn(data.gradient);
	await drawAvatarOrInitial(
		draw,
		data.avatarUrl,
		avatarX,
		avatarY,
		avatarSize,
		data.displayName,
		initial === null ? own : gradientFill(draw, initial.stops, avatarX, avatarX + avatarSize),
		initial?.ink,
	);

	const textX = avatarX + avatarSize + 44;
	const trackX = textX;
	const trackWidth = WIDTH - textX - 56;

	drawText(draw, copy.name, textX, data.title === undefined ? 104 : 88, {
		size: 44,
		weight: 700,
		family: DISPLAY,
		colour: palette.text,
		maxWidth: trackWidth - 220,
		minSize: 26,
		...(data.gradient === undefined ? {} : { gradient: readableAsText(data.gradient, palette.surface) }),
	});
	if (data.title !== undefined) {
		titlePill(draw, data.title, { x: textX, middle: 133, size: 19, colour: data.colour, gradient: data.gradient });
	}
	drawText(draw, copy.rank, WIDTH - 56, 76, { size: 26, colour: palette.muted, align: "right" });
	drawText(draw, copy.level, WIDTH - 56, 112, {
		size: 30,
		weight: 700,
		family: DISPLAY,
		colour: palette.highlight,
		align: "right",
	});

	const trackY = 168;
	const trackHeight = 34;

	draw.fillStyle = palette.track;
	roundedRect(draw, trackX, trackY, trackWidth, trackHeight, trackHeight / 2);
	draw.fill();

	const filled = barFill(data.progress, data.needed, trackWidth);
	if (filled > 0) {
		// Across the filled part, so somebody early in a level still shows every colour.
		draw.fillStyle = paint(trackX, trackX + Math.max(filled, trackHeight));
		roundedRect(draw, trackX, trackY, Math.max(filled, trackHeight), trackHeight, trackHeight / 2);
		draw.fill();
	}

	drawText(draw, copy.xp, trackX, trackY + trackHeight + 28, { size: 22, colour: palette.muted });
	if (copy.badge !== null) {
		drawText(draw, copy.badge, WIDTH - 56, trackY + trackHeight + 28, {
			size: 22,
			weight: 700,
			colour: palette.highlight,
			align: "right",
		});
	}

	const said = [copy.name, data.title ?? null, copy.level, copy.rank, copy.xp, copy.badge].filter(
		(part) => part !== null,
	);
	return toAttachment(canvas, "rank.png", said.join(", "));
}
