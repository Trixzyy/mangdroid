// The drawing rules every icon shares: one ink outline, one light from above, one set of tones.

export const SIZE = 256;
export const INK = "#2B1736";
export const OUTLINE = 12;
export const SHADE_DROP = 14;

export const TONES = {
	orange: { base: "#FFA22E", shade: "#E07800", shine: "#FFD08A" },
	yellow: { base: "#FFCB3D", shade: "#E59F12", shine: "#FFF0B8" },
	green: { base: "#3CC173", shade: "#22914F", shine: "#A6F0C2" },
	red: { base: "#F04E4E", shade: "#C22F38", shine: "#FFB0AA" },
	crimson: { base: "#D83A55", shade: "#A92440", shine: "#FF9FB0" },
	blue: { base: "#3F8CFF", shade: "#2563D6", shine: "#AFCFFF" },
	indigo: { base: "#6670F0", shade: "#4549C7", shine: "#C2C6FF" },
	purple: { base: "#A070F5", shade: "#7848D2", shine: "#D9C6FF" },
	pink: { base: "#F472B6", shade: "#CF4690", shine: "#FFC4E2" },
	teal: { base: "#2DBBAA", shade: "#188D80", shine: "#A4EDE3" },
	steel: { base: "#B9BED6", shade: "#878CAA", shine: "#EEF0FA" },
	cream: { base: "#FFF3DE", shade: "#E8CFA6", shine: "#FFFFFF" },
	leather: { base: "#C27440", shade: "#924F26", shine: "#F0B48A" },
	plum: { base: "#4A2C5E", shade: "#2B1736", shine: "#8A6AA3" },
	mango: { base: "#FFB12E", shade: "#F2611C", shine: "#FFE3A0" },
	glass: { base: "#D8EBFF", shade: "#A9CBF2", shine: "#FFFFFF" },
};

export const circle = (cx, cy, r) => ({ el: `<circle cx="${cx}" cy="${cy}" r="${r}"/>` });
export const ellipse = (cx, cy, rx, ry, rotate = 0) => ({
	el: `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"${rotate ? ` transform="rotate(${rotate} ${cx} ${cy})"` : ""}/>`,
});
export const rect = (x, y, w, h, r = 0, rotate = null) => ({
	el: `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"${rotate ? ` transform="rotate(${rotate[0]} ${rotate[1]} ${rotate[2]})"` : ""}/>`,
});
export const path = (d) => ({ el: `<path d="${d}"/>` });
/** A path drawn as a thick line rather than filled. */
export const line = (d, width) => ({ el: `<path d="${d}"/>`, width });

/** A polygon whose corners are rounded by `r`. */
export function rounded(points, r) {
	const n = points.length;
	let d = "";
	for (let i = 0; i < n; i += 1) {
		const [px, py] = points[(i - 1 + n) % n];
		const [cx, cy] = points[i];
		const [nx, ny] = points[(i + 1) % n];
		const toward = (ax, ay, bx, by) => {
			const len = Math.hypot(bx - ax, by - ay);
			const k = Math.min(r, len / 2) / len;
			return [ax + (bx - ax) * k, ay + (by - ay) * k];
		};
		const [ax, ay] = toward(cx, cy, px, py);
		const [bx, by] = toward(cx, cy, nx, ny);
		d += `${i === 0 ? "M" : "L"}${f(ax)} ${f(ay)} Q${f(cx)} ${f(cy)} ${f(bx)} ${f(by)} `;
	}
	return path(`${d}Z`);
}

export const f = (n) => String(Math.round(n * 100) / 100);

export function star(cx, cy, outer, inner, points, r, turn = -90) {
	const pts = [];
	for (let i = 0; i < points * 2; i += 1) {
		const a = ((turn + (i * 180) / points) * Math.PI) / 180;
		const rad = i % 2 === 0 ? outer : inner;
		pts.push([cx + rad * Math.cos(a), cy + rad * Math.sin(a)]);
	}
	return rounded(pts, r);
}

const shape = (s, fill, extra = 0) =>
	s.width
		? s.el.replace("/>", ` fill="none" stroke="${fill}" stroke-width="${s.width + extra}" stroke-linecap="round" stroke-linejoin="round"/>`)
		: s.el.replace("/>", ` fill="${fill}"${extra ? ` stroke="${fill}" stroke-width="${extra}" stroke-linejoin="round"` : ""}/>`);

/**
 * One solid part: an ink outline round the union of its shapes, then the tone lit from above,
 * so the bottom edge of every part shows the same depth.
 */
export function part(ctx, shapes, tone, { holes = [], drop = SHADE_DROP, shine = null, inner = [] } = {}) {
	const t = typeof tone === "string" ? TONES[tone] : tone;
	const id = ctx.next();
	const holeMask = (keep) =>
		holes.length
			? `<mask id="h${id}${keep ? "o" : "f"}" maskUnits="userSpaceOnUse" x="-64" y="-64" width="384" height="384"><rect x="-64" y="-64" width="384" height="384" fill="#fff"/>${holes.map((h) => shape(h, "#000")).join("")}${holes.map((h) => shape({ ...h, width: undefined }, "none").replace('fill="none"', `fill="none" stroke="${keep ? "#fff" : "#000"}" stroke-width="${OUTLINE}"`)).join("")}</mask>`
			: "";
	ctx.defs.push(holeMask(true), holeMask(false));
	ctx.defs.push(
		`<mask id="m${id}" maskUnits="userSpaceOnUse" x="-64" y="-64" width="384" height="384">${shapes.map((s) => shape(s, "#fff")).join("")}</mask>`,
	);
	const outline = shapes.map((s) => shape(s, INK, OUTLINE * 2)).join("");
	const lit = [
		shapes.map((s) => shape(s, t.shade)).join(""),
		`<g transform="translate(0 ${-drop})">${shapes.map((s) => shape(s, t.base)).join("")}</g>`,
		inner.join(""),
		shine ? shineMark(shine, t.shine) : "",
	].join("");
	const o = holes.length ? ` mask="url(#h${id}o)"` : "";
	const fm = holes.length ? ` mask="url(#h${id}f)"` : "";
	return `<g${o}>${outline}</g><g${fm}><g mask="url(#m${id})">${lit}</g></g>`;
}

/** The soft highlight on the upper left of a part. */
export function shineMark(d, colour, width = 12) {
	return `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" opacity="0.85"/>`;
}

/** A white mark on a coloured part, with its shadow below it in the part's shade. */
export function glyph(d, width, shadeColour, colour = "#FFFFFF", drop = 7) {
	const stroke = (c, dy) =>
		`<path d="${d}" transform="translate(0 ${dy})" fill="none" stroke="${c}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
	return stroke(shadeColour, drop) + stroke(colour, 0);
}

export function dot(cx, cy, r, colour, shadeColour = null, drop = 6) {
	return (
		(shadeColour ? `<circle cx="${cx}" cy="${cy + drop}" r="${r}" fill="${shadeColour}"/>` : "") +
		`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${colour}"/>`
	);
}

export function ink(d, width, colour = INK) {
	return `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
}

export function context() {
	let n = 0;
	return { defs: [], next: () => (n += 1) };
}

export function svg(build) {
	const ctx = context();
	const body = build(ctx);
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}"><defs>${ctx.defs.join("")}</defs>${body}</svg>\n`;
}
