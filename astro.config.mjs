// @ts-check
import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import starlight from '@astrojs/starlight';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';

// https://astro.build/config
export default defineConfig({
	// User site repo (rikaphys.github.io), so no `base` is needed.
	site: 'https://rikaphys.github.io',
	markdown: {
		// unified() runs remark/rehype plugins; used here for KaTeX math.
		processor: unified({
			remarkPlugins: [remarkMath],
			rehypePlugins: [rehypeKatex],
		}),
	},
	integrations: [
		starlight({
			title: 'rikaphys',
			social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/rikaphys' }],
			// KaTeX styles for rendered formulas.
			customCss: ['katex/dist/katex.min.css'],
			components: {
				// Same as Starlight's default, but first-time visitors get dark mode.
				ThemeProvider: './src/components/ThemeProvider.astro',
			},
			sidebar: [
				{ label: 'Projects', slug: 'projects' },
				{
					label: 'Tutorials',
					items: [
						{
							label: 'Physics',
							items: [
								{
									label: 'I. Particle Physics',
									items: [{ autogenerate: { directory: 'tutorials/physics/particle' } }],
								},
								{
									label: 'II. Fermion Physics',
									items: [{ autogenerate: { directory: 'tutorials/physics/fermion' } }],
								},
								{
									label: 'III. Boson Physics',
									items: [{ autogenerate: { directory: 'tutorials/physics/boson' } }],
								},
								{
									label: 'IV. Advanced Physics',
									items: [{ autogenerate: { directory: 'tutorials/physics/advanced' } }],
								},
							],
						},
					],
				},
			],
		}),
	],
});
