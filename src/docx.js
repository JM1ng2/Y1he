// 读写 .docx：不依赖任何第三方库。.docx 就是一个装着 XML 的 zip。

const BROKEN = '文件已损坏，请在 Word 里打开后重新保存一份';
const MAX_XML_BYTES = 300 * 1024 * 1024;

async function pump(bytes, stream) {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** 解析 zip 目录，返回 Map<文件名, {method, crc, csize, usize, raw}> */
export function readZip(buffer) {
  const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('这不是有效的 .docx 文件');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const entries = new Map();
  const dec = new TextDecoder();
  for (let k = 0; k < count; k++) {
    if (p + 46 > u8.length || dv.getUint32(p, true) !== 0x02014b50) throw new Error(BROKEN);
    const method = dv.getUint16(p + 10, true);
    const crc = dv.getUint32(p + 16, true);
    const csize = dv.getUint32(p + 20, true);
    const usize = dv.getUint32(p + 24, true);
    const nlen = dv.getUint16(p + 28, true);
    const skip = dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
    const off = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
    if (off + 30 > u8.length) throw new Error(BROKEN);
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
    entries.set(name, { method, crc, csize, usize, raw: u8.subarray(start, start + csize) });
    p += 46 + nlen + skip;
  }
  return entries;
}

export async function zipText(entries, name) {
  const e = entries.get(name);
  if (!e) return null;
  if (e.usize > MAX_XML_BYTES) throw new Error('文件内容过大，无法处理');
  let bytes;
  try {
    bytes = e.method === 0 ? e.raw : await pump(e.raw, new DecompressionStream('deflate-raw'));
  } catch { throw new Error(BROKEN); }
  if (crc32(bytes) !== e.crc) throw new Error(BROKEN); // 内容被改坏时宁可不读，也不能读出错的数字
  return new TextDecoder().decode(bytes);
}

let crcTable = null;
function crc32(u8) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < u8.length; i++) c = crcTable[(c ^ u8[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function setZipText(entries, name, text) {
  const data = new TextEncoder().encode(text);
  const raw = await pump(data, new CompressionStream('deflate-raw'));
  entries.set(name, { method: 8, crc: crc32(data), csize: raw.length, usize: data.length, raw });
}

/** 没改动的条目原样拷贝压缩数据，只重写目录 */
export function writeZip(entries) {
  const enc = new TextEncoder();
  const chunks = [];
  const central = [];
  let off = 0;
  for (const [name, e] of entries) {
    const n = enc.encode(name);
    const fill = (dv, at) => {
      dv.setUint16(at, 20, true);
      dv.setUint16(at + 2, 0x0800, true);
      dv.setUint16(at + 4, e.method, true);
      dv.setUint16(at + 6, 0, true);
      dv.setUint16(at + 8, 0x21, true);
      dv.setUint32(at + 10, e.crc, true);
      dv.setUint32(at + 14, e.csize, true);
      dv.setUint32(at + 18, e.usize, true);
      dv.setUint16(at + 22, n.length, true);
    };
    const lh = new Uint8Array(30);
    const ld = new DataView(lh.buffer);
    ld.setUint32(0, 0x04034b50, true);
    fill(ld, 4);
    const ch = new Uint8Array(46);
    const cd = new DataView(ch.buffer);
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    fill(cd, 6);
    cd.setUint32(42, off, true);
    chunks.push(lh, n, e.raw);
    central.push(ch, n);
    off += 30 + n.length + e.raw.length;
  }
  const csize = central.reduce((a, c) => a + c.length, 0);
  const end = new Uint8Array(22);
  const ed = new DataView(end.buffer);
  ed.setUint32(0, 0x06054b50, true);
  ed.setUint16(8, entries.size, true);
  ed.setUint16(10, entries.size, true);
  ed.setUint32(12, csize, true);
  ed.setUint32(16, off, true);
  const all = [...chunks, ...central, end];
  const out = new Uint8Array(off + csize + 22);
  let p = 0;
  for (const c of all) { out.set(c, p); p += c.length; }
  return out;
}

function unescapeXml(s) {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, (m, x) => {
    if (x[0] === '#') {
      const c = x[1] === 'x' ? parseInt(x.slice(2), 16) : parseInt(x.slice(1), 10);
      return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : '';
    }
    return { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[x];
  });
}

export function escapeXml(s) {
  return String(s)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const PAGE_FIELD = /^\s*(PAGE|NUMPAGES|PAGEREF|SECTIONPAGES)\b/i;
const TOC_FIELD = /^\s*TOC\b/i;

/**
 * 把一个 WordprocessingML 部件拆成段落。
 * 跳过：修订中已删除/移走的文字、目录、页码、兼容用的重复文本框。
 * insertAt / endAt 是段落在 XML 里的位置，写批注时用。
 */
export function parseBlocks(xml, part) {
  const blocks = [];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(?:"[^"]*"|'[^']*'|[^'">])*>|[^<]+/g;
  const paras = [];   // 段落可以嵌套（文本框）
  const fields = [];  // 复杂域
  let inText = false, inInstr = false, skip = 0, txbx = 0, pPr = 0, tables = 0, simplePage = 0;
  let tableId = 0, rowId = 0;
  const rows = [];    // 当前所在的表格行（表格也可以嵌套）
  let m;
  while ((m = re.exec(xml))) {
    const tok = m[0];
    const cur = paras[paras.length - 1];
    if (tok[0] !== '<') {
      if (inInstr && fields.length) fields[fields.length - 1].instr += unescapeXml(tok);
      else if (inText && cur && !skip && !simplePage && !fields.some(f => f.result && f.hide)) cur.text += unescapeXml(tok);
      continue;
    }
    const t = /^<(\/?)([\w:]+)/.exec(tok);
    if (!t) continue;
    const close = t[1] === '/', name = t[2], self = tok.endsWith('/>');
    switch (name) {
      case 'mc:Fallback': case 'w:moveFrom': case 'w:del':
        if (!self) skip += close ? -1 : 1;
        break;
      case 'w:txbxContent': if (!self) txbx += close ? -1 : 1; break;
      case 'w:tbl': if (!self) { tables += close ? -1 : 1; if (!close && tables === 1) tableId++; } break;
      case 'w:tr': if (!self) { if (close) rows.pop(); else rows.push({ id: ++rowId, col: -1 }); } break;
      case 'w:tc': if (!self && !close && rows.length) rows[rows.length - 1].col++; break;
      case 'w:p':
        if (self) break;
        if (!close) {
          paras.push({ text: '', insertAt: re.lastIndex, style: '', table: tables > 0, cell: rows.length ? { table: tableId, row: rows[0].id, col: rows[0].col } : null, txbx: txbx > 0, toc: fields.some(f => f.toc), skipped: skip > 0 });
        } else {
          const b = paras.pop();
          if (!b) break;
          const text = b.text.replace(/\u00a0/g, ' ').replace(/[\u200b-\u200d\ufeff\u00ad]/g, '').replace(/[ \t]+/g, ' ').trim();
          if (text && !b.skipped && !b.toc && !/^TOC\d/i.test(b.style)) {
            blocks.push({ text, part, table: b.table, cell: b.cell, heading: /^(Heading|Title|[1-9]$)/i.test(b.style), commentable: part === 'body' && !b.txbx, insertAt: b.insertAt, endAt: m.index });
          }
        }
        break;
      case 'w:pPr':
        if (self) { if (pPr === 0 && cur) cur.insertAt = re.lastIndex; break; }
        pPr += close ? -1 : 1;
        if (close && pPr === 0 && cur) cur.insertAt = re.lastIndex;
        break;
      case 'w:pStyle':
        if (cur) cur.style = (/w:val="([^"]*)"/.exec(tok) || [])[1] || '';
        break;
      case 'w:t': inText = !close && !self; break;
      case 'w:instrText': inInstr = !close && !self; break;
      case 'w:tab': if (cur && !pPr && !skip) cur.text += ' '; break;
      case 'w:br': case 'w:cr': if (cur && !skip) cur.text += '\n'; break;
      case 'w:noBreakHyphen': if (cur && !skip) cur.text += '-'; break;
      case 'w:fldSimple': {
        if (self) break;
        if (close) { if (simplePage) simplePage--; }
        else if (simplePage || PAGE_FIELD.test((/w:instr="([^"]*)"/.exec(tok) || [])[1] || '')) simplePage++;
        break;
      }
      case 'w:fldChar': {
        const type = (/w:fldCharType="(\w+)"/.exec(tok) || [])[1];
        if (type === 'begin') fields.push({ instr: '', result: false, hide: false, toc: false });
        else if (type === 'separate' && fields.length) {
          const f = fields[fields.length - 1];
          f.result = true;
          f.hide = PAGE_FIELD.test(f.instr);
          f.toc = TOC_FIELD.test(f.instr);
          if (f.toc && cur) cur.toc = true;
        } else if (type === 'end') fields.pop();
        break;
      }
    }
  }
  return blocks;
}

/** 某个部件的关系表：[{ type, target }]，target 已换成包内完整路径 */
async function relations(entries, path) {
  const cut = path.lastIndexOf('/') + 1;
  const relsPath = path.slice(0, cut) + '_rels/' + path.slice(cut) + '.rels';
  const xml = (await zipText(entries, relsPath)) || '';
  const list = [];
  for (const [tag] of xml.matchAll(/<(?:\w+:)?Relationship\s(?:"[^"]*"|'[^']*'|[^'">])*>/g)) {
    const attr = n => unescapeXml((new RegExp(`\\b${n}=(?:"([^"]*)"|'([^']*)')`).exec(tag) || []).slice(1).find(x => x != null) || '');
    if (attr('TargetMode') === 'External') continue;
    const t = attr('Target');
    const parts = (t[0] === '/' ? t.slice(1) : path.slice(0, cut) + t).split('/');
    const out = [];
    for (const x of parts) { if (x === '..') out.pop(); else if (x && x !== '.') out.push(x); }
    list.push({ type: attr('Type').split('/').pop(), target: out.join('/') });
  }
  return { relsPath, xml, list };
}

