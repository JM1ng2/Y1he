// 段落自动对齐：动态规划，允许 1对1、1对2、2对1，以及一边缺段。
// 依据：长度比例 + 共同的数字/编号 + 条款号 + 小词典。不需要联网，也不需要模型。
import { extractFacts, factMatches, normalize } from './extract.js';
import { LEXICON } from './lexicon.js';

export function textSize(text) {
  const cjk = (text.match(/[\u3400-\u9fff]/g) || []).length;
  const words = (text.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*|\d[\d,.]*/g) || []).length;
  return { cjk, words, zh: cjk + words, isZh: cjk > 0 && cjk >= words * 0.5 };
}

const size = (t, zh) => (zh ? t.cjk + t.words : t.words + t.cjk * 0.6);

function features(text, zh, lex) {
  const ex = extractFacts(text);
  const t = textSize(text);
  const low = normalize(text).toLowerCase();
  const terms = [];
  lex.forEach(([z, en], i) => {
    if (zh ? text.includes(z) : en.some(e => wordStart(low, e))) terms.push(i);
  });
  return { text, ...ex, size: size(t, zh), lang: t, terms, hard: ex.facts.filter(f => f.hard) };
}

function wordStart(low, e) {
  for (let i = low.indexOf(e); i >= 0; i = low.indexOf(e, i + 1)) {
    if (i === 0 || !/[a-z]/.test(low[i - 1])) return e.length > 3 || !/[a-z]/.test(low[i + e.length] || '');
  }
  return false;
}

const SKIP = -0.3;

function similarity(a, b, ratio) {
  const d = Math.abs(Math.log((b.size + 2) / (a.size * ratio + 2)));
  let s = 0.9 - Math.min(d, 2.2) * 1.1;
  const na = a.hard.length, nb = b.hard.length;
  if (na || nb) {
    let hit = 0;
    for (const f of a.hard) if (b.facts.some(g => factMatches(f, g))) hit++;
    for (const g of b.hard) if (a.facts.some(f => factMatches(g, f))) hit++;
    const r = hit / (na + nb);
    s += 1.8 * r * Math.min(1, 0.6 + 0.1 * hit);
    if (r === 0) s -= na && nb ? 0.5 : 0.25;
  }
  if (a.label && b.label) s += a.label.value === b.label.value ? 0.9 : -0.6;
  if (a.terms.length && b.terms.length) {
    let hit = 0;
    for (const t of a.terms) if (b.terms.includes(t)) hit++;
    s += hit ? 1.3 * hit / Math.min(a.terms.length, b.terms.length) : -0.3;
  } else if (a.terms.length > 1) s -= 0.3;
  if (a.table !== b.table) s -= 0.5;
  // 两边都是拉丁字母且原样相同（网址、型号、公司英文名）
  if (a.text === b.text) s += 1;
  return s;
}

/**
 * src/tgt: 段落数组。返回 [{ s:[i...], t:[j...] }]
 */
