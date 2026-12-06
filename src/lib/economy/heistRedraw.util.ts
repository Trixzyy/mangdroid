/** One edit in flight per heist message; presses that land meanwhile ask for one more edit with whatever is newest. */

const drawing = new Map<string, { again: boolean }>();

/** Runs `draw` now, or, when one is already running for this key, once more after it with the latest state. */
export async function redrawOnce(key: string, draw: () => Promise<void>): Promise<void> {
	const running = drawing.get(key);
	if (running !== undefined) {
		running.again = true;
		return;
	}

	const slot: { again: boolean } = { again: false };
	drawing.set(key, slot);
	try {
		let more = true;
		while (more) {
			slot.again = false;
			await draw();
			more = asked(slot);
		}
	} finally {
		drawing.delete(key);
	}
}

function asked(slot: { again: boolean }): boolean {
	return slot.again;
}

export function resetHeistRedraws(): void {
	drawing.clear();
}
