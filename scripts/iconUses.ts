import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

/** Which versions of each icon the code asks for, read from the source, so icons.ts can be held to them. */

export type UsedVersion = "glyph" | "white" | "animatedGlyph";

/** One place an icon is drawn, for the inventory. */
export interface IconUse {
	readonly at: string;
	readonly icon: string;
	readonly version: string;
	readonly context: string;
}

export interface IconUses {
	/** Icon name to the versions some call site needs. */
	readonly needs: Map<string, Set<UsedVersion>>;
	/** Every call site, in file and line order. */
	readonly uses: IconUse[];
	/** Call sites whose icon is not a literal, as `file:line`; their versions are declared by hand. */
	readonly unresolved: string[];
}

const SOLID = new Set(["Primary", "Success", "Danger"]);

function literals(node: ts.Expression): string[] | null {
	if (ts.isStringLiteral(node)) return [node.text];
	if (ts.isParenthesizedExpression(node)) return literals(node.expression);
	if (ts.isConditionalExpression(node)) {
		const [yes, no] = [literals(node.whenTrue), literals(node.whenFalse)];
		return yes === null || no === null ? null : [...yes, ...no];
	}
	if (ts.isAsExpression(node)) return literals(node.expression);
	return null;
}

/** The versions a button's style needs: a solid style the white glyph, grey or link the coloured one, unknown both. */
function forStyle(node: ts.Expression | undefined): UsedVersion[] {
	if (node === undefined) return ["glyph"];
	if (ts.isPropertyAccessExpression(node)) return [SOLID.has(node.name.text) ? "white" : "glyph"];
	if (ts.isParenthesizedExpression(node)) return forStyle(node.expression);
	if (ts.isConditionalExpression(node)) return [...forStyle(node.whenTrue), ...forStyle(node.whenFalse)];
	return ["glyph", "white"];
}

const STYLE_NAMES: Record<string, string> = {
	glyph: "coloured glyph",
	white: "white glyph",
	animatedGlyph: "animated glyph",
};

function styleName(node: ts.Expression | undefined): string {
	if (node === undefined) return "Secondary";
	if (ts.isPropertyAccessExpression(node)) return node.name.text;
	return "style chosen at run time";
}

function property(node: ts.ObjectLiteralExpression, name: string): ts.Expression | undefined {
	for (const entry of node.properties)
		if (ts.isPropertyAssignment(entry) && ts.isIdentifier(entry.name) && entry.name.text === name)
			return entry.initializer;
	return undefined;
}

export function readIconUses(files: readonly { path: string; text: string }[]): IconUses {
	const needs = new Map<string, Set<UsedVersion>>();
	const unresolved: string[] = [];
	const uses: IconUse[] = [];
	for (const { path, text } of files) {
		const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
		const at = (node: ts.Node): string =>
			`${path}:${String(source.getLineAndCharacterOfPosition(node.getStart()).line + 1)}`;
		const record = (node: ts.Expression, version: string, context: string): void => {
			const names = literals(node);
			uses.push({ at: at(node), icon: names === null ? "(chosen at run time)" : names.join(" or "), version, context });
		};
		const need = (node: ts.Expression, versions: readonly UsedVersion[], context: string): void => {
			record(node, [...new Set(versions)].map((version) => STYLE_NAMES[version]).join(" or "), context);
			const names = literals(node);
			if (names === null) {
				unresolved.push(at(node));
				return;
			}
			for (const name of names) {
				const set = needs.get(name) ?? new Set<UsedVersion>();
				for (const version of versions) set.add(version);
				needs.set(name, set);
			}
		};
		const visit = (node: ts.Node): void => {
			if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
				const [first, second, third] = node.arguments;
				const callee = node.expression.text;
				if (callee === "icon" && first !== undefined) record(first, "tile", "message text");
				if (callee === "animatedIcon" && first !== undefined) record(first, "animated tile", "reward moment");
				if (callee === "inlineIcon" && first !== undefined) need(first, ["glyph"], "inline in text");
				if (callee === "iconFact" && first !== undefined) need(first, ["glyph"], "row of facts");
				if (callee === "iconData" && first !== undefined) need(first, ["glyph"], "component emoji");
				if (callee === "animatedInlineIcon" && first !== undefined) need(first, ["animatedGlyph"], "reward amount");
				if (callee === "buttonIcon" && first !== undefined)
					need(first, forStyle(second), `button (${styleName(second)})`);
				if (callee === "linkButton" && third !== undefined) need(third, ["glyph"], "link button");
				if (callee === "formatMesos" && second !== undefined && ts.isObjectLiteralExpression(second)) {
					const look = property(second, "icon");
					const version: UsedVersion | null =
						look?.kind === ts.SyntaxKind.TrueKeyword
							? "glyph"
							: look !== undefined && ts.isStringLiteral(look) && look.text === "animated"
								? "animatedGlyph"
								: null;
					if (version !== null) {
						const context = version === "glyph" ? "headline amount" : "reward amount";
						uses.push({ at: at(second), icon: "mesos", version: STYLE_NAMES[version]!, context });
						needs.set("mesos", (needs.get("mesos") ?? new Set<UsedVersion>()).add(version));
					}
				}
			}
			if (ts.isObjectLiteralExpression(node)) {
				const iconOf = property(node, "icon");
				const isControl = property(node, "label") !== undefined && property(node, "title") === undefined;
				if (iconOf !== undefined && isControl && iconOf.kind !== ts.SyntaxKind.TrueKeyword) {
					const isOption = property(node, "value") !== undefined && property(node, "id") === undefined;
					if (isOption) need(iconOf, ["glyph"], "select option");
					else need(iconOf, forStyle(property(node, "style")), `button (${styleName(property(node, "style"))})`);
				} else if (
					iconOf !== undefined &&
					property(node, "title") !== undefined &&
					iconOf.kind !== ts.SyntaxKind.TrueKeyword
				)
					record(iconOf, "tile", "heading");
			}
			ts.forEachChild(node, visit);
		};
		visit(source);
	}
	return { needs, uses, unresolved };
}

export function sourceFiles(root: string, dir = join(root, "src")): { path: string; text: string }[] {
	return readdirSync(dir, { recursive: true, encoding: "utf8" })
		.filter((file) => file.endsWith(".ts"))
		.map((file) => join(dir, file))
		.map((path) => ({ path: relative(root, path).split("\\").join("/"), text: readFileSync(path, "utf8") }));
}

/** INVENTORY.md: one row per place an icon is drawn, regenerated by every build. */
export function inventoryMarkdown({ uses }: IconUses, total: number): string {
	const rows = uses.map((use) => `| \`${use.at}\` | ${use.icon} | ${use.version} | ${use.context} |`);
	return [
		"# Icon inventory",
		"",
		"Every place `src/` draws an icon: where, which icon, which version and in what context. Generated by `npm run emoji:build` from the source; do not edit it by hand.",
		"",
		`${String(uses.length)} uses; ${String(total)} emoji files are built for them.`,
		"",
		"Versions: the **tile** is the coloured square, the **coloured glyph** (`_g`) the symbol alone in its colour, the **white glyph** (`_w`) the symbol in white for a coloured button. An icon chosen at run time names its versions in `src/config/icons.ts` by hand.",
		"",
		"| Where | Icon | Version | Context |",
		"| --- | --- | --- | --- |",
		...rows,
		"",
	].join("\n");
}
