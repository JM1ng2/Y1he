// 界面逻辑
import { readDocx, addComments } from './docx.js';
import { leadingLabel, normalize } from './extract.js';
import { compareDocs, docIsChinese, parseGlossary, buildNotes, TYPES } from './check.js';

const DEMO = { zh: '__DEMO_ZH__', en: '__DEMO_EN__' };
const $ = id => document.getElementById(id);
const h = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const IDLE = '文件不会离开这台电脑';

// verdict: 问题编号 → 'yes'（有误）或 'no'（不是问题）；没有就是还没看
const state = { A: null, B: null, rows: [], all: [], verdict: new Map(), tab: 'todo', sel: null, last: null };

function say(text, err) { $('say').textContent = text; $('say').className = err ? 'err' : ''; }

// ---- 开始页 ----

const SAMPLE = { A: $('leafA').firstElementChild.innerHTML, B: $('leafB').firstElementChild.innerHTML };

/** 把真实内容排到稿纸上 */
function peek(blocks) {
  const lines = [];
  let row = null;
  for (const b of blocks.slice(0, 70)) {
    if (b.cell && b.cell.row === row) lines[lines.length - 1].text += '　' + b.text;
    else lines.push({ text: b.text, head: isHeading(b.text, b) });
    row = b.cell ? b.cell.row : null;
  }
  return lines.slice(0, 24).map((l, i) => {
    const tag = i === 0 && l.text.length < 60 ? 'strong' : l.head ? 'b' : 'span';
    return `<${tag}>${h(l.text.slice(0, 300))}</${tag}>`;
  }).join('');
}

const isHeading = (t, b) => !b.cell && t.length < 90 && !/[。；.;]$/.test(t) && (b.heading || /^(第\s*[〇零一二三四五六七八九十百\d]+\s*[条章节]|(Article|Section|Chapter)\s+\w+)/i.test(t));

async function open(file) {
  if (!/\.docx$/i.test(file.name)) throw new Error(`“${file.name}”打不开。只支持 .docx，其他格式请先在 Word 里另存为 .docx`);
  try {
    const doc = await readDocx(await file.arrayBuffer());
    if (!doc.blocks.length) throw new Error('里面没有文字，可能是扫描图片');
    return { name: file.name, doc };
  } catch (e) { throw new Error(`“${file.name}”打不开。${e.message}`); }
}

function paint() {
  for (const w of ['A', 'B']) {
    const leaf = $('leaf' + w), f = state[w];
    leaf.classList.toggle('ok', !!f);
    // 放了一份之后，另一份的示例内容就撤掉，露出空位
    leaf.classList.toggle('blank', !f && !!(state.A || state.B));
    leaf.firstElementChild.innerHTML = f ? peek(f.doc.blocks) : SAMPLE[w];
    leaf.setAttribute('aria-label', f ? `${w === 'A' ? '原文' : '译文'}：${f.name}，点击更换` : `选择${w === 'A' ? '原文' : '译文'}`);
  }
  $('pick').textContent = state.A && !state.B ? '选择译文' : state.B && !state.A ? '选择原文' : '选择两份文件';
}

/** slot 指明放哪边；不指明时，两份一起给就把中文当原文，只给一份就补空位 */
async function take(files, slot) {
  files = [...files].slice(0, 2);
  if (!files.length) return;
  say('正在读取…');
  try {
    const got = [];
    for (const f of files) got.push(await open(f));
    if (got.length === 2) {
      const flip = !docIsChinese(got[0].doc.blocks) && docIsChinese(got[1].doc.blocks);
      [state.A, state.B] = flip ? [got[1], got[0]] : got;
    } else state[slot || (state.A ? 'B' : 'A')] = got[0];
  } catch (e) { say(e.message, true); return; }
  paint();
  if (!state.A || !state.B) { say(`已放入 ${(state.A || state.B).name}`); return; }
  say('正在核对…');
  // 两份都到齐就直接开始，不用再点按钮
  setTimeout(compare, 420);
}

