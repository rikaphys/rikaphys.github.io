/** Drawing and formatting helpers shared by the vector widgets (VectorSteps, VectorOperations). */
import type { Vec, View } from './base';

export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Vec, s: number): Vec => ({ x: a.x * s, y: a.y * s });
export const lerp = (a: Vec, b: Vec, t: number): Vec => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export const length = (v: Vec) => Math.hypot(v.x, v.y);
export const ORIGIN: Vec = { x: 0, y: 0 };

/** Read "x,y" from a data attribute. */
export function parseVec(text: string | undefined, fallback: Vec): Vec {
	const [x, y] = (text ?? '').split(',').map(Number);
	return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : fallback;
}

/** A number with at most `digits` decimals and no trailing zeros: 2, 2.5, −0.25. Never "−0". */
export function num(value: number, digits = 2): string {
	const rounded = Number(value.toFixed(digits));
	return (rounded === 0 ? 0 : rounded).toString().replace('-', '−');
}

export const vec = (v: Vec) => `(${num(v.x)}, ${num(v.y)})`;

/** Draws in world coordinates onto a canvas. */
export class Pen {
	constructor(
		private readonly ctx: CanvasRenderingContext2D,
		private readonly view: View,
		private readonly size: { width: number; height: number },
		private readonly font: string,
	) {}

	line(from: Vec, to: Vec, color: string, width = 1.5, dash: number[] = []): void {
		const { ctx } = this;
		const p = this.view.toScreen(from);
		const q = this.view.toScreen(to);
		ctx.strokeStyle = color;
		ctx.lineWidth = width;
		ctx.setLineDash(dash);
		ctx.beginPath();
		ctx.moveTo(p.x, p.y);
		ctx.lineTo(q.x, q.y);
		ctx.stroke();
		ctx.setLineDash([]);
	}

	/** An arrow from `from` to `to`. Dashed arrows get an outlined head. */
	arrow(from: Vec, to: Vec, color: string, width = 2.5, dash: number[] = []): void {
		const { ctx } = this;
		const p = this.view.toScreen(from);
		const q = this.view.toScreen(to);
		const len = Math.hypot(q.x - p.x, q.y - p.y);
		if (len < 1) return;
		const ux = (q.x - p.x) / len;
		const uy = (q.y - p.y) / len;
		const head = Math.min(14, len);
		const base = { x: q.x - ux * head, y: q.y - uy * head };

		ctx.strokeStyle = color;
		ctx.fillStyle = color;
		ctx.lineWidth = width;
		ctx.setLineDash(dash);
		ctx.beginPath();
		ctx.moveTo(p.x, p.y);
		ctx.lineTo(base.x, base.y);
		ctx.stroke();
		ctx.setLineDash([]);
		ctx.beginPath();
		ctx.moveTo(q.x, q.y);
		ctx.lineTo(base.x - uy * head * 0.45, base.y + ux * head * 0.45);
		ctx.lineTo(base.x + uy * head * 0.45, base.y - ux * head * 0.45);
		ctx.closePath();
		if (dash.length) {
			ctx.lineWidth = 1.5;
			ctx.stroke();
		} else {
			ctx.fill();
		}
	}

	/** A ring around a draggable tip. */
	handle(at: Vec, color: string): void {
		const p = this.view.toScreen(at);
		this.ctx.strokeStyle = color;
		this.ctx.lineWidth = 2;
		this.ctx.beginPath();
		this.ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
		this.ctx.stroke();
	}

	/** A filled circle, `radius` in pixels. */
	dot(at: Vec, color: string, radius: number): void {
		const p = this.view.toScreen(at);
		this.ctx.fillStyle = color;
		this.ctx.beginPath();
		this.ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
		this.ctx.fill();
	}

