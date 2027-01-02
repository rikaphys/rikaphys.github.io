import { CanvasWidget, View, type Vec } from './base';
import { ORIGIN, Pen, add, dragTips, length, num, parseVec, scale, sub, vec } from './vector-draw';

/** Dragged tips snap to this grid, so the numbers stay simple. */
const SNAP = 0.5;
/**
 * How far a dragged tip can go: |x| ≤ 3 and |y| ≤ 2. With the scalar between
 * −2 and 2, every result (v + u, w − v, s v, v / s) then stays inside the diagram.
 */
const LIMIT = { x: 3, y: 2 };
/** No vector may reach past this, so its arrowhead stays inside the diagram. */
const BOUND = { x: 6, y: 4 };
const inside = (p: Vec) => Math.abs(p.x) <= BOUND.x && Math.abs(p.y) <= BOUND.y;
const MODES = ['Add', 'Sub', 'Mul', 'Div'] as const;
type Mode = (typeof MODES)[number];

/**
 * Vector arithmetic: addition v + u, subtraction u = w − v, and multiplication
 * and division of v by a scalar s. y points down, as in LÖVE.
 *
 * Add drags v and u, with w = v + u following. Sub drags v and w, with
 * u = w − v following, so switching between the two keeps the same picture.
 *
 * Attributes: data-v and data-u, the starting tips as "x,y"; data-mode, the
 * starting operation (add, sub, mul or div); data-s, the starting scalar.
 */
export class VectorOperations extends CanvasWidget {
	protected readonly view = new View({ xMin: -6.5, xMax: 6.5, yMin: -4.5, yMax: 4.5 });

	private start = { v: { x: 2, y: 0 }, u: { x: 1, y: 2 }, mode: 0, s: 2 };
	private v: Vec = { ...this.start.v };
	private u: Vec = { ...this.start.u };
	/** Always v + u. */
	private w: Vec = add(this.v, this.u);
	private mode: Mode = 'Add';
	private s = 2;
	private slider!: HTMLElement;
	private setMode!: (index: number) => void;
	private setScalar!: (value: number) => void;
	private values!: { v: HTMLElement; u: HTMLElement; w: HTMLElement; result: HTMLElement; lengths: HTMLElement };

	protected setup(): void {
		const fit = (p: Vec): Vec => ({
			x: Math.max(-LIMIT.x, Math.min(LIMIT.x, p.x)),
			y: Math.max(-LIMIT.y, Math.min(LIMIT.y, p.y)),
		});
		const mode = MODES.findIndex((m) => m.toLowerCase() === this.dataset.mode?.toLowerCase());
		const s = Number(this.dataset.s);
		this.start = {
			v: fit(parseVec(this.dataset.v, this.start.v)),
			u: fit(parseVec(this.dataset.u, this.start.u)),
			mode: mode >= 0 ? mode : 0,
			s: this.dataset.s && s >= -2 && s <= 2 ? Math.round(s / SNAP) * SNAP : this.start.s,
		};

		const item = (color: string, name: string) => {
			const span = document.createElement('span');
			const label = document.createElement('b');
			label.className = `widget-color-${color}`;
			label.textContent = name;
			const value = document.createElement('span');
			span.append(label, value);
			this.readout.append(span);
			return span;
		};
		this.values = {
			v: item('orange', 'v'),
			u: item('blue', 'u'),
			w: item('green', 'w'),
			result: item('green', ''),
			lengths: item('text', ''),
		};

		const choice = this.addChoices({
			label: 'Operation',
			choices: [...MODES],
			value: this.start.mode,
			onChange: (index) => {
				this.mode = MODES[index];
				this.slider.hidden = this.mode === 'Add' || this.mode === 'Sub';
				this.changed();
			},
		});
		this.setMode = (index) => choice.set(index);
		const slider = this.addSlider({
			label: 'Scalar s',
			min: -2,
			max: 2,
			step: SNAP,
			value: this.start.s,
			format: (value) => num(value),
			onInput: (value) => {
				this.s = value;
				this.changed();
			},
		});
		this.slider = this.controls.lastElementChild as HTMLElement;
		this.setScalar = (value) => slider.set(value);
		this.addButton('Reset', () => this.reset());

		this.enableDrag(
			dragTips({
				view: this.view,
				tips: () => [this.v, this.u, this.w],
				// Add: v and u. Sub: v and w. Mul and Div: v only.
				active: () => (this.mode === 'Add' ? [0, 1] : this.mode === 'Sub' ? [0, 2] : [0]),
				snap: SNAP,
				limit: LIMIT,
				onMove: (index, tip) => {
					let { v, u, w } = this;
					if (index === 0) v = tip;
					else if (index === 1) u = tip;
					else w = tip;
					// Keep w = v + u: in Sub, w and v are held and u follows; otherwise w follows.
					if (this.mode === 'Sub') u = sub(w, v);
					else w = add(v, u);
					// Ignore a move that would push any vector out of the diagram.
					if (![v, u, w].every(inside)) return;
					Object.assign(this, { v, u, w });
					this.changed();
				},
			}),
		);
		this.reset();
	}

	private reset(): void {
		this.v = { ...this.start.v };
		this.u = { ...this.start.u };
		this.w = add(this.v, this.u);
		this.s = this.start.s;
		this.setScalar(this.start.s);
		this.setMode(this.start.mode);
	}

	/** Add and Sub use two vectors; Mul and Div use only v and the scalar. */
	private usesTwo(): boolean {
		return this.mode === 'Add' || this.mode === 'Sub';
	}

