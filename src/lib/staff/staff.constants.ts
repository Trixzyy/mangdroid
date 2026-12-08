import { type StaffAction } from "@testify/shared";

export const STAFF_COMMAND = "staff";

export const STAFF_PANEL_ID = "staff";

/** Approve, deny and lift buttons on the posts in the request channel. */
export const STAFF_REQUEST_ID = "staffreq";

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
};
