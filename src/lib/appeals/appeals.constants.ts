import { type StaffAction } from "@testify/shared";

/** The Accept and Refuse buttons on each appeal staff are shown, and the reason form behind them. */
export const APPEAL_ID = "appeal";

/** The manager's panel behind `/appeals`. */
export const APPEAL_SETTINGS_ID = "appealsettings";

/** The command's name, which its switch and the gate on every press are keyed by. */
export const APPEAL_COMMAND = "appeals";

/** Accepting an appeal lifts a ban, so whoever may unban decides them: one staff action, not a list of its own. */
export const APPEAL_ACTION = "unban" satisfies StaffAction;
