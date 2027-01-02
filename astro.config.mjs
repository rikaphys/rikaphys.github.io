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
			// Site colors (Oxide preset), KaTeX styles for rendered formulas, and a fix so its drawn symbols show.
			customCss: ['./src/styles/theme.css', 'katex/dist/katex.min.css', './src/styles/katex.css'],
			components: {
				// Same as Starlight's default, but first-time visitors get dark mode.
				ThemeProvider: './src/components/ThemeProvider.astro',
			},
			sidebar: [
				{ label: 'Projects', slug: 'projects' },
				{
					label: 'Tutorials',
					collapsed: true,
					items: [
						{ label: 'All tutorials', slug: 'tutorials' },
						{
							label: 'Physics Engines',
							items: [
								{ label: 'Overview', slug: 'tutorials/physics' },
								{
									label: 'I. Particle Engine',
									collapsed: true,
									items: [{ autogenerate: { directory: 'tutorials/physics/particle' } }],
								},
								{
									label: 'II. Fermion Engine',
									collapsed: true,
									items: [{ autogenerate: { directory: 'tutorials/physics/fermion' } }],
								},
								{
									label: 'III. Boson Engine',
									collapsed: true,
									items: [{ autogenerate: { directory: 'tutorials/physics/boson' } }],
								},
								{
									label: 'IV. Advanced Topics',
									collapsed: true,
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
