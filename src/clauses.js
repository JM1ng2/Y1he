// 合同里数字没错、意思却错了的地方：上下限、含税、频率、应/可、先后、计量单位、甲乙方、金额对调。
// 原则：只有一边明确是 A、另一边明确只有 B 时才报；拿不准就不报。
import { normalize } from './extract.js';

const TAX = '(?:VAT|GST|(?:[a-z-]+ )?tax(?:es)?)';

/** 一对相反的说法。zh/en 各两条正则，依次是 A 和 B；skip 命中任意一边就不判断 */
const OPPOSITES = [
  {
    type: 'bound', sev: 'high', what: '上下限像是反了',
    zh: [/不(?:得|应|能|可)?(?:低于|少于|小于|短于|早于)|至少|最低|最少|以上/, /不(?:得|应|能|可)?(?:超过|超出|高于|多于|大于|长于|迟于|晚于)|至多|最多|最高|以内|以下|上限/],
    en: [/\b(?:no|not|never)\s+(?:be\s+)?(?:less|lower|fewer|shorter|earlier|smaller)\s+than\b|\bnot\s+(?:be\s+|fall\s+)?below\b|\bat\s+least\b|\bminimum\b|\bor\s+(?:more|above|over|higher)\b|\b(?:more|greater|higher)\s+than\b(?<!(?:no|not|be)\s+(?:more|greater|higher)\s+than)/i,
      /\b(?:not|never)\s+(?:to\s+)?exceed(?:ing)?\b|\b(?:no|not|never)\s+(?:be\s+)?(?:more|higher|greater|longer|later|larger)\s+than\b|\bat\s+most\b|\bup\s+to\b|\bmaximum\b|\bcapped\b|\bor\s+(?:less|below|lower|under)\b/i],
  },
  {
    type: 'tax', sev: 'high', what: '含税和不含税像是反了',
    zh: [/(?<![不未无])(?:含|包含|包括)(?:增值)?税/, /(?:不|未)(?:含|包含|包括)(?:增值)?税|税前/],
    en: [new RegExp(`\\b(?:inclusive\\s+of|including|includes?)\\s+(?:all\\s+|any\\s+|applicable\\s+)*${TAX}\\b|\\b(?:tax|VAT)[- ]inclusive\\b`, 'i'),
      new RegExp(`\\b(?:exclusive\\s+of|excluding|excludes?|net\\s+of|before|without|(?:not|n't)\\s+includ(?:e|ing|ed))\\s+(?:all\\s+|any\\s+|applicable\\s+)*${TAX}\\b|\\b(?:tax|VAT)[- ]exclusive\\b|\\bpre-?tax\\b`, 'i')],
  },
  {
    type: 'order', sev: 'mid', what: '先后顺序像是反了',
    zh: ['前', '后'].map(c => new RegExp(`(?:收货|交货|发货|付款|支付|签订|签署|签字|验收|验收合格|交付|到货|装运|生效|届满|终止|到期|解除|开工|竣工|完工)(?:之日|之)?(?:以|之)?${c}`)),
    en: [/\b(?:before|prior\s+to|ahead\s+of|in\s+advance\s+of|by)\b/i, /\b(?:after|following|upon|from|since|once|when|on|subsequent|thereafter|post-\w+)\b/i],
    // “验收合格前不得付款”也可以说成 pay only after acceptance
    skip: /[不未]|\b(?:not?|until|only|unless|without|cannot)\b/i,
  },
];

const FREQ = [
  ['日', /[每按](?:逾期|延迟|迟延)?[一个]?[日天]/, /日|天/, /\b(?:daily|per\s+day|(?:each|every|a)\s+(?:\w+\s+)?day|per\s+diem)\b/i],
  ['周', /[每按]个?(?:周|星期)/, /周|星期|礼拜/, /\b(?:weekly|per\s+week|(?:each|every|a)\s+(?:\w+\s+)?week)\b/i],
  ['月', /[每按]个?月/, /月/, /\b(?:monthly|per\s+month|(?:each|every|a)\s+(?:\w+\s+)?month)\b/i],
  ['季度', /[每按]个?季/, /季/, /\b(?:quarterly|per\s+quarter|(?:each|every|a)\s+(?:\w+\s+)?quarter)\b/i],
  ['年', /[每按]年/, /年/, /\b(?:annual(?:ly)?|yearly|per\s+(?:year|annum)|(?:each|every|a)\s+(?:\w+\s+)?year)\b/i],
];