export function alignBlocks(src, tgt, srcZh, extraLex = []) {
  const lex = [...LEXICON, ...extraLex];
  const tgtZh = !srcZh;
  const fa = src.map(b => ({ ...features(b.text, srcZh, lex), table: b.table }));
  const fb = tgt.map(b => ({ ...features(b.text, tgtZh, lex), table: b.table }));
  const ma = src.slice(1).map((b, i) => ({ ...features(src[i].text + '\n' + b.text, srcZh, lex), table: b.table }));
  const mb = tgt.slice(1).map((b, i) => ({ ...features(tgt[i].text + '\n' + b.text, tgtZh, lex), table: b.table }));
  const n = src.length, m = tgt.length;
  const sum = f => f.reduce((a, x) => a + x.size, 0);
  const [lo, hi] = srcZh ? [0.45, 0.95] : [1.05, 2.2];
  const ratio = Math.min(hi, Math.max(lo, (sum(fb) || 1) / (sum(fa) || 1)));

  const band = Math.max(200, Math.abs(n - m) + 120);
  const width = Math.min(m + 1, 2 * band + 1);
  const from = i => Math.max(0, Math.min(m + 1 - width, Math.round(n ? (i * m) / n : 0) - band));
  const score = Array.from({ length: n + 1 }, () => new Float64Array(width).fill(-Infinity));
  const back = Array.from({ length: n + 1 }, () => new Uint8Array(width));
  const get = (i, j) => { const k = j - from(i); return k < 0 || k >= width ? -Infinity : score[i][k]; };
  score[0][0 - from(0)] = 0;
  for (let i = 0; i <= n; i++) {
    const f = from(i);
    for (let k = 0; k < width; k++) {
      const j = f + k;
      if (i === 0 && j === 0) continue;
      let best = -Infinity, move = 0;
      const tryMove = (v, mv) => { if (v > best) { best = v; move = mv; } };
      if (i && j) { const p = get(i - 1, j - 1); if (p > -Infinity) tryMove(p + similarity(fa[i - 1], fb[j - 1], ratio), 1); }
      if (i) tryMove(get(i - 1, j) + SKIP, 2);
      if (j) tryMove(get(i, j - 1) + SKIP, 3);
      // 表格单元格不合并
      if (i > 1 && j && !ma[i - 2].table) { const p = get(i - 2, j - 1); if (p > -Infinity) tryMove(p + similarity(ma[i - 2], fb[j - 1], ratio) - 0.8, 4); }
      if (i && j > 1 && !mb[j - 2].table) { const p = get(i - 1, j - 2); if (p > -Infinity) tryMove(p + similarity(fa[i - 1], mb[j - 2], ratio) - 0.8, 5); }
      score[i][k] = best;
      back[i][k] = move;
    }
  }
  const out = [];
  let i = n, j = m;
  while (i || j) {
    const mv = back[i][j - from(i)];
    const [di, dj] = [[0, 0], [1, 1], [1, 0], [0, 1], [2, 1], [1, 2]][mv];
    if (!di && !dj) throw new Error('对齐失败');
    out.push({
      s: Array.from({ length: di }, (_, k) => i - di + k),
      t: Array.from({ length: dj }, (_, k) => j - dj + k),
    });
    i -= di; j -= dj;
  }
  return rejoin(out.reverse(), fa, fb, ratio);
}

/**
 * 复查落单的段落：它的内容是不是其实并进了隔壁段（译者合并或拆分了段落）。
 * 证据是隔壁对方那段里“多出来”的条款号、数字或词，正好是落单这段有的；或者合起来后长短明显更合理。
 */
function rejoin(list, fa, fb, ratio) {
  const fit = (s, t) => {
    const a = s.reduce((n, i) => n + fa[i].size, 0), b = t.reduce((n, j) => n + fb[j].size, 0);
    return Math.abs(Math.log((b + 1) / (a * ratio + 1)));
  };
  for (let i = 0; i < list.length; i++) {
    const g = list[i];
    const lone = !g.t.length ? 's' : !g.s.length ? 't' : null;
    if (!lone || g[lone].length !== 1) continue;
    const other = lone === 's' ? 't' : 's', mine = lone === 's' ? fa : fb, theirs = lone === 's' ? fb : fa;
    const me = mine[g[lone][0]];
    if (me.table) continue;
    for (const k of [i + 1, i - 1]) {
      const n = list[k];
      if (!n || !n.s.length || !n.t.length || n.s.length + n.t.length > 3) continue;
      const near = n[lone].map(x => mine[x]), far = n[other].map(x => theirs[x]);
      if ([...near, ...far].some(x => x.table)) continue;
      const merged = k > i ? [...g[lone], ...n[lone]] : [...n[lone], ...g[lone]];
      const now = fit(n.s, n.t), then = lone === 's' ? fit(merged, n.t) : fit(n.s, merged);
      if (then > 0.45) continue;
      const label = me.label && far.some(x => x.label && x.label.value === me.label.value) && !near.some(x => x.label && x.label.value === me.label.value);
      // 自己有条款号、对方那段里却找不到这个号，说明是真的漏了
      if (me.label && !label && !far.some(x => x.text.slice(3).includes(me.label.value + ' '))) continue;
      const words = me.terms.filter(t => far.some(x => x.terms.includes(t)) && !near.some(x => x.terms.includes(t))).length;
      const facts = me.hard.filter(f => far.some(x => x.facts.some(y => factMatches(f, y))) && !near.some(x => x.facts.some(y => factMatches(f, y)))).length;
      if (label || ((words || facts) && then <= now + 0.1) || then < now - 0.3) {
        n[lone] = merged;
        list.splice(i, 1);
        i--;
        break;
      }
    }
  }
  return list;
}