for (const w of ['A', 'B']) {
  const leaf = $('leaf' + w), input = $('file' + w);
  leaf.addEventListener('click', () => input.click());
  input.addEventListener('change', async () => { await take(input.files, w); input.value = ''; });
  leaf.addEventListener('dragover', () => leaf.classList.add('over'));
  leaf.addEventListener('dragleave', () => leaf.classList.remove('over'));
}
$('pick').addEventListener('click', () => $('fileAB').click());
$('fileAB').addEventListener('change', async e => { await take(e.target.files); e.target.value = ''; });
addEventListener('dragover', e => { e.preventDefault(); $('start').classList.add('dragging'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) $('start').classList.remove('dragging'); });
addEventListener('drop', e => {
  e.preventDefault();
  $('start').classList.remove('dragging');
  for (const w of ['A', 'B']) $('leaf' + w).classList.remove('over');
  if ($('start').hidden) return;
  take(e.dataTransfer.files, e.target.closest?.('#leafB') ? 'B' : e.target.closest?.('#leafA') ? 'A' : undefined);
});

function reset() {
  state.A = state.B = null;
  paint();
  $('work').hidden = true;
  $('start').hidden = false;
  say(IDLE);
}
$('again').addEventListener('click', reset);
$('swap').addEventListener('click', () => { [state.A, state.B] = [state.B, state.A]; compare(); });

$('demo').addEventListener('click', () => {
  const bytes = s => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))]);
  take([new File([bytes(DEMO.zh)], '设备采购合同.docx'), new File([bytes(DEMO.en)], 'Equipment Purchase Contract.docx')]);
});

// ---- 核对 ----

function compare() {
  let result;
  try {
    result = compareDocs(state.A.doc, state.B.doc, { glossary: parseGlossary($('gloss').value) });
  } catch (e) {
    reset();
    say(e.message, true);
    return;
  }
  state.rows = result.rows;
  state.all = result.rows.flatMap((r, at) => r.issues.map(x => Object.assign(x, { at })));
  state.verdict = new Map();
  state.last = null;
  state.tab = 'todo';
  state.sel = null;
  $('names').textContent = `${state.A.name}　${state.B.name}`;
  $('start').hidden = true;
  $('work').hidden = false;
  $('desk').scrollTop = 0;
  drawSheet();
  drawSide();
  if (state.all.length) select(state.all[0].id);
}

const status = x => state.verdict.get(x.id) || 'todo';
const inTab = () => state.all.filter(x => status(x) === state.tab);
const byId = id => state.all.find(x => x.id === id);

/** 一处问题两边各是什么字，列表里直接显示它们，比写“数字不一致”有用 */
function evidence(x) {
  const r = state.rows[x.at];
  const cut = (t, spans) => spans.map(([s, e]) => t.slice(s, e)).join('，').replace(/\s+/g, ' ');
  if (x.type === 'missing') return [r.src, null, '没有译文'];
  if (x.type === 'extra') return [null, r.tgt, '', '没有原文'];
  if (x.type === 'length') return [r.src, r.tgt];
  if (x.type === 'inner') return x.src.length ? [cut(r.src, x.src), null, ''] : [null, cut(r.tgt, x.tgt), '', '译文自相矛盾'];
  const a = cut(r.src, x.src), b = cut(r.tgt, x.tgt);
  return [a || null, b || null, '译文里没有', x.type === 'untranslated' || x.type === 'punct' ? '' : '原文里没有'];
}

function place(r) {
  if (r.part !== 'body') return r.part === 'note' ? '脚注' : '页眉页脚';
  if ((r.s[0] || r.t[0]).cell) return '表格';
  const t = r.src || r.tgt, l = leadingLabel(normalize(t));
  return l ? t.slice(0, l.end).trim() : t;
}

