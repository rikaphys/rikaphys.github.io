import { CanvasWidget, View, type Vec } from './base';
import { ORIGIN, Pen, add, lerp, parseVec, vec } from './vector-draw';

/** Seconds the particle takes to move one step. */
const MOVE_TIME = 0.8;

const STAGES = ['Step 0', 'Step 1', 'Step 2', 'Total'];

/**
 * A particle displaced first by v, then by u, one step at a time. The Total
 * stage draws w = v + u from the origin, and the other order (u first, then v)
 * dashed, ending at the same point. y points down, as in LÖVE.
 *
 * Attributes: data-v and data-u, the two displacements as "x,y".
 */
export class VectorSteps extends CanvasWidget {
	/** The world region is fitted around the vectors in setup. */
	protected readonly view = new View({ xMin: 0, xMax: 1, yMin: 0, yMax: 1 });

	private v: Vec = { x: 2, y: 0 };
	private u: Vec = { x: 1, y: 2 };
	private stage = 0;
	/** How far the newest part of the current stage has been drawn, from 0 to 1. */
	private progress = 1;
	private values!: { position: HTMLElement; v: HTMLElement; u: HTMLElement; w: HTMLElement };

	protected setup(): void {
		this.v = parseVec(this.dataset.v, this.v);
		this.u = parseVec(this.dataset.u, this.u);
		this.fitWorld();
		this.canvas.setAttribute(
			'aria-label',
			`A particle starts at the origin, moves by v = ${vec(this.v)}, then by u = ${vec(this.u)}, ending at w = v + u = ${vec(add(this.v, this.u))}. y points down. Use the step buttons to follow it.`,
		);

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
			position: item('text', 'Particle at'),
			v: item('orange', 'v'),
			u: item('blue', 'u'),
			w: item('green', 'w = v + u'),
		};

		this.addChoices({
			label: 'Step',
			choices: STAGES,
			value: 0,
			onChange: (index) => this.goTo(index),
		});
		this.showValues();
	}

	/** Show the origin and every point the particle visits, with a margin, at a comfortable aspect ratio. */
	private fitWorld(): void {
		const points = [ORIGIN, this.v, this.u, add(this.v, this.u)];
		const xs = points.map((p) => p.x);
		const ys = points.map((p) => p.y);
		let xMin = Math.floor(Math.min(...xs)) - 1;
		let xMax = Math.ceil(Math.max(...xs)) + 1;
		let yMin = Math.floor(Math.min(...ys)) - 1;
		let yMax = Math.ceil(Math.max(...ys)) + 1;
		const widen = (min: number, max: number, span: number) => {
			const extra = Math.max(0, span - (max - min)) / 2;
			return [min - extra, max + extra];
		};
		[xMin, xMax] = widen(xMin, xMax, Math.max(6, (yMax - yMin) / 0.75));
		[yMin, yMax] = widen(yMin, yMax, Math.max(4, (xMax - xMin) * 0.5));
		Object.assign(this.view.world, { xMin, xMax, yMin, yMax });
	}

	private goTo(index: number): void {
		const forward = index > this.stage;
		this.stage = index;
		// Moving forward animates the newest part; going back, or reduced motion, jumps.
		this.progress = forward && !this.reducedMotion ? 0 : 1;
		this.setPlaying(this.progress < 1);
		this.showValues();
		this.requestDraw();
	}

	protected motionChanged(): void {
		this.progress = 1;
		this.setPlaying(false);
	}

	protected update(dt: number): void {
		this.progress = Math.min(1, this.progress + dt / MOVE_TIME);
		if (this.progress === 1) {
			this.setPlaying(false);
			this.requestDraw();
		}
	}

	/** Where the particle is now. */
	private particle(): Vec {
		const { v, u, stage, progress } = this;
		const t = ease(progress);
		if (stage === 0) return ORIGIN;
		if (stage === 1) return lerp(ORIGIN, v, t);
		if (stage === 2) return lerp(v, add(v, u), t);
		return add(v, u);
	}

	private showValues(): void {
		const { v, u, stage } = this;
		const set = (el: HTMLElement, text: string, shown: boolean) => {
			(el.lastElementChild as HTMLElement).textContent = text;
			el.hidden = !shown;
		};
		const end = [ORIGIN, v, add(v, u), add(v, u)][stage];
		set(this.values.position, ` ${vec(end)}`, true);
		set(this.values.v, ` = ${vec(v)}`, stage >= 1);
		set(this.values.u, ` = ${vec(u)}`, stage >= 2);
		set(this.values.w, ` = ${vec(add(v, u))}, and u + v = ${vec(add(u, v))}`, stage === 3);
	}

	protected draw(): void {
		const { ctx, theme, v, u, stage } = this;
		const t = ease(this.progress);
		const pen = new Pen(ctx, this.view, { width: this.width, height: this.height }, theme.font);
		const w = add(v, u);
		ctx.clearRect(0, 0, this.width, this.height);
		this.drawGrid();
		this.drawAxisLabels();

		if (stage === 3) {
			// The other order, u first and then v, fading in: it ends at the same point.
			ctx.globalAlpha = 0.6 * t;
			pen.arrow(ORIGIN, u, theme.blue, 2, [5, 5]);
			pen.arrow(u, w, theme.orange, 2, [5, 5]);
			ctx.globalAlpha = 1;
			pen.arrow(ORIGIN, lerp(ORIGIN, w, t), theme.green, 3);
		}
		if (stage >= 1) pen.arrow(ORIGIN, stage === 1 ? lerp(ORIGIN, v, t) : v, theme.orange, 2.5);
		if (stage >= 2) pen.arrow(v, stage === 2 ? lerp(v, w, t) : w, theme.blue, 2.5);

		pen.dot(ORIGIN, theme.muted, 3);
		pen.dot(this.particle(), theme.accent, 7);

		const done = this.progress === 1;
		if (stage >= 1 && (stage > 1 || done)) pen.label('v', ORIGIN, v, theme.orange, [w, u]);
		if (stage >= 2 && (stage > 2 || done)) pen.label('u', v, w, theme.blue, [ORIGIN, u]);
		if (stage === 3 && done) pen.label('w = v + u', ORIGIN, w, theme.green, [v]);
	}
}

/** Start and stop gently. */
const ease = (t: number) => t * t * (3 - 2 * t);
