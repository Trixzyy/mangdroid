export const strings = {
	generic: {
		guildOnly: "This command can only be used inside a server.",
		profanity: "That text includes profanity, which is not allowed here.",
	},

	economy: {
		insufficientWallet: (needed: number): string => `You need **${needed.toLocaleString()}** more in your wallet.`,
		insufficientBank: (needed: number): string => `You need **${needed.toLocaleString()}** more in your bank.`,
		amountPositive: "The amount has to be a positive whole number.",
		selfTarget: "You cannot target yourself with this command.",
		botTarget: "Bots do not have economy accounts.",
		notHere: "You can only send mesos to somebody in this server.",
	},

	ticket: {
		created: "Your ticket has been created.",
		alreadyExists: "You already have a ticket open. Close the current one before opening another.",
		alreadyClosing: "This ticket is already closing.",
		notSetUp: "Tickets are not switched on in this server. An admin can set them up with `/ticket setup`.",
		cannotCreate: "I need the Manage Channels permission to open a ticket. Ask an admin to give it to me.",
		noRoom: "This server has as many channels as Discord allows, so no ticket can open. Ask an admin to delete one.",
		staffRoleGone: "The role that handles tickets has been deleted. Ask an admin to pick another with `/ticket setup`.",
		staffOnly: "Only the staff who handle tickets can do that.",
		notYours: "Only the staff who handle tickets, and the member who opened this one, can do that.",
		notText:
			"This ticket's channel is no longer a text channel. Ask an admin to turn it back into one, or to delete it.",
		error: "Something went wrong, try again later.",
		welcomeTitle: "Your ticket is open",
		welcomeDescription:
			"Thanks for getting in touch. Describe the problem in as much detail as you can.\n\nA member of the team will be with you shortly.",
		closeLabel: "Close",
		lockLabel: "Lock",
		unlockLabel: "Unlock",
		claimLabel: "Claim",
		manageLabel: "Members",
		closingTitle: "This ticket is being closed…",
		closingDescription: "The ticket will be closed in 5 seconds.",
		locked: "Ticket was locked successfully.",
		alreadyLocked: "This ticket is already locked.",
		unlocked: "Ticket was unlocked successfully.",
		alreadyUnlocked: "This ticket is already unlocked.",
		claimed: "Ticket was successfully claimed by",
		alreadyClaimed: "Ticket is already claimed by",
		transcriptMember: "Opened by",
		transcriptClaimed: "Claimed by",
		transcriptModerator: "Closed by",
	},

	moderation: {
		hierarchyUser: "You cannot moderate someone with a role equal to or higher than yours.",
		hierarchyBot: "I cannot moderate someone with a role equal to or higher than mine.",
		notModeratable: "I am not able to moderate that member.",
		selfTarget: "You cannot use this command on yourself.",
		botTarget: "You cannot use this command on me.",
		memberNotFound: "That member is not in this server.",
	},

	testPost: {
		note: (what: string, server: string): string =>
			`-# A test of ${what} from the dashboard of **${server}**, sent only to you. The next message is what members will see.`,
		what: {
			greeting: "the welcome message",
			goodbye: "the goodbye message",
			birthday: "the birthday post",
			announcement: "an announcement",
			plain: "a message",
		},
		dmClosed:
			"Discord would not deliver a direct message to you. Allow direct messages from members of this server in your privacy settings, then try again.",
		notAMember: "You are not in this server, so there is no member to fill the message in for.",
	},

	verification: {
		alreadyVerified: "You are already verified in this server.",
		wrongCode: "That code is not correct, or has run out. Press Verify again for a new one.",
		cannotGiveRole: "I need the Manage Roles permission to verify you. Ask an admin to give it to me.",
		success: "You have been verified.",
		regranted: "Welcome back. You verified here before, so I have given the role back.",
	},

	site: {
		/** The landing page's own sentence, which a pasted link to the website unfurls with. */
		preview: (bot: string): string =>
			`${bot} brings moderation, levels, music, tickets and an economy to Discord. Type a command, or set the same things up in your browser.`,
	},
} as const;
