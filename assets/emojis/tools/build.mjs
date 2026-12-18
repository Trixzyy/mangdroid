// Writes each icon's SVG source and 128 px PNG, then the sheets and the manifest from those PNGs.
// Run from the repository root: npm i --no-save @resvg/resvg-js && node assets/emojis/tools/build.mjs
import { readFileSync, readdirSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { svg } from "./kit.mjs";
import { GROUPS, ICONS } from "./icons.mjs";

const { Resvg } = createRequire(import.meta.url)("@resvg/resvg-js");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const FONT = { loadSystemFonts: true, defaultFontFamily: "DejaVu Sans" };
const render = (source, width) => new Resvg(source, { fitTo: { mode: "width", value: width }, font: FONT }).render().asPng();

for (const dir of ["svg", "png"]) {
	rmSync(join(root, dir), { recursive: true, force: true });
	mkdirSync(join(root, dir));
}
for (const icon of ICONS) {
	const fit = icon.fit ?? 1;
	const source = svg(fit === 1 ? icon.draw() : `<g transform="translate(64 64) scale(${fit}) translate(-64 -64)">${icon.draw()}</g>`);
	writeFileSync(join(root, "svg", `${icon.file}.svg`), source);
	writeFileSync(join(root, "png", `${icon.file}.png`), render(source, 128));
}

// Every sheet below embeds the exported PNG bytes, never a fresh render.
const exported = (file) => `data:image/png;base64,${readFileSync(join(root, "png", `${file}.png`)).toString("base64")}`;
const text = (x, y, size, colour, words, extra = "") =>
	`<text x="${x}" y="${y}" font-family="DejaVu Sans" font-size="${size}" fill="${colour}" ${extra}>${words}</text>`;
const page = (width, height, body) =>
	`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#1E1F22"/>${body}</svg>`;

// Contact sheet: each icon at its exported 128 px, then at 32 and 22 px on Discord's dark and light backgrounds.
{
	const COLS = 6, CW = 232, CH = 250, HEAD = 100;
	let y = HEAD;
	const parts = [
		text(32, 52, 32, "#FF9F1C", "mangdroid emoji pack", 'font-weight="700"'),
		text(32, 82, 16, "#B5BAC1", `${ICONS.length} icons, 128 × 128 PNG. Each at full size, then at 32 and 22 px on Discord's dark and light themes.`),
	];
	for (const [group, title] of Object.entries(GROUPS)) {
		const list = ICONS.filter((i) => i.group === group);
		parts.push(text(32, y + 36, 22, "#F2F3F5", title, 'font-weight="700"'));
		y += 54;
		list.forEach((icon, i) => {
			const x = 24 + (i % COLS) * CW;
			const top = y + Math.floor(i / COLS) * CH;
			const href = exported(icon.file);
			parts.push(
				`<rect x="${x}" y="${top}" width="${CW - 16}" height="${CH - 16}" rx="14" fill="#2B2D31"/>`,
				`<image x="${x + 44}" y="${top + 10}" width="128" height="128" href="${href}"/>`,
				`<rect x="${x + 14}" y="${top + 148}" width="92" height="44" rx="8" fill="#313338"/>`,
				`<image x="${x + 22}" y="${top + 154}" width="32" height="32" href="${href}"/>`,
				`<image x="${x + 70}" y="${top + 159}" width="22" height="22" href="${href}"/>`,
				`<rect x="${x + 110}" y="${top + 148}" width="92" height="44" rx="8" fill="#FFFFFF"/>`,
				`<image x="${x + 118}" y="${top + 154}" width="32" height="32" href="${href}"/>`,
				`<image x="${x + 166}" y="${top + 159}" width="22" height="22" href="${href}"/>`,
				text(x + (CW - 16) / 2, top + 218, 14, "#DBDEE1", `${icon.file}.png`, 'text-anchor="middle"'),
			);
		});
		y += Math.ceil(list.length / COLS) * CH + 6;
	}
	const width = 24 + COLS * CW + 8;
	writeFileSync(join(root, "contact-sheet.png"), render(page(width, y + 10, parts.join("")), width));
}

// Discord-size preview: every icon at 32 px inside a mock message line, dark theme then light.
{
	const PER = 18, STEP = 44, PAD = 24;
	const rows = Math.ceil(ICONS.length / PER);
	const band = rows * STEP + 2 * PAD;
	const width = PAD * 2 + PER * STEP;
	const parts = [];
	["#313338", "#FFFFFF"].forEach((bg, b) => {
		const top = b * band;
		parts.push(`<rect x="0" y="${top}" width="${width}" height="${band}" fill="${bg}"/>`);
		ICONS.forEach((icon, i) => {
			const x = PAD + (i % PER) * STEP;
			const y = top + PAD + Math.floor(i / PER) * STEP;
			parts.push(`<image x="${x}" y="${y}" width="32" height="32" href="${exported(icon.file)}"/>`);
		});
	});
	writeFileSync(join(root, "preview-32.png"), render(page(width, band * 2, parts.join("")), width));
}

// The style test the pack was checked against before the rest was drawn.
{
	const TEST = ["success", "error", "next", "mangdroid", "meso", "category_music"];
	const sizes = [128, 32, 22];
	const rowH = (s) => s + 24;
	const height = 2 * sizes.reduce((n, s) => n + rowH(s), 0);
	const width = 24 + TEST.length * 152;
	const parts = [];
	let y = 0;
	for (const bg of ["#313338", "#FFFFFF"])
		for (const s of sizes) {
			parts.push(`<rect x="0" y="${y}" width="${width}" height="${rowH(s)}" fill="${bg}"/>`);
			TEST.forEach((file, i) =>
				parts.push(`<image x="${24 + i * 152 + (128 - s) / 2}" y="${y + 12}" width="${s}" height="${s}" href="${exported(file)}"/>`),
			);
			y += rowH(s);
		}
	writeFileSync(join(root, "style-test.png"), render(page(width, height, parts.join("")), width));
}

const discordName = (file) => `md_${file.replace(/^category_/, "cat_")}`;
const manifest = ICONS.map((icon) => ({
	key: icon.file,
	discordName: discordName(icon.file),
	file: `png/${icon.file}.png`,
	source: `svg/${icon.file}.svg`,
	group: icon.group,
	replaces: icon.keys,
	purpose: icon.purpose,
	references: icon.refs,
	discordId: null,
}));
writeFileSync(join(root, "manifest.json"), `${JSON.stringify(manifest, null, "\t")}\n`);

const table = ICONS.map((i) => `| \`${i.file}\` | \`${discordName(i.file)}\` | \`png/${i.file}.png\` | ${i.keys.map((k) => `\`${k}\``).join(", ") || "—"} | |`).join("\n");
const inventory = Object.entries(GROUPS)
	.map(([g, title]) => `### ${title}\n\n${ICONS.filter((i) => i.group === g).map((i) => `- **${i.file}**: ${i.purpose}`).join("\n")}`)
	.join("\n\n");
const readme = readFileSync(join(root, "tools", "README.template.md"), "utf8")
	.replaceAll("{{count}}", String(ICONS.length))
	.replace("{{inventory}}", inventory)
	.replace("{{table}}", table);
writeFileSync(join(root, "README.md"), readme);

const pngs = readdirSync(join(root, "png"));
if (pngs.length !== ICONS.length) throw new Error(`Expected ${ICONS.length} PNGs, found ${pngs.length}`);
console.log(`Wrote ${ICONS.length} icons.`);
