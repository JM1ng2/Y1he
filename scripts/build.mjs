// 把 src/ 合成一个可以双击打开的 dist/index.html
import { readFile, writeFile, mkdir } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
const read = (p, e = 'utf8') => readFile(new URL(p, root), e);
const parts = [];
for (const f of ['docx', 'lexicon', 'extract', 'align', 'clauses', 'check', 'app']) {
  const s = await read(`src/${f}.js`);
  parts.push(`// ---- ${f}.js ----\n` + s.replace(/^import .*;\n/gm, '').replace(/^export /gm, ''));
}
let js = parts.join('\n')
  .replace('__DEMO_ZH__', await read('examples/contract-zh.docx', 'base64'))
  .replace('__DEMO_EN__', await read('examples/contract-en-with-errors.docx', 'base64'));
js = `(() => {\n'use strict';\n${js}\n})();`.replace(/<\/script/gi, '<\\/script');
const font = async (w, f) => `@font-face{font-family:"YiHe Song";font-weight:${w};src:url(data:font/woff2;base64,${await read(`fonts/serif-${f}.woff2`, 'base64')}) format("woff2")}`;
const fonts = await font('400', 'regular') + '\n' + await font('600 700', 'bold');
const page = await read('src/page.html');
await mkdir(new URL('dist/', root), { recursive: true });
await writeFile(new URL('dist/index.html', root), page.replace('/*__FONTS__*/', () => fonts).replace('/*__BUNDLE__*/', () => js));
console.log('dist/index.html');
