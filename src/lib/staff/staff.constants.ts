import { type StaffAction } from "@testify/shared";

export const STAFF_COMMAND = "staff";

export const STAFF_PANEL_ID = "staff";

/** Approve, deny and lift buttons on the posts in the request channel. */
export const STAFF_REQUEST_ID = "staffreq";

/** Set-up that also asks for a moderation permission: a level stands in for that one, and running it uses up no turn. */
export const STAFF_SETTINGS: Readonly<Record<string, StaffAction>> = {
	"word-filter": "timeout",
	"raid-protection": "timeout",
};

/** The commands a staff level can run without Discord's permission, by `command` or `command subcommand`. */
export const STAFF_COMMANDS: Readonly<Record<string, StaffAction>> = {
	warn: "warn",
	case: "cases",
	mute: "timeout",
	unmute: "timeout",
	clear: "purge",
	nickname: "nickname",
	kick: "kick",
	lock: "lock",
	unlock: "lock",
	slowmode: "slowmode",
	ban: "ban",
	unban: "unban",
	softban: "softban",
	role: "roles",
	"modmail close": "purge",
	create: "purge",
	starboard: "purge",
	...STAFF_SETTINGS,
};
