/** Which MongoDB this machine can run, worked out from what is known and then proved by starting one. */

/** Tested with the bot's own data. A new one is pinned by hand, after testing, rather than followed. */
export const IMAGES = {
	newest: "mongo:8.0.40-noble",
	/** Not touched by the kernel fault below, and still given security fixes. */
	fallback: "mongo:7.0.50-jammy",
} as const;

export interface Kernel {
	major: number;
	minor: number;
	patch: number;
}

export function readKernel(release: string): Kernel | null {
	const match = /^(\d+)\.(\d+)(?:\.(\d+))?/.exec(release);
	if (match === null) return null;
	return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3] ?? "0") };
}

const order = (kernel: Kernel): number => kernel.major * 1_000_000 + kernel.minor * 1_000 + kernel.patch;

/** Linux 6.19 up to 7.0.13, where MongoDB 8 stops after about a minute and can damage what it holds. */
export function kernelBreaksMongo8(release: string): boolean {
	const kernel = readKernel(release);
	if (kernel === null) return false;
	return (
		order(kernel) >= order({ major: 6, minor: 19, patch: 0 }) &&
		order(kernel) <= order({ major: 7, minor: 0, patch: 13 })
	);
}

/** The images to try, best first. The one a kernel is known to break is not even tried, since it can look fine at first. */
export function candidates(release: string): string[] {
	return kernelBreaksMongo8(release) ? [IMAGES.fallback] : [IMAGES.newest, IMAGES.fallback];
}

const GB = 1024 ** 3;
const MIN_CACHE_GB = 0.25;
const MAX_CACHE_GB = 1;

/**
 * How much memory MongoDB may take. Left alone it takes half the machine, which on a Raspberry Pi is the bot's half.
 * The limit is a backstop well above the cache, because reaching it stops the database.
 */
export function memoryFor(totalBytes: number): { cacheGb: number; limitMb: number } {
	const tenth = totalBytes / GB / 10;
	const cacheGb = Math.round(Math.min(MAX_CACHE_GB, Math.max(MIN_CACHE_GB, tenth)) * 100) / 100;
	return { cacheGb, limitMb: Math.round(cacheGb * 2 * 1024 + 768) };
}

/** `mmcblk0p2` is partition 2 of `mmcblk0`; null for a disk that is not on the card reader's bus. */
export function cardDevice(source: string): string | null {
	return /^\/dev\/(mmcblk\d+)(?:p\d+)?$/.exec(source.trim())?.[1] ?? null;
}

/** Every MongoDB since 5.0 needs ARMv8.1's atomics, which a Raspberry Pi 4 and older do not have. */
export function armTooOld(architecture: string, cpuinfo: string): boolean {
	if (!/^(aarch64|arm64)$/.test(architecture)) return false;
	const features = /^Features\s*:\s*(.*)$/m.exec(cpuinfo)?.[1];
	return features !== undefined && !features.split(/\s+/).includes("atomics");
}
