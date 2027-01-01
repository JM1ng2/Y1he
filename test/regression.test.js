import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readDocx, readZip, writeZip, zipText, addComments } from '../src/docx.js';
import { compareDocs } from '../src/check.js';

const file = f => new URL(f, import.meta.url);
const pairs = f => readFileSync(file(f), 'utf8').split('\n').filter(l => l && l[0] !== '#').map(l => l.split('|'));
const doc = a => ({ blocks: a.map(x => ({ part: 'body', table: false, commentable: true, ...(typeof x === 'string' ? { text: x } : x) })) });
const issues = (zh, en, reverse) => {
  const a = doc(['第一条 总则，本合同由双方签订。', zh]), b = doc(['Article 1 General. This Contract is signed by the parties.', en]);
  return (reverse ? compareDocs(b, a) : compareDocs(a, b)).rows.flatMap(r => r.issues);
};

for (const reverse of [false, true]) {
  const way = reverse ? '英译中' : '中译英';
  test(`正确译文不误报（${way}）`, () => {
    const bad = pairs('cases-same.txt').map(([z, e]) => [z, e, issues(z, e, reverse).map(x => x.msg)]).filter(x => x[2].length);
    assert.deepEqual(bad, []);
  });
  test(`错译不漏报（${way}）`, () => {
    assert.deepEqual(pairs('cases-wrong.txt').filter(([z, e]) => !issues(z, e, reverse).length), []);
  });
}

const example = async f => readDocx(readFileSync(file('../examples/' + f)));

test('逐段删掉译文的一段：只报这一段漏译', async () => {
  const { blocks: S } = await example('contract-zh.docx'), { blocks: T } = await example('contract-en-correct.docx');
  T.forEach((b, i) => {
    if (b.table) return;
    const hit = compareDocs({ blocks: S }, { blocks: T.filter((_, j) => j !== i) }).rows.filter(r => r.issues.length);
    assert.deepEqual(hit.map(r => [r.issues[0].type, r.src]), [['missing', S[i].text]]);
  });
});

test('译者合并相邻两段：不报漏译', async () => {
  const { blocks: S } = await example('contract-zh.docx'), { blocks: T } = await example('contract-en-correct.docx');
  T.forEach((b, i) => {
    if (b.table || !T[i + 1] || T[i + 1].table) return;
    const t = [...T];
    t.splice(i, 2, { ...b, text: b.text + ' ' + T[i + 1].text });
    assert.deepEqual(compareDocs({ blocks: S }, { blocks: t }).rows.flatMap(r => r.issues), [], b.text);
  });
});

test('整张表单位不同，合并成一条提醒', () => {
  const cell = (row, col, text) => ({ text, table: true, cell: { table: 1, row, col } });
  const nums = [[123456.78, 1234.57], [80000, 800], [15020.3, 150.2], [13000, 130], [75120.5, 751.21]];
  const a = doc(['本公司年度财务摘要如下，单位：万元', ...nums.flatMap(([x], i) => [cell(i, 0, '项目' + '甲乙丙丁戊'[i]), cell(i, 1, x.toLocaleString('en-US'))])]);
  const b = doc(['The annual financial highlights are as follows. Unit: RMB million', ...nums.flatMap(([, y], i) => [cell(i, 0, 'Item ' + 'ABCDE'[i]), cell(i, 1, y.toLocaleString('en-US'))])]);
  const r = compareDocs(a, b).rows.flatMap(x => x.issues);
  assert.equal(r.length, 1);
  assert.match(r[0].msg, /统一差 100 倍/);
});

