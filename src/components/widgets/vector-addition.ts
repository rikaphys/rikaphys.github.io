import { CanvasWidget, View, type Vec } from './base';

/** Dragged tips snap to this grid, so the numbers stay readable. */
const SNAP = 0.1;

function parseVec(text: string | undefined, fallback: Vec): Vec {
	const [x, y] = (text ?? '').split(',').map(Number);
	return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : fallback;
}

/** Format a number with fixed decimals, without showing "-0.0". */
function fmt(value: number, digits: number): string {
	const text = value.toFixed(digits);
	return Number(text) === 0 ? (0).toFixed(digits) : text.replace('-', '−');
}

const length = (v: Vec) => Math.hypot(v.x, v.y);

/**
 * Two vectors a and b from the origin, with their sum drawn as the diagonal of
 * the parallelogram. Drag the tips of a and b.
 *
 * y points down, as in LÖVE.
 *
 * Attributes: data-a and data-b, the starting tips as "x,y".
 */
export class VectorAddition extends CanvasWidget {
	protected readonly view = new View({ xMin: -5, xMax: 5, yMin: -3.5, yMax: 3.5 });

	private start = { a: { x: 3, y: 1 }, b: { x: 1, y: 2 } };
	private a: Vec = { ...this.start.a };
	private b: Vec = { ...this.start.b };
	private values!: { a: HTMLElement; b: HTMLElement; sum: HTMLElement; dot: HTMLElement };

	protected setup(): void {
		this.start = {
			a: parseVec(this.dataset.a, this.start.a),
			b: parseVec(this.dataset.b, this.start.b),
		};
		this.canvas.setAttribute(
			'aria-label',
			'Vectors a and b drawn from the origin, with y pointing down, and their sum a + b as the diagonal of a parallelogram. Drag the tips of a and b to change them.',
		);

		const item = (color: string, name: string) => {
			const span = document.createElement('span');
			const label = document.createElement('b');
			label.className = `widget-color-${color}`;
			label.textContent = name;
			const value = document.createElement('span');
			span.append(label, value);
			this.readout.append(span);
			return value;
		};
		this.values = {
			a: item('orange', 'a'),
			b: item('blue', 'b'),
			sum: item('green', 'a + b'),
			dot: item('text', 'a · b'),
		};

		this.addButton('Reset', () => this.reset());
		this.enableDrag({
			hit: (p, radius) => {
				let best = -1;
				let bestDistance = radius;
				[this.a, this.b].forEach((tip, i) => {
					const s = this.view.toScreen(tip);
					const d = Math.hypot(s.x - p.x, s.y - p.y);
					if (d <= bestDistance) {
						best = i;
						bestDistance = d;
					}
				});
				return best;
			},
			move: (index, p) => {
				const w = this.view.world;
				const world = this.view.toWorld(p);
				const other = index === 0 ? this.b : this.a;
				const margin = 0.2;
				// Keep the tip, and the tip of a + b, inside the canvas.
				const snap = (v: number, min: number, max: number, o: number) => {
					const lo = Math.max(min + margin, min + margin - o);
					const hi = Math.min(max - margin, max - margin - o);
					return Math.round(Math.min(hi, Math.max(lo, v)) / SNAP) * SNAP;
				};
				const tip = {
					x: snap(world.x, w.xMin, w.xMax, other.x),
					y: snap(world.y, w.yMin, w.yMax, other.y),
				};
				if (index === 0) this.a = tip;
				else this.b = tip;
				this.showValues();
			},
		});
		this.reset();
	}

	private reset(): void {
		this.a = { ...this.start.a };
		this.b = { ...this.start.b };
		this.showValues();
		this.requestDraw();
	}

	private showValues(): void {
		const { a, b } = this;
		const sum = { x: a.x + b.x, y: a.y + b.y };
		const vec = (v: Vec, name: string) =>
			` = (${fmt(v.x, 1)}, ${fmt(v.y, 1)}), |${name}| = ${fmt(length(v), 2)}`;
		this.values.a.textContent = vec(a, 'a');
		this.values.b.textContent = vec(b, 'b');
		this.values.sum.textContent = vec(sum, 'a + b');
		this.values.dot.textContent = ` = ${fmt(a.x * b.x + a.y * b.y, 2)}`;
	}

	protected draw(): void {
		const { ctx, theme, a, b } = this;
		const origin = { x: 0, y: 0 };
		const sum = { x: a.x + b.x, y: a.y + b.y };
		ctx.clearRect(0, 0, this.width, this.height);
		this.drawGrid();
		this.drawAxisLabels();

		// Parallelogram: b moved to the tip of a, and a moved to the tip of b.
		ctx.setLineDash([5, 5]);
		this.line(a, sum, theme.blue, 1.5);
		this.line(b, sum, theme.orange, 1.5);
		ctx.setLineDash([]);

		this.arrow(origin, sum, theme.green, 3);
		this.arrow(origin, a, theme.orange, 2.5);
		this.arrow(origin, b, theme.blue, 2.5);

		this.handle(a, theme.orange);
		this.handle(b, theme.blue);

		ctx.font = `600 15px ${theme.font}`;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		this.sideLabel('a', a, b, theme.orange);
		this.sideLabel('b', b, a, theme.blue);
		this.tipLabel('a + b', sum, theme.green);
	}

