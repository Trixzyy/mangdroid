import { Welcome, type WelcomeSettings } from "@database/models/welcome.schema";

const UPSERT = {
	upsert: true as const,
	returnDocument: "after" as const,
	lean: true as const,
	setDefaultsOnInsert: true as const,
};

/**
 * `.lean()` hands stored bytes back as a BSON Binary rather than a Buffer, and canvas cannot
 * draw a Binary, so the card silently fell back to the default background.
 */
function asBuffer(data: unknown): Buffer {
	if (Buffer.isBuffer(data)) return data;
	if (data instanceof Uint8Array) return Buffer.from(data);
	if (data !== null && typeof data === "object" && "buffer" in data) {
		const inner = data.buffer;
		if (inner instanceof Uint8Array) return Buffer.from(inner);
	}
	return Buffer.alloc(0);
}

/** Every read goes through here, so the rest of the bot only ever sees a real Buffer, or none where it was not asked for. */
function withBuffer(settings: WelcomeSettings | null): WelcomeSettings | null {
	if (settings?.background?.data !== undefined) {
		settings.background.data = asBuffer(settings.background.data);
	}
	return settings;
}

/**
 * The greeting new members get, so null while it is off; `evenIfOff` reads the words kept for turning it on again.
 * `picture: false` leaves the background's bytes, up to 4 MB, in the database and its name and type in the answer.
 */
export async function getWelcome(
	guildId: string,
	{ evenIfOff = false, picture = true } = {},
): Promise<WelcomeSettings | null> {
	const settings = await Welcome.findOne(
		evenIfOff ? { guildId } : { guildId, enabled: { $ne: false } },
		picture ? {} : { "background.data": 0 },
	)
		.lean<WelcomeSettings>()
		.exec();
	return withBuffer(settings);
}

/** Partial update, so the panel can change one setting without resending the rest; it turns the greeting on unless told not to. */
export async function saveWelcome(
	guildId: string,
	patch: Partial<Pick<WelcomeSettings, "enabled" | "channelId" | "message" | "style" | "background">>,
): Promise<WelcomeSettings> {
	const saved = (await Welcome.findOneAndUpdate(
		{ guildId },
		{ $set: { enabled: true, ...patch } },
		UPSERT,
	).exec()) as WelcomeSettings;
	return withBuffer(saved)!;
}

export async function disableWelcome(guildId: string): Promise<void> {
	await Welcome.updateOne({ guildId }, { $set: { enabled: false } }).exec();
}

export async function purgeWelcome(guildId: string): Promise<void> {
	await Welcome.deleteMany({ guildId }).exec();
}
