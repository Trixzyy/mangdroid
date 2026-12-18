// Writes every icon's SVG source and PNG, the contact sheet and the manifest, from icons.mjs.
// Run from the repository root: npm i --no-save @resvg/resvg-js && node assets/emojis/tools/build.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { svg } from "./draw.mjs";
import { GROUPS, ICONS } from "./icons.mjs";

const require = createRequire(import.meta.url);
const { Resvg } = require("@resvg/resvg-js");

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

const render = (source, width) =>
	new Resvg(source, { fitTo: { mode: "width", value: width }, font: { loadSystemFonts: true, defaultFontFamily: "DejaVu Sans" } })
		.render()
		.asPng();

mkdirSync(join(root, "svg"), { recursive: true });
mkdirSync(join(root, "png"), { recursive: true });

const emojiName = (file) => `md_${file.replace(/^category_/, "cat_")}`;

for (const icon of ICONS) {
	const fit = icon.fit ?? 1;
	const source = svg((c) =>
		fit === 1 ? icon.draw(c) : `<g transform="translate(128 128) scale(${fit}) translate(-128 -128)">${icon.draw(c)}</g>`,
	);
	writeFileSync(join(root, "svg", `${icon.file}.svg`), source);
	writeFileSync(join(root, "png", `${icon.file}.png`), render(source, 256));
}

// The sheet: each icon large, then at 32 px on Discord's dark and light message backgrounds.
const COLS = 6;
const CELL_W = 220;
const CELL_H = 236;
const HEAD = 96;
const GROUP_H = 56;
let y = HEAD;
const cells = [];
for (const [group, title] of Object.entries(GROUPS)) {
	const list = ICONS.filter((i) => i.group === group);
	cells.push(`<text x="32" y="${y + 38}" font-family="DejaVu Sans" font-weight="700" font-size="24" fill="#F2F3F5">${title}</text>`);
	y += GROUP_H;
	list.forEach((icon, i) => {
		const x = 24 + (i % COLS) * CELL_W;
		const top = y + Math.floor(i / COLS) * CELL_H;
		const png = readFileSync(join(root, "png", `${icon.file}.png`)).toString("base64");
		const href = `data:image/png;base64,${png}`;
		cells.push(
			`<rect x="${x}" y="${top}" width="${CELL_W - 16}" height="${CELL_H - 16}" rx="14" fill="#2B2D31"/>`,
			`<image x="${x + 46}" y="${top + 12}" width="112" height="112" href="${href}"/>`,
			`<rect x="${x + 24}" y="${top + 134}" width="72" height="44" rx="8" fill="#313338"/>`,
			`<image x="${x + 44}" y="${top + 140}" width="32" height="32" href="${href}"/>`,
			`<rect x="${x + 108}" y="${top + 134}" width="72" height="44" rx="8" fill="#FFFFFF"/>`,
			`<image x="${x + 128}" y="${top + 140}" width="32" height="32" href="${href}"/>`,
			`<text x="${x + (CELL_W - 16) / 2}" y="${top + 204}" text-anchor="middle" font-family="DejaVu Sans" font-size="15" fill="#DBDEE1">${icon.file}.png</text>`,
		);
	});
	y += Math.ceil(list.length / COLS) * CELL_H + 8;
}
const width = 24 + COLS * CELL_W + 8;
const sheet = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${y + 16}" viewBox="0 0 ${width} ${y + 16}">
<rect width="100%" height="100%" fill="#1E1F22"/>
<text x="32" y="52" font-family="DejaVu Sans" font-weight="700" font-size="32" fill="#FFA22E">mangdroid emoji pack</text>
<text x="32" y="80" font-family="DejaVu Sans" font-size="16" fill="#B5BAC1">${ICONS.length} icons. Each shown at preview size, then at 32 px on Discord's dark and light backgrounds.</text>
${cells.join("\n")}
</svg>`;
writeFileSync(join(root, "contact-sheet.png"), render(sheet, width));

const manifest = ICONS.map((icon) => ({
	key: icon.keys,
	discordName: emojiName(icon.file),
	file: `png/${icon.file}.png`,
	source: `svg/${icon.file}.svg`,
	group: icon.group,
	purpose: icon.purpose,
	references: icon.refs,
	essential: icon.essential,
	uploadStatus: "waiting for upload",
	discordId: null,
}));
writeFileSync(join(root, "manifest.json"), `${JSON.stringify(manifest, null, "\t")}\n`);
const cell = (text) => String(text).replaceAll("|", "\\|");
const essential = ICONS.filter((i) => i.essential).length;
const sections = Object.entries(GROUPS).map(([group, title]) => {
	const rows = ICONS.filter((i) => i.group === group).map(
		(i) =>
			`| ${i.keys.map((k) => `\`${cell(k)}\``).join("<br>")} | \`${emojiName(i.file)}\` | [\`png/${i.file}.png\`](png/${i.file}.png) | ${cell(i.purpose)} | ${i.refs.map(cell).join("<br>")} | ${i.essential ? "Essential" : "Optional"} | Waiting for upload |`,
	);
	return `### ${title}\n\n| Semantic key | Discord name | File | Purpose | Source references | Need | Upload status |\n| --- | --- | --- | --- | --- | --- | --- |\n${rows.join("\n")}`;
});
const handoff = ICONS.map((i) => `| \`${emojiName(i.file)}\` | \`png/${i.file}.png\` | ${i.keys.map((k) => `\`${cell(k)}\``).join(", ")} |  |`);
const readme = readFileSync(join(here, "README.template.md"), "utf8")
	.replace("{{count}}", String(ICONS.length))
	.replace("{{essential}}", String(essential))
	.replace("{{optional}}", String(ICONS.length - essential))
	.replace("{{manifest}}", sections.join("\n\n"))
	.replace("{{handoff}}", `| Discord name | File | Replaces | Emoji ID |\n| --- | --- | --- | --- |\n${handoff.join("\n")}`);
writeFileSync(join(root, "README.md"), readme);
console.log(`${ICONS.length} icons written.`);
