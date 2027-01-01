// 在公开语料上测准确度：node scripts/eval.mjs 语料文件夹 [原文 译文 ...]
import fs from 'node:fs';
import { compareDocs } from '../src/check.js';
const dir = process.argv[2] || '.';
let seed=7; const rnd=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;
const rd=f=>fs.readFileSync(dir+'/'+f,'utf8').trimEnd().split('\n');
const mk=a=>({blocks:a.map(text=>({text,part:'body',table:false}))});
const given=process.argv.slice(3);const pairs=given.length?given.flatMap((x,i)=>i%2?[]:[[x,given[i+1]]]):[['generaltest2022.zh-en.src.zh','generaltest2022.zh-en.ref.A.en'],['generaltest2022.en-zh.src.en','generaltest2022.en-zh.ref.A.zh']];
for (const [s,t] of pairs){
 const S0=rd(s),T0=rd(t); 
 // 1) 随机改错数字
 const base=compareDocs(mk(S0),mk(T0));
 {let a=0,b=0,ok=0;for(const x of base.rows){if(a===b&&x.s.length===1&&x.t.length===1)ok++;a+=x.s.length;b+=x.t.length;}console.log(t,'aligned',ok,'/',S0.length,'flagged rows',base.rows.filter(x=>x.issues.some(i=>i.sev!=='low')).length);}
 let tot=0,hit=0; const T=[...T0],mutated=new Map();
 T0.forEach((x,i)=>{const m=[...x.matchAll(/\d+/g)].filter(m=>m[0].length>=2); if(m.length&&rnd()<.5){const q=m[Math.floor(rnd()*m.length)];const d=q[0].split('');const k=Math.floor(rnd()*d.length);const o=d[k];d[k]=String((+o+1+Math.floor(rnd()*8))%10);if(k==0&&d[k]=='0')d[k]=o=='9'?'8':'9';T[i]=x.slice(0,q.index)+d.join('')+x.slice(q.index+q[0].length);mutated.set(i,1);}});
 const r=compareDocs(mk(S0),mk(T)); let ti=0; const miss=[];
 for(const x of r.rows){for(let k=0;k<x.t.length;k++)if(mutated.has(ti+k)){tot++; if(x.issues.some(i=>['number','percent','date','id','inner'].includes(i.type)))hit++;else miss.push(x.src.slice(0,90)+' || '+x.tgt.slice(0,130));} ti+=x.t.length;}
 console.log('  number errors found',hit,'/',tot);
 // 2) 随机删段
 const drop=new Set(); T0.forEach((x,i)=>{if(S0[i].length>12&&rnd()<.02)drop.add(i)});
 const keep=T0.map((_,i)=>i).filter(i=>!drop.has(i)); const t1=Date.now();
 const r2=compareDocs(mk(S0),mk(keep.map(i=>T0[i]))); let si=0,tj=0,good=0,tt=0,found=0,falseM=0;
 for(const x of r2.rows){ if(x.s.length&&!x.t.length){if(drop.has(si))found++;else falseM++;} for(let k=0;k<x.t.length;k++){tt++; const real=keep[tj+k]; if(real>=si&&real<si+x.s.length)good++;} si+=x.s.length;tj+=x.t.length;}
 console.log('  dropped',drop.size,'found',found,'false missing',falseM,'aligned',good,'/',tt);
}
