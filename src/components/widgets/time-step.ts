import { CanvasWidget, View, type Vec } from './base';

const G = 9.81; // m/s²
const SPEED = 12; // launch speed, m/s
const ANGLE = 60; // launch angle, degrees
// y points down, as in LÖVE: gravity is +G, and the launch goes toward negative y.
const V0 = {
	x: SPEED * Math.cos((ANGLE * Math.PI) / 180),
	y: -SPEED * Math.sin((ANGLE * Math.PI) / 180),
};
const FLIGHT_TIME = (-2 * V0.y) / G;
const RANGE = V0.x * FLIGHT_TIME;
/** Seconds the landed ball stays in place before the next launch. */
const HOLD = 1;

/** Exact position at time t. */
const exact = (t: number): Vec => ({ x: V0.x * t, y: V0.y * t + (G * t * t) / 2 });

/**
 * Simulate the launch with semi-implicit Euler until the ball reaches the
 * ground (y = 0; the air is at negative y). Each step updates the velocity first, then moves the ball with the
 * new velocity. Returns the position after every step; the last one is where
 * the path crosses the ground.
 */
function simulate(dt: number): Vec[] {
	let x = 0;
	let y = 0;
	let vx = V0.x;
	let vy = V0.y;
	const points: Vec[] = [{ x, y }];
	do {
		vy += G * dt;
		x += vx * dt;
		y += vy * dt;
		points.push({ x, y });
	} while (y < 0);
	// Replace the point below ground (positive y) with the crossing point.
	const p = points[points.length - 2];
	const q = points[points.length - 1];
	points[points.length - 1] = { x: p.x + ((q.x - p.x) * -p.y) / (q.y - p.y), y: 0 };
	return points;
}

const fmt = (value: number, digits: number) => value.toFixed(digits).replace('-', '−');

/**
 * A ball launched under gravity, simulated with semi-implicit Euler and drawn
 * against the exact parabola. A slider sets the time step.
 *
 * Attribute: data-step, the starting time step in seconds.
 */
export class TimeStep extends CanvasWidget {
	protected readonly view = new View({ xMin: -0.6, xMax: 14, yMin: -6.8, yMax: 0.6 });

	private initialStep = 0.1;
	private path: Vec[] = [];
	/** How many points of the path are shown so far. */
	private shown = 1;
	private held = 0;
	private values!: { steps: HTMLElement; landing: HTMLElement };

	protected setup(): void {
		const fromAttribute = Number(this.dataset.step);
		if (fromAttribute >= 0.01 && fromAttribute <= 0.5) this.initialStep = fromAttribute;
		this.canvas.setAttribute(
			'aria-label',
			`A ball launched at ${SPEED} m/s and ${ANGLE}°. The solid line and dots show the simulated path, one dot per time step; the dashed line shows the exact path.`,
		);

		const item = (text: string) => {
			const span = document.createElement('span');
			span.textContent = text;
			this.readout.append(span);
			return span;
		};
		item(`Launch: ${SPEED} m/s at ${ANGLE}°. Dots: one per time step. Dashed: exact path.`);
		this.values = { steps: item(''), landing: item('') };

		const slider = this.addSlider({
			label: 'Time step',
			min: 0.01,
			max: 0.5,
			step: 0.01,
			value: this.initialStep,
			format: (v) => `${v.toFixed(2)} s`,
			onInput: (v) => this.setStep(v),
		});
		this.addButton('Reset', () => slider.set(this.initialStep));
		this.setStep(slider.value);
		this.setPlaying(true);
	}

	private setStep(dt: number): void {
		this.step = dt;
		this.path = simulate(dt);
		this.restart();
		const landing = this.path[this.path.length - 1].x;
		const error = ((landing - RANGE) / RANGE) * 100;
		this.values.steps.textContent = `Steps to land: ${this.path.length - 1}`;
		this.values.landing.textContent = `Landing: ${fmt(landing, 2)} m simulated, ${fmt(RANGE, 2)} m exact (${error > 0 ? '+' : ''}${fmt(error, 1)}%)`;
		this.requestDraw();
	}

	/** Back to the launch, or straight to the whole path when motion is reduced. */
	private restart(): void {
		this.shown = this.reducedMotion ? this.path.length : 1;
		this.held = 0;
	}

	protected motionChanged(): void {
		this.restart();
	}

	protected update(dt: number): void {
		if (this.shown < this.path.length) {
			this.shown++;
		} else {
			this.held += dt;
			if (this.held >= HOLD) this.restart();
		}
	}

	protected draw(): void {
		const { ctx, theme, view } = this;
		ctx.clearRect(0, 0, this.width, this.height);
		this.drawGrid();

		// Exact path, dashed.
		ctx.strokeStyle = theme.muted;
		ctx.lineWidth = 2;
		ctx.setLineDash([6, 6]);
		ctx.beginPath();
		for (let i = 0; i <= 80; i++) {
			const p = view.toScreen(exact((FLIGHT_TIME * i) / 80));
			if (i === 0) ctx.moveTo(p.x, p.y);
			else ctx.lineTo(p.x, p.y);
		}
		ctx.stroke();
		ctx.setLineDash([]);

		// Simulated path so far: a line through one dot per step.
		const points = this.path.slice(0, this.shown).map((p) => view.toScreen(p));
		ctx.strokeStyle = theme.accent;
		ctx.fillStyle = theme.accent;
		ctx.beginPath();
		points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
		ctx.stroke();
		for (const p of points) {
			ctx.beginPath();
			ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
			ctx.fill();
		}

		// The ball.
		const ball = points[points.length - 1];
		ctx.fillStyle = theme.orange;
		ctx.beginPath();
		ctx.arc(ball.x, ball.y, 7, 0, Math.PI * 2);
		ctx.fill();
	}
}
