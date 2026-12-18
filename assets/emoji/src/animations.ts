/** How each animated icon moves: frame 0 is the still icon, and the tile never moves. */
import type { AnimatedIconName } from "@config/icons";

export interface Animation {
	/** Frames in one loop, the first of them the still icon. */
	readonly frames: number;
	readonly fps: number;
	/** How long the first frame is held before each loop. */
	readonly holdMs: number;
	/** The symbol at `t`, from 0 to just under 1, given the still symbol's markup. */
	frame(t: number, glyph: string): string;
}

const ease = (t: number): number => Math.sin(Math.PI * t);
const n = (value: number): string => String(Math.round(value * 1000) / 1000);
const around = (x: number, y: number, inner: string): string =>
	`translate(${n(x)} ${n(y)}) ${inner} translate(${n(-x)} ${n(-y)})`;
const group = (transform: string, glyph: string): string => `<g transform="${transform}">${glyph}</g>`;

/** A four-pointed glint, for a trophy's shine and a star's twinkle. */
function glint(x: number, y: number, size: number): string {
	if (size <= 0.05) return "";
	const r = size;
	const w = size * 0.28;
	return `<path d="M${n(x)} ${n(y - r)} Q${n(x + w)} ${n(y - w)} ${n(x + r)} ${n(y)} Q${n(x + w)} ${n(y + w)} ${n(x)} ${n(y + r)} Q${n(x - w)} ${n(y + w)} ${n(x - r)} ${n(y)} Q${n(x - w)} ${n(y - w)} ${n(x)} ${n(y - r)} Z" fill="#fff"/>`;
}

const LOOP = { frames: 18, fps: 15, holdMs: 1_000 } as const;

export const ANIMATIONS: Record<AnimatedIconName, Animation> = {
	// The coin turns once on its upright axis.
	mesos: {
		...LOOP,
		frame: (t, glyph) => {
			const width = Math.max(0.08, Math.abs(Math.cos(Math.PI * t)));
			return t === 0 ? glyph : group(around(64, 64, `scale(${n(width)} 1)`), glyph);
		},
	},
	// The arrow lifts inside its circle and settles back.
	levelup: {
		...LOOP,
		frame: (t, glyph) =>
			t === 0
				? glyph
				: glyph.replace(/<path d="M64 81 V48[^"]*"/, (path) => path.replace('<path ', `<path transform="translate(0 ${n(-10 * ease(t))})" `)),
	},
	// A glint flares beside the cup.
	trophy: { ...LOOP, frame: (t, glyph) => glyph + glint(88, 38, 9 * ease(t)) },
	// The box hops and lands.
	gift: {
		...LOOP,
		frame: (t, glyph) => (t === 0 ? glyph : group(`translate(0 ${n(-8 * ease(t))})`, glyph)),
	},
	// The mango rocks on its base.
	mango: {
		...LOOP,
		frames: 20,
		frame: (t, glyph) => (t === 0 ? glyph : group(around(64, 96, `rotate(${n(10 * Math.sin(2 * Math.PI * t))})`), glyph)),
	},
	// The star dips and a glint catches its tip.
	star: {
		...LOOP,
		frame: (t, glyph) =>
			t === 0 ? glyph : group(around(64, 67, `scale(${n(1 - 0.12 * ease(t))})`), glyph) + glint(88, 38, 8 * ease(t)),
	},
};
