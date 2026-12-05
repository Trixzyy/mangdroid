import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import { hexColour, THEME_COLOUR_KEYS, themeOf, type ResolvedTheme, type ThemeOverrides } from "@testify/shared";
import { repoRoot } from "@core/paths";

export const instanceSchema = z
	.object({
		theme: z
			.object({
				brand: hexColour.optional(),
				highlight: hexColour.optional(),
				backgroundFrom: hexColour.optional(),
				backgroundTo: hexColour.optional(),
				surface: hexColour.optional(),
				track: hexColour.optional(),
				text: hexColour.optional(),
				muted: hexColour.optional(),
				embedColours: z.enum(["theme", "category"]).optional(),
				scrimOpacity: z.number().min(0).max(0.8).optional(),
			})
			.partial()
			.strict()
			.optional(),
	})
	.strict();

export interface InstanceConfig {
	theme: ThemeOverrides;
	embedColours: "theme" | "category";
	scrimOpacity: number;
}

let cached: InstanceConfig | undefined;

export function loadInstanceConfig(): InstanceConfig {
	if (cached !== undefined) return cached;
	const path = resolve(repoRoot(), "testify.config.json");
	let source: unknown = {};
	if (existsSync(path)) {
		try {
			source = JSON.parse(readFileSync(path, "utf8"));
		} catch {
			throw new Error(`Could not parse ${path} as JSON. Fix the file and restart.`);
		}
	}
	const result = instanceSchema.safeParse(source);
	if (!result.success) {
		const issues = result.error.issues.map((issue) => `${issue.path.join(".") || "theme"}: ${issue.message}`);
		throw new Error(`testify.config.json is invalid:\n${issues.join("\n")}`);
	}
	const section = result.data.theme ?? {};
	const theme: ThemeOverrides = {};
	for (const key of THEME_COLOUR_KEYS) {
		const value = section[key];
		if (value !== undefined) theme[key] = value;
	}
	cached = Object.freeze({
		theme,
		embedColours: section.embedColours ?? "theme",
		scrimOpacity: section.scrimOpacity ?? 0.55,
	});
	return cached;
}

export function hostTheme(): ResolvedTheme {
	const config = loadInstanceConfig();
	return themeOf(config.theme, null);
}

export function resetInstanceConfig(): void {
	cached = undefined;
}

export function writeInstanceSchema(path = resolve(repoRoot(), "testify.config.schema.json")): void {
	const hex = { type: "string", pattern: "^#[0-9A-Fa-f]{6}$" };
	const schema = {
		$schema: "http://json-schema.org/draft-07/schema#",
		type: "object",
		additionalProperties: false,
		properties: {
			theme: {
				type: "object",
				additionalProperties: false,
				properties: {
					brand: hex,
					highlight: hex,
					backgroundFrom: hex,
					backgroundTo: hex,
					surface: hex,
					track: hex,
					text: hex,
					muted: hex,
					embedColours: { type: "string", enum: ["theme", "category"], default: "theme" },
					scrimOpacity: { type: "number", minimum: 0, maximum: 0.8, default: 0.55 },
				},
			},
		},
	};
	writeFileSync(path, `${JSON.stringify(schema, null, "\t")}\n`, "utf8");
}