	/** The result of the current operation, or null for division by zero. */
	private result(): Vec | null {
		const { v, u, s } = this;
		switch (this.mode) {
			case 'Add':
				return add(v, u);
			case 'Sub':
				return u;
			case 'Mul':
				return scale(v, s);
			case 'Div':
				return s === 0 ? null : scale(v, 1 / s);
		}
	}

	/** The result's name, as written in the tutorial. */
	private resultName(): string {
		const s = num(this.s);
		switch (this.mode) {
			case 'Add':
				return 'v + u';
			case 'Sub':
				return 'u = w − v';
			case 'Mul':
				return `${s} v`;
			case 'Div':
				return `v / ${this.s < 0 ? `(${s})` : s}`;
		}
	}

	private changed(): void {
		const { v, u, w } = this;
		const result = this.result();
		const name = this.resultName();
		const set = (el: HTMLElement, label: string | null, text: string, shown = true) => {
			if (label !== null) (el.firstElementChild as HTMLElement).textContent = label;
			(el.lastElementChild as HTMLElement).textContent = text;
			el.hidden = !shown;
		};
		set(this.values.v, null, ` = ${vec(v)}`);
		set(this.values.u, null, ` = ${vec(u)}`, this.mode === 'Add');
		set(this.values.w, null, ` = ${vec(w)}`, this.mode === 'Sub');
		set(this.values.result, name, result ? ` = ${vec(result)}` : ' is not defined: division by zero');
		(this.values.result.firstElementChild as HTMLElement).className =
			this.mode === 'Sub' ? 'widget-color-blue' : 'widget-color-green';
		set(
			this.values.lengths,
			'Lengths:',
			result ? ` |v| = ${num(length(v))}, |${name}| = ${num(length(result))}` : '',
			!this.usesTwo() && result !== null,
		);
		this.canvas.setAttribute('aria-label', this.describe());
		this.requestDraw();
	}

	private describe(): string {
		const result = this.result();
		const shown =
			this.mode === 'Add'
				? `v = ${vec(this.v)} and u = ${vec(this.u)}`
				: this.mode === 'Sub'
					? `w = ${vec(this.w)} and v = ${vec(this.v)}`
					: `v = ${vec(this.v)} and s = ${num(this.s)}`;
		const outcome = result ? `${this.resultName()} = ${vec(result)}` : 'v / 0 is not defined';
		const operation = { Add: 'addition', Sub: 'subtraction', Mul: 'multiplication', Div: 'division' }[this.mode];
		return `Vector ${operation} with ${shown}: ${outcome}. y points down. Drag the tips of the vectors to change them.`;
	}

	protected draw(): void {
		const { ctx, theme, v, u, w } = this;
		const pen = new Pen(ctx, this.view, { width: this.width, height: this.height }, theme.font);
		const result = this.result();
		const name = this.resultName();
		ctx.clearRect(0, 0, this.width, this.height);
		this.drawGrid();
		this.drawAxisLabels();

		if (this.mode === 'Add' && result) {
			// Parallelogram: u moved to the tip of v, and v moved to the tip of u.
			pen.line(v, result, theme.blue, 1.5, [5, 5]);
			pen.line(u, result, theme.orange, 1.5, [5, 5]);
			this.drawResult(pen, ORIGIN, result, name, theme.green, [v, u], 3, true);
		} else if (this.mode === 'Sub') {
			// u = w − v joins the tip of v to the tip of w; the faint copy starts at the origin.
			ctx.globalAlpha = 0.45;
			pen.arrow(ORIGIN, u, theme.blue, 2, [5, 5]);
			ctx.globalAlpha = 1;
			pen.arrow(ORIGIN, w, theme.green, 2.5);
			this.drawResult(pen, v, w, name, theme.blue, [ORIGIN]);
		} else if (result) {
			// s v and v / s lie along v: draw the result wide underneath, and v on top.
			this.drawResult(pen, ORIGIN, result, name, theme.green, [], 6);
		}

		pen.arrow(ORIGIN, v, theme.orange, 2.5);
		if (this.mode === 'Add') pen.arrow(ORIGIN, u, theme.blue, 2.5);
		pen.handle(v, theme.orange);
		if (this.mode === 'Add') pen.handle(u, theme.blue);
		if (this.mode === 'Sub') pen.handle(w, theme.green);

		// With Mul and Div, v and the result share a line: their labels go on opposite sides.
		const second = this.mode === 'Sub' ? w : u;
		pen.label('v', ORIGIN, v, theme.orange, this.usesTwo() ? [second, result ?? ORIGIN] : [], 1);
		if (this.mode === 'Add') pen.label('u', ORIGIN, u, theme.blue, [v, result ?? ORIGIN]);
		// Past the middle of w, clear of the faint copy of u's arrowhead.
		if (this.mode === 'Sub') pen.label('w', ORIGIN, w, theme.green, [v], 1, 0.7);
	}

	/** The result arrow and its label; a dot when it is the zero vector. */
	private drawResult(
		pen: Pen,
		from: Vec,
		to: Vec,
		name: string,
		color: string,
		avoid: Vec[],
		width = 3,
		atTip = false,
	): void {
		if (to.x === from.x && to.y === from.y) {
			pen.dot(from, color, 5);
			return;
		}
		const wide = width > 3;
		if (wide) this.ctx.globalAlpha = 0.55;
		pen.arrow(from, to, color, width);
		this.ctx.globalAlpha = 1;
		if (atTip) pen.tipLabel(name, from, to, color, avoid);
		// Along v, the middle of 2 v is v's own tip: label the result further out instead.
		else pen.label(name, from, to, color, avoid, -1, wide ? 0.75 : 0.5);
	}
}