/** 读入一份 Word，返回 { entries, xml, blocks } */
export async function readDocx(buffer) {
  const u8 = new Uint8Array(buffer);
  if (u8[0] === 0xd0 && u8[1] === 0xcf) {
    throw new Error('这是旧版 .doc 或加了密码的文件。请在 Word 里另存为不带密码的 .docx 再试');
  }
  const entries = readZip(u8);
  // 正文不一定叫 document.xml：网页版 Word 会存成 document2.xml，要按关系表找
  const main = (await relations(entries, '')).list.find(x => x.type === 'officeDocument' && entries.has(x.target));
  const path = main ? main.target : 'word/document.xml';
  const xml = await zipText(entries, path);
  if (xml == null) throw new Error('没找到正文。请确认这是 Word 的 .docx 文件');
  const blocks = parseBlocks(xml, 'body');
  const parts = (await relations(entries, path)).list;
  const pick = re => [...new Set(parts.filter(x => re.test(x.type) && entries.has(x.target)).map(x => x.target))].sort();
  for (const n of pick(/^(footnotes|endnotes)$/)) blocks.push(...parseBlocks(await zipText(entries, n), 'note'));
  const seen = new Set();
  for (const n of pick(/^(header|footer)$/)) {
    for (const b of parseBlocks(await zipText(entries, n), 'header')) {
      if (!seen.has(b.text)) { seen.add(b.text); blocks.push(b); }
    }
  }
  return { entries, xml, path, blocks };
}

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const COMMENTS_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml';
const COMMENTS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments';

