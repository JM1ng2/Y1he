import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareDocs } from '../src/check.js';

const doc = a => ({ blocks: a.map(text => ({ part: 'body', table: false, commentable: true, text })) });
const pad = [['第一条 总则，本合同由双方签订，用于明确各方的权利和义务。', 'Article 1 General. This Contract is signed by the parties to set out their rights and obligations.'],
  ['双方应当本着诚实信用的原则履行各自的全部义务。', 'The parties shall perform all their obligations in good faith.']];
const types = (z, e, reverse) => {
  const a = doc([pad[0][0], z, pad[1][0]]), b = doc([pad[0][1], e, pad[1][1]]);
  return (reverse ? compareDocs(b, a) : compareDocs(a, b)).rows.flatMap(r => r.issues).map(x => x.type);
};

// 类型、中文、译错的英文
const WRONG = [
  ['bound', '违约金不低于合同总价的10%。', 'Liquidated damages shall not exceed 10% of the total contract price.'],
  ['bound', '违约金最高为合同总价的10%。', 'Liquidated damages shall be at least 10% of the total contract price.'],
  ['bound', '最低起订量为500件。', 'Orders may be placed for up to 500 pieces.'],
  ['tax', '价格含税。', 'The price is exclusive of tax.'],
  ['tax', '以上价格不含增值税。', 'The above prices include VAT.'],
  ['freq', '每月支付租金5,000元。', 'The rent of RMB 5,000 shall be paid annually.'],
  ['freq', '乙方应每季度提交报告。', 'Party B shall submit reports every month.'],
  ['freq', '每逾期一日，支付0.1%的违约金。', 'Liquidated damages of 0.1% shall accrue for each week of delay.'],
  ['modal', '乙方应在15日内交付货物，并承担运费。', 'Party B may deliver the goods within 15 days and bear the freight.'],
  ['modal', '乙方可以分包部分工程。', 'Party B shall subcontract part of the works.'],
  ['order', '甲方应在收货前支付尾款。', 'Party A shall pay the balance after receipt of the goods.'],
  ['order', '乙方应在验收后提交发票。', 'Party B shall submit the invoice prior to acceptance.'],
  ['measure', '长度为150厘米。', 'The length is 150 mm.'],
  ['measure', '重量为25公斤。', 'The weight is 25 tons.'],
  ['measure', '面积为120平方米。', 'The area is 120 square feet.'],
  ['measure', '储存温度不得超过-20℃。', 'The storage temperature shall not exceed 20°C.'],
  ['party', '甲方应向乙方支付全部货款。', 'Party B shall pay Party A the full price of the goods.'],
  ['party', '如甲方违约，乙方有权解除合同。', 'If Party B breaches, Party A has the right to terminate this Contract.'],
  ['party', '承租人应负责维修。', 'The Landlord shall be responsible for repairs.'],
  ['swap', '第一期付款100万元，第二期付款200万元。', 'The first instalment is RMB 2 million and the second instalment is RMB 1 million.'],
  ['swap', '甲方占股60%，乙方占股40%。', 'Party A holds 40% and Party B holds 60%.'],
];

for (const reverse of [false, true]) {
  test(`数字没错、意思错了，也要报（${reverse ? '英译中' : '中译英'}）`, () => {
    for (const [type, z, e] of WRONG) assert.ok(types(z, e, reverse).includes(type), `${type}：${z} | ${e}`);
  });
}

test('一段里有好几句时，逐句比较', () => {
  const z = '乙方应在30日内交货。甲方可以派人监督。', e = 'Party B may deliver the goods within 30 days. Party A may send personnel to supervise.';
  assert.deepEqual(types(z, e), ['modal']);
});

test('三份长合同：把 shall 改成 may、把甲乙方对调', () => {
  const contracts = readFileSync(new URL('contracts.txt', import.meta.url), 'utf8').replace(/^#.*\n/, '').trim().split('\n\n').map(b => b.split('\n').map(l => l.split('|')));
  const tally = {};
  for (const c of contracts) c.forEach(([, e], i) => {
    const check = (name, type, bad) => {
      if (bad === e) return;
      tally[name] ||= [0, 0];
      tally[name][1]++;
      const r = compareDocs(doc(c.map(x => x[0])), doc(c.map((x, j) => (j === i ? bad : x[1])))).rows;
      if (r.some(x => x.issues.some(y => y.type === type))) tally[name][0]++;
    };
    check('应/可', 'modal', e.replace(/\bshall(?! not)/g, 'may'));
    check('主体', 'party', e.replace(/Party ([AB])\b/g, (m, x) => 'Party ' + (x === 'A' ? 'B' : 'A')));
  });
  console.log(JSON.stringify(tally));
  for (const [hit, n] of Object.values(tally)) assert.ok(hit / n >= 0.4, JSON.stringify(tally));
});
