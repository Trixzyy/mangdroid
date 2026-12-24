import {
	armTooOld,
	candidates,
	cardDevice,
	IMAGES,
	kernelBreaksMongo8,
	memoryFor,
} from "../../../scripts/database/machine";

const GB = 1024 ** 3;

describe("choosing a MongoDB for a machine", () => {
	it.each([
		["6.18.44-v8-16k+", false],
		["6.19.0", true],
		["6.19.12-rpi", true],
		["7.0.13", true],
		["7.0.14", false],
		["7.1.0", false],
		["something else", false],
	])("knows whether Linux %s breaks MongoDB 8", (release, broken) => {
		expect(kernelBreaksMongo8(release)).toBe(broken);
	});

	/** It runs for about a minute first, so trying it would prove nothing. */
	it("does not even try MongoDB 8 on a kernel known to break it", () => {
		expect(candidates("6.19.3")).toEqual([IMAGES.fallback]);
		expect(candidates("6.12.47+rpt-rpi-2712")).toEqual([IMAGES.newest, IMAGES.fallback]);
	});

	it("pins the exact version of both", () => {
		for (const image of Object.values(IMAGES)) expect(image).toMatch(/^mongo:\d+\.\d+\.\d+-\w+$/);
	});

	it("refuses a Raspberry Pi 4 and takes a 5", () => {
		expect(armTooOld("aarch64", "Features\t: fp asimd evtstrm crc32 cpuid\n")).toBe(true);
		expect(armTooOld("aarch64", "Features\t: fp asimd evtstrm atomics fphp\n")).toBe(false);
		expect(armTooOld("x86_64", "")).toBe(false);
	});
});

describe("MongoDB's share of the memory", () => {
	it.each([
		[1, 0.25],
		[4, 0.4],
		[8, 0.8],
		[64, 1],
	])("on %i GB is %f GB of cache, under a limit it will not reach", (total, cacheGb) => {
		const memory = memoryFor(total * GB);
		expect(memory.cacheGb).toBe(cacheGb);
		expect(memory.limitMb).toBeGreaterThan(cacheGb * 1024 * 2);
	});
});

it("tells an SD card from a drive", () => {
	expect(cardDevice("/dev/mmcblk0p2")).toBe("mmcblk0");
	expect(cardDevice("/dev/nvme0n1p1")).toBeNull();
	expect(cardDevice("/dev/sda1")).toBeNull();
});