function drawSide() {
  const count = k => state.all.filter(x => status(x) === k).length;
  $('tabs').innerHTML = [['todo', '待看'], ['yes', '有误'], ['no', '不是问题']]
    .map(([k, t]) => `<button role="tab" data-tab="${k}" aria-selected="${state.tab === k}">${t} ${count(k)}</button>`).join('');
  const items = inTab();
  $('list').innerHTML = items.map(x => {
    const [a, b, na, nb] = evidence(x);
    const side = (t, c, none) => (t ? `<span class="${c}">${h(t.slice(0, 80))}</span>` : `<span class="none">${none || ''}</span>`);
    return `<button class="item${x.id === state.sel ? ' sel' : ''}" data-id="${x.id}"><span class="pair">${side(a, 'a', nb)}${side(b, 'b', na)}</span><span class="meta"><span>${TYPES[x.type]}</span><span>${h(place(state.rows[x.at]))}</span></span></button>`;
  }).join('');
  if (!items.length) {
    if (!state.all.length) $('list').innerHTML = `<div id="end"><h2>没有发现对不上的地方</h2><p>核对了 ${state.rows.length} 段。没有标出问题，不等于翻译一定正确。</p></div>`;
    else if (state.tab === 'todo') {
      const yes = count('yes');
      $('list').innerHTML = `<div id="end"><h2>${state.all.length} 处都看完了</h2><p>${yes ? `${yes} 处有误，导出后会写成 Word 批注。` : '没有确认有误的地方。'}工具可能漏掉错误，也不判断译法好坏。</p>${yes ? '<button class="solid" data-export>导出 Word 批注</button>' : ''}</div>`;
    } else $('list').innerHTML = `<div id="end"><p>${state.tab === 'yes' ? '确认有误的会放在这里。' : '排除掉的会放在这里，不写进导出文件。'}</p></div>`;
  }
  // 没有要写的批注时，导出 Word 没有意义
  $('saveDocx').disabled = !state.all.some(x => status(x) !== 'no');
  $('undo').hidden = state.last == null;
  if (state.last != null) $('undo').firstElementChild.textContent = state.verdict.get(state.last) === 'yes' ? '已标为有误' : '已标为不是问题';
}

// ---- 校样 ----

function marked(text, r, side) {
  const marks = [];
  for (const x of r.issues) {
    if (state.verdict.get(x.id) === 'no') continue;
    for (const [s, e] of x[side]) marks.push([s, e, x.id === state.sel]);
  }
  marks.sort((p, q) => q[2] - p[2] || p[0] - q[0]);
  const keep = [];
  for (const m of marks) if (!keep.some(k => m[0] < k[1] && k[0] < m[1])) keep.push(m);
  keep.sort((p, q) => p[0] - q[0]);
  let out = '', at = 0;
  for (const [s, e, on] of keep) {
    out += h(text.slice(at, s)) + `<mark${on ? ' class="on"' : ''}>${h(text.slice(s, e))}</mark>`;
    at = e;
  }
  return out + h(text.slice(at));
}

/** 同一行表格的单元格合成一行显示 */
function group(rows) {
  const out = [];
  const key = (b, side) => (b && b.cell ? side + b.part + b.cell.row : null);
  for (let i = 0; i < rows.length; i++) {
    const a = key(rows[i].s[0], 's'), b = key(rows[i].t[0], 't');
    const g = out[out.length - 1];
    if (g && ((a && a === g.a) || (b && b === g.b))) { g.list.push(i); g.a ||= a; g.b ||= b; }
    else out.push({ a, b, list: [i] });
  }
  return out;
}

let groups = [], widths = {};

