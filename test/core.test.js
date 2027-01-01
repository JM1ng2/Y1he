import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseBlocks, readDocx, addComments } from '../src/docx.js';
import { extractFacts, parseZhNumber, parseEnNumber } from '../src/extract.js';
import { compareDocs, parseGlossary, buildNotes } from '../src/check.js';

const doc = a => ({ blocks: a.map(text => ({ text, part: 'body', table: false, commentable: true })) });
// 补足上下文，让语言判断和对齐有依据
const check = (zh, en, opt) => compareDocs(doc(['第一条 总则，本合同由双方签订。', zh]), doc(['Article 1 General. This Contract is signed by the parties.', en]), opt).rows.flatMap(r => r.issues);
const types = (...a) => check(...a).map(x => x.type);
const ex = f => readFile(new URL('../examples/' + f, import.meta.url));

test('中文数字', () => {
  for (const [s, v] of [['十二', 12], ['一百零五', 105], ['三千二百万', 32000000], ['一亿二千万', 120000000], ['壹佰贰拾叁万肆仟伍佰陆拾柒', 1234567], ['二〇二六', 2026], ['两三', null]]) assert.equal(parseZhNumber(s), v, s);
});
test('英文数字', () => {
  for (const [s, v] of [['one hundred and twenty thousand', 120000], ['twenty-five', 25], ['a million', 1000000], ['two million three hundred thousand', 2300000]]) assert.equal(parseEnNumber(s), v, s);
});

const same = [
  ['总价为1.2亿元。', 'The total price is RMB 120 million.'],
  ['注册资本人民币叁仟万元整（¥30,000,000）。', 'The registered capital is RMB 30,000,000 (Thirty Million Yuan).'],
  ['应于2026年10月1日下午3点前送达。', 'It shall be delivered before 3:00 p.m. on 1 October 2026.'],
  ['自二〇二六年十月一日起生效。', 'It takes effect as of October 1, 2026.'],
  ['持股比例为百分之三十三点五。', 'The shareholding ratio is 33.5%.'],
  ['须经三分之二以上董事同意。', 'It requires the consent of more than two-thirds of the directors.'],
  ['目前共有2万4801人报名，人数较多。', 'So far 24,801 people have signed up, a large number.'],
  ['截至目前，2,237,841人接种，5人被困。', 'So far 2,237,841 people were vaccinated and 5 were trapped.'],
  ['陆先生是本公司的法定代表人。', 'Mr. Lu is the legal representative of the company.'],
  ['按第三条的约定，双方各执两份。', 'As provided in Article 3, each party holds two copies.'],
  ['出生日期：1998年5月4日', 'Date of birth: 04/05/1998'],
  ['运费大约要100美元，由买方承担。', 'Shipping is approx. US$100, borne by the buyer.'],
  ['他不得不在3天内离开。', 'He had to leave within 3 days.'],
];
for (const [zh, en] of same) test('一致，不该报错：' + zh, () => assert.deepEqual(check(zh, en).map(x => x.msg), []));

const wrong = [
  ['number', '总价为1.2亿元。', 'The total price is RMB 12 million.'],
  ['date', '应于2026年10月1日前送达。', 'It shall be delivered before October 11, 2026.'],
  ['percent', '违约金为合同总价的5%。', 'Liquidated damages are 15% of the total contract price.'],
  ['currency', '单价为500美元。', 'The unit price is EUR 500.'],
  ['negation', '乙方不得转让本合同。', 'Party B may transfer this Contract.'],
  ['negation', '乙方应当通知甲方。', 'Party B shall not notify Party A.'],
  ['inner', '应在三十（30）日内付款。', 'Payment shall be made within thirty (20) days.'],
  ['id', '护照号码：E12345678', 'Passport No.: E12345687'],
  ['untranslated', '买方应按时付款。', 'The buyer shall pay on time 按时付款.'],
];
for (const [type, zh, en] of wrong) test(`应该报“${type}”：${en}`, () => assert.ok(types(zh, en).includes(type), types(zh, en).join()));

test('数量级提示', () => assert.match(check('总价为1.2亿元。', 'The total price is RMB 12 million.')[0].msg, /差了 10 倍/));

test('术语表', () => {
  const glossary = parseGlossary('# 注释\n违约金=liquidated damages|default penalty\nforce majeure,不可抗力');
  assert.equal(glossary.length, 2);
  assert.ok(types('乙方应支付违约金。', 'Party B shall pay a fine.', { glossary }).includes('term'));
  assert.deepEqual(types('乙方应支付违约金。', 'Party B shall pay liquidated damages.', { glossary }), []);
});

test('英译中方向同样可用', () => {
  const r = compareDocs(doc(['This Contract is signed by the parties.', 'The price is USD 3.5 million.']), doc(['本合同由双方签订。', '价格为35万美元。']));
  assert.equal(r.srcZh, false);
  assert.deepEqual(r.rows.flatMap(x => x.issues).map(x => x.type), ['number']);
});

test('两份都是中文时给出说明', () => assert.throws(() => compareDocs(doc(['本合同由双方签订。']), doc(['本合同由双方签订。'])), /都是中文/));

test('跳过已删除的修订、目录和页码', () => {
  const t = s => `<w:r><w:t>${s}</w:t></w:r>`;
  const fld = (i, s) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> ${i} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${t(s)}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
  const xml = `<w:body><w:p>${fld('TOC \\o', '目录 3')}</w:p><w:p>${t('保留')}<w:moveFrom>${t('移走')}</w:moveFrom><w:del><w:r><w:delText>删掉</w:delText></w:r></w:del><w:ins>${t('新增')}</w:ins></w:p><w:p>${t('第')}${fld('PAGE', '7')}${t('页')}</w:p><w:p/></w:body>`;
  assert.deepEqual(parseBlocks(xml, 'body').map(b => b.text), ['保留新增', '第页']);
});

test('示例：正确译文零误报，埋下的 9 处错误全部找到', async () => {
  const zh = await readDocx(await ex('contract-zh.docx'));
  const good = compareDocs(zh, await readDocx(await ex('contract-en-correct.docx')));
  assert.deepEqual(good.rows.flatMap(r => r.issues), []);
  const bad = compareDocs(zh, await readDocx(await ex('contract-en-with-errors.docx')));
  assert.equal(bad.rows.filter(r => r.issues.length).length, 9);
});

test('写批注：正文不变，批注能读回，重复写也不冲突', async () => {
  const zh = await readDocx(await ex('contract-zh.docx'));
  const en = await readDocx(await ex('contract-en-with-errors.docx'));
  const notes = buildNotes(compareDocs(zh, en).rows);
  const once = await readDocx(await addComments(en, notes));
  assert.deepEqual(once.blocks.map(b => b.text), en.blocks.map(b => b.text));
  const twice = await readDocx(await addComments(once, buildNotes(compareDocs(zh, once).rows)));
  const ids = [...twice.xml.matchAll(/<w:commentReference w:id="(\d+)"/g)].map(m => m[1]);
  assert.equal(ids.length, notes.length * 2);
  assert.equal(new Set(ids).size, ids.length);
});
