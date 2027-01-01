// 从一段中文或英文里抽出“必须一致”的事实：数字、百分比、日期、时间、币种、编号。

const ZD = { 〇: 0, 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 壹: 1, 贰: 2, 貳: 2, 叁: 3, 參: 3, 肆: 4, 伍: 5, 陆: 6, 陸: 6, 柒: 7, 捌: 8, 玖: 9 };
const ZU = { 十: 10, 拾: 10, 百: 100, 佰: 100, 千: 1000, 仟: 1000 };
const ZC = '〇零一二两三四五六七八九十百千万亿壹贰貳叁參肆伍陆陸柒捌玖拾佰仟萬億';
const DAXIE = /[壹贰貳叁參肆伍陆陸柒捌玖拾佰仟]/;

const num15 = x => Number(x.toPrecision(15));

/** 中文数字 → 数值；认不出来返回 null */
export function parseZhNumber(s) {
  if (!/[十拾百佰千仟万萬亿億]/.test(s)) {
    const d = [...s].map(c => ZD[c]);
    // “两三天”“七八个”是约数，不当成 23、78
    if (d.length === 1 || d.length >= 4 || /[〇零]/.test(s)) return Number(d.join(''));
    return null;
  }
  let total = 0, sec = 0, n = 0;
  for (const c of s) {
    if (c in ZD) n = ZD[c];
    else if (c in ZU) { sec += (n || 1) * ZU[c]; n = 0; }
    else if (c === '万' || c === '萬') { total += ((sec + n) || (total ? 0 : 1)) * 1e4; sec = n = 0; }
    else { total = ((total + sec + n) || 1) * 1e8; sec = n = 0; }
  }
  return total + sec + n;
}

const EW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const EM = { hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };
const EWR = Object.keys(EW).sort((a, b) => b.length - a.length).join('|');
const EN_NUM = `(?:(?:${EWR})|an?(?=\\s+(?:hundred|thousand|million|billion)))(?:(?:[\\s-]+|(?<=hundred|thousand|million|billion)\\s+and\\s+)(?:${EWR}|hundred|thousand|million|billion|trillion))*`;

