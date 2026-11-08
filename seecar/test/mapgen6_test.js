// 第6期 MapGen の検査：見本（illust なし・rekishi 10以上・meaning 全部）、全見本で宝石10個が置けて届く、
// 宝石の置き方の偏り（旧＝第5期の規則 と 新）を数値で比べる、pickSeries。 node mapgen6_test.js [seeds]
const { openPage } = require('C:/Users/s9h0u/.claude/my-first-repo/seecar/test/harness.js');
const fs = require('fs');
const dir = 'C:/Users/s9h0u/.claude/my-first-repo/seecar/test/';
const SEEDS = +(process.argv[2] || 20);
let fails = 0;
const ok = (c, msg, extra) => { if (!c) fails++; console.log((c ? 'OK   ' : 'NG   ') + msg + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); };
const zlen = s => Array.from(s).length;
(async () => {
  const { browser, page, errors } = await openPage(dir + 'mapgen6_test.html');
  const shots = dir + 'shots/v11/';
  fs.mkdirSync(shots, { recursive: true });
  const presets = await page.evaluate(() => MapGen.presets);
  const kinds = {}; presets.forEach(p => { kinds[p.kind] = (kinds[p.kind] || 0) + 1; });
  /* ----- 見本の一覧 ----- */
  ok(!kinds.illust, 'illust がない', kinds);
  ok(kinds.rekishi >= 10, 'rekishi が10以上', kinds.rekishi);
  ok(kinds.yoji >= 15 && kinds.kotowaza >= 10 && kinds.eigo >= 10, '四字熟語・ことわざ・英語は残る', kinds);
  ok(new Set(presets.map(p => p.id)).size === presets.length, 'id が重ならない');
  ok(presets.every(p => Object.keys(p).sort().join() === 'id,kind,meaning,reading,title'), '要素は {id,title,reading,kind,meaning}');
  ok(presets.every(p => /^(yoji|kotowaza|eigo|rekishi)$/.test(p.kind) && p.title && p.reading), 'kind/title/reading');
  ok(presets.every(p => typeof p.meaning === 'string' && p.meaning.trim().length > 0), 'meaning が全部ある');
  const longM = presets.filter(p => zlen(p.meaning) > 30).map(p => p.id + ':' + zlen(p.meaning));
  ok(longM.length === 0, 'meaning は30字以内', longM);
  ok(presets.filter(p => p.kind === 'eigo').every(p => /^[A-Z]+$/.test(p.title) && /^[ァ-ヶー]+$/.test(p.reading) && /^[ぁ-ゖー]+$/.test(p.meaning)), '英単語：大文字・読みカタカナ・意味ひらがな（今のまま）');
  ok(presets.filter(p => p.kind === 'yoji' || p.kind === 'kotowaza').every(p => /^[ぁ-ゖー]+$/.test(p.reading)), '四字熟語・ことわざの読みはひらがな');
  ok(presets.filter(p => p.kind === 'rekishi').every(p => /^[ぁ-ゖァ-ヶー]+$/.test(p.reading) && /^\d{3,4}年/.test(p.meaning)), 'れきし：読みはかな・meaning は年号から');
  ok(presets.find(p => p.id === 'shotoku') && presets.find(p => p.id === 'shotoku').meaning === '604年 十七条の憲法を つくった', '仕様の例（聖徳太子）');
  console.log('\nrekishi:'); presets.filter(p => p.kind === 'rekishi').forEach(p => console.log('  ' + p.title + '（' + p.reading + '）: ' + p.meaning));
  const fontInfo = await page.evaluate(() => {
    const g = document.createElement('canvas').getContext('2d');
    const has = (f, ch) => ['monospace', 'serif'].some(fb => { g.font = '900 40px ' + fb; const a = g.measureText(ch + ch + 'W').width; g.font = '900 40px "' + f + '",' + fb; return g.measureText(ch + ch + 'W').width !== a; });
    return { ja: ['Hiragino Sans', 'Hiragino Kaku Gothic ProN', 'Yu Gothic', 'YuGothic', 'Meiryo', 'Noto Sans JP'].filter(f => has(f, '永')), en: ['Helvetica Neue', 'Arial', 'Arial Black'].filter(f => has(f, 'R')) };
  });
  console.log('fonts on this PC:', JSON.stringify(fontInfo));

  /* ----- pickSeries ----- */
  const ps = await page.evaluate(() => {
    const r = {}, ids = k => MapGen.presets.filter(p => k === 'all' || p.kind === k).map(p => p.id);
    r.k5 = MapGen.pickSeries('rekishi', 5, mulberry(3));
    r.k5b = MapGen.pickSeries('rekishi', 5, mulberry(3));
    r.k5c = MapGen.pickSeries('rekishi', 5, mulberry(4));
    r.eigo12 = MapGen.pickSeries('eigo', ids('eigo').length, mulberry(5));
    r.eigo30 = MapGen.pickSeries('eigo', 30, mulberry(6));
    r.all10 = MapGen.pickSeries('all', 10, mulberry(7));
    r.none = MapGen.pickSeries('illust', 3, mulberry(8));
    r.zero = MapGen.pickSeries('yoji', 0);
    MapGen._rand = mulberry(9); r.def = MapGen.pickSeries('yoji', 3);
    r.ids = { rekishi: ids('rekishi'), eigo: ids('eigo'), all: ids('all') };
    // 一様さ：rekishi から 1 個を 3000 回
    const cnt = {}; const rr = mulberry(11); for (let i = 0; i < 3000; i++) { const id = MapGen.pickSeries('rekishi', 1, rr)[0]; cnt[id] = (cnt[id] || 0) + 1; }
    r.cnt = cnt; return r;
  });
  const uniq = a => new Set(a).size === a.length;
  ok(ps.k5.length === 5 && uniq(ps.k5) && ps.k5.every(id => ps.ids.rekishi.includes(id)), 'pickSeries(rekishi,5)：5個・重ならない・その種類から', ps.k5);
  ok(JSON.stringify(ps.k5) === JSON.stringify(ps.k5b) && JSON.stringify(ps.k5) !== JSON.stringify(ps.k5c), 'pickSeries：同じ乱数なら同じ、違えば違う');
  ok(uniq(ps.eigo12) && ps.eigo12.length === ps.ids.eigo.length, 'pickSeries：ちょうど全部なら全部1回ずつ');
  const cyc = ps.eigo30, E = ps.ids.eigo.length;
  ok(cyc.length === 30 && uniq(cyc.slice(0, E)) && uniq(cyc.slice(E, 2 * E)) && cyc.every((id, i) => i === 0 || id !== cyc[i - 1]), 'pickSeries：足りなければ一巡して重ねる（続けて同じは出ない）');
  ok(ps.all10.length === 10 && uniq(ps.all10) && new Set(ps.all10.map(id => presets.find(p => p.id === id).kind)).size >= 2, "pickSeries('all',10)", ps.all10);
  ok(ps.none.length === 0 && ps.zero.length === 0 && ps.def.length === 3 && uniq(ps.def), 'pickSeries：ない種類・0個は空、rnd 省略は MapGen._rand');
  const cv = Object.values(ps.cnt), mean = 3000 / ps.ids.rekishi.length;
  ok(cv.length === ps.ids.rekishi.length && Math.max(...cv.map(v => Math.abs(v - mean) / mean)) < 0.3, 'pickSeries：1個選びがほぼ一様', ps.cnt);

  /* ----- 全見本：宝石・スタート・部屋 ----- */
  const rows = [];
  let fairWorst = { rel: 0 };
  for (const p of presets) {
    const r = await page.evaluate(([id, SEEDS]) => {
      const t0 = performance.now(); MapGen._rand = mulberry(1); const m0 = MapGen.fromPreset(id, { treasureCount: 10 }); const ms = performance.now() - t0;
      const info = MapGen._textInfo(id), rooms = checkRooms(m0), st = checkStarts(m0);
      const bads = {}; let pmin = 100, rt = true, stBad = st.bad.slice(), maxDig = 0, inWall = 0, gems = 0, fair = [], det = true, sepDrop = 0;
      for (let seed = 1; seed <= SEEDS; seed++) for (const count of [1, 10]) {
        MapGen._rand = mulberry(seed * 7919 + count);
        const m = MapGen.fromPreset(id, { treasureCount: count });
        const g = checkGems(m, count); g.bad.forEach(b => { bads[b] = (bads[b] || 0) + 1; });
        pmin = Math.min(pmin, g.pct); maxDig = Math.max(maxDig, g.maxDig); inWall += g.inWall; gems += m.treasures.length;
        if (g.fair) fair.push(g.fair);
        if (m.placement.sepDropped) sepDrop++;
        checkStarts(m).bad.forEach(b => stBad.push(b));
        rt = rt && roundtrip(m);
        if (seed <= 3) { MapGen._rand = mulberry(seed * 7919 + count); const m2 = MapGen.fromPreset(id, { treasureCount: count }); det = det && JSON.stringify(m2.treasures) === JSON.stringify(m.treasures) && JSON.stringify(m2.starts) === JSON.stringify(m.starts); }
      }
      const fw = fair.reduce((a, f) => f.rel > a.rel ? f : a, { rel: 0 });
      return { w: m0.w, h: m0.h, ms, info, rooms, sep: st.sep, stBad: [...new Set(stBad)], bads, pmin, rt, maxDig, inWallPct: Math.round(100 * inWall / gems), fairMaxDiff: Math.max(...fair.map(f => f.diff)), fw, det, sepDrop, shot: render(m0, 4) };
    }, [p.id, SEEDS]);
    fs.writeFileSync(shots + 'p6_map_' + p.id + '.png', Buffer.from(r.shot.split(',')[1], 'base64'));
    const problems = [];
    if (Object.keys(r.bads).length) problems.push('gems:' + JSON.stringify(r.bads));
    if (r.stBad.length) problems.push('starts:' + r.stBad.join(','));
    if (!r.rt) problems.push('roundtrip');
    if (!r.det) problems.push('not-deterministic');
    if (r.rooms.rooms < 1) problems.push('no-room');
    if (r.rooms.maxBreak > 10) problems.push('room-break' + r.rooms.maxBreak);
    if (r.rooms.maxD > 10) problems.push('thick' + r.rooms.maxD);
    if (r.w * r.h > 16384) problems.push('cells' + r.w * r.h);
    if (r.pmin < 15) problems.push('pct' + r.pmin);
    if (r.maxDig > 16) problems.push('dig' + r.maxDig);
    if (r.fw.rel > 0.5 && r.fw.diff > 8) problems.push('unfair' + JSON.stringify(r.fw));
    if (problems.length) fails++;
    if (r.fw.rel > fairWorst.rel) fairWorst = Object.assign({ id: p.id }, r.fw);
    rows.push({ id: p.id, kind: p.kind, title: p.title, size: r.w + 'x' + r.h, cells: r.w * r.h, ms: r.ms.toFixed(0), stroke: r.info.stroke0.toFixed(2) + '->' + r.info.stroke.toFixed(2), lines: (r.info.lines || []).join('/'), rooms: r.rooms.rooms, brk: r.rooms.maxBreak, thick: r.rooms.maxD, wall: r.rooms.wallPct + '%', sep: r.sep.toFixed(0), Dpct: r.pmin, dig: r.maxDig, fair: r.fairMaxDiff + " (" + r.fw.rel.toFixed(2) + ")", sepDrop: r.sepDrop, res: problems.length ? 'NG ' + problems.join(' ') : 'OK' });
  }
  console.log('\n| id | kind | title | lines | map | cells | ms | stroke(px) | rooms | break | thick | wall | startSep | D%min | dig max | race diff max | result |');
  console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  rows.forEach(r => console.log(`| ${r.id} | ${r.kind} | ${r.title} | ${r.lines} | ${r.size} | ${r.cells} | ${r.ms} | ${r.stroke} | ${r.rooms} | ${r.brk} | ${r.thick} | ${r.wall} | ${r.sep} | ${r.Dpct} | ${r.dig} | ${r.fair} | ${r.res} |`));
  console.log('legend: rooms=閉じた床(8マス以上) / break=部屋に入るのに壊す壁の最大マス数 / thick=壁マスから床までの最大距離 / D%min=宝とスタートの距離の比率の最小 / dig max=宝石までに壊す壁の最大マス数 / race diff=1つのモードで2つのスタートからの道のり（歩く1・壊す3）の差の最大（かっこは差の比の最大。0.5 を超えたら NG） / seeds=' + SEEDS + ' x {1,10}個');
  console.log('race fairness worst (rel = 差/近い方):', JSON.stringify(fairWorst));
  ok(rows.every(r => r.res === 'OK'), '全見本：宝石10個・1個が置けて届く、スタート・部屋・往復・同じ種で同じ', rows.filter(r => r.res !== 'OK').map(r => r.id + ' ' + r.res));

  /* ----- 偏りの数値：旧（第5期の規則）と新 ----- */
  const dist = await page.evaluate((SEEDS) => {
    const out = { old: null, newPool: null, newGem: null, oldFair: [], newFair: [] };
    let oldA = { n: 0, h: {}, d: {} }, newPA = { n: 0, h: {}, d: {} }, newGA = { n: 0, h: {}, d: {} }, allA = { n: 0, h: {}, d: {} };
    // 見本ごとの重みをそろえる：見本ごとの割合を出して平均（大きな地図に引っぱられない）
    const per = { old: [], newPool: [], newGem: [], all: [] };
    const frac = a => { const o = { h: {}, d: {} }; for (const k in a.h) o.h[k] = a.h[k] / a.n; for (const k in a.d) o.d[k] = a.d[k] / a.n; return o; };
    MapGen.presets.forEach(p => {
      MapGen._rand = mulberry(1); const m = MapGen.fromPreset(p.id, { treasureCount: 10 }); const rd = rimDist(m);
      const op = oldPool(m, 10), np = newPool(m, 10);
      const allBlocks = []; for (let i = 0; i < m.w * m.h; i++) if (m.heights[i] >= 2) allBlocks.push(i);
      per.old.push(frac(tally(m, op, null, rd))); per.newPool.push(frac(tally(m, np, null, rd))); per.all.push(frac(tally(m, allBlocks, null, rd)));
      const g = { n: 0, h: {}, d: {} };
      for (let seed = 1; seed <= SEEDS; seed++) { MapGen._rand = mulberry(seed * 7919 + 10); const m2 = MapGen.fromPreset(p.id, { treasureCount: 10 }); tally(m2, m2.treasures.map(t => t.z * m2.w + t.x), g, rimDist(m2)); }
      per.newGem.push(frac(g));
    });
    const avg = list => { const o = { h: {}, d: {} }; list.forEach(f => { for (const k in f.h) o.h[k] = (o.h[k] || 0) + f.h[k] / list.length; for (const k in f.d) o.d[k] = (o.d[k] || 0) + f.d[k] / list.length; }); return o; };
    out.old = avg(per.old); out.newPool = avg(per.newPool); out.newGem = avg(per.newGem); out.all = avg(per.all);
    // 色の落書きの絵（高さがいろいろ）
    const cr = { old: { n: 0, h: {}, d: {} }, newPool: { n: 0, h: {}, d: {} }, newGem: { n: 0, h: {}, d: {} }, all: { n: 0, h: {}, d: {} } };
    for (let s = 1; s <= 6; s++) {
      MapGen._rand = mulberry(s); const m = MapGen.fromCanvas(crayonCanvas(s), 'test', 'test', { treasureCount: 10 }); const rd = rimDist(m);
      tally(m, oldPool(m, 10), cr.old, rd); tally(m, newPool(m, 10), cr.newPool, rd);
      const allB = []; for (let i = 0; i < m.w * m.h; i++) if (m.heights[i] >= 2) allB.push(i); tally(m, allB, cr.all, rd);
      for (let seed = 1; seed <= 10; seed++) { MapGen._rand = mulberry(seed * 31 + s); const m2 = MapGen.fromCanvas(crayonCanvas(s), 'test', 'test', { treasureCount: 10 }); tally(m2, m2.treasures.map(t => t.z * m2.w + t.x), cr.newGem, rd); }
    }
    out.crayon = { old: frac(cr.old), newPool: frac(cr.newPool), newGem: frac(cr.newGem), all: frac(cr.all) };
    // 公平さ（1つのモード）：旧の候補からランダムに選んだときの道のりの差 と 新の実際
    MapGen.presets.forEach(p => {
      for (let seed = 1; seed <= 5; seed++) {
        MapGen._rand = mulberry(seed * 7919 + 1); const m = MapGen.fromPreset(p.id, { treasureCount: 1 });
        const a = walkCost(m, m.starts[0]), b = walkCost(m, m.starts[1]), t = m.treasures[0], i0 = t.z * m.w + t.x;
        out.newFair.push(Math.abs(a[i0] - b[i0]) / Math.max(1, Math.min(a[i0], b[i0])));
        const op = oldPool(m, 1), r = mulberry(seed), c = op[Math.floor(r() * op.length)];
        out.oldFair.push(Math.abs(a[c] - b[c]) / Math.max(1, Math.min(a[c], b[c])));
      }
    });
    return out;
  }, SEEDS);
  const pc = o => { const f = x => Math.round((x || 0) * 1000) / 10 + '%'; return 'height ' + ['h0-1', 'h2-5', 'h6-9', 'h10'].map(k => k + ' ' + f(o.h[k])).join(', ') + ' | rim ' + ['floor', 'd1', 'd2', 'd3', 'd4+'].map(k => k + ' ' + f(o.d[k])).join(', '); };
  console.log('\n=== 宝石の置き場所の割合（全' + presets.length + '見本の平均。rim=ふち（床）からの距離 d1=床に面したふちのマス） ===');
  console.log('旧（第5期の規則の候補）     : ' + pc(dist.old));
  console.log('新（候補）                  : ' + pc(dist.newPool));
  console.log('新（実際に置いた宝石、' + SEEDS + '種）: ' + pc(dist.newGem));
  console.log('参考：地図のブロック全体    : ' + pc(dist.all));
  console.log('--- 色の落書きの絵（白黒でない地図、6枚） ---');
  console.log('旧（候補）                  : ' + pc(dist.crayon.old));
  console.log('新（候補）                  : ' + pc(dist.crayon.newPool));
  console.log('新（実際に置いた宝石）      : ' + pc(dist.crayon.newGem));
  console.log('参考：地図のブロック全体    : ' + pc(dist.crayon.all));
  const med = a => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  const q90 = a => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length * 0.9)]; };
  console.log('1つのモードの道のりの差（差/近い方）：旧 中央' + med(dist.oldFair).toFixed(2) + ' 90%点' + q90(dist.oldFair).toFixed(2) + ' ／ 新 中央' + med(dist.newFair).toFixed(2) + ' 90%点' + q90(dist.newFair).toFixed(2));
  ok((dist.old.d.d1 || 0) > 0.95, '旧はふち(d1)に偏っていた', dist.old.d.d1);
  ok(Math.abs((dist.newGem.d.d1 || 0) - (dist.all.d.d1 || 0)) < 0.06, '新はふち(d1)の割合がブロック全体とほぼ同じ（偏りなし）', { gem: dist.newGem.d.d1, all: dist.all.d.d1 });
  ok(['h2-5', 'h6-9', 'h10'].every(k => Math.abs((dist.crayon.newGem.h[k] || 0) - (dist.crayon.newPool.h[k] || 0)) < 0.06), '色の絵でも高さ別の割合が候補（すべてのブロック）とほぼ同じ', { gem: dist.crayon.newGem.h, pool: dist.crayon.newPool.h });
  ok(q90(dist.newFair) <= q90(dist.oldFair), '1つのモードの公平さは旧より悪くない');

  /* ----- 一覧の画像 ----- */
  const sheet = await page.evaluate(() => {
    const ps = MapGen.presets, cols = 6, cw = 220, chh = 150, c = document.createElement('canvas'); c.width = cols * cw; c.height = Math.ceil(ps.length / cols) * chh; const g = c.getContext('2d');
    g.fillStyle = '#ddd'; g.fillRect(0, 0, c.width, c.height);
    ps.forEach((p, i) => { MapGen._rand = mulberry(1); const m = MapGen.fromPreset(p.id, { treasureCount: 10 }); const im = document.createElement('canvas'); im.width = m.w; im.height = m.h; const ig = im.getContext('2d'), d = ig.createImageData(m.w, m.h);
      for (let k = 0; k < m.w * m.h; k++) { const v = m.heights[k] >= 10 ? 0 : 255; d.data[k * 4] = d.data[k * 4 + 1] = d.data[k * 4 + 2] = v; d.data[k * 4 + 3] = 255; }
      m.treasures.forEach(t => { const k = t.z * m.w + t.x; d.data[k * 4] = 255; d.data[k * 4 + 1] = 40; d.data[k * 4 + 2] = 40; });
      m.starts.forEach(s => { const k = s.z * m.w + s.x; d.data[k * 4] = 0; d.data[k * 4 + 1] = 90; d.data[k * 4 + 2] = 255; });
      ig.putImageData(d, 0, 0); const k = Math.min((cw - 10) / m.w, (chh - 24) / m.h), x = (i % cols) * cw + 5, y = Math.floor(i / cols) * chh + 20;
      g.imageSmoothingEnabled = false; g.drawImage(im, x, y, m.w * k, m.h * k); g.fillStyle = '#000'; g.font = '14px sans-serif'; g.fillText(p.id + ' ' + p.title + ' ' + m.w + 'x' + m.h, x, y - 5); });
    return c.toDataURL('image/png');
  });
  fs.writeFileSync(shots + 'p6_presets_sheet.png', Buffer.from(sheet.split(',')[1], 'base64'));

  /* ----- フォントが違っても成り立つか（iPad のヒラギノの代わりに、この PC にある形の違うフォント） ----- */
  const VARIANTS = [{ ja: "'Noto Sans JP',sans-serif" }, { ja: "'Meiryo',sans-serif" }, { ja: "'MS Gothic',monospace" }, { ja: "'Yu Mincho',serif" }, { en: "'Arial Black',sans-serif" }, { en: "'Verdana',sans-serif" }, { en: "'Segoe UI',sans-serif" }];
  for (const v of VARIANTS) {
    const res = await page.evaluate(([v, ids]) => {
      MapGen._fontJa = v.ja; MapGen._fontEn = v.en; const out = [];
      ids.forEach(id => {
        const bad = []; let rooms = null;
        for (let seed = 1; seed <= 3; seed++) { MapGen._rand = mulberry(seed * 13); const m = MapGen.fromPreset(id, { treasureCount: 10 }); checkGems(m, 10).bad.forEach(b => bad.push(b)); checkStarts(m).bad.forEach(b => bad.push(b)); if (seed === 1) rooms = checkRooms(m); }
        if (rooms.rooms < 1) bad.push('no-room'); if (rooms.maxBreak > 10) bad.push('break' + rooms.maxBreak); if (rooms.maxD > 10) bad.push('thick' + rooms.maxD);
        const info = MapGen._textInfo(id);
        out.push({ id, bad: [...new Set(bad)], stroke: info.stroke0.toFixed(1) + '->' + info.stroke.toFixed(1) });
      });
      MapGen._fontJa = MapGen._fontEn = undefined;
      return out;
    }, [v, presets.filter(p => v.ja ? p.kind !== 'eigo' : p.kind === 'eigo').map(p => p.id)]);
    const ng = res.filter(r => r.bad.length);
    console.log('font ' + JSON.stringify(v) + ': ' + (res.length - ng.length) + '/' + res.length + ' OK' + (ng.length ? '  NG: ' + ng.map(r => r.id + '(' + r.bad.join(',') + ' stroke ' + r.stroke + ')').join(' ') : ''));
  }
  const src = fs.readFileSync(dir + '../src/mapgen.js', 'utf8');
  ok(!/つちのやま|土の山/.test(src) && !/'illust'/.test(src), 'mapgen.js に「つちのやま/土の山」・illust なし');
  const realErr = errors.filter(e => !/404/.test(e)); ok(realErr.length === 0, 'ページエラーなし(404は無視)', realErr);
  console.log(fails ? 'FAILS ' + fails : 'ALL OK');
  await browser.close(); process.exit(fails ? 1 : 0);
})();