	private line(from: Vec, to: Vec, color: string, width: number): void {
		const { ctx, view } = this;
		const p = view.toScreen(from);
		const q = view.toScreen(to);
		ctx.strokeStyle = color;
		ctx.lineWidth = width;
		ctx.beginPath();
		ctx.moveTo(p.x, p.y);
		ctx.lineTo(q.x, q.y);
		ctx.stroke();
	}

	private arrow(from: Vec, to: Vec, color: string, width: number): void {
		const { ctx, view } = this;
		const p = view.toScreen(from);
		const q = view.toScreen(to);
		const dx = q.x - p.x;
		const dy = q.y - p.y;
		const len = Math.hypot(dx, dy);
		if (len < 1) return;
		const ux = dx / len;
		const uy = dy / len;
		const head = Math.min(14, len);
		const base = { x: q.x - ux * head, y: q.y - uy * head };

		ctx.strokeStyle = color;
		ctx.fillStyle = color;
		ctx.lineWidth = width;
		ctx.beginPath();
		ctx.moveTo(p.x, p.y);
		ctx.lineTo(base.x, base.y);
		ctx.stroke();
		ctx.beginPath();
		ctx.moveTo(q.x, q.y);
		ctx.lineTo(base.x - uy * head * 0.45, base.y + ux * head * 0.45);
		ctx.lineTo(base.x + uy * head * 0.45, base.y - ux * head * 0.45);
		ctx.closePath();
		ctx.fill();
	}

	/** A ring around a draggable tip. */
	private handle(at: Vec, color: string): void {
		const { ctx } = this;
		const p = this.view.toScreen(at);
		ctx.strokeStyle = color;
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
		ctx.stroke();
	}

	/** A label beside the middle of vector v (from the origin), on the side away from `other`. */
	private sideLabel(text: string, v: Vec, other: Vec, color: string): void {
		const o = this.view.toScreen({ x: 0, y: 0 });
		const q = this.view.toScreen(v);
		const r = this.view.toScreen(other);
		const dx = q.x - o.x;
		const dy = q.y - o.y;
		const len = Math.hypot(dx, dy);
		if (len < 1) return;
		let nx = dy / len;
		let ny = -dx / len;
		if (nx * (r.x - o.x) + ny * (r.y - o.y) > 0) {
			nx = -nx;
			ny = -ny;
		}
		this.ctx.fillStyle = color;
		this.ctx.fillText(text, (o.x + q.x) / 2 + nx * 14, (o.y + q.y) / 2 + ny * 14);
	}

	/**
	 * A label near the tip of a + b: just past the tip if it fits in the canvas,
	 * otherwise beside the tip, on the side with more room.
	 */
	private tipLabel(text: string, v: Vec, color: string): void {
		const { ctx } = this;
		const o = this.view.toScreen({ x: 0, y: 0 });
		const q = this.view.toScreen(v);
		const len = Math.hypot(q.x - o.x, q.y - o.y);
		if (len < 1) return;
		const ux = (q.x - o.x) / len;
		const uy = (q.y - o.y) / len;
		const halfW = ctx.measureText(text).width / 2 + 4;
		const halfH = 10;
		const fits = (c: Vec) =>
			c.x - halfW >= 0 && c.x + halfW <= this.width && c.y - halfH >= 0 && c.y + halfH <= this.height;
		const past = { x: q.x + ux * (halfW + 6), y: q.y + uy * (halfH + 6) };
		let at = past;
		if (!fits(past)) {
			// Nudge each side position inside the canvas, then keep the one farthest from the arrowheads.
			const clamp = (c: Vec) => ({
				x: Math.min(this.width - halfW, Math.max(halfW, c.x)),
				y: Math.min(this.height - halfH, Math.max(halfH, c.y)),
			});
			const tips = [q, this.view.toScreen(this.a), this.view.toScreen(this.b)];
			const room = (c: Vec) => Math.min(...tips.map((t) => Math.hypot(t.x - c.x, t.y - c.y)));
			const back = { x: q.x - ux * 28, y: q.y - uy * 28 };
			at = [1, -1]
				.map((s) => clamp({ x: back.x - uy * s * (halfW + 4), y: back.y + ux * s * (halfH + 6) }))
				.sort((c1, c2) => room(c2) - room(c1))[0];
		}
		ctx.fillStyle = color;
		ctx.fillText(text, at.x, at.y);
	}
}
