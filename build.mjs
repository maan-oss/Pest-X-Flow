import * as esbuild from 'esbuild';
import fs from 'fs';
const prod = process.argv.includes('--prod');
// The app is one page with its code inside. The big file engines (PDF, spreadsheets) are built as separate files that
// the page loads on first use, so the first visit on a weak connection downloads far less. Their names carry a hash of
// their content, so a copy saved on the device is never stale.
import crypto from 'crypto';
fs.rmSync('dist/chunks', { recursive: true, force: true }); fs.mkdirSync('dist/chunks', { recursive: true });
const LIBS = { jspdf: "export { jsPDF } from 'jspdf';", 'write-excel-file/universal': "export { default } from 'write-excel-file/universal';", 'read-excel-file/universal': "export { readSheet } from 'read-excel-file/universal';" };
const libPath = {};
for (const [spec, code] of Object.entries(LIBS)) {
  const out = await esbuild.build({ stdin: { contents: code, resolveDir: '.', loader: 'js' }, bundle: true, format: 'esm', write: false, minify: true, legalComments: 'none', target: ['es2020', 'safari15'],
    external: ['html2canvas', 'dompurify', 'canvg'], logLevel: 'warning', define: { 'process.env.NODE_ENV': '"production"' } });
  const name = `${spec.split('/')[0]}-${crypto.createHash('sha1').update(out.outputFiles[0].contents).digest('hex').slice(0, 8)}.js`;
  fs.writeFileSync('dist/chunks/' + name, out.outputFiles[0].contents); libPath[spec] = './chunks/' + name;
}
const lazyLibs = { name: 'lazy-libs', setup(b) { b.onResolve({ filter: /^(jspdf|write-excel-file\/universal|read-excel-file\/universal)$/ }, (a) => ({ path: libPath[a.path], external: true })); } };
const r = await esbuild.build({
  entryPoints: ['src/app.jsx'], bundle: true, format: 'esm', write: false, minify: prod, sourcemap: false, plugins: [lazyLibs],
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
console.log('built', (html.length / 1024).toFixed(0) + ' KB', '+ on-demand', fs.readdirSync('dist/chunks').map((f) => f + ' ' + (fs.statSync('dist/chunks/' + f).size / 1024).toFixed(0) + 'KB').join(', '));
