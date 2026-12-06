import { z } from "zod";
import { snowflake } from "./schemas";
import { plainText } from "./text";

export const VERIFY_LIMITS = {
	maxMessage: 1_000,
} as const;

/** What a member who verified before and comes back without the role is offered: the code again, or the role straight back. */
export const VERIFY_REJOIN = ["again", "regrant"] as const;
export type VerifyRejoin = (typeof VERIFY_REJOIN)[number];

export interface VerificationConfigResponse {
	/** False when no record exists at all, which is how the bot stores "off". */
	enabled: boolean;
	channelId: string | null;
	roleId: string | null;
	message: string;
	posted: boolean;
	verifiedCount: number;
	/** Discord refuses a role at or above the bot's own, and the form is the only place to say so in time. */
	roleTooHigh: boolean;
	/** The chosen role was deleted, so nobody can verify until another is picked. */
	roleMissing: boolean;
	rejoin: VerifyRejoin;
}

export const verificationPatchSchema = z
	.object({
		enabled: z.boolean(),
		channelId: snowflake.nullable(),
		roleId: snowflake.nullable(),
		message: plainText(1, VERIFY_LIMITS.maxMessage),
		rejoin: z.enum(VERIFY_REJOIN),
		/** Posts the panel, or edits the one already there. Never implied by another field. */
		publish: z.literal(true),
	})
	.partial()
	.refine((patch) => Object.keys(patch).length > 0, "must change something");

export type VerificationPatch = z.infer<typeof verificationPatchSchema>;

export function verificationBlocked(config: { channelId: string | null; roleId: string | null }): string | null {
	const missing = [
		config.channelId === null ? "a channel" : null,
		config.roleId === null ? "a role to grant" : null,
	].filter((part): part is string => part !== null);

	return missing.length === 0 ? null : `Choose ${missing.join(" and ")} before posting the panel.`;
}
