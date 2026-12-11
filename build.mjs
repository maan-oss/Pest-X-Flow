import * as esbuild from 'esbuild';
import fs from 'fs';
const prod = process.argv.includes('--prod');
const r = await esbuild.build({
  entryPoints: ['src/app.jsx'], bundle: true, format: 'esm', write: false, minify: prod, sourcemap: false,
  jsx: 'automatic', jsxImportSource: 'preact', target: ['es2020', 'safari15'], legalComments: 'none',
  external: ['html2canvas', 'dompurify', 'canvg'], logLevel: 'warning', define: { 'process.env.NODE_ENV': '"production"', __DEV__: prod ? 'false' : 'true' },
});
let js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const font = fs.readFileSync('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2').toString('base64');
let css = fs.readFileSync('src/styles.css', 'utf8').replace('__INTER__', 'data:font/woff2;base64,' + font);
if (prod) css = (await esbuild.transform(css, { loader: 'css', minify: true })).code;
const html = fs.readFileSync('src/index.html', 'utf8').replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/index.html', html);
fs.copyFileSync('src/sw.js', 'dist/sw.js');
console.log('built', (html.length / 1024).toFixed(0) + ' KB');
