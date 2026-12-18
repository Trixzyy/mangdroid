// The pack's one drawing system: a single plum outline at one weight, flat fills, no shading.
export const INK = "#2A1633";
export const W = 8; // outline width at 128 px
export const C = {
	orange: "#FF9F1C", yellow: "#FFC93C", green: "#36B864", red: "#EE4B4B",
	blue: "#3E8EF0", cream: "#FFF6E5", pink: "#FF5C9E", purple: "#8F63F2",
	teal: "#21B5A6", grey: "#A3A6B8", indigo: "#5B6CF0",
};
const o = `stroke="${INK}" stroke-width="${W}" stroke-linejoin="round" stroke-linecap="round"`;
export const fill = (el, colour, extra = "") => el.replace(/\/?>$/, ` fill="${colour}" ${o} ${extra}/>`);
export const circle = (cx, cy, r, colour) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${colour}" ${o}/>`;
export const path = (d, colour, extra = "") => `<path d="${d}" fill="${colour}" ${o} ${extra}/>`;
export const rect = (x, y, w, h, rx, colour, extra = "") =>
	`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${colour}" ${o} ${extra}/>`;
// A thick line with the outline wrapped round it: ink underneath, colour on top.
export const bar = (d, colour, width) =>
	`<path d="${d}" fill="none" stroke="${INK}" stroke-width="${width + 2 * W}" stroke-linejoin="round" stroke-linecap="round"/>` +
	`<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"/>`;
// A symbol drawn on a fill: no outline of its own.
export const mark = (d, colour, width = 13) =>
	`<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"/>`;
export const dot = (cx, cy, r, colour = INK) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${colour}"/>`;
export const svg = (body) =>
	`<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">${body}</svg>\n`;
// A polygon with points at alternating radii, for stars, rosettes and gears.
export const ring = (cx, cy, radii, count, turn = -90) =>
	Array.from({ length: count * radii.length }, (_, i) => {
		const a = ((turn + (360 * i) / (count * radii.length)) * Math.PI) / 180;
		const r = radii[i % radii.length];
		return `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
	});
export const poly = (points, colour) => path(`M${points.join(" L")} Z`, colour);
