// 核对规则。输入两份已解析的文档，输出逐段对照和问题清单。
import { extractFacts, factMatches, currencyMatches, normalize } from './extract.js';
import { alignBlocks, textSize } from './align.js';
import { checkClauses } from './clauses.js';

export const TYPES = {
  missing: '疑似漏译', extra: '疑似多出', number: '数字', date: '日期时间', percent: '百分比',
  currency: '币种', unit: '时间单位', id: '编号网址', inner: '前后不符', negation: '否定', term: '术语',
  untranslated: '未翻译', length: '长短异常', label: '条款号', punct: '标点',
  bound: '上下限', tax: '含税', order: '先后', freq: '频率', modal: '应/可', measure: '计量单位', party: '主体', swap: '数字对调',
};
const KIND = { n: 'number', f: 'number', p: 'percent', d: 'date', t: 'date', q: 'date', id: 'id' };
const NAME = { number: '数字', percent: '百分比', date: '日期/时间', id: '编号或网址' };

/** 术语表：每行“中文=English”，多个可接受译法用 | 隔开；也认制表符和 CSV 逗号 */
export function parseGlossary(text) {
  const out = [];
  for (const line of (text || '').replace(/^\ufeff/, '').split(/\r?\n/)) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const m = /^(.*?)\s*(?:=|＝|\t|,|，)\s*(.+)$/.exec(line.trim());
    if (!m) continue;
    const clean = s => s.trim().replace(/^"|"$/g, '');
    let a = clean(m[1]), b = clean(m[2]);
    if (!/[\u3400-\u9fff]/.test(a) && /[\u3400-\u9fff]/.test(b)) [a, b] = [b, a];
    if (!/[\u3400-\u9fff]/.test(a)) continue;
    const en = b.split('|').map(s => s.trim()).filter(Boolean);
    if (en.length) out.push([a, en]);
  }
  return out.sort((x, y) => y[0].length - x[0].length);
}

export function docIsChinese(blocks) {
  let c = 0, w = 0;
  for (const b of blocks) { const t = textSize(b.text); c += t.cjk; w += t.words; }
  return c > w;
}

const span = f => [f.start, f.end];
const money = f => f.text.replace(/\s+/g, ' ');

function magnitude(a, b) {
  if (a.kind !== b.kind || !a.value || !b.value) return '';
  const r = Math.log10(b.value / a.value);
  const k = Math.round(r);
  if (k === 0 || Math.abs(r - k) > 1e-9 || Math.abs(k) > 8) return '';
  const x = 10 ** Math.abs(k);
  if (a.kind === 'p') return `。差了 ${x} 倍，可能是小数点错位`;
  return `。差了 ${x >= 1e4 ? x / 1e4 + ' 万' : x} 倍，可能是数量级（万/亿/million）换算错了`;
}

function checkFacts(A, B, add) {
  // “2025年及2024年12月31日”和“December 31, 2025 and 2024”：年份和月日拆开写
  const split = (f, Y) => f.kind === 'd' && f.y != null && f.m != null && Y.facts.some(g => g.kind === 'n' && g.value === f.y) && Y.facts.some(g => g.kind === 'd' && g.m === f.m && g.d === f.d);
  // 编号只差大小写、空格或连字符，不算错
  const plain = t => normalize(t).toLowerCase().replace(/[-/_.\s]/g, '');
  const inText = (f, Y) => f.kind === 'id' && plain(f.text).length >= 5 && plain(Y.text).includes(plain(f.text));
  const open = (X, Y) => {
    const seen = new Set();
    return X.facts.filter(f => {
      if (!f.hard || seen.has(f.key) || split(f, Y) || inText(f, Y) || Y.facts.some(g => factMatches(f, g))) return false;
      seen.add(f.key);
      return true;
    });
  };
  const miss = open(A, B), extra = open(B, A);
  const used = new Set();
  const pairUp = same => {
    for (const a of miss) {
      if (used.has(a)) continue;
      const cands = extra.filter(b => !used.has(b) && same(a, b));
      if (!cands.length) continue;
      const near = f => (a.value && f.value ? Math.abs(Math.log(f.value / a.value)) : 0);
      const b = cands.sort((x, y) => (magnitude(a, y) ? 1 : 0) - (magnitude(a, x) ? 1 : 0) || near(x) - near(y))[0];
      used.add(a); used.add(b);
      const type = KIND[a.kind];
      add({ type, sev: 'high', msg: `${NAME[type]}不一致：原文“${money(a)}”，译文“${money(b)}”${magnitude(a, b)}`, src: [span(a)], tgt: [span(b)], ratio: a.kind === 'n' && b.kind === 'n' && a.value ? b.value / a.value : 0 });
    }
  };
  pairUp((a, b) => a.kind === b.kind);
  pairUp((a, b) => /[np]/.test(a.kind) && /[np]/.test(b.kind));
  const weight = f => (f.kind === 'n' && !f.money && f.value < 1000 ? 'mid' : 'high');
  for (const a of miss) {
    if (used.has(a) || (a.kind === 'n' && a.value === 1)) continue;
    const type = KIND[a.kind];
    add({ type, sev: weight(a), msg: `原文有“${money(a)}”，译文里没找到对应的${NAME[type]}`, src: [span(a)], tgt: [] });
  }
  for (const b of extra) {
    if (used.has(b) || (b.kind === 'n' && b.value === 1)) continue;
    const type = KIND[b.kind];
    add({ type, sev: weight(b), msg: `译文多出“${money(b)}”，原文里没找到对应的${NAME[type]}`, src: [], tgt: [span(b)] });
  }
}

