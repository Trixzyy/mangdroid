import deposit from "@commands/economy/subcommands/deposit.command";
import withdraw from "@commands/economy/subcommands/withdraw.command";
import { asSubcommand, defineCommand } from "@core/command";

export default defineCommand({
	name: "bank",
	description: "Moves money between your wallet and the bank.",
	category: "economy",
	private: true,
	guildOnly: true,
	subcommands: [asSubcommand(deposit), asSubcommand(withdraw)],
});