// [量纲, 统一名, 中文, 英文]；同一量纲里长的写法在前
const UNITS = [
  ['长度', '毫米', '毫米', 'mm|millimet(?:er|re)s?'], ['长度', '厘米', '厘米|公分', 'cm|centimet(?:er|re)s?'],
  ['长度', '公里', '公里|千米', 'km|kilomet(?:er|re)s?'], ['长度', '米', '米', 'm|met(?:er|re)s?'],
  ['长度', '英寸', '英寸', 'inch(?:es)?'], ['长度', '英尺', '英尺', 'ft|feet|foot'],
  ['重量', '毫克', '毫克', 'mg|milligrams?'], ['重量', '公斤', '公斤|千克', 'kgs?|kilograms?|kilos?'],
  ['重量', '克', '克', 'g|grams?'], ['重量', '吨', '公?吨', '(?:metric\\s+)?(?:tons?|tonnes?)|mt'],
  ['重量', '磅', '磅', 'lbs?|pounds?(?!\\s+sterling)'],
  ['容量', '毫升', '毫升', 'ml|millilit(?:er|re)s?'], ['容量', '升', '升', 'l|lit(?:er|re)s?'],
  ['面积', '平方米', '平方米|平米|㎡', 'm2|m²|sqm|(?:square|sq\\.?)\\s+(?:met(?:er|re)s?|m)'],
  ['面积', '平方公里', '平方公里|平方千米', 'km2|km²|square\\s+kilomet(?:er|re)s?'],
  ['面积', '平方英尺', '平方英尺', '(?:square|sq\\.?)\\s+(?:feet|foot|ft)'],
  ['面积', '公顷', '公顷', 'ha|hectares?'], ['面积', '亩', '亩', 'mu'],
];
const ANY_UNIT = '(?![A-Za-z²³23])';

/** “150厘米”“150 mm”这样的量：[{ dim, unit, value, span }] */
function quantities(text) {
  const out = [];
  for (const m of text.matchAll(/(?<![\d.,A-Za-z])(\d[\d,]*(?:\.\d+)?)[\s-]*/g)) {
    const at = m.index + m[0].length, rest = text.slice(at, at + 24);
    let best = null;
    for (const [dim, unit, zh, en] of UNITS) {
      const hit = new RegExp(`^(?:${zh})|^(?:${en})${ANY_UNIT}`, /^[A-Z]{1,2}(?![a-z])/.test(rest) ? '' : 'i').exec(rest);
      if (hit && (!best || hit[0].length > best.len)) best = { dim, unit, len: hit[0].length };
    }
    if (best) out.push({ dim: best.dim, unit: best.unit, value: Number(m[1].replace(/,/g, '')), span: [m.index, at + best.len] });
  }
  return out;
}

/** 摄氏、华氏温度，带正负 */
function temperatures(text) {
  const out = [];
  for (const m of text.matchAll(/(零下|负|minus\s+|negative\s+|(?<![\d℃°CF度)]\s*)-\s*)?(?<![\d.])(\d+(?:\.\d+)?)\s*(?:℃|℉|°\s*[CF]\b|摄氏度|华氏度|degrees?\s+(?:Celsius|Fahrenheit|below\s+zero))(\s+below\s+zero)?/gi)) {
    out.push({ neg: !!m[1] || /below\s+zero/i.test(m[0]), value: Number(m[2]), span: [m.index, m.index + m[0].length] });
  }
  return out;
}

// 成对的合同主体。只在同一对里比较，避免把第三方扯进来
const PARTIES = [
  [['甲方', 'Party\\s+A'], ['乙方', 'Party\\s+B']],
  [['买方', 'Buyer|Purchaser'], ['卖方', 'Seller|Vendor']],
  [['出租[方人]', 'Lessor|Landlord'], ['承租[方人]', 'Lessee|Tenant']],
  [['(?<!受)转让[方人]', 'Transferor|Assignor'], ['受让[方人]', 'Transferee|Assignee']],
  [['(?<!被)许可[方人]', 'Licensor'], ['被许可[方人]', 'Licensee']],
  [['贷款[方人]', 'Lender'], ['借款[方人]', 'Borrower']],
];
// 谁“应该/可以/不得”，谁“违约”。英文被动句（shall be paid、shall receive）里主语不是做事的人，不算
const ACTS = [
  [/^(?:均|也|还|亦|仍)?(?:应|须|必须|不得|有权|可以|可(?!能)|负责|同意|承诺|无权|有义务)(?!收到|获得|得到|[^，。、；;]{1,6}的)/,
    /^\s+(?:shall|must|may|will|is\s+entitled|has\s+the\s+right|is\s+responsible|agrees|undertakes|is\s+obliged|has\s+no\s+right)\b(?!\s+(?:not\s+)?(?:be\s+(?!entitled|obliged|liable|responsible)|receive|have\s+(?!the\s+right)))/i],
  [/^[^，、。；;,甲乙]{0,10}?(?:违约|违反|未能|未按|逾期|延迟|拒绝)/,
    /^\s+(?:(?!by\b|for\b|and\b|or\b|of\b|shall\b|may\b|to\b)[a-z]+\s+){0,2}(?:breach\w*|default\w*|fail\w*|delay\w*|violat\w*|refus\w*)\b/i],
  // 首部的“甲方：某某公司”“出租方（甲方）：”
  [/^\s*(?:\([^()]{1,8}\)|\))?\s*:/, /^\s*(?:\([^()]{1,20}\)|\))?\s*:/],
];