/**
 * 改错后的数碰巧和句中另一个数相同时，单看“有没有”会漏掉。
 * 再按出现次数比一遍：两边数字总个数相同，却有一个少了、另一个多了，就说明换掉了一个。
 */
function checkCounts(A, B, add) {
  const tally = X => {
    const m = new Map();
    X.facts.forEach((f, i) => {
      if (!f.hard || !/[np]/.test(f.kind) || f.value === 1) return;
      const last = X.facts[i - 1];
      // “三十（30）日”是同一个数写了两遍
      if (last && last.kind === f.kind && last.value === f.value && /^\s*[^()]{0,6}\(\s*\D{0,6}$/.test(normalize(X.text.slice(last.end, f.start)))) return;
      if (!m.has(f.key)) m.set(f.key, []);
      m.get(f.key).push(f);
    });
    return m;
  };
  const a = tally(A), b = tally(B), total = m => [...m.values()].reduce((n, x) => n + x.length, 0);
  if (total(a) !== total(b)) return;
  // 对方那边连“both、两笔”这类软数字也算上，仍然不够数，才算少了
  const more = (x, Y) => [...x].filter(([k, v]) => v.length > Y.facts.filter(f => f.key === k).length).map(([, v]) => v);
  const left = more(a, B), right = more(b, A);
  if (left.length !== 1 || right.length !== 1) return;
  const [u] = left, [v] = right;
  // 必须是同一类、同一种单位；年份常和日期拆开写，不在这里比
  let pair = null;
  for (const x of u) for (const y of v) if (x.kind === y.kind && (x.unit || '') === (y.unit || '') && !(x.value >= 1900 && x.value <= 2100)) pair = [x, y];
  if (!pair) return;
  const [x, y] = pair;
  add({ type: KIND[x.kind], sev: 'high', msg: `数字可能写错了一处：原文“${money(x)}”，译文“${money(y)}”`, src: [span(x)], tgt: [span(y)] });
}

/** 数字一样、单位不一样：30日 译成 30 months，或漏掉“工作日” */
function checkUnits(A, B, add) {
  const seen = new Set();
  // every day、a year 里的“一”太泛，不拿来比单位
  // couple、“第二天”也一样
  const vague = f => !f.hard && !/\d/.test(f.text) && !(f.value === 1 && /one|^一/i.test(f.text));
  for (const a of A.facts) {
    if (!a.unit || vague(a) || seen.has(a.value)) continue;
    seen.add(a.value);
    const same = X => X.facts.filter(f => f.kind === 'n' && f.value === a.value && f.unit && !vague(f));
    const sa = same(A), sb = same(B);
    if (!sb.length) continue;
    // 按个数比：两处“十二个月”里有一处译成 twelve days，也要抓到
    const surplus = (P, Q) => P.find(x => P.filter(y => y.unit === x.unit).length > Q.filter(y => y.unit === x.unit).length);
    const left = surplus(sa, sb), right = surplus(sb, sa);
    if (left && right) add({ type: 'unit', sev: 'high', msg: `时间单位不一致：原文是 ${left.value} ${left.unit}，译文是 ${right.value} ${right.unit}`, src: [span(left)], tgt: [span(right)] });
  }
}

function checkCurrency(A, B, add) {
  if (!A.facts.some(f => f.kind === 'n') || !B.facts.some(f => f.kind === 'n')) return;
  const left = [...A.currencies].filter(([c]) => ![...B.currencies.keys()].some(d => currencyMatches(c, d)));
  const right = [...B.currencies].filter(([c]) => ![...A.currencies.keys()].some(d => currencyMatches(c, d)));
  const cut = (X, s) => X.text.slice(s[0], s[1]);
  if (left.length && right.length) {
    add({ type: 'currency', sev: 'high', msg: `币种不一致：原文“${cut(A, left[0][1])}”，译文“${cut(B, right[0][1])}”`, src: [left[0][1]], tgt: [right[0][1]] });
  } else if (left.length && !B.currencies.size) {
    add({ type: 'currency', sev: 'mid', msg: `原文写明了币种“${cut(A, left[0][1])}”，译文没写`, src: [left[0][1]], tgt: [] });
  }
}

/** 同一句里“大写（小写）”两种写法对不上：叁拾万元（¥200,000）、thirty (20) days */
function checkInner(X, side, add) {
  for (let i = 1; i < X.facts.length; i++) {
    const a = X.facts[i - 1], b = X.facts[i];
    if (a.kind !== 'n' || b.kind !== 'n' || a.value === b.value || a.ref || b.ref || !a.words === !b.words) continue;
    const gap = normalize(X.text.slice(a.end, b.start));
    if (!/^[^()。.;,]{0,12}\(\s*(?:即|小写|大写|in words|in figures)?[:\s]*(?:RMB|CNY|USD|HKD|EUR|US\$|HK\$|人民币|[¥$€£])?\s*$/i.test(gap)) continue;
    if (/^\s*[-–—~至到]/.test(X.text.slice(b.end))) continue;
    if (!/^[^\d()]{0,24}\)/.test(normalize(X.text.slice(b.end)))) continue;
    const w = a.words ? a : b;
    if (w.value < 2) continue;
    add({ type: 'inner', sev: 'high', msg: `${side === 'src' ? '原文' : '译文'}自己前后不符：“${money(a)}”和括号里的“${money(b)}”不是同一个数`, src: side === 'src' ? [span(a), span(b)] : [], tgt: side === 'tgt' ? [span(a), span(b)] : [] });
  }
}

/** 整格就是一个数时，核对正负号。财报里 (1,234) 等于 -1,234 */
function checkSign(A, B, add) {
  const sign = t => {
    const s = normalize(t).trim();
    if (/^\(\s*[^\d()]{0,4}[\d,.]+\s*%?\)$/.test(s)) return /[.,]|\d{3}/.test(s) ? -1 : 0;
    return /^-\s*[^\d]{0,4}[\d,.]+\s*%?$/.test(s) ? -1 : /^[^\d()-]{0,4}[\d,.]+\s*%?$/.test(s) ? 1 : 0;
  };
  const a = sign(A.text), b = sign(B.text);
  if (a && b && a !== b) add({ type: 'number', sev: 'high', msg: `正负号不一致：原文“${A.text.trim()}”，译文“${B.text.trim()}”`, src: [[0, A.text.length]], tgt: [[0, B.text.length]] });
}

const ZH_NEG = /(?<![记舍])不得(?!不|已)|不应|(?<![可必])不可(?!抗力|分割|撤销|逆|或缺|少|取|避免|理喻|思议|一世|收拾|预测|多得|磨灭|开交)|禁止|严禁|(?<!能)不能(?!不)|不承担|不予|无需|无须|不构成|不包括|未经|不再/;
const EN_NEG = /\b(?:no|not|non|never|nor|neither|none|nothing|without|cannot|prohibit\w*|forbid\w*|forbidden|refrain\w*|fail\w*|except|unless|exclud\w*|exclusive|free|prevent\w*|ban\w*|waive\w*|forfeit\w*|disclaim\w*|barr?(?:ed|ing|s)|restrict\w*|suspen\w*|off-limits|hard to|difficult|deni\w*|deny|declin\w*|exempt\w*|refus\w*|reject\w*|unable|unauthori[sz]ed|less|absence|lack\w*|cease\w*|stop\w*|preclude\w*|hardly|stranger|avoid\w*|instead|relieved?|beyond|until|only|before|prior)\b|n't\b|n’t\b|\bun(?!der|i[otvfqn]|til)[a-z]{4,}|\b(?:invalid|inabil|incapab|ineligib|insufficien|inadequa|impossib|illegal|unlawful|irrevocab|irrespective|inadmissib|disqualif|disallow|disagree|disregard)[a-z]*/i;
const EN_NEG_STRONG = /\b(?:shall|may|must|will|should|can|is|are|does|do)\s+not\b(?!\s+(?:only|just|merely|limited))|\bcannot\b|\bshall\s+(?:no|neither|never)\b/i;
const ZH_NEG_ANY = /[不无未非勿禁没沒無否免拒别莫毋反错缺弃难]|以外|(?<![解废免删清扣拆消根开])除|才|仅|只/;

// 含“不、无、未”但不表示否定的固定说法，数个数之前先拿掉
const ZH_NOT_NEG = /不可抗力|不可撤销|不可分割|不动产|不同|不仅|不但|不论|无论|不管|不等|不断|不少|不良|不足|不符|无息|无形|无线|无锡|未来|未休|未成年|非常|非洲|除非|是否|否则|免租|免息|免税|避免|以免|难免|没收|没有?落|解除|免除|拒不|不[得能]不/g;
// 有“未经……同意”“除……外”时，英文里的 without / unless 是条件，不是禁止
const EN_COND = /\b(?:without|unless|except|save)\b/gi;
// 这些词本身说明不了“不得”
const EN_WEAK = /\b(?:before|prior|until|nor|fail\w*|impossib\w*|unable|beyond|less)\b/gi;

/** 句子里有好几个否定时，逐个数：英文多出一个 not，或中文的“不得”只剩 without 在撑着 */
function countNegation(Z, E) {
  const zh = (Z.text.replace(ZH_NOT_NEG, '').match(/[不无未非勿禁没沒無免拒莫毋弃仅只反错失怪]/g) || []).length;
  const en = normalize(E.text);
  const not = [...en.matchAll(/\b(?:shall|may|must|will|should|can|could|would|is|are|was|were|does|do|did|has|have)\s+not\b(?!\s+(?:only|just|merely|limited))|\bcannot\b|\bneither\s+(?:party|of)\b|\bno\s+(?!more|less|later|fewer|earlier|longer|matter|doubt|\.|\d)[a-z]+/gi)];
  const ban = /(?<![记舍])不得(?!不|已)|严禁|禁止|不应(?!求)|无需|无须|不承担|不必/.exec(Z.text);
  const cond = /未经|未获|未得|未事先|除.{1,30}外|除非/.test(Z.text);
  const core = (cond ? en.replace(EN_COND, '') : en).replace(EN_WEAK, '');
  return { extra: not.length > zh ? not[not.length - 1] : null, lost: ban && !EN_NEG.test(core) && !not.length ? ban : null };
}

function checkNegation(Z, E, zhIsSrc, add) {
  const z = ZH_NEG.exec(Z.text);
  // “不得低于80分”译成 at least 80 points，没有否定词也是对的
  const bound = z && /^(?:[低少高晚迟早大小]于|超过)/.test(Z.text.slice(z.index + z[0].length)) && /\b(?:at least|at most|up to|minimum|maximum|within|or (?:more|less|above|below|later|earlier|higher|lower)|over|under|above|below)\b/i.test(E.text);
  if (z && !bound && !EN_NEG.test(E.text)) {
    const s = [[z.index, z.index + z[0].length]];
    add({ type: 'negation', sev: /不能|不再|无需|无须/.test(z[0]) ? 'mid' : 'high', msg: `${zhIsSrc ? '原文' : '译文'}有“${z[0]}”，${zhIsSrc ? '译文' : '原文'}里没看到否定的说法，意思可能反了`, src: zhIsSrc ? s : [], tgt: zhIsSrc ? [] : s });
  }
  const e = EN_NEG_STRONG.exec(E.text);
  const c = countNegation(Z, E);
  const say = (m, inZh, msg, sev = 'high') => {
    const s = [[m.index, m.index + m[0].length]], left = inZh === zhIsSrc;
    add({ type: 'negation', sev, msg, src: left ? s : [], tgt: left ? [] : s });
  };
  const [zhName, enName] = zhIsSrc ? ['原文', '译文'] : ['译文', '原文'];
  if (z && !bound && EN_NEG.test(E.text) && c.lost) say(c.lost, true, `${zhName}有“${c.lost[0]}”，${enName}里像是少了对应的否定，意思可能反了`);
  else if (c.extra && ZH_NEG_ANY.test(Z.text)) say(c.extra, false, `${enName}的否定说法比${zhName}多，请确认“${c.extra[0]}”有没有对应`, 'mid');
  if (e && !ZH_NEG_ANY.test(Z.text)) {
    const s = [[e.index, e.index + e[0].length]];
    add({ type: 'negation', sev: 'high', msg: `${zhIsSrc ? '译文' : '原文'}有“${e[0]}”，${zhIsSrc ? '原文' : '译文'}里没看到否定的说法，意思可能反了`, src: zhIsSrc ? [] : s, tgt: zhIsSrc ? s : [] });
  }
}

const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function checkTerms(Z, E, zhIsSrc, glossary, add) {
  let rest = Z.text;
  const en = normalize(E.text);
  for (const [zh, list] of glossary) {
    const at = rest.indexOf(zh);
    if (at < 0) continue;
    rest = rest.split(zh).join('\u0001'.repeat(zh.length));
    const ok = list.some(v => new RegExp(`(?<![A-Za-z])${reEsc(normalize(v)).replace(/\s+/g, '\\s+')}(?:s|es|'s)?(?![A-Za-z])`, 'i').test(en));
    if (!ok) {
      const s = [[at, at + zh.length]];
      add({ type: 'term', sev: 'mid', msg: zhIsSrc ? `术语“${zh}”应译为“${list.join('”或“')}”，译文里没找到` : `译文用了“${zh}”，但原文里没有对应的“${list.join('”或“')}”`, src: zhIsSrc ? s : [], tgt: zhIsSrc ? [] : s });
    }
  }
  if (!zhIsSrc) {
    for (const [zh, list] of glossary) {
      if (Z.text.includes(zh) || glossary.some(([z2, l2]) => z2 !== zh && Z.text.includes(z2) && l2.some(v => list.includes(v)))) continue;
      for (const v of list) {
        const m = new RegExp(`(?<![A-Za-z])${reEsc(normalize(v)).replace(/\s+/g, '\\s+')}(?![A-Za-z])`, 'i').exec(en);
        if (m) { add({ type: 'term', sev: 'mid', msg: `术语“${m[0]}”应译为“${zh}”，译文里没找到`, src: [[m.index, m.index + m[0].length]], tgt: [] }); break; }
      }
    }
  }
}

function checkTarget(B, zhTarget, A, add) {
  if (zhTarget) {
    const t = textSize(B.text);
    if (!t.cjk && t.words >= 4 && /[a-z]{3}/.test(B.text) && textSize(A.text).words >= 4 && !/https?:|@/.test(B.text)) {
      add({ type: 'untranslated', sev: 'high', msg: '这一段译文仍是英文，可能忘了翻译', src: [], tgt: [[0, B.text.length]] });
    }
    const p = /[\u4e00-\u9fff]([,;:?!])(?=[\u4e00-\u9fff])/.exec(B.text);
    if (p) add({ type: 'punct', sev: 'low', msg: `中文里用了英文标点“${p[1]}”`, src: [], tgt: [[p.index + 1, p.index + 2]] });
  } else {
    const c = /[\u3400-\u9fff](?:[\u3400-\u9fff\u3000-\u303f\uff00-\uffef]*[\u3400-\u9fff])?/.exec(B.text);
    if (c) {
      const t = textSize(B.text);
      add({ type: 'untranslated', sev: t.cjk > t.words ? 'high' : 'mid', msg: `英文译文里还有中文：“${c[0].slice(0, 20)}”`, src: [], tgt: [[c.index, c.index + c[0].length]] });
    } else {
      const p = /[，。；：？！、（）【】《》]/.exec(B.text);
      if (p) add({ type: 'punct', sev: 'low', msg: `英文里用了中文标点“${p[0]}”`, src: [], tgt: [[p.index, p.index + 1]] });
    }
  }
}

const sentences = (t, zh) => (zh ? t.match(/[。！？；]/g) : t.match(/[.!?;](?=\s|$|["”)])/g))?.length || 0;

/**
 * source/target: readDocx 的结果（只用到 .blocks）
 * 返回 { srcZh, rows:[{ part, s, t, src, tgt, issues }], counts }
 */
export function compareDocs(source, target, { glossary = [] } = {}) {
  if (!source.blocks.length) throw new Error('原文里没有读到文字（可能是扫描图片）');
  if (!target.blocks.length) throw new Error('译文里没有读到文字（可能是扫描图片）');
  const srcZh = docIsChinese(source.blocks);
  if (srcZh === docIsChinese(target.blocks)) {
    throw new Error(`两份文件看起来都是${srcZh ? '中文' : '英文'}。需要一份中文、一份英文`);
  }
  const rows = [];
  for (const part of ['body', 'note', 'header']) {
    const S = source.blocks.filter(b => b.part === part), T = target.blocks.filter(b => b.part === part);
    if (!S.length && !T.length) continue;
    for (const g of alignBlocks(S, T, srcZh, glossary.map(([z, e]) => [z, e.map(x => x.toLowerCase())]))) {
      const s = g.s.map(i => S[i]), t = g.t.map(j => T[j]);
      rows.push({ part, s, t, src: s.map(b => b.text).join('\n'), tgt: t.map(b => b.text).join('\n'), issues: [] });
    }
  }

  const ratios = [];
  for (const r of rows) {
    if (!r.src || !r.tgt) continue;
    const a = textSize(r.src).zh, b = textSize(r.tgt).zh;
    r.ratio = b / a;
    if (a >= 15 && b >= 8) ratios.push(r.ratio);
  }
  ratios.sort((a, b) => a - b);
  const median = ratios.length >= 5 ? ratios[ratios.length >> 1] : srcZh ? 0.62 : 1.65;

  let id = 0;
  for (const r of rows) {
    const add = x => r.issues.push({ id: id++, ...x });
    if (!r.tgt) {
      if (/[\u3400-\u9fffA-Za-z\d]/.test(r.src)) add({ type: 'missing', sev: r.src.length > 3 ? 'high' : 'low', msg: '原文这一段在译文里没找到对应内容', src: [[0, r.src.length]], tgt: [] });
      continue;
    }
    if (!r.src) {
      if (/[\u3400-\u9fffA-Za-z\d]/.test(r.tgt)) add({ type: 'extra', sev: r.tgt.length > 3 ? 'mid' : 'low', msg: '译文这一段在原文里没找到对应内容', src: [], tgt: [[0, r.tgt.length]] });
      continue;
    }
    const A = { text: r.src, ...extractFacts(r.src) }, B = { text: r.tgt, ...extractFacts(r.tgt) };
    const [Z, E] = srcZh ? [A, B] : [B, A];
    checkFacts(A, B, add);
    if (!r.issues.length) checkCounts(A, B, add);
    checkSign(A, B, add);
    checkUnits(A, B, add);
    checkCurrency(A, B, add);
    checkInner(A, 'src', add);
    checkInner(B, 'tgt', add);
    // 已经报了“前后不符”的那个数，不再重复报“多出/缺少”
    const inner = r.issues.filter(x => x.type === 'inner').flatMap(x => [...x.src.map(p => 's' + p), ...x.tgt.map(p => 't' + p)]);
    r.issues = r.issues.filter(x => x.type !== 'number' || (x.src.length && x.tgt.length) || ![...x.src.map(p => 's' + p), ...x.tgt.map(p => 't' + p)].some(k => inner.includes(k)));
    checkNegation(Z, E, srcZh, add);
    checkClauses(Z, E, srcZh, add);
    checkTerms(Z, E, srcZh, glossary, add);
    checkTarget(B, !srcZh, A, add);
    if (A.label && B.label && /^\d/.test(A.label.value) && /^\d/.test(B.label.value) && A.label.value !== B.label.value) {
      add({ type: 'label', sev: 'mid', msg: `条款号不一致：原文“${r.src.slice(0, A.label.end).trim()}”，译文“${r.tgt.slice(0, B.label.end).trim()}”`, src: [[0, A.label.end]], tgt: [[0, B.label.end]] });
    }
    const q = r.ratio / median, n = textSize(r.src).zh;
    if (n >= 20 && !r.issues.some(x => x.type === 'untranslated' && x.sev === 'high')) {
      const fewer = sentences(r.tgt, !srcZh) < sentences(r.src, srcZh);
      if (q < 0.5 || (q < 0.7 && fewer)) add({ type: 'length', sev: 'mid', msg: '译文明显比原文短，可能漏了一句', src: [], tgt: [] });
      else if (q > 2.1) add({ type: 'length', sev: 'low', msg: '译文明显比原文长，可能多译或串段', src: [], tgt: [] });
    }
  }
  foldTableUnits(rows, () => id++);
  const counts = { high: 0, mid: 0, low: 0 };
  for (const r of rows) for (const x of r.issues) counts[x.sev]++;
  return { srcZh, rows, counts };
}

/**
 * 财报里一边用“万元”、一边用“RMB million”，整张表会统一差 100 倍。
 * 这不是几十处错误，合并成一条提醒；对不上这个倍数的格子照常报。
 */
function foldTableUnits(rows, nextId) {
  const tables = new Map();
  for (const r of rows) {
    const c = r.s[0]?.cell;
    if (!c || !r.t.length) continue;
    const key = r.part + c.table;
    if (!tables.has(key)) tables.set(key, []);
    for (const x of r.issues) if (x.type === 'number' && x.src.length && x.tgt.length) tables.get(key).push([r, x]);
  }
  for (const list of tables.values()) {
    const power = ([, x]) => {
      const k = x.ratio > 0 ? Math.round(Math.log10(x.ratio)) : 0;
      return k && Math.abs(x.ratio / 10 ** k - 1) < 0.006 ? k : 0;
    };
    const count = new Map();
    for (const x of list) { const k = power(x); if (k) count.set(k, (count.get(k) || 0) + 1); }
    const [k, n] = [...count].sort((a, b) => b[1] - a[1])[0] || [0, 0];
    if (n < 4 || n < list.length * 0.7) continue;
    const hit = list.filter(x => power(x) === k);
    for (const [r, x] of hit) r.issues.splice(r.issues.indexOf(x), 1);
    const [r, x] = hit[0], m = 10 ** Math.abs(k);
    r.issues.push({ ...x, id: nextId(), sev: 'mid', msg: `这张表有 ${n} 个数统一差 ${m >= 1e4 ? m / 1e4 + ' 万' : m} 倍，应该是两边用的单位不同。请确认表头写的单位对得上` });
  }
}

/** 把问题变成写进译文 Word 的批注；漏译的段落挂在前一段上 */
export function buildNotes(rows, skip = new Set()) {
  const notes = [];
  const first = rows.flatMap(r => r.t).find(b => b.commentable);
  let prev = first;
  const byBlock = new Map();
  const put = (block, line) => {
    if (!block) return;
    if (!byBlock.has(block)) { byBlock.set(block, []); notes.push(block); }
    byBlock.get(block).push(line);
  };
  for (const r of rows) {
    const own = r.t.find(b => b.commentable);
    const list = r.issues.filter(x => !skip.has(x.id));
    for (const x of list) {
      const where = own ? '' : r.part === 'note' ? '［脚注/尾注］' : r.part === 'header' ? '［页眉页脚］' : r.t.length ? '［文本框］' : '';
      const quote = r.t.length ? '' : `：${r.src.slice(0, 200)}${r.src.length > 200 ? '…' : ''}`;
      const msg = r.t.length ? x.msg : (prev === first && !own ? '附近' : '这一段后面') + '疑似漏译原文' + quote;
      put(own || (r.part === 'body' ? prev : first), `${where}【${TYPES[x.type]}】${msg}`);
    }
    if (own) prev = r.t.filter(b => b.commentable).pop();
  }
  return notes.map(block => ({ block, text: byBlock.get(block).join('\n') }));
}
