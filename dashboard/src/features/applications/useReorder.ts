import { type KeyboardEvent, type PointerEvent, type RefObject, useEffect, useRef, useState } from "react";

const EDGE_PX = 72;
const SCROLL_PX = 12;

interface Drag {
	from: number;
	/** The gap it would drop into, counted before the item leaves its place. */
	gap: number;
}

export interface HandleProps {
	onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void;
	onPointerMove: (event: PointerEvent<HTMLButtonElement>) => void;
	onPointerUp: () => void;
	onPointerCancel: () => void;
	onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
}

/** The gap a pointer at `y` points at, given each item's box from top to bottom. */
export function gapAt(boxes: readonly { top: number; height: number }[], y: number): number {
	const below = boxes.findIndex(({ top, height }) => y < top + height / 2);
	return below === -1 ? boxes.length : below;
}

/** Where an item lands once it has left its place; its own two gaps both leave it where it was. */
export function landing({ from, gap }: Drag): number {
	return gap > from ? gap - 1 : gap;
}

/**
 * Reordering a list by a handle: dragged with a mouse or a finger, moved with the arrow keys, and put back by Escape.
 * Nothing moves until the drop, so the item being dragged never jumps from under the pointer.
 */
export function useReorder(
	list: RefObject<HTMLElement | null>,
	count: number,
	onMove: (from: number, to: number) => void,
): { drag: Drag | null; handle: (index: number) => HandleProps } {
	const [drag, setDrag] = useState<Drag | null>(null);
	const pointer = useRef(0);
	const dragging = drag !== null;

	const point = (y: number): void => {
		pointer.current = y;
		const boxes = [...(list.current?.children ?? [])].map((item) => item.getBoundingClientRect());
		const gap = gapAt(boxes, y);
		setDrag((held) => (held === null || held.gap === gap ? held : { ...held, gap }));
	};
	const latest = useRef(point);
	useEffect(() => {
		latest.current = point;
	});

	// A finger held near the edge brings the rest of a long list to it.
	useEffect(() => {
		if (!dragging) return;
		let frame = 0;
		const scroll = (): void => {
			const y = pointer.current;
			const by = y < EDGE_PX ? -SCROLL_PX : y > window.innerHeight - EDGE_PX ? SCROLL_PX : 0;
			if (by !== 0) {
				window.scrollBy(0, by);
				latest.current(y);
			}
			frame = requestAnimationFrame(scroll);
		};
		const cancel = (event: globalThis.KeyboardEvent): void => {
			if (event.key === "Escape") setDrag(null);
		};
		frame = requestAnimationFrame(scroll);
		document.addEventListener("keydown", cancel);
		return () => {
			cancelAnimationFrame(frame);
			document.removeEventListener("keydown", cancel);
		};
	}, [dragging]);

	const handle = (index: number): HandleProps => ({
		onPointerDown: (event) => {
			if (event.button !== 0) return;
			event.currentTarget.setPointerCapture(event.pointerId);
			pointer.current = event.clientY;
			setDrag({ from: index, gap: index });
		},
		onPointerMove: (event) => {
			if (dragging) point(event.clientY);
		},
		onPointerUp: () => {
			if (drag !== null && landing(drag) !== drag.from) onMove(drag.from, landing(drag));
			setDrag(null);
		},
		onPointerCancel: () => {
			setDrag(null);
		},
		onKeyDown: (event) => {
			const to = event.key === "ArrowUp" ? index - 1 : event.key === "ArrowDown" ? index + 1 : index;
			if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
			event.preventDefault();
			if (to >= 0 && to < count) onMove(index, to);
		},
	});

	return { drag, handle };
}