/**
 * 在 Word 副本里插入批注，正文一个字不改。
 * notes: [{ block, text }]，block 必须来自 readDocx(同一文件)
 */
export async function addComments(doc, notes, author = '译核（辅助审查）') {
  const entries = new Map(doc.entries);
  const main = doc.path || 'word/document.xml', folder = main.slice(0, main.lastIndexOf('/') + 1);
  const { relsPath, xml: rels, list } = await relations(entries, main);
  const target = list.find(x => x.type === 'comments');
  const path = target ? target.target : folder + 'comments.xml';
  // “严格 Open XML”格式用的是另一套命名空间
  const ns = (/xmlns:w="([^"]+)"/.exec(doc.xml.slice(0, 20000)) || [])[1] || W_NS;
  const relType = ns === W_NS ? COMMENTS_REL : 'http://purl.oclc.org/ooxml/officeDocument/relationships/comments';
  let comments = await zipText(entries, path);
  let id = 0;
  if (comments) for (const x of comments.matchAll(/<w:comment\b[^>]*?\bw:id="(\d+)"/g)) id = Math.max(id, +x[1] + 1);
  // Word 把批注时间当本地时间显示（哪怕末尾写着 Z），所以这里写本地时间
  const now = new Date();
  const date = new Date(now - now.getTimezoneOffset() * 60000).toISOString().replace(/\.\d+Z$/, 'Z');
  const inserts = [];
  let body = '';
  for (const n of notes) {
    const paras = n.text.split('\n').map(l => `<w:p><w:r><w:t xml:space="preserve">${escapeXml(l)}</w:t></w:r></w:p>`).join('');
    body += `<w:comment xmlns:w="${ns}" w:id="${id}" w:author="${escapeXml(author)}" w:date="${date}" w:initials="YH">${paras}</w:comment>`;
    inserts.push([n.block.insertAt, `<w:commentRangeStart w:id="${id}"/>`]);
    inserts.push([n.block.endAt, `<w:commentRangeEnd w:id="${id}"/><w:r><w:commentReference w:id="${id}"/></w:r>`]);
    id++;
  }
  inserts.sort((a, b) => a[0] - b[0]);
  let xml = '', last = 0;
  for (const [at, s] of inserts) { xml += doc.xml.slice(last, at) + s; last = at; }
  xml += doc.xml.slice(last);
  await setZipText(entries, main, xml);

  if (comments && /<\/w:comments>/.test(comments)) comments = comments.replace(/<\/w:comments>/, () => body + '</w:comments>');
  else comments = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:comments xmlns:w="${ns}">${body}</w:comments>`;
  await setZipText(entries, path, comments);

  if (!target) {
    const rel = `<Relationship Id="rIdYiheComments" Type="${relType}" Target="comments.xml"/>`;
    await setZipText(entries, relsPath, rels
      ? rels.replace(/<\/(\w+:)?Relationships>/, (end, p) => (p ? rel.replace('<', '<' + p) : rel) + end)
      : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel}</Relationships>`);
    const ct = await zipText(entries, '[Content_Types].xml');
    if (!ct.includes(`"/${path}"`)) {
      await setZipText(entries, '[Content_Types].xml', ct.replace(/<\/(\w+:)?Types>/, (end, p) => `<${p || ''}Override PartName="/${path}" ContentType="${COMMENTS_TYPE}"/>` + end));
    }
  }
  return writeZip(entries);
}
