# rikaphys.github.io

Source of [rikaphys.github.io](https://rikaphys.github.io), built with [Astro Starlight](https://starlight.astro.build). Every push to `main` publishes the site through GitHub Actions ([.github/workflows/deploy.yml](.github/workflows/deploy.yml)).

## Commands

| Command           | What it does                                    |
| ----------------- | ----------------------------------------------- |
| `npm install`     | Install dependencies                            |
| `npm run dev`     | Local preview at http://localhost:4321, updates as you edit |
| `npm run build`   | Build the site into `dist/`                     |
| `npm run preview` | Serve the built site locally                    |

## Writing pages

**The [writing guide](https://rikaphys.github.io/writing-guide/)** ([source](src/content/docs/writing-guide.mdx)) shows everything you can use on a tutorial page, ready to copy: starting a new page, text, Lua code, math, images, callouts, Starlight components and widgets, plus a checklist before publishing. It isn't in the sidebar, the site search or search engines. Locally, it's at http://localhost:4321/writing-guide/ while `npm run dev` runs.

**Every new widget or component must also be added to the writing guide**, with its import line, its options and an example.

## Where things are

- `src/content/docs/`: the pages. The file path is the web address.
- `astro.config.mjs`: site title, sidebar, Markdown plugins (KaTeX math).
- `tsconfig.json`: the import aliases `@components/` (for `src/components/`) and `@assets/` (for `src/assets/`), so the same import line works from any page.
- `src/components/ThemeProvider.astro`: makes dark mode the default for first-time visitors.
- `src/styles/theme.css`: the site colors (the Oxide preset from Starlight's color theme editor).
- `src/styles/katex.css`: lets KaTeX's drawn symbols (vector arrows, square roots) show inside Starlight pages.
- `src/components/widgets/`: interactive widgets for tutorial pages.

## Building widgets

Widgets are small canvas diagrams written in plain TypeScript, with no UI framework. Each one is an Astro component used in `.mdx` pages; how to use them is in the writing guide. This section covers how they're built.

### How the folder is organized

- `base.ts`: the shared base class `CanvasWidget`. It sizes the canvas to the page width (sharp on any screen), follows the dark and light themes, and provides sliders, buttons, a row of buttons where one is selected (`addChoices`), draggable points, a grid and an animation loop with a fixed time step. The loop pauses when the widget is off screen and doesn't run when the reader has asked for reduced motion.
- `widgets.css`: shared styles.
- `vector-addition.ts` + `VectorAddition.astro`, `time-step.ts` + `TimeStep.astro`, `vector-steps.ts` + `VectorSteps.astro`, `vector-operations.ts` + `VectorOperations.astro`, `vector-dot.ts` + `VectorDot.astro`: one pair per widget. The `.ts` file holds the logic; the `.astro` file is what pages import.
- `vector-draw.ts`: arrows, labels, drag handles and vector math shared by VectorSteps, VectorOperations and VectorDot.

Each widget is a custom HTML element, so every copy on a page keeps its own state.

### Adding a new widget

1. **Write the logic** in `src/components/widgets/my-widget.ts`:

   ```ts
   import { CanvasWidget, View } from './base';

   export class MyWidget extends CanvasWidget {
   	// The world region to show, y pointing down (as in LÖVE). The canvas keeps this aspect ratio.
   	protected readonly view = new View({ xMin: -5, xMax: 5, yMin: -3, yMax: 3 });

   	private speed = 1;

   	// Runs once: read data-* attributes, describe the canvas, add controls.
   	protected setup(): void {
   		this.canvas.setAttribute('aria-label', 'Describe what the diagram shows.');
   		const slider = this.addSlider({
   			label: 'Speed',
   			min: 0,
   			max: 5,
   			step: 0.1,
   			value: this.speed,
   			format: (v) => `${v.toFixed(1)} m/s`,
   			onInput: (v) => {
   				this.speed = v;
   				this.requestDraw();
   			},
   		});
   		this.addButton('Reset', () => slider.set(1));
   		// For an animation: set this.step (seconds per update) and call this.setPlaying(true).
   	}

   	// Animated widgets only: advance the state by dt seconds.
   	protected update(dt: number): void {}

   	// Draw the current state, in CSS pixels. Use this.theme for colors.
   	protected draw(): void {
   		const { ctx, theme, view } = this;
   		ctx.clearRect(0, 0, this.width, this.height);
   		this.drawGrid(); // Add this.drawAxisLabels() to label the x and y axes.
   		const p = view.toScreen({ x: this.speed, y: 0 });
   		ctx.fillStyle = theme.orange;
   		ctx.beginPath();
   		ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
   		ctx.fill();
   	}
   }
   ```

2. **Wrap it in a component**, `src/components/widgets/MyWidget.astro`. The element name must contain a hyphen. Pass props to the element as `data-*` attributes and read them in `setup()` with `this.dataset`.

   ```astro
   ---
   import './widgets.css';
   ---

   <my-widget class="widget not-content">
   	<noscript>This interactive diagram needs JavaScript.</noscript>
   </my-widget>

   <script>
   	import { MyWidget } from './my-widget';

   	if (!customElements.get('my-widget')) customElements.define('my-widget', MyWidget);
   </script>
   ```

3. **Add it to the writing guide** ([src/content/docs/writing-guide.mdx](src/content/docs/writing-guide.mdx)), in the Widgets section: the import line (`import MyWidget from '@components/widgets/MyWidget.astro';`), a table of its options and an example. Show two copies of it, so you can check that they work independently. Then run `npm run dev` and open http://localhost:4321/writing-guide/. Check it in both themes, at phone width and with the keyboard.

Things to keep in mind:

- Call `this.requestDraw()` after any change made outside the animation loop. While the loop runs, it redraws every frame.
- Take colors from `this.theme` (`text`, `muted`, `grid`, `axis`, `accent`, `orange`, `blue`, `green`), never fixed values, so the widget follows the theme. For text outside the canvas, use the `widget-color-*` classes in `widgets.css`.
- With reduced motion, the loop never starts. An animated widget should still show something meaningful without it, usually the end state. Override `motionChanged()` to react when the setting changes (see `time-step.ts`).
- Put values in the readout (`this.readout`) as text, not only on the canvas, so screen readers can reach them.
- Add to `base.ts` only what more than one widget needs.
