import { CanvasWidget, View, type Vec } from './base';
import { ORIGIN, Pen, length, num, parseVec, scale, vec } from './vector-draw';

const MODES = ['Cartesian', 'Polar'] as const;
type Mode = (typeof MODES)[number];

/** Cartesian mode: tips snap to steps of 0.5 in x and y, within these limits. */
const SNAP = 0.5;
const LIMIT = { x: 4.5, y: 3 };
/** Polar mode: lengths snap to steps of 0.5 up to R_MAX, and directions to steps of ANGLE_STEP degrees. */
const R_SNAP = 0.5;
const R_MAX = 3;
const ANGLE_STEP = 15;

interface Polar {
	/** Length. */
	r: number;
	/** Direction in degrees from the x axis, from 0 to 345. With y down, angles grow clockwise. */
	a: number;
}

const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y;
const cross = (a: Vec, b: Vec) => a.x * b.y - a.y * b.x;
const rad = (deg: number) => (deg * Math.PI) / 180;
/** cos in degrees, exact at multiples of 90° and 60°, so the special cases come out exactly. */
const cosDeg = (deg: number) => {
	const d = ((deg % 360) + 360) % 360;
	const exact: Record<number, number> = { 0: 1, 60: 0.5, 90: 0, 120: -0.5, 180: -1, 240: -0.5, 270: 0, 300: 0.5 };
	return d in exact ? exact[d] : Math.cos(rad(d));
};
const sinDeg = (deg: number) => cosDeg(90 - deg);
const toVec = (p: Polar): Vec => ({ x: p.r * cosDeg(p.a), y: p.r * sinDeg(p.a) });
const snapPolar = (p: Vec): Polar => {
	const r = Math.min(R_MAX, Math.round(Math.hypot(p.x, p.y) / R_SNAP) * R_SNAP);
	const a = Math.round((Math.atan2(p.y, p.x) * 180) / Math.PI / ANGLE_STEP) * ANGLE_STEP;
	return { r, a: r === 0 ? 0 : ((a % 360) + 360) % 360 };
};
const snapCartesian = (p: Vec): Vec => {
	const fit = (value: number, max: number) => Math.round(Math.min(max, Math.max(-max, value)) / SNAP) * SNAP;
	return { x: fit(p.x, LIMIT.x), y: fit(p.y, LIMIT.y) };
};
/** A factor in a product, in brackets when negative: 3, (−1.5). */
const factor = (value: number) => (value < 0 ? `(${num(value)})` : num(value));

/**
 * The dot product of two draggable vectors v and u, with the angle θ between
 * them and the overlap: the shadow of u along v, of length ‖u‖ cos θ.
 * y points down, as in LÖVE.
 *
 * Two modes. Cartesian: tips snap to the square grid, and the component
 * formula comes first. Polar: tips snap to lengths and directions, and the
 * geometric formula comes first.
 *
 * The Distance button shows the distance between the tips, ‖v − u‖.
 *
 * Attributes: data-v and data-u, the starting tips as "x,y"; data-mode,
 * cartesian or polar.
 */
export class VectorDot extends CanvasWidget {
	protected readonly view = new View({ xMin: -5, xMax: 5, yMin: -3.5, yMax: 3.5 });

	private start = { v: { x: 2, y: 0 }, u: { x: 1, y: 2 }, mode: 0 };
	private mode: Mode = 'Cartesian';
	private v: Vec = { ...this.start.v };
	private u: Vec = { ...this.start.u };
	/** The same vectors as lengths and directions; kept only in Polar mode. */
	private pv: Polar = { r: 0, a: 0 };
	private pu: Polar = { r: 0, a: 0 };
	/** Whether the distance between the tips is shown. */
	private distance = false;
	private distanceButton!: HTMLButtonElement;
	private setMode!: (index: number) => void;
	private values!: Record<'v' | 'u' | 'angle' | 'first' | 'second' | 'distance' | 'note', HTMLElement>;