test('正文不叫 document.xml（网页版 Word）也能读和写批注', async () => {
  const z = readZip(readFileSync(file('../examples/contract-zh.docx')));
  const store = s => { const raw = new TextEncoder().encode(s); return { method: 0, raw, csize: raw.length, usize: raw.length, crc: crc(raw) }; };
  const crc = u => { let c = ~0; for (const b of u) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
  for (const [from, to] of [['word/document.xml', 'word/document2.xml'], ['word/_rels/document.xml.rels', 'word/_rels/document2.xml.rels']]) { z.set(to, z.get(from)); z.delete(from); }
  for (const n of ['_rels/.rels', '[Content_Types].xml']) { const e = z.get(n); z.set(n, store((await zipText(new Map([[n, e]]), n)).replace('word/document.xml', 'word/document2.xml'))); }
  const d = await readDocx(writeZip(z));
  assert.equal(d.blocks[0].text, '设备采购合同');
  const back = await readDocx(await addComments(d, [{ block: d.blocks[0], text: '批注' }]));
  assert.match(back.xml, /commentReference/);
});

test('损坏的文件给出中文说明，不读出错误内容', async () => {
  const good = readFileSync(file('../examples/contract-zh.docx'));
  for (let i = 0; i < 120; i++) {
    const bad = new Uint8Array(i % 2 ? good : good.subarray(0, (good.length * i) / 120));
    if (i % 2) for (let k = 0; k < 6; k++) bad[(i * 7919 + k * 104729) % bad.length] ^= 0x55;
    try { assert.equal((await readDocx(bad)).blocks.length, 40); } catch (e) { assert.match(e.message, /[\u4e00-\u9fff]/); }
  }
});

test('一条条款里 8 个事实，随机取值、逐个改错：不误报，也不漏报', () => {
  let seed = 3;
  const R = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const I = (a, b) => a + Math.floor(R() * (b - a + 1));
  const M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const gen = () => ({ y: I(2020, 2030), m: I(1, 12), d: I(1, 28), days: I(2, 60), pct: I(1, 60), amt: I(2, 999) * 1000, art: I(2, 40), n: I(2, 12) });
  const zh = v => `根据第${v.art}条，甲方应自${v.y}年${v.m}月${v.d}日起${v.days}日内支付人民币${v.amt.toLocaleString('en-US')}元，即合同总价的${v.pct}%，并提交一式${v.n}份的单据。`;
  const en = v => `Pursuant to Article ${v.art}, Party A shall, within ${v.days} days from ${M[v.m - 1]} ${v.d}, ${v.y}, make a payment of RMB ${v.amt.toLocaleString('en-US')}, i.e. ${v.pct}% of the total contract price, and submit the documents in ${v.n} copies.`;
  for (let i = 0; i < 400; i++) {
    const v = gen();
    assert.deepEqual(issues(zh(v), en(v)).map(x => x.msg), [], zh(v) + en(v));
    for (const k of Object.keys(v)) {
      const w = { ...v };
      while (w[k] === v[k]) w[k] = gen()[k];
      assert.ok(issues(zh(v), en(w)).length, k + '：' + zh(v) + ' | ' + en(w));
    }
  }
});

test('括号里的大小写金额不一致，要说成“前后不符”', () => {
  assert.deepEqual(issues('合同总价为100万美元（大写：壹佰万美元整）。', 'The total price is US$10 million (in words: One Million US Dollars).').map(x => x.type), ['inner']);
  assert.deepEqual(issues('为期两天(10日及11日)。', 'For two days (10 and 11).').map(x => x.type), []);
});

const contracts = readFileSync(file('contracts.txt'), 'utf8').replace(/^#.*\n/, '').trim().split('\n\n').map(b => b.split('\n').map(l => l.split('|')));
const flagged = (S, T) => compareDocs(doc(S), doc(T)).rows.filter(r => r.issues.length);

test('三份长合同（意译）：正确译文不误报', () => {
  for (const c of contracts) {
    const Z = c.map(x => x[0]), E = c.map(x => x[1]);
    for (const [S, T] of [[Z, E], [E, Z]]) {
      // “恒隆广场 / Plaza 66”两边确实不同，允许提醒
      assert.deepEqual(flagged(S, T).filter(r => !/Plaza 66/.test(r.src + r.tgt)).map(r => [r.src, r.issues.map(x => x.msg)]), []);
    }
  }
});

test('三份长合同：逐个改错数字、币种、删段，都要报', () => {
  for (const c of contracts) {
    const Z = c.map(x => x[0]), E = c.map(x => x[1]);
    E.forEach((e, i) => {
      const swap = s => flagged(Z, E.map((x, j) => (j === i ? s : x))).some(r => r.src.includes(Z[i].slice(0, 20)));
      for (const m of e.matchAll(/\d+(?:[.,]\d+)*/g)) {
        const last = (Number(m[0].at(-1)) + 3) % 10;
        assert.ok(swap(e.slice(0, m.index) + m[0].slice(0, -1) + last + e.slice(m.index + m[0].length)), e);
      }
      if (/RMB /.test(e)) assert.ok(swap(e.replaceAll('RMB ', 'US$')), e);
      // 两边都是英文公司名的那一行除外
      if (!/^承租方/.test(Z[i])) assert.ok(flagged(Z, E.filter((_, j) => j !== i)).some(r => r.src.includes(Z[i])), Z[i]);
    });
  }
});

test('意思译反', () => {
  for (const [z, e] of [
    ['未经甲方事先书面同意，乙方不得改变物业用途。', 'Without the prior written consent of Party A, Party B shall change the use of the Premises.'],
    ['未经对方书面同意，任何一方不得披露本协议内容。', "Either party shall disclose the contents of this Agreement without the other's written consent."],
    ['逾期超过30日的，甲方有权单方解除本合同并没收押金。', 'If the delay exceeds 30 days, Party A may not unilaterally terminate this Agreement and forfeit the deposit.'],
    ['员工离职后不得从事竞争业务。公司每月支付补偿金。', 'After leaving, the Employee shall not engage in competing business. The Company shall not pay monthly compensation.'],
  ]) assert.ok(issues(z, e).some(x => x.type === 'negation'), e);
});

test('批注时间写本地时间（Word 不做时区换算）', async () => {
  const d = await example('contract-zh.docx');
  const z = readZip(await addComments(d, [{ block: d.blocks[0], text: '批注' }]));
  const t = /w:date="([^"]+)Z"/.exec(await zipText(z, 'word/comments.xml'))[1];
  assert.ok(Math.abs(new Date(t) - Date.now()) < 5000, t); // 不带 Z 时按本地时间解析
});