const ORD = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, '1st': 1, '2nd': 2, '3rd': 3, '4th': 4, '5th': 5, '6th': 6 };
const ZH_TERM = /第\s*([一二三四五六1-6])\s*(?:期|笔|阶段|批|年)/g;
const EN_TERM = /\b(first|second|third|fourth|fifth|sixth|1st|2nd|3rd|4th|5th|6th)\s+(?:(?!and\b)[a-z]+\s+)?(?:instal?lment|payment|tranche|phase|stage|batch|year)\b/gi;

const all = (text, src, flags = 'g') => [...text.matchAll(new RegExp(src, flags))];

/** 每个主体/期数后面紧跟的金额或百分比：Map<名字, fact>。有一个找不到就返回 null */
function bindings(text, facts, keys) {
  const out = new Map();
  keys.sort((a, b) => a.start - b.start);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i], stop = keys[i + 1]?.start ?? text.length;
    const f = facts.find(x => x.hard && x.start >= k.end && x.start < stop && (x.kind === 'p' || (x.kind === 'n' && !x.unit && !x.ref && (x.money || x.value >= 100))));
    if (!f || out.has(k.name) || /[。;]|\.\s/.test(text.slice(k.end, f.start))) return null;
    out.set(k.name, f);
  }
  return out;
}

/** 按句切开；两边句数不同就整段比 */
function pieces(Z, E) {
  const cut = (text, re) => {
    const out = [];
    let at = 0;
    for (const m of text.matchAll(re)) { out.push([at, m.index + m[0].length]); at = m.index + m[0].length; }
    if (text.slice(at).trim()) out.push([at, text.length]);
    return out;
  };
  const z = cut(Z, /[。!?\n]+/g), e = cut(E, /(?<=[a-z\d)%"]{2})[.!?]\s+(?=[A-Z"(])|\n+/g);
  return z.length > 1 && z.length === e.length ? z.map((s, i) => [s, e[i]]) : [[[0, Z.length], [0, E.length]]];
}

