// The pack's one drawing system: a squircle badge in one colour, a white glyph, details cut out of the glyph.
// No outlines, gradients or shadows. Glyphs are drawn on the 128 px grid and shrunk to sit with ~22% padding.
export const GLYPH = "#FFFFFF";
export const BADGE = {
	slate: "#4E5058", // navigation and UI
	green: "#2F9E5E", // success, add, community
	red: "#D9453F", // error, remove
	gold: "#DDA00C", // warning, highlights, winners
	amber: "#E0870B", // Mesos and the economy
	orange: "#EE860E", // the bot itself
	blue: "#3B82D6",
	indigo: "#5A62C4",
	purple: "#7C5CD6",
	pink: "#D9488A",
	teal: "#1E9E91",
};
const SCALE = 0.7;

export const SQUIRCLE = (() => {
	const n = 5, r = 61, points = [];
	for (let i = 0; i < 360; i += 3) {
		const t = (i * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
		const x = 64 + r * Math.sign(c) * Math.abs(c) ** (2 / n), y = 64 + r * Math.sign(s) * Math.abs(s) ** (2 / n);
		points.push(`${x.toFixed(2)} ${y.toFixed(2)}`);
	}
	return `M${points.join(" L")} Z`;
})();

const paint = (keep) => (keep ? "#fff" : "#000");
const stroke = (keep, width) =>
	`stroke="${paint(keep)}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"`;
// A filled shape; `round` softens its corners by that much.
export const solid = (d, round = 0) =>
	`<path d="${d}" fill="#fff"${round ? ` ${stroke(true, round)}` : ""}/>`;
export const cut = (d, round = 0) => `<path d="${d}" fill="#000"${round ? ` ${stroke(false, round)}` : ""}/>`;
export const line = (d, width) => `<path d="${d}" fill="none" ${stroke(true, width)}/>`;
export const cutLine = (d, width, extra = "") => `<path d="${d}" fill="none" ${stroke(false, width)} ${extra}/>`;
export const circle = (cx, cy, r) =>
	`M${cx - r} ${cy} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0 Z`;
export const box = (x, y, w, h, r) =>
	`M${x + r} ${y} H${x + w - r} Q${x + w} ${y} ${x + w} ${y + r} V${y + h - r} Q${x + w} ${y + h} ${x + w - r} ${y + h} H${x + r} Q${x} ${y + h} ${x} ${y + h - r} V${y + r} Q${x} ${y} ${x + r} ${y} Z`;
export const ring = (cx, cy, radii, count, turn = -90) =>
	"M" +
	Array.from({ length: count * radii.length }, (_, i) => {
		const a = ((turn + (360 * i) / (count * radii.length)) * Math.PI) / 180;
		const r = radii[i % radii.length];
		return `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
	}).join(" L") +
	" Z";

export const badge = (colour, glyph, id = "glyph") =>
	`<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">` +
	`<defs><mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="128" height="128">` +
	`<g transform="translate(64 64) scale(${SCALE}) translate(-64 -64)">${glyph}</g></mask></defs>` +
	`<path d="${SQUIRCLE}" fill="${colour}"/>` +
	`<rect width="128" height="128" fill="${GLYPH}" mask="url(#${id})"/></svg>\n`;