	protected setup(): void {
		const mode = MODES.findIndex((m) => m.toLowerCase() === this.dataset.mode?.toLowerCase());
		this.start = {
			v: parseVec(this.dataset.v, this.start.v),
			u: parseVec(this.dataset.u, this.start.u),
			mode: mode >= 0 ? mode : 0,
		};

		const item = (color: string) => {
			const span = document.createElement('span');
			const label = document.createElement('b');
			label.className = `widget-color-${color}`;
			const value = document.createElement('span');
			span.append(label, value);
			this.readout.append(span);
			return span;
		};
		this.values = {
			v: item('orange'),
			u: item('blue'),
			angle: item('text'),
			first: item('text'),
			second: item('text'),
			distance: item('accent'),
			note: item('green'),
		};
		// Each formula on its own line, so the results line up.
		for (const key of ['first', 'second', 'distance', 'note'] as const) this.values[key].style.flexBasis = '100%';

		const choice = this.addChoices({
			label: 'Snap to',
			choices: [...MODES],
			value: this.start.mode,
			onChange: (index) => {
				this.mode = MODES[index];
				// Snap the vectors to the new mode's grid, so the numbers stay simple.
				this.place(this.v, this.u);
			},
		});
		this.setMode = (index) => choice.set(index);
		// A toggle: pressed while the distance between the tips is shown.
		this.distanceButton = this.addButton('Distance', () => this.showDistance(!this.distance));
		this.addButton('Reset', () => this.reset());

		this.enableDrag({
			hit: (p, radius) => {
				let best = -1;
				let bestDistance = radius;
				[this.v, this.u].forEach((tip, i) => {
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
				const tip = this.view.toWorld(p);
				if (index === 0) this.place(tip, this.u);
				else this.place(this.v, tip);
			},
		});
		this.reset();
	}

	private reset(): void {
		this.v = { ...this.start.v };
		this.u = { ...this.start.u };
		this.distance = false;
		this.distanceButton.setAttribute('aria-pressed', 'false');
		this.setMode(this.start.mode);
	}

	private showDistance(shown: boolean): void {
		this.distance = shown;
		this.distanceButton.setAttribute('aria-pressed', String(shown));
		this.changed();
	}

	/** Set both tips, snapped to the current mode's grid. */
	private place(v: Vec, u: Vec): void {
		if (this.mode === 'Polar') {
			this.pv = snapPolar(v);
			this.pu = snapPolar(u);
			this.v = toVec(this.pv);
			this.u = toVec(this.pu);
		} else {
			this.v = snapCartesian(v);
			this.u = snapCartesian(u);
		}
		this.changed();
	}

	/** The angle between v and u in degrees, or null when either is the zero vector. */
	private angle(): number | null {
		const { v, u, pv, pu } = this;
		if (this.mode === 'Polar') {
			if (pv.r === 0 || pu.r === 0) return null;
			const d = (((pu.a - pv.a) % 360) + 360) % 360;
			return d > 180 ? 360 - d : d;
		}
		if (length(v) === 0 || length(u) === 0) return null;
		return (Math.atan2(Math.abs(cross(v, u)), dot(v, u)) * 180) / Math.PI;
	}

	/** The dot product, exact at the special angles in Polar mode. */
	private product(): number {
		const angle = this.angle();
		if (this.mode === 'Polar') return angle === null ? 0 : this.pv.r * this.pu.r * cosDeg(angle);
		return dot(this.v, this.u);
	}

	/** Which special case the vectors are in. */
	private kind(): 'zero' | 'same' | 'perpendicular' | 'opposite' | null {
		const angle = this.angle();
		if (angle === null) return 'zero';
		if (this.mode === 'Polar') return angle === 0 ? 'same' : angle === 90 ? 'perpendicular' : angle === 180 ? 'opposite' : null;
		if (dot(this.v, this.u) === 0) return 'perpendicular';
		if (cross(this.v, this.u) !== 0) return null;
		return dot(this.v, this.u) > 0 ? 'same' : 'opposite';
	}

	private note(): string {
		const magnitudes = num(length(this.v) * length(this.u));
		switch (this.kind()) {
			case 'zero':
				return 'A zero vector has no direction, so θ is undefined; the dot product is 0.';
			case 'perpendicular':
				return 'Perpendicular: θ = 90° and cos θ = 0, so there is no overlap and v · u = 0.';
			case 'same':
				return `Same direction: θ = 0° and cos θ = 1, so v · u is as large as it gets: ‖v‖ ‖u‖ = ${magnitudes}.`;
			case 'opposite':
				return `Opposite directions: θ = 180° and cos θ = −1, so v · u = −‖v‖ ‖u‖ = −${magnitudes}.`;
			default:
				return '';
		}
	}

	private changed(): void {
		const { v, u, pv, pu } = this;
		const angle = this.angle();
		const result = num(this.product());
		const set = (el: HTMLElement, label: string, text: string, shown = true) => {
			(el.firstElementChild as HTMLElement).textContent = label;
			(el.lastElementChild as HTMLElement).textContent = text;
			el.hidden = !shown;
		};
		const products = `${factor(v.x)} × ${factor(u.x)} + ${factor(v.y)} × ${factor(u.y)} = ${result}`;

		if (this.mode === 'Cartesian') {
			// Components first; lengths as square roots of v · v.
			const norm = (w: Vec) => `√${num(dot(w, w))} = ${num(length(w))}`;
			set(this.values.v, 'v', ` = ${vec(v)}, ‖v‖ = ${norm(v)}`);
			set(this.values.u, 'u', ` = ${vec(u)}, ‖u‖ = ${norm(u)}`);
			set(this.values.angle, 'θ', angle === null ? ' is undefined' : ` = ${num(angle, 1)}°`);
			set(this.values.first, 'v · u', ` = x a + y b = ${products}`);
			set(
				this.values.second,
				'‖v‖ ‖u‖ cos θ',
				angle === null ? '' : ` = ${num(length(v))} × ${num(length(u))} × ${factor(Math.cos(rad(angle)))} = ${result}`,
				angle !== null,
			);
		} else {
			// Lengths and directions first; components worked out from them.
			const polar = (p: Polar, name: string) =>
				` ‖${name}‖ = ${num(p.r)}${p.r === 0 ? '' : ` at ${p.a}°`}, so ${name} = ${vec(toVec(p))}`;
			const r = (p: Polar) => num(p.r);
			set(this.values.v, 'v:', polar(pv, 'v'));
			set(this.values.u, 'u:', polar(pu, 'u'));
			set(this.values.angle, 'θ', angle === null ? ' is undefined' : ` = ${angle}°`);
			set(
				this.values.first,
				'v · u',
				angle === null
					? ` = ${result}`
					: ` = ‖v‖ ‖u‖ cos θ = ${r(pv)} × ${r(pu)} × cos ${angle}° = ${r(pv)} × ${r(pu)} × ${factor(cosDeg(angle))} = ${result}`,
			);
			set(this.values.second, 'x a + y b', ` = ${products}`);
		}
		// The distance between the tips: from the components in Cartesian mode; in Polar mode from
		// the lengths and the dot product, since ‖v − u‖² = (v − u) · (v − u) = ‖v‖² + ‖u‖² − 2 v · u.
		const d = { x: v.x - u.x, y: v.y - u.y };
		const squared = (value: number) => `${factor(value)}²`;
		if (this.mode === 'Cartesian') {
			const inside = dot(d, d);
			set(
				this.values.distance,
				'‖v − u‖',
				` = √((x − a)² + (y − b)²) = √(${squared(d.x)} + ${squared(d.y)}) = √${num(inside)} = ${num(Math.sqrt(inside))}`,
				this.distance,
			);
		} else {
			const inside = Math.max(0, pv.r * pv.r + pu.r * pu.r - 2 * this.product());
			set(
				this.values.distance,
				'‖v − u‖',
				` = √(‖v‖² + ‖u‖² − 2 v · u) = √(${squared(pv.r)} + ${squared(pu.r)} − 2 × ${factor(this.product())}) = √${num(inside)} = ${num(Math.sqrt(inside))}`,
				this.distance,
			);
		}
		const note = this.note();
		set(this.values.note, '', note, note !== '');
		this.canvas.setAttribute(
			'aria-label',
			`Vectors v = ${vec(v)} and u = ${vec(u)}${angle === null ? '' : ` at ${num(angle, 1)}° to each other`}; v · u = ${result}. The shadow of u along v has length ‖u‖ cos θ. y points down. Drag the tips to change the vectors; they snap to a ${this.mode.toLowerCase()} grid.`,
		);
		this.requestDraw();
	}

	protected draw(): void {
		const { ctx, theme, v, u, view } = this;
		const pen = new Pen(ctx, view, { width: this.width, height: this.height }, theme.font);
		ctx.clearRect(0, 0, this.width, this.height);
		if (this.mode === 'Polar') this.drawPolarGrid();
		else this.drawGrid();
		this.drawAxisLabels();

		const lv = length(v);
		const kind = this.kind();
		// Where u's tip reflects across v's line: labels on v avoid it, so they sit on u's side.
		let mirror = u;
		if (lv > 0) {
			// The line through v, so the shadow of u shows even past v's tip or behind the origin.
			const far = scale(v, 20 / lv);
			pen.line(scale(far, -1), far, theme.muted, 1, [2, 4]);

			// The shadow (projection) of u on that line: from the origin to the foot of the perpendicular.
			const foot = scale(v, this.product() / (lv * lv));
			pen.line(u, foot, theme.muted, 1.5, [5, 5]);
			this.rightAngle(foot, v, u);
			pen.line(ORIGIN, foot, theme.green, 6);
			// When u lies along v, the shadow is u itself and u's own label names it.
			if (kind !== 'same' && kind !== 'opposite') pen.label('‖u‖ cos θ', ORIGIN, foot, theme.green, [u], -1);
			mirror = { x: 2 * foot.x - u.x, y: 2 * foot.y - u.y };
		}

		const angle = this.angle();
		if (angle !== null && angle > 0) this.angleArc();

		pen.arrow(ORIGIN, v, theme.orange, 2.5);
		pen.arrow(ORIGIN, u, theme.blue, 2.5);
		if (this.distance) {
			// The distance between the two tips, as points: the length of v − u.
			pen.line(u, v, theme.accent, 3);
			pen.dot(u, theme.accent, 4);
			pen.dot(v, theme.accent, 4);
			// Label it where the line is furthest from the origin, clear of the θ arc.
			const at = [0.3, 0.5, 0.7].reduce((best, t) =>
				length({ x: u.x + (v.x - u.x) * t, y: u.y + (v.y - u.y) * t }) >
				length({ x: u.x + (v.x - u.x) * best, y: u.y + (v.y - u.y) * best })
					? t
					: best,
			);
			pen.label('‖v − u‖', u, v, theme.accent, [ORIGIN], 1, at);
		}
		pen.handle(v, theme.orange);
		pen.handle(u, theme.blue);
		pen.label('v', ORIGIN, v, theme.orange, [mirror], 1, 0.75);
		pen.label('u', ORIGIN, u, theme.blue, [v], 1, 0.75);
	}

	/** Circles every 1 unit and rays every ANGLE_STEP degrees around the origin, then the axes. */
	private drawPolarGrid(): void {
		const { ctx, view, theme } = this;
		const o = view.toScreen(ORIGIN);
		const reach = Math.hypot(this.width, this.height);
		ctx.strokeStyle = theme.grid;
		ctx.lineWidth = 1;
		ctx.beginPath();
		for (let r = 1; r * view.scale < reach; r++) {
			ctx.moveTo(o.x + r * view.scale, o.y);
			ctx.arc(o.x, o.y, r * view.scale, 0, Math.PI * 2);
		}
		for (let a = 0; a < 360; a += ANGLE_STEP) {
			if (a % 90 === 0) continue;
			ctx.moveTo(o.x, o.y);
			ctx.lineTo(o.x + Math.cos(rad(a)) * reach, o.y + Math.sin(rad(a)) * reach);
		}
		ctx.stroke();

		const w = view.world;
		const line = (a: Vec, b: Vec) => {
			const p = view.toScreen(a);
			const q = view.toScreen(b);
			ctx.moveTo(p.x, p.y);
			ctx.lineTo(q.x, q.y);
		};
		ctx.strokeStyle = theme.axis;
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		line({ x: 0, y: w.yMin }, { x: 0, y: w.yMax });
		line({ x: w.xMin, y: 0 }, { x: w.xMax, y: 0 });
		ctx.stroke();
	}

	/** The small square marking the right angle where the perpendicular from u meets v's line. */
	private rightAngle(foot: Vec, v: Vec, u: Vec): void {
		const { ctx, view, theme } = this;
		const f = view.toScreen(foot);
		const su = view.toScreen(u);
		const toU = { x: su.x - f.x, y: su.y - f.y };
		const lu = Math.hypot(toU.x, toU.y);
		if (lu < 12) return;
		const sv = view.toScreen(v);
		const o = view.toScreen(ORIGIN);
		const along = { x: sv.x - o.x, y: sv.y - o.y };
		const la = Math.hypot(along.x, along.y);
		const size = 8;
		const a = { x: (along.x / la) * size, y: (along.y / la) * size };
		const b = { x: (toU.x / lu) * size, y: (toU.y / lu) * size };
		// Put the square on the origin's side of the foot (either side when the foot is at the origin).
		const back = -Math.sign(dot({ x: f.x - o.x, y: f.y - o.y }, along)) || 1;
		ctx.strokeStyle = theme.muted;
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		ctx.moveTo(f.x + a.x * back, f.y + a.y * back);
		ctx.lineTo(f.x + a.x * back + b.x, f.y + a.y * back + b.y);
		ctx.lineTo(f.x + b.x, f.y + b.y);
		ctx.stroke();
	}

	/** An arc at the origin from v to u, the short way round, labeled θ. */
	private angleArc(): void {
		const { ctx, view, theme, v, u } = this;
		const o = view.toScreen(ORIGIN);
		const sv = view.toScreen(v);
		const su = view.toScreen(u);
		const a1 = Math.atan2(sv.y - o.y, sv.x - o.x);
		let a2 = Math.atan2(su.y - o.y, su.x - o.x);
		// Go the short way round.
		if (a2 - a1 > Math.PI) a2 -= 2 * Math.PI;
		if (a1 - a2 > Math.PI) a2 += 2 * Math.PI;
		const radius = 26;
		ctx.strokeStyle = theme.text;
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		ctx.arc(o.x, o.y, radius, a1, a2, a2 < a1);
		ctx.stroke();
		const mid = (a1 + a2) / 2;
		ctx.fillStyle = theme.text;
		ctx.font = `italic 600 14px ${theme.font}`;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillText('θ', o.x + Math.cos(mid) * (radius + 12), o.y + Math.sin(mid) * (radius + 12));
	}
}