/** Z、E 是中文段和英文段：{ text, facts } */
export function checkClauses(Z, E, zhIsSrc, add) {
  const zAll = normalize(Z.text), eAll = normalize(E.text);
  const done = new Set();
  for (const [[z0, z1], [e0, e1]] of pieces(zAll, eAll)) {
    const z = zAll.slice(z0, z1), e = eAll.slice(e0, e1);
    const inside = (facts, a, b) => facts.filter(f => f.start >= a && f.end <= b).map(f => ({ ...f, start: f.start - a, end: f.end - a }));
    const zf = inside(Z.facts, z0, z1), ef = inside(E.facts, e0, e1);
    const at = m => [m.index, m.index + m[0].length];
    const say = (type, sev, what, zs, es) => {
      if (done.has(type)) return;
      done.add(type);
      const zt = Z.text.slice(z0 + zs[0], z0 + zs[1]).trim(), et = E.text.slice(e0 + es[0], e0 + es[1]).trim();
      const a = [[z0 + zs[0], z0 + zs[1]]], b = [[e0 + es[0], e0 + es[1]]];
      add({ type, sev, msg: `${what}：原文“${zhIsSrc ? zt : et}”，译文“${zhIsSrc ? et : zt}”`, src: zhIsSrc ? a : b, tgt: zhIsSrc ? b : a });
    };

    for (const o of OPPOSITES) {
      if (o.skip && (o.skip.test(z) || o.skip.test(e))) continue;
      const [za, zb] = o.zh.map(r => r.exec(z)), [ea, eb] = o.en.map(r => r.exec(e));
      if (za && !zb && eb && !ea) say(o.type, o.sev, o.what, at(za), at(eb));
      else if (zb && !za && ea && !eb) say(o.type, o.sev, o.what, at(zb), at(ea));
    }

    // 频率：中文说“每月”，英文没有 monthly，却冒出中文完全没提的 annually
    const other = FREQ.map(([, , loose, en]) => (!loose.test(z) ? en.exec(e) : null)).find(Boolean);
    for (const [, strict, , en] of FREQ) {
      const m = strict.exec(z);
      if (m && other && !en.test(e)) say('freq', 'high', '频率不一致', at(m), at(other));
    }

    // 应 / 可
    const must = /(?<![相供适反对响效])应(?![用急收付届计对])|必须|(?<!无)须(?!知)/.exec(z), can = /可以|有权|(?<![不许认])可(?=自行|单方|随时|选择|要求|提前|解除|酌情)/.exec(z);
    const shall = /\b(?:shall|must)\b(?!\s+not)/.exec(e), may = /\bmay\b(?!\s+not)/.exec(e);
    if (must && !can && !/不|可能/.test(z) && may && !/\b(?:shall|must|will|should|require[sd]?|obliged|obligated|agrees?|undertakes?|needs?|(?:is|are)\s+to|ha(?:s|ve)\s+to|responsible|liable)\b/i.test(e)) say('modal', 'mid', '义务译成了可选', at(must), at(may));
    if (can && !must && shall && !/\b(?:may|can|could|entitled?|rights?|option|permit\w*|allow\w*|discretion|authori[sz]ed|power|free|reserves?|elect|enjoys?)\b/i.test(e)) say('modal', 'mid', '可选译成了义务', at(can), at(shall));

    // 计量单位：数值相同、量纲相同、单位不同
    const zq = quantities(z), eq = quantities(e);
    for (const a of zq) {
      const same = eq.filter(b => b.dim === a.dim && b.value === a.value);
      if (same.length && !same.some(b => b.unit === a.unit) && !zq.some(x => x.dim === a.dim && x.value === a.value && same.some(b => b.unit === x.unit))) say('measure', 'high', '计量单位不一致', a.span, same[0].span);
    }
    const zt = temperatures(z), et = temperatures(e);
    for (const a of zt) {
      const same = et.filter(b => b.value === a.value);
      if (same.length && !same.some(b => b.neg === a.neg)) say('measure', 'high', '温度正负号不一致', a.span, same[0].span);
    }

    // 主体颠倒
    for (const pair of PARTIES) {
      for (const [zr, er] of ACTS) {
        const who = (text, k, re, flags) => pair.map(p => all(text, p[k], flags).filter(m => re.test(text.slice(m.index + m[0].length)))[0]);
        const [za, zb] = who(z, 0, zr, 'g'), [ea, eb] = who(e, 1, er, 'gi');
        if (za && !zb && eb && !ea) say('party', 'mid', '主体像是颠倒了', at(za), at(eb));
        else if (zb && !za && ea && !eb) say('party', 'mid', '主体像是颠倒了', at(zb), at(ea));
      }
    }

    // 数都在，但对调了：甲方60%、乙方40%；第一期100万、第二期200万
    const named = (text, k, flags) => PARTIES.map(pair => pair.flatMap((p, i) => all(text, p[k], flags).map(m => ({ name: i, start: m.index, end: m.index + m[0].length }))));
    const terms = (text, re) => [...text.matchAll(re)].map(m => ({ name: ORD[m[1].toLowerCase()] || +m[1], start: m.index, end: m.index + m[0].length }));
    const zk = [...named(z, 0, 'g'), terms(z, ZH_TERM)], ek = [...named(e, 1, 'gi'), terms(e, EN_TERM)];
    zk.forEach((keys, i) => {
      if (keys.length < 2 || keys.length !== ek[i].length) return;
      const a = bindings(z, zf, keys), b = bindings(e, ef, ek[i]);
      if (!a || !b || [...a.keys()].some(k => !b.has(k))) return;
      const sorted = m => [...m.values()].map(f => f.key).sort().join();
      const bad = [...a.keys()].find(k => a.get(k).key !== b.get(k).key);
      if (bad != null && sorted(a) === sorted(b)) say('swap', 'high', '数字像是对调了', [a.get(bad).start, a.get(bad).end], [b.get(bad).start, b.get(bad).end]);
    });
  }
}