export function parseEnNumber(s) {
  let total = 0, cur = 0;
  for (const w of s.toLowerCase().split(/[\s-]+/)) {
    if (w === 'and') continue;
    if (w === 'a' || w === 'an') cur = 1;
    else if (w in EW) cur += EW[w];
    else if (w === 'hundred') cur = (cur || 1) * 100;
    else if (w in EM) { total += (cur || 1) * EM[w]; cur = 0; }
  }
  return total + cur;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MON = '(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)\\.?';
const monthOf = s => MONTHS.indexOf(s.slice(0, 3).toLowerCase()) + 1;

const ZN = `(?:\\d{1,2}|[一二三四五六七八九十]{1,3})`;
const zn = s => (s == null ? null : /\d/.test(s) ? Number(s) : parseZhNumber(s));

const ROMAN = { I: 1, V: 5, X: 10, L: 50 };
function roman(s) {
  let t = 0;
  for (let i = 0; i < s.length; i++) t += ROMAN[s[i]] < (ROMAN[s[i + 1]] || 0) ? -ROMAN[s[i]] : ROMAN[s[i]];
  return t;
}

const ZH_MUL = { 百: 100, 千: 1e3, 万: 1e4, 萬: 1e4, 十万: 1e5, 百万: 1e6, 千万: 1e7, 亿: 1e8, 億: 1e8, 十亿: 1e9, 百亿: 1e10, 千亿: 1e11, 万亿: 1e12 };
const EN_MUL = { hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12, mn: 1e6, mm: 1e6, bn: 1e9, m: 1e6, k: 1e3, b: 1e9 };
const ARAB = '\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?';
const ZH_UNIT = '(?:个|工作日|自然日|日|天|年|月|周|星期|小时|分钟|份|次|名|人|位|家|项|元|圆|美元|港元|欧元|英镑|日元|倍|岁|股|台|套|件|页|米|吨|公里|平方米|期|层|间|张|笔|美金|港币|人民币)';
const EN_UNIT = '(?:(?:business|working|calendar|consecutive|full|natural|additional|more|other|original)\\s+)*(?:days?|years?|months?|weeks?|hours?|minutes?|copies|originals?|times|persons?|people|members?|shares?|dollars?|yuan|euros?|pounds?|pages?|units?|sets?|installments?|instalments?|percent|tons?|tonnes?|met(?:er|re)s?|kilomet(?:er|re)s?|floors?|items?)\\b';

const CUR = [
  ['HKD', /港元|港币|港幣|HK\$|\bHKD(?![a-z])|Hong Kong dollars?/gi],
  ['SGD', /新加坡元|新元|(?<![A-Za-z])S\$|\bSGD(?![a-z])|Singapore dollars?/gi],
  ['AUD', /澳元|澳币|(?<![A-Za-z])A\$|\bAUD(?![a-z])|Australian dollars?/gi],
  ['CAD', /加元|加币|(?<![A-Za-z])C\$|\bCAD(?![a-z])|Canadian dollars?/gi],
  ['TWD', /新台币|新臺幣|NT\$|\bTWD(?![a-z])/gi],
  ['USD', /美元|美金|US\$|\bUSD(?![a-z])|U\.S\. dollars?|US dollars?|United States dollars?/gi],
  ['EUR', /欧元|€|\bEUR(?![a-z])|\beuros?\b/gi],
  ['GBP', /英镑|£|\bGBP(?![a-z])|pounds? sterling/gi],
  ['JPY', /日元|日圆|\bJPY(?![a-z])|\byen\b|円/gi],
  ['KRW', /韩元|₩|\bKRW(?![a-z])/gi],
  ['CNY', /人民币|\bCNY(?![a-z])|\bRMB(?![a-z])|\brenminbi\b|\byuan\b/gi],
  ['$', /\$|\bdollars?\b/gi],
  ['¥', /¥/g],
  ['元', /(?<=[\d〇零一二两三四五六七八九十百千万亿拾佰仟萬億]\s?)[元圆](?![件素旦月论化性次方])/g],
];
const CUR_PREFIX = '(?:RMB|CNY|USD|HKD|EUR|GBP|JPY|SGD|AUD|CAD|TWD|KRW|US\\$|HK\\$|NT\\$|[$€£¥])\\s?';

/** 全角数字和标点换成半角，长度不变，位置才对得上 */
export function normalize(s) {
  // 全角逗号换成顿号而不是英文逗号，免得“，2,237,841 人”被当成千分位
  return s.replace(/，/g, '、').replace(/(?<=\d\s?)[x×X*](?=\s?\d)/g, '*').replace(/[\uff01-\uff5e]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[￥]/g, '¥').replace(/[‐‑‒–—−]/g, '-').replace(/[’‘]/g, "'").replace(/\u3000/g, ' ');
}

const LABELS = [
  [/^第\s*([〇零一二三四五六七八九十百]+|\d+)\s*[条章节款编部分篇]+/, m => zn(m[1])],
  [/^(?:Article|Section|Clause|Chapter|Part|Schedule|Appendix|Annex|Exhibit)\s+(\d+(?:\.\d+)*|[IVXL]+(?![a-z])|[A-Z](?![A-Za-z]))[.:)]?/i, m => (/^\d/.test(m[1]) ? m[1] : /^[IVXL]+$/.test(m[1]) ? roman(m[1]) : m[1])],
  [new RegExp(`^(?:Article|Section|Clause|Chapter|Part)\\s+(${EWR})\\b[.:]?`, 'i'), m => EW[m[1].toLowerCase()]],
  [/^(?:附件|附录|附表)\s*([一二三四五六七八九十]+|\d+|[A-Z])[:.]?/, m => (/[A-Z\d]/.test(m[1]) ? m[1] : parseZhNumber(m[1]))],
  [/^(\d{1,3}(?:\.\d{1,3})+)\.?(?=\s*[\u4e00-\u9fff]|\s+["“(]?[A-Z])(?!\s*(?:[万亿元%千百倍个年月日天]|(?:Million|Billion|RMB|USD)\b))/, m => m[1]],
  [/^(\d{1,3})\s*[.、)](?!\d)/, m => m[1]],
  [/^\(\s*(\d{1,2}|[a-z]|[ivx]{1,5}|[一二三四五六七八九十]{1,3})\s*\)/i, m => (/[一-十]/.test(m[1]) && parseZhNumber(m[1]) != null ? parseZhNumber(m[1]) : m[1].toLowerCase())],
  [/^([一二三四五六七八九十]{1,3})\s*、/, m => parseZhNumber(m[1])],
];

/** 段首编号。单独取出，不参与数字核对（自动编号和手打编号常常只有一边有） */
export function leadingLabel(norm) {
  for (const [re, f] of LABELS) {
    const m = re.exec(norm);
    if (m && m[0].length < norm.length) return { value: String(f(m)), end: m[0].length };
  }
  return null;
}

const dateKey = d => 'd:' + [d.y, d.m, d.d].map(x => x ?? '').join('-');

/**
 * 返回 [{ kind, key, value, hard, start, end, text, ... }]
 * kind: n 数字 / p 百分比 / d 日期 / t 时间 / f 分数 / id 编号
 * hard=false 的只用来帮对方“找到对应”，自己缺了不报（例如“一方”里的“一”）
 */
export function extractFacts(text) {
  let s = normalize(text);
  const facts = [];
  const label = leadingLabel(s);
  const blank = (a, b) => { s = s.slice(0, a) + '\u0001'.repeat(b - a) + s.slice(b); };
  if (label) blank(0, label.end);

  const scan = (re, fn, cut = true) => {
    const hits = [...s.matchAll(re)];
    for (const m of hits) {
      const f = fn(m);
      if (!f) continue;
      const start = m.index + (f.skip || 0), end = f.cutTo ?? m.index + m[0].length;
      for (const x of Array.isArray(f) ? f : [f]) {
        facts.push({ hard: true, ...x, start, end, text: text.slice(start, end).trim() });
      }
      if (cut) blank(start, end);
    }
  };
  const N = (value, extra) => ({ kind: 'n', value: num15(value), key: 'n:' + num15(value), ...extra });
  const P = value => ({ kind: 'p', value: num15(value), key: 'p:' + num15(value) });
  const D = (y, m, d, alt) => {
    if (m != null && (m < 1 || m > 12)) return null;
    if (d != null && (d < 1 || d > 31)) return null;
    const o = { kind: 'd', y, m, d, alt };
    o.key = dateKey(o);
    return o;
  };
  const A = x => Number(x.replace(/,/g, ''));

  // 网址、邮箱、编号
  scan(/https?:\/\/[^\s\u2018-\u201d\u3000-\u9fff\uff00-\uffef\u0001)"<>]+|www\.[^\s\u2018-\u201d\u3000-\u9fff\uff00-\uffef\u0001)"<>]+/gi, m => ({ kind: 'id', key: 'id:' + m[0].replace(/[.,;:/]+$/, '').toLowerCase() }));
  scan(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, m => ({ kind: 'id', key: 'id:' + m[0].toLowerCase() }));

  // 日期
  scan(/(\d{4})\s*年\s*(\d{1,2})\s*月份?\s*(?:-|~|至|到)\s*(\d{1,2})\s*月(?!\s*\d)/g, m => [D(+m[1], +m[2], null), D(+m[1], +m[3], null)].filter(Boolean));
  scan(new RegExp(`(\\d{4})\\s*年\\s*(\\d{1,2})\\s*(?:-|~|至|到)\\s*(\\d{1,2})\\s*月(?!\\s*\\d)`, 'g'), m => [D(+m[1], +m[3], null), { ...D(+m[1], +m[2], null), hard: false }].filter(x => x && x.key));
  scan(new RegExp(`\\b(${MON})(?=\\s*(?:to|-|through|until|and)\\s*(?:${MON})\\s*,?\\s*(\\d{4})\\b)`, 'g'), m => D(+m[2], monthOf(m[1]), null));
  for (const [re, mo, da] of [[/五一(?=国际|劳动|假|小长假|黄金周)/g, 5, 1], [/六一(?=国际|儿童)/g, 6, 1], [/十一(?=国庆|假|黄金周|长假)/g, 10, 1], [/八一(?=建军)/g, 8, 1], [/六四/g, 6, 4]]) scan(re, () => ({ ...D(null, mo, da), hard: false }));
  // 季度、半年
  const Q = (n, k = 'q') => ({ kind: 'q', key: `${k}:${n}` });
  const QN = { 一: 1, 二: 2, 三: 3, 四: 4, first: 1, second: 2, third: 3, fourth: 4, '1st': 1, '2nd': 2, '3rd': 3, '4th': 4 };
  scan(/(?<![前个两])第?\s*([一二三四1-4])\s*季度/g, m => Q(QN[m[1]] || +m[1]));
  scan(/\b(first|second|third|fourth|1st|2nd|3rd|4th)[\s-]+quarter\b(?!s)/gi, m => Q(QN[m[1].toLowerCase()]));
  scan(/\bQ([1-4])(?!\d)/g, m => Q(m[1]));
  scan(/([上下])半年(?!度?报)/g, m => Q(m[1] === '上' ? 1 : 2, 'h'));
  scan(/\b(first|second) half(?= of (?:the )?(?:year|(?:19|20)\d\d|fiscal|FY)|[- ]year)/gi, m => Q(QN[m[1].toLowerCase()], 'h'));
  scan(/\bH([12])(?= ?(?:19|20|FY)\d*|\b)/g, m => ({ ...Q(m[1], 'h'), hard: false }));
  scan(/\bfirst (?:six|6) months\b/gi, () => [{ ...Q(1, 'h'), hard: false }, N(6, { hard: false })]);
  scan(new RegExp(`(\\d{4}|[〇零一二三四五六七八九]{4})\\s*年\\s*(${ZN})\\s*月(?:\\s*(${ZN})\\s*[日号])?`, 'g'), m => D(zn2(m[1]), zn(m[2]), m[3] ? zn(m[3]) : null));
  scan(new RegExp(`(?<![\\d第])(${ZN})\\s*月\\s*(${ZN})\\s*[日号]`, 'g'), m => D(null, zn(m[1]), zn(m[2])));
  scan(new RegExp(`\\b(${MON})\\s*(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*,\\s*|\\s+(?:of\\s+)?)(\\d{4})\\b`, 'gi'), m => D(+m[3], monthOf(m[1]), +m[2]));
  scan(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s-]+(?:day\\s+)?(?:of\\s+)?(${MON})(?:\\s*,\\s*|[\\s-]+(?:of\\s+)?)(\\d{4})\\b`, 'gi'), m => D(+m[3], monthOf(m[2]), +m[1]));
  scan(new RegExp(`\\b(${MON})(?:\\s*,\\s*|\\s+(?:of\\s+)?)(\\d{4})\\b`, 'gi'), m => D(+m[2], monthOf(m[1]), null));
  scan(new RegExp(`\\b(${MON})-(\\d{4})\\b`, 'gi'), m => D(+m[2], monthOf(m[1]), null));
  scan(new RegExp(`\\b(${MON})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?![,.]?\\d|\\s*(?:%|percent|million|billion))`, 'g'), m => D(null, monthOf(m[1]), +m[2]));
  scan(new RegExp(`\\b(${MON.toUpperCase()})\\s+(\\d{1,2})(?:st|nd|rd|th|ST|ND|RD|TH)?\\b(?![,.]?\\d|\\s*%)`, 'g'), m => D(null, monthOf(m[1]), +m[2]));
  scan(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:day\\s+)?(?:of\\s+)?(${MON})(?![a-z])`, 'g'), m => D(null, monthOf(m[2]), +m[1]));
  scan(/(?<![\d.\-/])((?:19|20)\d{2})([-/.])(\d{1,2})\2(\d{1,2})(?![\d\-/]|\.\d)/g, m => D(+m[1], +m[3], +m[4]));
  scan(/(?<![\d.\-/])(\d{1,2})([-/.])(\d{1,2})\2((?:19|20)\d{2})(?![\d\-/]|\.\d)/g, m => {
    const a = +m[1], b = +m[3], y = +m[4];
    if (a > 12) return D(y, b, a);
    if (b > 12) return D(y, a, b);
    return D(y, a, b, { m: b, d: a }); // 10/1/2026 可能是 10 月 1 日，也可能是 1 月 10 日
  });

  scan(/(?<![\d./-])(0?[1-9]|1[0-2])\/((?:19|20)\d{2})(?![\d/])/g, m => D(+m[2], +m[1], null));

  // 分段写的电话、账号：6222 0210 0112 3456、+86 21-6888 8888、(010) 8888-6666
  scan(/(?<![\w.,])(?:\+\s?\d{1,3}[\s-]?)?(?:\(\s?\+?\d{1,4}\s?\)[\s-]?)?(?:(?<=\+\s?\d{1,3}[\s-])\d{1,2}[ -])?\d{3,11}(?:[ -]\d{2,11}){0,8}(?![\w%]|[.,]\d|\s*[年月日元万亿])/g, m => {
    const d = m[0].replace(/\D/g, '');
    const parts = m[0].split(/[\s-]+/);
    const marked = /^[+(]/.test(m[0]) && d.length >= 8;
    const phone = /^(?:0\d{2,3}[ -]\d{7,8}|0\d{2,3}[ -]\d{3,4}[ -]\d{4}|[48]00[ -]\d{3,4}[ -]\d{3,4}|1\d{2}[ -]\d{4}[ -]\d{4})$/.test(m[0]);
    const card = parts.length >= 4 && parts.slice(0, -1).every(x => x.length === 4) && !parts.every(x => /^(19|20)\d\d$/.test(x));
    return marked || phone || card || (parts.length === 1 && d.length >= 11) ? { kind: 'id', key: 'id:' + d, digits: d } : null;
  });

  // 长编号：合同号、护照号、统一社会信用代码
  scan(/(?<![A-Za-z0-9])(?=[A-Za-z0-9\-/_]*[A-Z])(?!COVID)(?=(?:[A-Za-z\-/_]*\d){2})(?!(?:RMB|CNY|USD|HKD|EUR|GBP|JPY|FY|CY|SGD|AUD|CAD)[\d\s])(?:[A-Z][A-Za-z0-9]*(?:[-/_][A-Za-z0-9]+)*|[0-9A-Z]{8,})(?![A-Za-z0-9])/g,
    m => (m[0].length >= 5 && !/^[A-Z][a-z]+-\d/.test(m[0]) ? { kind: 'id', key: 'id:' + m[0].toUpperCase() } : null));
  scan(/(?<![\d.,])\d{11,}(?![\d.,]\d|\d)/g, m => ({ kind: 'id', key: 'id:' + m[0] }));

  // 时间
  const T = (h, mi, mark) => {
    if (h > 24 || mi > 59) return null;
    const pm = /下午|晚|p/i.test(mark || ''), am = /上午|早|凌晨|a/i.test(mark || '');
    if (pm && h < 12) h += 12;
    if (am && h === 12) h = 0;
    return { kind: 't', key: `t:${h}:${mi}`, h, mi, vague: !mark && h <= 12 };
  };
  const ZT = '(上午|下午|晚上|晚|早上|早|凌晨|中午)?\\s*';
  scan(new RegExp(ZT + '(?<!\\d)(\\d{1,2}):(\\d{2})(?::\\d{2})?(?!\\d)\\s*([ap]\\.?\\s?m\\b\\.?)?', 'gi'), m => T(+m[2], +m[3], m[1] || m[4]));
  scan(/(?<![\d.])(\d{1,2})\.(\d{2})\s*([ap]\.?\s?m)\b\.?/gi, m => T(+m[1], +m[2], m[3]));
  scan(new RegExp(ZT + `(?<![\\d第])(${ZN})\\s*[时點点](?!间|代|期|候|常|刻|效)(?:\\s*(${ZN})\\s*分|(半))?`, 'g'), m => (m[1] || /\d/.test(m[2]) ? T(zn(m[2]), m[4] ? 30 : zn(m[3]) || 0, m[1]) : null));
  scan(/\b(\d{1,2})\s*([ap]\.?\s?m)\b\.?/gi, m => T(+m[1], 0, m[2]));

  // 百分比
  scan(new RegExp(`(${ARAB})\\s*\\)?\\s*(%|‰|percentage points?|per\\s?cent|个百分点|basis points?|bps?\\b|个基点|基点)`, 'gi'), m => P(A(m[1]) * (m[2] === '‰' ? 0.1 : /^(b|个?基)/i.test(m[2]) ? 0.01 : 1)));
  scan(new RegExp(`(百|千|万)分之\\s*([${ZC}]+|${ARAB})(?:点([〇零一二三四五六七八九]+))?`, 'g'), m => {
    let v = /\d/.test(m[2]) ? A(m[2]) : parseZhNumber(m[2]);
    if (v == null) return null;
    if (m[3]) v = Number(v + '.' + [...m[3]].map(c => ZD[c]).join(''));
    return P(v * { 百: 1, 千: 0.1, 万: 0.01 }[m[1]]);
  });
  scan(new RegExp(`\\b(${EN_NUM})(?:\\s+point\\s+(${EWR}))?\\s+(?:percentage points?|per\\s?cent)\\b`, 'gi'), m => P(parseEnNumber(m[1]) + (m[2] ? EW[m[2].toLowerCase()] / 10 : 0)));

  scan(/([一二三四五六七八九])成([一二三四五六七八九半])?(?=[，。、；,\s以左多的至到]|$)/g, m => ({ ...P(ZD[m[1]] * 10 + (m[2] === '半' ? 5 : m[2] ? ZD[m[2]] : 0)), hard: false }));

  scan(new RegExp(`\\b(${EN_NUM}|\\d+)[\\s-]+(ten[\\s-]thousandth|thousandth|hundredth)s?\\b`, 'gi'), m => {
    // “three ten-thousandths”里的 ten 会被当成数字吃掉，还回去
    const ten = /\bten[\s-]thousandth/i.test(m[0]), n = m[1].replace(/[\s-]+ten$/i, '');
    return P((/\d/.test(n) ? +n : parseEnNumber(n)) * (ten ? 0.01 : /^t/i.test(m[2]) ? 0.1 : 1));
  });

  // 分数
  scan(/([二三四五六七八九十]|\d+)分之([一二两三四五六七八九]|\d+)/g, m => ({ kind: 'f', key: `f:${zn(m[2])}/${zn(m[1])}` }));
  scan(/\b(one|two|three|four|a)[\s-]+(half|third|quarter|fourth|fifth|sixth|seventh|eighth|tenth)s?\b(?!\s+(?:part|person|quarter))/gi, m => {
    const den = { half: 2, third: 3, quarter: 4, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, tenth: 10 }[m[2].toLowerCase()];
    return { kind: 'f', key: `f:${m[1].toLowerCase() === 'a' ? 1 : EW[m[1].toLowerCase()]}/${den}`, hard: /-/.test(m[0]) && den > 2 };
  });
  scan(/(?<![\d/.])([1-9])\/([2-9])(?![\d/])/g, m => ({ kind: 'f', key: `f:${m[1]}/${m[2]}` }));

  // 中文大写金额：壹佰贰拾万元伍角整（“陆先生”“肆虐”不算）
  scan(new RegExp(`((?:[${ZC}]+[拾佰仟][${ZC}]*|[拾佰仟][${ZC}]+|[拾佰仟](?=\\s*[元圆整]))|[壹贰貳叁參肆伍陆陸柒捌玖][${ZC}]*(?=\\s*[元圆整]))\\s*(?:元|圆|美元|港元|欧元)?(?:零?([壹贰貳叁參肆伍陆陸柒捌玖])角)?(?:零?([壹贰貳叁參肆伍陆陸柒捌玖])分)?[整正]?`, 'g'), m => {
    const v = parseZhNumber(m[1]);
    return v == null ? null : N(v + (m[2] ? ZD[m[2]] / 10 : 0) + (m[3] ? ZD[m[3]] / 100 : 0), { words: true });
  });

  // 英文大写金额的零头：... Sixty-Seven and 89/100、... and cents eighty-nine
  scan(new RegExp(`\\b(${EN_NUM})((?:\\s+(?:yuan|dollars?|euros?|pounds?|US|RMB|only))*)\\s*,?\\s+and\\s+(?:(\\d{1,2})\\/100|cents\\s+(${EN_NUM})|(${EN_NUM})\\s+cents)\\b`, 'gi'), m => N(parseEnNumber(m[1]) + (m[3] ? +m[3] : parseEnNumber(m[4] || m[5])) / 100, { words: true }));

  // 条款引用：第三条 / Article III
  scan(new RegExp(`第\\s*([${ZC}]+)\\s*(条|章|款|项|节)`, 'g'), m => { const v = parseZhNumber(m[1]); return v == null ? null : N(v, { ref: true }); });
  scan(/\b(?:Article|Section|Chapter|Part)\s+([IVXL]+)\b/g, m => N(roman(m[1]), { ref: true, hard: false }));
  scan(/(?<![\d.])(\d{1,3}(?:\.\d{1,3}){2,})(?![\d])/g, m => ({ kind: 'id', key: 'id:' + m[1] }));

  // “本月6日”“9日继续”：只有日，没有月
  scan(/(?<![\d.,])(\d{1,2})\s*[日号](?!元|圆|本)/g, m => N(+m[1], { day: true }));

  // 2万4801、3亿2000万、6 decades、1980s
  scan(/(?<![\d.,A-Za-z])(\d{1,4})\s*([亿万])\s*(\d{1,4})(?:\s*(万)\s*(\d{1,4})?)?(?![\d.,%])/g, m => N(+m[1] * ZH_MUL[m[2]] + (m[4] ? +m[3] * 1e4 + +(m[5] || 0) : +m[3])));
  scan(new RegExp(`\\b(\\d{1,2}|${EN_NUM})[\\s-]+decades?\\b`, 'gi'), m => N((/\d/.test(m[1]) ? +m[1] : parseEnNumber(m[1])) * 10));
  scan(/\b((?:1[5-9]|20)?\d0)'?s\b/g, m => [N(+m[1], { hard: false }), N(+m[1] % 100, { hard: false }), N(Math.floor(+m[1] / 100) + 1, { hard: false })]);
  scan(new RegExp(`(\\d{1,2}|[${ZC}]{1,3})\\s*世纪(?:\\s*(\\d0|[${ZC}]{1,4})\\s*年代)?`, 'g'), m => {
    const c = zn(m[1]), d = m[2] ? zn(m[2]) : null;
    return [c, d, c && d != null ? (c - 1) * 100 + d : null].filter(v => v != null).map(v => N(v, { hard: false }));
  });
  scan(/(\d{2,4})\s*年代/g, m => N(+m[1], { hard: false }));
  scan(/十([二三四五])五(?=规划|计划|期间|时期|["”』」'’]|$|[^年月日天个\u4e00-\u9fff])/g, m => N(10 + ZD[m[1]], { hard: false }));
  scan(new RegExp(`\\b(one|two|three|four|five|six|seven|eight|nine)[\\s-]+(?:in|out of)[\\s-]+(?:every\\s+)?(${EWR})\\b`, 'gi'), m => ({ kind: 'f', key: `f:${EW[m[1].toLowerCase()]}/${EW[m[2].toLowerCase()]}`, hard: false }), false);

  // 2 000、12 345 678：用空格分千位
  scan(/(?<![\d.,-] ?)(?<![A-Za-z])([1-9]\d{0,2}(?: \d{3})+)(?![\d.,]|\s*\d)/g, m => N(Number(m[1].replace(/ /g, ''))));

  // 阿拉伯数字（含 1.2万、US$3.5m、RMB 5 million）
  scan(new RegExp(`(?:(?<![A-Za-z])(${CUR_PREFIX})|(?<![A-Za-z\\d.]|\\d,))(${ARAB})(?:\\s*[余多几]?\\s*(万亿|千亿|百亿|十亿|千万|百万|十万|[万萬亿億]|千(?![克米瓦卡伏赫帕分])|百(?!分))|[\\s-]*(hundred|thousand|million|billion|trillion|mn|mm|bn)\\b|\\s?([mkb])(?![A-Za-z²³]))?`, 'gi'), m => {
    let v = A(m[2]);
    let cutTo;
    if (m[3]) v *= ZH_MUL[m[3]];
    else if (m[4] && !(m[4].toLowerCase() === 'mm' && !m[1])) v *= EN_MUL[m[4].toLowerCase()];
    else if (m[5] && m[1]) v *= EN_MUL[m[5].toLowerCase()];
    else if (m[5] || m[4]) cutTo = m.index + (m[1] || '').length + m[2].length;
    return N(v, { money: !!m[1], skip: (m[1] || '').length, cutTo });
  });
  scan(new RegExp(`\\b(?:RMB|CNY|USD|HKD|EUR|GBP|JPY|SGD|AUD|CAD|FY|CY|No|Q|H)\\.?(${ARAB})`, 'gi'), m => N(A(m[1]), { hard: !/^[qh]/i.test(m[0]) }));

  // A380、W12 这类短型号。数字对得上就行（“甲92号”译成 No. A92）
  scan(/(?<![A-Za-z\d@#/_.-])(?!(?:FY|CY|No|Q|H|RMB|CNY|USD|HKD|EUR|GBP|JPY|COVID|CO|PM|AM)-?\d)[A-Z]{1,4}-?(\d{2,6})(?![A-Za-z\d]|[.,]\d)/g, m => ({ kind: 'id', key: 'id:' + m[0].toUpperCase(), num: +m[1] }));

  // A92、B2：字母和数字连写，只用来帮对方找到对应
  scan(/(?<![A-Za-z\d])[A-Za-z]{1,4}-?(\d{1,6})(?![\d.,]*\d)/g, m => N(+m[1], { hard: false }));
  scan(/\b(?:Appendix|Annex|Exhibit|Schedule|Attachment|Part|Class|Grade)\s+([A-J])\b/g, m => N(m[1].charCodeAt(0) - 64, { hard: false }), false);
  scan(/(?<=[A-Za-z)] )[IVX]{1,5}(?![A-Za-z])/g, m => N(roman(m[0]), { hard: false }), false);
  scan(/一半|近半|过半|半数|对半/g, () => N(0.5, { hard: false }));
  scan(/半年(?!度?报)/g, () => N(6, { hard: false, unit: '个月' }));

  // 中文数字：后面跟着量词才算硬数字
  scan(new RegExp(`(第)?([${ZC}]+)(点[〇零一二三四五六七八九]+)?(?:(?=(${ZH_UNIT}))|)`, 'g'), m => {
    let v = parseZhNumber(m[2]);
    // “三四五六年级”“两三天”：逐个列举或约数，只当软数字
    if (v == null || (/^[一二两三四五六七八九]{4,}$/.test(m[2]) && s[m.index + m[0].length] !== '年')) return [...m[2]].map(c => N(ZD[c], { hard: false }));
    if (m[3]) v = Number(v + '.' + [...m[3].slice(1)].map(c => ZD[c]).join(''));
    const bare = /^[十百千万亿]+$/.test(m[2]) && m[2].length < 2;
    return N(v, { hard: !m[1] && !!m[4] && v >= 2 && !bare && m[2] !== '二' && !/[数几]/.test(s[m.index - 1] || ''), words: true });
  });

  // 英文数字单词
  scan(new RegExp(`\\b(${EN_NUM})\\b(?![-\\s]*(?:${EWR})\\b)(?=(\\s*\\(\\s*\\d)|[\\s-]+(${EN_UNIT})|)`, 'gi'), m => {
    const v = parseEnNumber(m[1]);
    return N(v, { hard: !m[2] && !!m[3] && v >= 2, words: true });
  });
  const soft = { both: 2, twice: 2, double: 2, doubled: 2, pair: 2, couple: 2, second: 2, secondary: 2, secondly: 2, fortnight: 2, dual: 2, bilateral: 2, either: 2, neither: 2, half: 0.5, triple: 3, tripled: 3, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, dozen: 12, decade: 10, decades: 10, century: 100, once: 1, first: 1, single: 1, each: 1, per: 1, annual: 1, an: 1, a: 1, every: 1, quadruple: 4, millions: 1e6, thousands: 1e3, hundreds: 100, billions: 1e9 };
  scan(new RegExp(`\\b(${Object.keys(soft).join('|')})\\b`, 'gi'), m => N(soft[m[1].toLowerCase()], { hard: false, words: true }));
  scan(new RegExp(`\\b(${MON})(?![a-z])`, 'g'), m => N(monthOf(m[1]), { hard: false }));

  facts.sort((a, b) => a.start - b.start);
  const plain = normalize(text);
  for (const f of facts) {
    // 能当百分比用的裸数字：整格只有它（% 写在表头），或“3至5%”里的前一个
    if (f.kind === 'n') f.pct = facts.length === 1 || /^\s*(?:-|~|to|至|到|and|or|或|和|、|,)\s*[\d.]+\s*(?:%|per\s?cent)/i.test(plain.slice(f.end, f.end + 24));
    if (f.kind !== 'n' || f.value >= 1000) continue;
    const after = plain.slice(f.end, f.end + 48);
    f.unit ||= f.day && !/月\s*$/.test(plain.slice(0, f.start)) && !/^\s*\(\s*工作日/.test(after) ? '日' : timeUnit(after);
    f.times = /^\s*(?:倍|times\b|-fold|x\b)/i.test(after);
  }
  return { facts, label, currencies: currencies(text) };
}

const TIME_UNITS = [
  ['工作日', /^个?\s*(?:工作日|营业日|交易日)|^(?:full |consecutive )?(?:business|working|trading)[\s-]+days?\b/i],
  ['日', /^(?:个?\s*(?:日历日|自然日|日历天)|天|日(?!元|圆|本|币))|^(?:(?:calendar|consecutive|natural|full|additional|more|clear)\s+)*days?\b/i],
  ['个月', /^个\s*(?:日历)?月|^(?:(?:calendar|consecutive|full|additional|more)\s+)*months?\b/i],
  ['年', /^(?:个?\s*(?:周年|年度|学年)|年(?!级|代|龄|月|薪))|^(?:(?:calendar|consecutive|full|additional|more|fiscal|academic)\s+)*years?\b(?!\s+old)/i],
  ['周', /^(?:个?\s*(?:周(?!年|岁)|星期|礼拜))|^(?:(?:consecutive|full)\s+)*weeks?\b/i],
  ['小时', /^个?\s*(?:小时|钟头)|^(?:(?:consecutive|full)\s+)*hours?\b/i],
  ['分钟', /^分钟|^minutes?\b/i],
];
/** 数字后面的时间单位。允许中间夹一个括号：三十（30）日、thirty (30) days */
function timeUnit(after) {
  if (/^\s*[日天]?\s*\(\s*(?:工作日|营业日)\s*\)/.test(after)) return '工作日';
  const s = after.replace(/^\s*\(\s*[^()]{1,24}\)/, '').replace(/^\s*\)?[\s-]*/, '');
  return (TIME_UNITS.find(([, re]) => re.test(s)) || [null])[0];
}

const zn2 = s => (/\d/.test(s) ? Number(s) : parseZhNumber(s));

function currencies(text) {
  let s = normalize(text);
  const out = new Map();
  for (const [code, re] of CUR) {
    s = s.replace(re, (m, ...a) => {
      const at = a[a.length - 2];
      if (!out.has(code)) out.set(code, [at, at + m.length]);
      return '\u0001'.repeat(m.length);
    });
  }
  const move = (from, to) => {
    if (!out.has(from)) return;
    if (to && !out.has(to)) out.set(to, out.get(from));
    out.delete(from);
  };
  const others = [...out.keys()].filter(k => k !== '元' && k !== '¥' && k !== '$');
  move('元', others.length ? null : 'CNY');
  move('¥', others.length ? null : 'CNY/JPY');
  if (out.has('$') && others.some(k => /USD|HKD|SGD|AUD|CAD|TWD/.test(k))) out.delete('$');
  return out;
}

export function currencyMatches(a, b) {
  if (a === b) return true;
  const has = (x, y) => (x === '$' && /USD|HKD|SGD|AUD|CAD|TWD/.test(y)) || (x === 'CNY/JPY' && /CNY|JPY/.test(y));
  return has(a, b) || has(b, a);
}

/** a（硬事实）在对方那一段里有没有着落 */
export function factMatches(a, b) {
  if (a.key === b.key) return true;
  if (a.kind === 'd' && b.kind === 'd') {
    const ok = (m, d) => (a.y == null || b.y == null || a.y === b.y) && (m == null || b.m == null || m === b.m) && (d == null || b.d == null || d === b.d);
    if (ok(a.m, a.d) || (a.alt && ok(a.alt.m, a.alt.d))) return true;
    return !!b.alt && (a.y == null || a.y === b.y) && a.m === b.alt.m && (a.d == null || a.d === b.alt.d);
  }
  if (a.kind === 'n' && b.kind === 'n') {
    // 12个月 = 一年，两周 = 14天，24小时 = 1天
    if (a.unit && b.unit && a.unit !== b.unit) {
      const conv = (x, y, big, small, k) => x.unit === big && y.unit === small && x.value * k === y.value;
      for (const [big, small, k] of [['年', '个月', 12], ['周', '日', 7], ['日', '小时', 24], ['小时', '分钟', 60]]) if (conv(a, b, big, small, k) || conv(b, a, big, small, k)) return true;
    }
    return (a.times && !b.hard && b.value === a.value + 1) || (b.times && !a.hard && a.value === b.value + 1);
  }
  // 跨类型的匹配要很小心：带单位的“3日内”不能拿 March 抵账，“30%”不能拿 30 days 抵账
  const loose = f => !f.money && (!f.unit || f.day);
  if (a.kind === 'n' && b.kind === 'd') return a.value >= 1000 ? a.value === b.y : loose(a) && (a.value === b.d || (!a.day && a.value === b.m));
  if (a.kind === 'd' && b.kind === 'n') return b.day === true && a.d === b.value;
  if (a.kind === 't' && b.kind === 't') return a.mi === b.mi && (a.vague || b.vague) && a.h % 12 === b.h % 12;
  if (a.kind === 't' && b.kind === 'n') return a.mi === 0 && loose(b) && (a.h === b.value || a.h % 12 === b.value);
  if (a.kind === 'n' && b.kind === 't') return b.mi === 0 && loose(a) && (b.h === a.value || b.h % 12 === a.value);
  if (a.kind === 'p' && b.kind === 'n') return (b.pct && loose(b) && a.value === b.value) || (a.value === 50 && b.value === 0.5) || (b.times && num15(b.value * 100) === a.value);
  if (a.kind === 'n' && b.kind === 'p') return (a.pct && loose(a) && a.value === b.value) || (a.times && num15(a.value * 100) === b.value);
  if (a.kind === 'f' && b.kind === 'n') return a.key === 'f:1/2' && b.value === 0.5;
  if (a.kind === 'id' && a.num != null && b.kind === 'n') return a.num === b.value;
  if (b.kind === 'id' && b.num != null && a.kind === 'n') return b.num === a.value;
  if (a.kind === 'id' && b.kind === 'id' && a.digits && b.digits) {
    // 电话：国家代码和区号前的 0 可写可不写
    const bare = x => x.replace(/^(?:00)?86(?=\d{10})/, '').replace(/^0/, '');
    return bare(a.digits) === bare(b.digits);
  }
  if (a.kind === 'id' && b.kind === 'id') return a.key.replace(/[-/_.\s]/g, '') === b.key.replace(/[-/_.\s]/g, '');
  return false;
}
