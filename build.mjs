import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

/** GLSL lives in tagged template strings; drop its comments and indentation. */
const glsl = {
  name: 'glsl-min',
  setup(b) {
    b.onLoad({ filter: /src[\\/](shaders[\\/].*|config)\.ts$/ }, async ({ path }) => {
      const src = await readFile(path, 'utf8');
      const contents = src.replace(/(\/\* glsl \*\/ `)([^`]*)(`)/g, (_, a, body, c) =>
        a + body.replace(/\/\/[^\n]*/g, '').replace(/\/\*[^]*?\*\//g, '').replace(/[ \t]*\n\s*/g, '\n') + c);
      return { contents, loader: 'ts' };
    });
  },
};

const out = await build({
  entryPoints: ['src/main.ts'], bundle: true, minify: true, format: 'esm', target: 'es2022',
  write: false, legalComments: 'none', plugins: [glsl],
});
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = (await readFile('src/index.html', 'utf8')).replace('/*BUNDLE*/', () => js);
await mkdir('dist', { recursive: true });
await writeFile('dist/index.html', html);
await writeFile('dist/robots.txt', await readFile('robots.txt', 'utf8'));
console.log(`dist/index.html  ${(html.length / 1024).toFixed(0)} KB`);
