import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { expireNextRequest } from "@database/repositories/staffRequestRepository";
import { countStrike, staffRequestPost } from "@lib/staff";

/** At most this many a run, so one busy minute cannot hold the job. */
const PER_RUN = 50;

/** Marks requests nobody decided in time as expired, which counts against whoever made them. */
export async function expireStaffRequests(client: TestifyClient): Promise<void> {
	for (let handled = 0; handled < PER_RUN; handled += 1) {
		const request = await expireNextRequest();
		if (request === null) return;

		const guild = client.guilds.cache.get(request.guildId);
		if (guild === undefined) continue;

		const channel = request.channelId === null ? undefined : guild.channels.cache.get(request.channelId);
		if (channel?.isTextBased() === true && request.messageId !== null) {
			await channel.messages
				.edit(request.messageId, staffRequestPost(request, { kind: "expired" }))
				.catch((error: unknown) => {
					client.logger.debug({ err: toError(error), guildId: guild.id }, "[STAFF] An expired request's post is gone.");
				});
		}
		await countStrike(client, guild, request);
	}
}
