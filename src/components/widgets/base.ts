/**
 * Shared base for the canvas widgets in this folder.
 *
 * A widget is a custom element that extends `CanvasWidget`. The base builds a
 * canvas, a row of controls and a text readout, and takes care of:
 * - sizing the canvas to the page width, sharp on any pixel density
 * - theme colors that follow Starlight's dark and light modes
 * - sliders, a reset button and draggable points
 * - an optional animation loop with a fixed time step, which pauses when the
 *   widget is off screen and never runs when the reader prefers reduced motion
 */

export interface Vec {
	x: number;
	y: number;
}

/** The region of world coordinates a widget shows. y points down, as in LÖVE and FermionPhysics. */
export interface World {
	xMin: number;
	xMax: number;
	yMin: number;
	yMax: number;
}

/** Colors and font read from Starlight's CSS variables for the current theme. */
export interface Theme {
	font: string;
	text: string;
	muted: string;
	grid: string;
	axis: string;
	accent: string;
	orange: string;
	blue: string;
	green: string;
}

export interface SliderOptions {
	label: string;
	min: number;
	max: number;
	step: number;
	value: number;
	/** Turns the value into the text shown next to the slider and read by screen readers. */
	format?: (value: number) => string;
	/** Called when the reader moves the slider and when `set` is called. */
	onInput: (value: number) => void;
}

export interface Slider {
	readonly value: number;
	set(value: number): void;
}

export interface ChoiceOptions {
	/** Names the group for screen readers. */
	label: string;
	/** Text of each button. */
	choices: string[];
	/** Index of the button selected at the start. */
	value: number;
	/** Called when the reader picks a button and when `set` is called. */
	onChange: (index: number) => void;
}

export interface Choice {
	readonly value: number;
	set(index: number): void;
}

export interface DragHandlers {
	/** Index of the point under `p` (canvas pixels) within `radius` pixels, or -1. */
	hit(p: Vec, radius: number): number;
	/** Move point `index` to `p` (canvas pixels). */
	move(index: number, p: Vec): void;
}

const reducedMotionQuery = matchMedia('(prefers-reduced-motion: reduce)');

/** Maps world coordinates to canvas pixels, with the same scale on both axes. Both have y pointing down. */
export class View {
	scale = 1;
	private ox = 0;
	private oy = 0;

	constructor(readonly world: World) {}

	get aspect(): number {
		const w = this.world;
		return (w.yMax - w.yMin) / (w.xMax - w.xMin);
	}

	fit(width: number, height: number): void {
		const w = this.world;
		const spanX = w.xMax - w.xMin;
		const spanY = w.yMax - w.yMin;
		this.scale = Math.min(width / spanX, height / spanY);
		this.ox = (width - spanX * this.scale) / 2 - w.xMin * this.scale;
		this.oy = (height - spanY * this.scale) / 2 - w.yMin * this.scale;
	}

	toScreen(p: Vec): Vec {
		return { x: this.ox + p.x * this.scale, y: this.oy + p.y * this.scale };
	}

	toWorld(p: Vec): Vec {
		return { x: (p.x - this.ox) / this.scale, y: (p.y - this.oy) / this.scale };
	}
}

function readTheme(el: Element): Theme {
	const style = getComputedStyle(el);
	const css = (name: string) => style.getPropertyValue(name).trim();
	// Starlight's "-high" colors contrast most with the page: light shades in dark
	// mode, dark shades in light mode. Plain orange and green already read well
	// on dark backgrounds, so they only switch to "-high" in light mode.
	const light = document.documentElement.dataset.theme === 'light';
	const tone = (name: string) => css(`--sl-color-${name}${light ? '-high' : ''}`);
	return {
		font: style.fontFamily,
		text: css('--sl-color-white'),
		muted: css('--sl-color-gray-3'),
		grid: css('--sl-color-gray-5'),
		axis: css('--sl-color-gray-4'),
		accent: css('--sl-color-accent-high'),
		orange: tone('orange'),
		blue: css('--sl-color-blue-high'),
		green: tone('green'),
	};
}