function groupHtml(g) {
  const one = state.rows[g.list[0]];
  const has = g.list.some(i => state.rows[i].issues.length);
  const on = g.list.includes(byId(state.sel)?.at);
  const col = (side, cls) => {
    if (!g.a && !g.b) {
      const t = side === 'src' ? one.src : one.tgt;
      return `<div class="col ${cls}">${t ? marked(t, one, side) : `<span class="void">${side === 'src' ? '没有对应的原文' : '没有对应的译文'}</span>`}</div>`;
    }
    const k = side === 'src' ? 's' : 't';
    const cells = g.list.filter(i => state.rows[i][k].length).map(i => {
      const r = state.rows[i], c = r[k][0].cell;
      return `<span${c ? ` style="grid-column:${c.col + 1}"` : ''}>${marked(r[side], r, side)}</span>`;
    }).join('');
    const w = state.rows[g.list.find(i => state.rows[i][k][0]?.cell)]?.[k][0].cell;
    return `<div class="col ${cls} cells" style="grid-template-columns:repeat(${w ? widths[k + w.table] : 1},minmax(0,1fr))">${cells}</div>`;
  };
  const head = !g.a && !g.b && ((one.src && isHeading(one.src, one.s[0])) || (one.tgt && isHeading(one.tgt, one.t[0])));
  const title = groups[0] === g && !g.a && one.src.length < 60 && one.tgt.length < 90;
  return `<div class="row${title ? ' title' : head ? ' head' : ''}${has ? ' has' : ''}${on ? ' sel' : ''}" data-g="${groups.indexOf(g)}">${col('src', 'a')}${col('tgt', 'b')}${on ? noteHtml(byId(state.sel)) : ''}</div>`;
}

function noteHtml(x) {
  const v = status(x);
  return `<div class="note"><p>${h(x.msg)}</p>${v === 'no' ? '' : '<button class="no" data-v="no">不是问题<kbd>X</kbd></button>'}${v === 'yes' ? '' : '<button class="yes" data-v="yes">有误<kbd>回车</kbd></button>'}</div>`;
}

function drawSheet() {
  groups = group(state.rows);
  widths = {};
  for (const r of state.rows) for (const k of ['s', 't']) for (const b of r[k]) if (b.cell) widths[k + b.cell.table] = Math.max(widths[k + b.cell.table] || 1, b.cell.col + 1);
  $('sheet').innerHTML = groups.map(groupHtml).join('') + '<svg id="wire" aria-hidden="true"></svg>';
}

const groupOf = at => groups.findIndex(g => g.list.includes(at));

function redrawGroup(i) {
  const el = $('sheet').querySelector(`[data-g="${i}"]`);
  if (el) el.outerHTML = groupHtml(groups[i]);
}

/** 用一条线把两边对不上的字连起来：沿着下划线走，在中缝转弯 */
function drawWire() {
  const svg = $('wire'), row = $('sheet').querySelector('.row.sel');
  if (!svg) return;
  const a = row?.querySelector('.a mark.on'), b = row?.querySelector('.b mark.on');
  if (!a || !b || innerWidth <= 900) { svg.innerHTML = ''; return; }
  const o = $('sheet').getBoundingClientRect();
  const ra = [...a.getClientRects()].pop(), rb = b.getClientRects()[0];
  const x1 = ra.right - o.left, y1 = ra.bottom - o.top - 1, x2 = rb.left - o.left, y2 = rb.bottom - o.top - 1;
  const m = o.width / 2, k = Math.min(9, Math.abs(y2 - y1) / 2), d = Math.sign(y2 - y1);
  svg.innerHTML = `<path pathLength="1" stroke-dasharray="1" d="M${x1} ${y1}H${m - k}Q${m} ${y1} ${m} ${y1 + d * k}V${y2 - d * k}Q${m} ${y2} ${m + k} ${y2}H${x2}"/>`;
}
addEventListener('resize', drawWire);

// ---- 逐处判断 ----

let settle = 0;