	/**
	 * A label beside the segment from `from` to `to`, at fraction `at` along it,
	 * on the side farther from the `avoid` points, and kept inside the canvas.
	 * With no points to avoid, `side` (1 or −1) picks the side.
	 */
	label(text: string, from: Vec, to: Vec, color: string, avoid: Vec[] = [], side: 1 | -1 = 1, at = 0.5): void {
		const { ctx } = this;
		const p = this.view.toScreen(from);
		const q = this.view.toScreen(to);
		const len = Math.hypot(q.x - p.x, q.y - p.y);
		if (len < 1) return;
		ctx.font = `600 15px ${this.font}`;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		const halfW = ctx.measureText(text).width / 2 + 4;
		const halfH = 10;
		const mid = { x: p.x + (q.x - p.x) * at, y: p.y + (q.y - p.y) * at };
		const n = { x: (q.y - p.y) / len, y: -(q.x - p.x) / len };
		// Far enough from the line that the text's box clears it, whatever the line's angle.
		const gap = 6 + Math.abs(n.x) * halfW + Math.abs(n.y) * halfH;
		const points = avoid.map((a) => this.view.toScreen(a));
		const room = (c: Vec) => (points.length ? Math.min(...points.map((a) => Math.hypot(a.x - c.x, a.y - c.y))) : 0);
		const clamp = (c: Vec) => ({
			x: Math.min(this.size.width - halfW, Math.max(halfW, c.x)),
			y: Math.min(this.size.height - halfH, Math.max(halfH, c.y)),
		});
		const sides = [1, -1].map((s) => clamp({ x: mid.x + n.x * gap * s, y: mid.y + n.y * gap * s }));
		const spot = points.length ? (room(sides[1]) > room(sides[0]) ? sides[1] : sides[0]) : sides[side === 1 ? 0 : 1];
		ctx.fillStyle = color;
		ctx.fillText(text, spot.x, spot.y);
	}

	/** A label just past the tip of the arrow from `from` to `to`, or beside it if that is outside the canvas. */
	tipLabel(text: string, from: Vec, to: Vec, color: string, avoid: Vec[] = []): void {
		const { ctx } = this;
		const p = this.view.toScreen(from);
		const q = this.view.toScreen(to);
		const len = Math.hypot(q.x - p.x, q.y - p.y);
		if (len < 1) return;
		ctx.font = `600 15px ${this.font}`;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		const halfW = ctx.measureText(text).width / 2 + 4;
		const halfH = 10;
		const ux = (q.x - p.x) / len;
		const uy = (q.y - p.y) / len;
		const past = { x: q.x + ux * (halfW + 6), y: q.y + uy * (halfH + 6) };
		const fits =
			past.x - halfW >= 0 && past.x + halfW <= this.size.width && past.y - halfH >= 0 && past.y + halfH <= this.size.height;
		if (!fits) return this.label(text, from, to, color, avoid, -1, 0.75);
		ctx.fillStyle = color;
		ctx.fillText(text, past.x, past.y);
	}
}

/**
 * Drag the tips of vectors, with the tips snapped to `snap` and kept within
 * `limit` (|x| ≤ limit.x, |y| ≤ limit.y).
 */
export function dragTips(options: {
	view: View;
	tips: () => Vec[];
	/** Tip indices that can be dragged right now. */
	active: () => number[];
	snap: number;
	limit: Vec;
	onMove: (index: number, tip: Vec) => void;
}) {
	return {
		hit: (p: Vec, radius: number) => {
			let best = -1;
			let bestDistance = radius;
			const tips = options.tips();
			for (const i of options.active()) {
				const s = options.view.toScreen(tips[i]);
				const d = Math.hypot(s.x - p.x, s.y - p.y);
				if (d <= bestDistance) {
					best = i;
					bestDistance = d;
				}
			}
			return best;
		},
		move: (index: number, p: Vec) => {
			const w = options.view.toWorld(p);
			const { snap, limit } = options;
			const fit = (v: number, max: number) => Math.round(Math.min(max, Math.max(-max, v)) / snap) * snap;
			options.onMove(index, { x: fit(w.x, limit.x), y: fit(w.y, limit.y) });
		},
	};
}
