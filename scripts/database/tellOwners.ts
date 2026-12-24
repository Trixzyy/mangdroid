import { resolveColor } from "discord.js";
import { parse } from "dotenv";
import { theme } from "@config/theme";

const DISCORD_API = "https://discord.com/api/v10";

/** Without the bot, which may be the very thing that is down. Answers how many owners it reached. */
export async function tellOwners(envText: string, title: string, lines: readonly string[]): Promise<number> {
	const env = parse(envText);
	const token = env.DISCORD_TOKEN ?? "";
	const owners = (env.DISCORD_OWNER_IDS ?? "").split(",").map((id) => id.trim());
	if (token === "") return 0;

	const post = async (path: string, body: unknown): Promise<unknown> => {
		const answer = await fetch(`${DISCORD_API}${path}`, {
			method: "POST",
			headers: { authorization: `Bot ${token}`, "content-type": "application/json" },
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(15_000),
		});
		if (!answer.ok) throw new Error(`Discord answered ${String(answer.status)}`);
		return answer.json();
	};

	const told = await Promise.allSettled(
		owners
			.filter((id) => /^\d{17,20}$/.test(id))
			.map(async (id) => {
				const channel = (await post("/users/@me/channels", { recipient_id: id })) as { id: string };
				await post(`/channels/${channel.id}/messages`, {
					embeds: [
						{
							description: `### ${title}\n${lines.join("\n")}`.slice(0, 4_000),
							color: resolveColor(theme.colours.error),
						},
					],
					allowed_mentions: { parse: [] },
				});
			}),
	);
	return told.filter(({ status }) => status === "fulfilled").length;
}
