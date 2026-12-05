import { Welcome, type WelcomeSettings } from "@database/models/welcome.schema";

const UPSERT = { upsert: true as const, new: true as const, lean: true as const, setDefaultsOnInsert: true as const };

/**
 * `.lean()` hands stored bytes back as a BSON Binary rather than a Buffer, and canvas cannot
 * draw a Binary, so the card silently fell back to the default background.
 */
function asBuffer(data: unknown): Buffer {
  if (Buffer.isBuffer(data)) return data;
  if (data instanceof Uint8Array) return Buffer.from(data);
  if (data !== null && typeof data === "object" && "buffer" in data) {
    const inner = (data as { buffer: unknown }).buffer;
    if (inner instanceof Uint8Array) return Buffer.from(inner);
  }
  return Buffer.alloc(0);
}

/** Every read goes through here, so the rest of the bot only ever sees a real Buffer. */
function withBuffer(settings: WelcomeSettings | null): WelcomeSettings | null {
  if (settings?.background) {
    settings.background.data = asBuffer(settings.background.data);
  }
  return settings;
}

export async function getWelcome(guildId: string): Promise<WelcomeSettings | null> {
  const settings = await Welcome.findOne({ guildId }).lean<WelcomeSettings>().exec();
  return withBuffer(settings);
}

/** Partial update, so the panel can change one setting without resending the rest. */
export async function saveWelcome(
  guildId: string,
  patch: Partial<Pick<WelcomeSettings, "channelId" | "message" | "style" | "background">>,
): Promise<WelcomeSettings> {
  const saved = (await Welcome.findOneAndUpdate({ guildId }, { $set: patch }, UPSERT).exec()) as WelcomeSettings;
  return withBuffer(saved) as WelcomeSettings;
}

export async function disableWelcome(guildId: string): Promise<boolean> {
  return (await Welcome.deleteOne({ guildId }).exec()).deletedCount > 0;
}

export async function purgeWelcome(guildId: string): Promise<void> {
  await Welcome.deleteMany({ guildId }).exec();
}