export abstract class CanvasWidget extends HTMLElement {
	/** The world region to show. The canvas keeps its aspect ratio. */
	protected abstract readonly view: View;

	protected canvas!: HTMLCanvasElement;
	protected ctx!: CanvasRenderingContext2D;
	protected controls!: HTMLDivElement;
	protected readout!: HTMLDivElement;
	protected theme!: Theme;
	/** Canvas size in CSS pixels. */
	protected width = 0;
	protected height = 0;
	protected reducedMotion = reducedMotionQuery.matches;
	/** Seconds per `update` call while the animation loop runs. */
	protected step = 1 / 60;

	private built = false;
	private abort?: AbortController;
	private observers: { disconnect(): void }[] = [];
	private visible = false;
	private playing = false;
	private loopFrame = 0;
	private drawFrame = 0;
	private resizeFrame = 0;
	private pixelRatio = 0;
	private last = 0;
	private accumulator = 0;

	/** Read attributes, add controls and set the starting state. Runs once. */
	protected abstract setup(): void;

	/** Draw the current state onto `this.ctx`, in CSS pixels. */
	protected abstract draw(): void;

	/** Advance the state by `dt` seconds. Only animated widgets need this. */
	protected update(_dt: number): void {}

	/** Called when the reader turns reduced motion on or off. */
	protected motionChanged(): void {}

