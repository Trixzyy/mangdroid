import { HOUR_MS } from "@config/constants";
import { writePulses } from "@database/repositories/economyPulseRepository";

let counted = 0;

/** Counts every server's money once an hour, for the line on the live economy page. A failed hour is tried again. */
export async function countPulses(now: number = Date.now()): Promise<void> {
	const hour = Math.floor(now / HOUR_MS) * HOUR_MS;
	if (hour === counted) return;
	await writePulses(new Date(hour));
	counted = hour;
}