function select(id, scroll = true) {
  const before = byId(state.sel);
  state.sel = id;
  const x = byId(id);
  if (before) redrawGroup(groupOf(before.at));
  $('sheet').classList.toggle('focus', !!x);
  for (const el of $('list').querySelectorAll('.item')) el.classList.toggle('sel', Number(el.dataset.id) === id);
  if (x) {
    const g = groupOf(x.at);
    redrawGroup(g);
    $('list').querySelector('.item.sel')?.scrollIntoView({ block: 'nearest' });
    if (scroll) {
      const el = $('sheet').querySelector(`[data-g="${g}"]`), desk = $('desk');
      desk.scrollTo({ top: desk.scrollTop, behavior: 'instant' }); // 连续快按时，先停下上一次滚动再量位置
      const y = el.getBoundingClientRect().top - desk.getBoundingClientRect().top;
      // 已经在舒服的位置就不动，免得画面乱跳
      if (y < 70 || y + el.offsetHeight > desk.clientHeight * 0.72) {
        const smooth = Math.abs(y) < 1600 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
        desk.scrollBy({ top: y - desk.clientHeight * 0.3, behavior: smooth ? 'smooth' : 'instant' });
        // 平滑滚动偶尔会被浏览器打断，停下后再确认一次
        clearTimeout(settle);
        settle = setTimeout(() => {
          const r = $('sheet').querySelector('.row.sel')?.getBoundingClientRect(), d = desk.getBoundingClientRect();
          if (r && byId(state.sel) === x && (r.bottom < d.top + 40 || r.top > d.bottom - 80)) desk.scrollBy({ top: r.top - d.top - d.height * 0.3, behavior: 'instant' });
        }, 600);
      }
    }
  }
  drawWire();
}

function decide(v) {
  const x = byId(state.sel);
  if (!x || status(x) === v) return;
  const list = inTab(), i = list.indexOf(x);
  state.verdict.set(x.id, v);
  state.last = x.id;
  const rest = list.filter(y => y !== x);
  const next = rest[i] || rest[0];
  redrawGroup(groupOf(x.at));
  drawSide();
  select(next ? next.id : null);
}

function undo() {
  if (state.last == null) return;
  const id = state.last;
  state.verdict.delete(id);
  state.last = null;
  state.tab = 'todo';
  drawSide();
  select(id);
}

function step(d) {
  const list = inTab();
  if (!list.length) return;
  const i = list.findIndex(x => x.id === state.sel);
  select(list[i < 0 ? 0 : Math.max(0, Math.min(list.length - 1, i + d))].id);
}

$('tabs').addEventListener('click', e => {
  const b = e.target.closest('[data-tab]');
  if (!b) return;
  state.tab = b.dataset.tab;
  if (e.detail) document.activeElement?.blur(); // 鼠标点过之后，回车仍然是“有误”
  drawSide();
  select(inTab()[0]?.id ?? null);
});
$('list').addEventListener('click', e => {
  if (e.target.closest('[data-export]')) return saveDocx();
  const b = e.target.closest('.item');
  if (b) { select(Number(b.dataset.id)); b.blur(); }
});
$('undo').lastElementChild.addEventListener('click', undo);
$('sheet').addEventListener('click', e => {
  const v = e.target.closest('[data-v]');
  if (v) return decide(v.dataset.v);
  if (e.target.closest('.note') || String(getSelection())) return;
  const g = groups[e.target.closest('.row')?.dataset.g];
  const ids = g ? g.list.flatMap(i => state.rows[i].issues) : [];
  const x = ids.find(y => status(y) === state.tab) || ids[0];
  if (!x) return select(null);
  if (status(x) !== state.tab) { state.tab = status(x); drawSide(); }
  select(x.id, false);
});
addEventListener('keydown', e => {
  if ($('work').hidden || $('dlg').open) return;
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); undo(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const act = { arrowdown: () => step(1), j: () => step(1), arrowup: () => step(-1), k: () => step(-1), x: () => decide('no'), escape: () => select(null) }[k];
  if (act) { e.preventDefault(); act(); return; }
  // 焦点在按钮上时，回车归按钮
  if (k === 'enter' && !e.target.closest?.('button')) { e.preventDefault(); decide('yes'); }
});

