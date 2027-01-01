#!/usr/bin/env node
// 命令行版：node cli.js 原文.docx 译文.docx [--glossary 术语.txt] [--out 带批注.docx] [--json]
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { readDocx, addComments } from './src/docx.js';
import { compareDocs, parseGlossary, buildNotes, TYPES } from './src/check.js';

const args = process.argv.slice(2);
const files = [], opt = {};
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--json') opt.json = true;
  else if (args[i] === '--glossary' || args[i] === '--out') opt[args[i].slice(2)] = args[++i];
  else files.push(args[i]);
}
if (files.length !== 2) {
  console.error('用法：node cli.js 原文.docx 译文.docx [--glossary 术语.txt] [--out 带批注.docx] [--json]');
  process.exit(2);
}
try {
  if (opt.out && files.some(f => resolve(f) === resolve(opt.out))) throw new Error('--out 不能和输入文件同名，以免覆盖原件');
  const [a, b] = await Promise.all(files.map(async f => readDocx(await readFile(f))));
  const glossary = opt.glossary ? parseGlossary(await readFile(opt.glossary, 'utf8')) : [];
  const r = compareDocs(a, b, { glossary });
  if (opt.json) {
    console.log(JSON.stringify({ counts: r.counts, rows: r.rows.map(x => ({ source: x.src, target: x.tgt, issues: x.issues })) }, null, 2));
  } else {
    const mark = { high: '[重要]', mid: '[留意]', low: '[次要]' };
    for (const row of r.rows.filter(x => x.issues.length)) {
      console.log(`\n原文：${row.src || '（无）'}\n译文：${row.tgt || '（无）'}`);
      for (const x of row.issues) console.log(`  ${mark[x.sev]} ${TYPES[x.type]}：${x.msg}`);
    }
    console.log(`\n共 ${r.rows.length} 段。重要 ${r.counts.high}，留意 ${r.counts.mid}，次要 ${r.counts.low}。仅作辅助审查，不能代替人工核对。`);
  }
  if (opt.out) { await writeFile(opt.out, await addComments(b, buildNotes(r.rows))); console.error(`已写出：${opt.out}`); }
  process.exit(r.counts.high ? 1 : 0);
} catch (e) {
  console.error('出错：' + e.message);
  process.exit(2);
}
