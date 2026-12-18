import { createHash } from "node:crypto";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { imageSize } from "image-size";
import { MAX_PICTURE_SIDE } from "@lib/canvas/canvas.util";
import { APPLICATION_LIMITS } from "@testify/shared";

/** Scenario pictures: only a real PNG, JPEG, WebP or GIF is kept, and only as the bot drew it again. */

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;

export type ImageType = (typeof IMAGE_TYPES)[number];

export type ImageRefusal = "type" | "size" | "content" | "dimensions";

export interface CheckedImage {
	contentType: "image/png" | "image/jpeg" | "image/webp";
	bytes: number;
	width: number;
	height: number;
	sha256: string;
	data: Buffer;
}

const startsWith = (bytes: Uint8Array, signature: readonly number[], at = 0): boolean =>
	signature.every((byte, index) => bytes[at + index] === byte);

/** What the first bytes say the file is; the declared type is only ever compared with this, never trusted. */
export function sniffImage(bytes: Uint8Array): ImageType | null {
	if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
	if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
	if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38]) && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61) {
		return "image/gif";
	}
	if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8))
		return "image/webp";
	return null;
}

export function isImageType(value: string): value is ImageType {
	return (IMAGE_TYPES as readonly string[]).includes(value);
}

/**
 * Checks a picture before anything decodes it, then draws it again and keeps only the drawing, so metadata such as a
 * phone's location and anything hidden after the picture's own end never leave the upload. A GIF is kept as its first
 * frame, as a PNG.
 */
export async function checkImage(declared: string, body: Uint8Array): Promise<CheckedImage | ImageRefusal> {
	const type = declared.split(";")[0]?.trim().toLowerCase() ?? "";
	if (!isImageType(type)) return "type";
	if (body.length === 0 || body.length > APPLICATION_LIMITS.imageMaxBytes) return "size";
	if (sniffImage(body) !== type) return "content";

	let size: { width: number; height: number };
	try {
		const read = imageSize(body);
		size = { width: read.width, height: read.height };
	} catch {
		return "content";
	}
	if (size.width <= 0 || size.height <= 0 || size.width > MAX_PICTURE_SIDE || size.height > MAX_PICTURE_SIDE) {
		return "dimensions";
	}

	let picture;
	try {
		picture = await loadImage(Buffer.from(body));
	} catch {
		return "content";
	}
	const canvas = createCanvas(picture.width, picture.height);
	canvas.getContext("2d").drawImage(picture, 0, 0);

	const contentType = type === "image/gif" ? "image/png" : type;
	const data =
		contentType === "image/jpeg"
			? canvas.toBuffer("image/jpeg", 90)
			: contentType === "image/webp"
				? canvas.toBuffer("image/webp", 90)
				: canvas.toBuffer("image/png");
	if (data.length > APPLICATION_LIMITS.imageMaxBytes * 2) return "size";

	return {
		contentType,
		bytes: data.length,
		width: picture.width,
		height: picture.height,
		sha256: createHash("sha256").update(data).digest("hex"),
		data,
	};
}

/** A stored Binary reads back as a Buffer whichever way the driver hands it over. */
export function asBuffer(data: unknown): Buffer {
	if (Buffer.isBuffer(data)) return data;
	if (data instanceof Uint8Array) return Buffer.from(data);
	const inner = (data as { buffer?: unknown } | null)?.buffer;
	return inner instanceof Uint8Array ? Buffer.from(inner) : Buffer.alloc(0);
}