// 判断到一半时刷新或关掉页面，先提醒一下
addEventListener('beforeunload', e => { if (!$('work').hidden && state.verdict.size) e.preventDefault(); });

// ---- 术语表 ----

let glossBefore = '';
for (const b of document.querySelectorAll('[data-gloss]')) b.addEventListener('click', () => { glossBefore = $('gloss').value; $('dlg').showModal(); });
$('glossNo').addEventListener('click', () => $('dlg').close());
$('dlg').addEventListener('close', () => { if ($('dlg').returnValue !== 'ok') $('gloss').value = glossBefore; $('dlg').returnValue = ''; document.activeElement?.blur(); });
$('glossOk').addEventListener('click', () => {
  const changed = $('gloss').value !== glossBefore;
  $('dlg').close('ok');
  if (changed && !$('work').hidden) recompare();
  else if (changed) say(`术语表已保存，共 ${parseGlossary($('gloss').value).length} 条`);
});

/** 换了术语表重新核对，已经判断过的保留 */
function recompare() {
  const sign = x => x.at + x.type + x.msg;
  const old = new Map(state.all.filter(x => state.verdict.has(x.id)).map(x => [sign(x), state.verdict.get(x.id)]));
  compare();
  for (const x of state.all) if (old.has(sign(x))) state.verdict.set(x.id, old.get(sign(x)));
  drawSheet();
  drawSide();
  select(inTab()[0]?.id ?? null);
}

// ---- 导出：排除掉的不写进去 ----

function save(data, type, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
const baseName = () => state.B.name.replace(/\.docx$/i, '');

async function saveDocx() {
  const skip = new Set(state.all.filter(x => status(x) === 'no').map(x => x.id));
  const out = await addComments(state.B.doc, buildNotes(state.rows, skip));
  save(out, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', baseName() + '_批注.docx');
}
$('saveDocx').addEventListener('click', saveDocx);
$('saveHtml').addEventListener('click', () => {
  const keep = state.all.filter(x => status(x) !== 'no');
  const sel = state.sel;
  state.sel = null;
  const body = [...new Set(keep.map(x => x.at))].map(at => {
    const r = state.rows[at];
    return `<section><div class="a">${marked(r.src, r, 'src') || '没有对应的原文'}</div><div class="b">${marked(r.tgt, r, 'tgt') || '没有对应的译文'}</div><p>${keep.filter(x => x.at === at).map(x => h(x.msg) + (status(x) === 'yes' ? '（已确认有误）' : '')).join('<br>')}</p></section>`;
  }).join('');
  state.sel = sel;
  save(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>核对报告</title><style>body{margin:0;background:#e9eff3 linear-gradient(#cfdeea,#e9eff3 420px) no-repeat;color:#1d232b;font:15px/1.8 "Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}main{max-width:1040px;margin:0 auto;padding:52px 24px}h1{font-size:30px;color:#16263a;margin:0}header p{color:#4d5a6b;margin:4px 0 28px}section{display:grid;grid-template-columns:1fr 1fr;gap:10px 44px;background:#fff;padding:22px 30px;margin-bottom:14px;box-shadow:0 1px 2px rgba(30,50,80,.16);break-inside:avoid}section div{white-space:pre-wrap;overflow-wrap:anywhere}section p{grid-column:1/-1;margin:4px 0 0;padding:9px 14px;background:#fff6d6}mark{background:#ffe08a;color:inherit;padding:1px 2px}</style><main><header><h1>核对报告</h1><p>${h(state.A.name)} 对照 ${h(state.B.name)}，${new Date().toLocaleDateString('zh-CN')}，共 ${keep.length} 处<br>本报告由译核自动生成，仅作辅助审查，不能代替人工核对。</p></header>${body || '<p>没有发现对不上的地方。</p>'}</main></html>`, 'text/html', baseName() + '_核对报告.html');
});
