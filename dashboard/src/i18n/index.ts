import i18next, { type ParseKeys } from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import resourcesToBackend from "i18next-resources-to-backend";
import { initReactI18next } from "react-i18next";
import en from "./locales/en.json?words=everywhere";
import { PAGE_WORDS, type PageWords } from "@/i18n/words";
import { BUILT_IN_BOT_NAME } from "@/lib/brand";
import { formatNumber } from "@/lib/intl";

export type TranslationKey = ParseKeys<"translation">;

export const LOCALES = ["en", "de", "es", "fr", "it", "ja", "nl", "ru"] as const;
export type Locale = (typeof LOCALES)[number];

export const LOCALE_NAMES: Record<Locale, string> = {
	en: "English",
	de: "Deutsch",
	es: "Español",
	fr: "Français",
	it: "Italiano",
	ja: "日本語",
	nl: "Nederlands",
	ru: "Русский",
};

const LOCALE_STORAGE_KEY = "testify:locale";

const BOT_NAMED = "botNamed";

export function isLocale(value: unknown): value is Locale {
	return LOCALES.some((locale) => locale === value);
}

/** A browser's language as a tag `Intl` accepts: Chromium on a POSIX host reports `en-US@posix`, which throws. */
export function readableTag(language: string): string {
	const tag = language.split("@")[0]?.replace(/_/g, "-") ?? "";
	try {
		return Intl.getCanonicalLocales(tag)[0] ?? "en";
	} catch {
		return "en";
	}
}

type Dictionary = Promise<{ default: Record<string, unknown> }>;

/** `vite.config.ts` answers each address with that part of the file alone, so a visit fetches no words it never shows. */
const DICTIONARIES: Record<PageWords | "translation", (language: string) => Dictionary> = {
	translation: async (language) => import(`./locales/${language}.json?words=everywhere`) as Dictionary,
	owner: async (language) => import(`./locales/${language}.json?words=owner`) as Dictionary,
	legal: async (language) => import(`./locales/${language}.json?words=legal`) as Dictionary,
};

const lazyDictionaries = resourcesToBackend(async (language: string, part: keyof typeof DICTIONARIES) =>
	DICTIONARIES[part](language),
);

void i18next
	.use(lazyDictionaries)
	.use(LanguageDetector)
	.use(initReactI18next)
	.init({
		resources: { en: { translation: en } },
		// The bundled English stays authoritative while a lazy dictionary is still in flight.
		partialBundledLanguages: true,
		fallbackLng: "en",
		fallbackNS: [...PAGE_WORDS],
		// Japanese joins sentences with nothing, so an empty translation is a translation, not a gap.
		returnEmptyString: true,
		supportedLngs: [...LOCALES],
		// `es-419` and `de-AT` should get Spanish and German rather than falling through to English.
		nonExplicitSupportedLngs: true,
		detection: {
			order: ["localStorage", "navigator"],
			lookupLocalStorage: LOCALE_STORAGE_KEY,
			caches: ["localStorage"],
			convertDetectedLanguage: readableTag,
		},
		interpolation: {
			// React escapes before anything reaches the DOM, and escaping twice mangles an apostrophe.
			escapeValue: false,
			defaultVariables: { bot: BUILT_IN_BOT_NAME },
		},
		react: { bindI18n: `languageChanged ${BOT_NAMED}` },
	});

/** Called as the page's own code is fetched, and fails as that does, so a page never opens on the names of its words. */
export async function loadWords(page: PageWords): Promise<void> {
	await i18next.loadNamespaces(page);
	if (i18next.languages.some((language) => i18next.hasResourceBundle(language, page))) return;

	// i18next keeps a failure to itself, so English is asked for directly, which either throws or is good enough.
	i18next.addResourceBundle("en", page, (await DICTIONARIES[page]("en")).default);
}

export function currentBotName(): string {
	const name: unknown = i18next.options.interpolation?.defaultVariables?.bot;
	return typeof name === "string" ? name : BUILT_IN_BOT_NAME;
}

export function nameTheBot(name: string): void {
	const variables = i18next.options.interpolation?.defaultVariables;
	if (variables === undefined || variables.bot === name) return;

	variables.bot = name;
	// A tick later, or a component re-subscribing in the same commit as the answer never hears it.
	queueMicrotask(() => i18next.emit(BOT_NAMED));
}

// `{{count, number}}` is written by the same formatter as every other number, in a locale the browser accepts.
i18next.services.formatter?.add("number", (value: unknown) =>
	typeof value === "number" ? formatNumber(value) : String(value),
);

/** i18next does not set `lang`, and a screen reader needs it to read each language in its own voice. */
function markDocumentLanguage(): void {
	document.documentElement.lang = isLocale(i18next.resolvedLanguage) ? i18next.resolvedLanguage : "en";
}

i18next.on("languageChanged", markDocumentLanguage);
if (typeof document !== "undefined") markDocumentLanguage();

export { i18next };