	connectedCallback(): void {
		if (!this.built) this.build();

		this.abort = new AbortController();
		const signal = this.abort.signal;
		this.theme = readTheme(this);

		// Resize on the next frame: resizing changes the widget's height, and doing that
		// inside the observer callback makes browsers report a ResizeObserver loop.
		const resize = new ResizeObserver(() => {
			cancelAnimationFrame(this.resizeFrame);
			this.resizeFrame = requestAnimationFrame(() => this.resize());
		});
		resize.observe(this);
		const onScreen = new IntersectionObserver((entries) => {
			this.visible = entries[entries.length - 1].isIntersecting;
			this.syncLoop();
		});
		onScreen.observe(this.canvas);
		// Starlight switches themes by changing data-theme on <html>.
		const themeChange = new MutationObserver(() => {
			this.theme = readTheme(this);
			this.requestDraw();
		});
		themeChange.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ['data-theme'],
		});
		this.observers = [resize, onScreen, themeChange];

		reducedMotionQuery.addEventListener(
			'change',
			() => {
				this.reducedMotion = reducedMotionQuery.matches;
				this.motionChanged();
				this.syncLoop();
				this.requestDraw();
			},
			{ signal },
		);
		this.watchPixelRatio(signal);
	}

	disconnectedCallback(): void {
		this.abort?.abort();
		for (const observer of this.observers) observer.disconnect();
		this.observers = [];
		cancelAnimationFrame(this.loopFrame);
		cancelAnimationFrame(this.drawFrame);
		cancelAnimationFrame(this.resizeFrame);
		this.loopFrame = this.drawFrame = this.resizeFrame = 0;
	}

	private build(): void {
		this.built = true;
		this.canvas = document.createElement('canvas');
		this.canvas.setAttribute('role', 'img');
		this.ctx = this.canvas.getContext('2d')!;
		this.controls = document.createElement('div');
		this.controls.className = 'widget-controls';
		this.readout = document.createElement('div');
		this.readout.className = 'widget-readout';
		this.append(this.canvas, this.controls, this.readout);
		this.setup();
	}

	private resize(): void {
		const width = this.canvas.clientWidth;
		const ratio = window.devicePixelRatio || 1;
		// Height changes we caused ourselves also reach the observer; skip those.
		if (width === 0 || (width === this.width && ratio === this.pixelRatio)) return;
		this.pixelRatio = ratio;
		const height = Math.round(width * this.view.aspect);
		this.canvas.style.height = `${height}px`;
		// Back the canvas with one pixel per device pixel, and draw in CSS pixels.
		this.canvas.width = Math.round(width * ratio);
		this.canvas.height = Math.round(height * ratio);
		this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
		this.width = width;
		this.height = height;
		this.view.fit(width, height);
		this.render();
	}

	/** Draw, once the canvas has a size. */
	private render(): void {
		if (this.width > 0) this.draw();
	}

	/** Re-render when the pixel ratio changes (browser zoom, moving to another screen). */
	private watchPixelRatio(signal: AbortSignal): void {
		const query = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
		query.addEventListener(
			'change',
			() => {
				this.resize();
				this.watchPixelRatio(signal);
			},
			{ signal, once: true },
		);
	}

	/** Redraw on the next frame. Cheap to call often. */
	protected requestDraw(): void {
		if (this.loopFrame || this.drawFrame) return;
		this.drawFrame = requestAnimationFrame(() => {
			this.drawFrame = 0;
			this.render();
		});
	}

	/** Start or stop the animation. It only runs while on screen and without reduced motion. */
	protected setPlaying(playing: boolean): void {
		this.playing = playing;
		this.syncLoop();
	}

	private syncLoop(): void {
		const run = this.playing && this.visible && !this.reducedMotion;
		if (run && !this.loopFrame) {
			this.last = performance.now();
			this.accumulator = 0;
			this.loopFrame = requestAnimationFrame(this.tick);
		} else if (!run && this.loopFrame) {
			cancelAnimationFrame(this.loopFrame);
			this.loopFrame = 0;
		}
	}

	private tick = (now: number): void => {
		// Cap the gap so a slow frame or a background tab doesn't cause a burst of steps.
		this.accumulator += Math.min((now - this.last) / 1000, 0.1);
		this.last = now;
		while (this.accumulator >= this.step) {
			this.update(this.step);
			this.accumulator -= this.step;
		}
		this.render();
		this.loopFrame = requestAnimationFrame(this.tick);
	};

	protected addSlider(options: SliderOptions): Slider {
		const format = options.format ?? String;
		const label = document.createElement('label');
		label.className = 'widget-slider';
		const name = document.createElement('span');
		name.textContent = options.label;
		const input = document.createElement('input');
		input.type = 'range';
		input.min = String(options.min);
		input.max = String(options.max);
		input.step = String(options.step);
		const output = document.createElement('output');
		// Screen readers get the value from aria-valuetext instead.
		output.setAttribute('aria-hidden', 'true');
		label.append(name, input, output);
		this.controls.append(label);

		const show = () => {
			const text = format(input.valueAsNumber);
			output.textContent = text;
			input.setAttribute('aria-valuetext', text);
		};
		input.addEventListener('input', () => {
			show();
			options.onInput(input.valueAsNumber);
		});
		input.value = String(options.value);
		show();

		return {
			get value() {
				return input.valueAsNumber;
			},
			set(value: number) {
				input.value = String(value);
				show();
				options.onInput(input.valueAsNumber);
			},
		};
	}

	protected addButton(text: string, onClick: () => void): HTMLButtonElement {
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'widget-button';
		button.textContent = text;
		button.addEventListener('click', onClick);
		this.controls.append(button);
		return button;
	}

	/** A row of buttons where exactly one is selected, like tabs. */
	protected addChoices(options: ChoiceOptions): Choice {
		const group = document.createElement('div');
		group.className = 'widget-choices';
		group.setAttribute('role', 'group');
		group.setAttribute('aria-label', options.label);
		let value = options.value;
		const buttons = options.choices.map((text, i) => {
			const button = document.createElement('button');
			button.type = 'button';
			button.className = 'widget-button';
			button.textContent = text;
			button.addEventListener('click', () => choice.set(i));
			group.append(button);
			return button;
		});
		const show = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === value)));
		const choice: Choice = {
			get value() {
				return value;
			},
			set(index: number) {
				value = index;
				show();
				options.onChange(index);
			},
		};
		show();
		this.controls.append(group);
		return choice;
	}

	/** Let the reader drag points with a mouse, pen or finger. */
	protected enableDrag(handlers: DragHandlers): void {
		const canvas = this.canvas;
		const radiusFor = (pointerType: string) => (pointerType === 'mouse' ? 12 : 24);
		const position = (e: { clientX: number; clientY: number }): Vec => {
			const rect = canvas.getBoundingClientRect();
			return { x: e.clientX - rect.left, y: e.clientY - rect.top };
		};
		let pointer = -1;
		let index = -1;

		canvas.addEventListener('pointerdown', (e) => {
			if (e.button !== 0) return;
			const hit = handlers.hit(position(e), radiusFor(e.pointerType));
			if (hit < 0) return;
			pointer = e.pointerId;
			index = hit;
			canvas.setPointerCapture(e.pointerId);
			canvas.style.cursor = 'grabbing';
			e.preventDefault();
		});
		canvas.addEventListener('pointermove', (e) => {
			if (e.pointerId === pointer) {
				handlers.move(index, position(e));
				this.requestDraw();
			} else if (pointer < 0 && e.pointerType === 'mouse') {
				canvas.style.cursor = handlers.hit(position(e), radiusFor('mouse')) >= 0 ? 'grab' : '';
			}
		});
		const end = (e: PointerEvent) => {
			if (e.pointerId !== pointer) return;
			pointer = index = -1;
			canvas.style.cursor = '';
		};
		canvas.addEventListener('pointerup', end);
		canvas.addEventListener('pointercancel', end);
		canvas.addEventListener('lostpointercapture', end);
		// A finger that lands on a point drags it; anywhere else it scrolls the page as usual.
		canvas.addEventListener(
			'touchstart',
			(e) => {
				if (e.touches.length === 1 && handlers.hit(position(e.touches[0]), radiusFor('touch')) >= 0) {
					e.preventDefault();
				}
			},
			{ passive: false },
		);
	}

	/** Draw grid lines every `spacing` world units, and the axes through the origin. */
	protected drawGrid(spacing = 1): void {
		const { ctx, view, theme } = this;
		const w = view.world;
		const line = (a: Vec, b: Vec) => {
			const p = view.toScreen(a);
			const q = view.toScreen(b);
			ctx.moveTo(p.x, p.y);
			ctx.lineTo(q.x, q.y);
		};
		ctx.lineWidth = 1;
		ctx.strokeStyle = theme.grid;
		ctx.beginPath();
		for (let i = Math.ceil(w.xMin / spacing); i * spacing <= w.xMax; i++) {
			line({ x: i * spacing, y: w.yMin }, { x: i * spacing, y: w.yMax });
		}
		for (let i = Math.ceil(w.yMin / spacing); i * spacing <= w.yMax; i++) {
			line({ x: w.xMin, y: i * spacing }, { x: w.xMax, y: i * spacing });
		}
		ctx.stroke();

		ctx.strokeStyle = theme.axis;
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		if (w.xMin <= 0 && w.xMax >= 0) line({ x: 0, y: w.yMin }, { x: 0, y: w.yMax });
		if (w.yMin <= 0 && w.yMax >= 0) line({ x: w.xMin, y: 0 }, { x: w.xMax, y: 0 });
		ctx.stroke();
	}

	/** Labels "x" and "y" at the positive ends of the axes, so readers can see that y points down. */
	protected drawAxisLabels(): void {
		const { ctx, view, theme } = this;
		const w = view.world;
		const xEnd = view.toScreen({ x: w.xMax, y: 0 });
		const yEnd = view.toScreen({ x: 0, y: w.yMax });
		ctx.fillStyle = theme.muted;
		ctx.font = `italic 600 14px ${theme.font}`;
		ctx.textBaseline = 'middle';
		ctx.textAlign = 'right';
		ctx.fillText('x', xEnd.x - 6, xEnd.y - 11);
		ctx.textAlign = 'left';
		ctx.fillText('y', yEnd.x + 8, yEnd.y - 10);
	}
}
