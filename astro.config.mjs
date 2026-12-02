// @ts-check

import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { defineConfig, fontProviders } from 'astro/config';
import hexdump from './src/hex-lang.mjs';
import githubDark from 'shiki/themes/github-dark.mjs';
const codeTheme = {
  ...githubDark,
  name: 'github-dark-light-comments',
  tokenColors: [
    ...githubDark.tokenColors,
    {
      scope: ['comment.line', 'comment.block'],
      settings: { foreground: '#BAC3CA' },
    },
  ],
};

// https://astro.build/config
export default defineConfig({
	site: 'https://bradleyturtle.github.io',
	integrations: [mdx(), sitemap()],
	fonts: [
		{
			provider: fontProviders.fontsource(),
			name: 'Literata',
			cssVariable: '--font-literata',
			weights: [400, 700],
			styles: ['normal', 'italic'],
			fallbacks: ['serif'],
		},
		{
			provider: fontProviders.fontsource(),
			name: 'JetBrains Mono',
			cssVariable: '--font-code',
			weights: [400, 700],
			styles: ['normal', 'italic'],
			fallbacks: ['monospace'],
		},
    {
      provider: fontProviders.local(),
      name: 'Turtillian2-Regular',
      cssVariable: '--font-custom',
      fallbacks: ['monospace'],
      options: {
        variants: [
          { 
            src: ['./src/assets/fonts/Turtillian2-Regular.woff2'],
              weight: 400,
              style: 'normal'
          }
        ]
      },
    },
	],
  markdown : {
    shikiConfig: {
      theme: codeTheme,
      langs: [hexdump],
    },
  },
});
