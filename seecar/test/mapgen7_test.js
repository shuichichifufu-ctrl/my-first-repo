// 第7期 MapGen の検査：見本の数（yoji50・kotowaza50・eigo12・rekishi50・genso1）と並び順（五十音・年号）、meaning、
// JUMP_UP=10 の前提での宝石・スタート・部屋、周期表の地図（20元素の位置・サイバー色・theme）、pickSeries、フォント違い。
//   node mapgen7_test.js [seeds]   （既定 8 種 x {1,10}個。全部で約10分）
const { openPage } = require('C:/Users/s9h0u/.claude/my-first-repo/seecar/test/harness.js');
const fs = require('fs');
const dir = 'C:/Users/s9h0u/.claude/my-first-repo/seecar/test/';
const SEEDS = +(process.argv[2] || 8);
let fails = 0;
const ok = (c, msg, extra) => { if (!c) fails++; console.log((c ? 'OK   ' : 'NG   ') + msg + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); };
const zlen = s => Array.from(s).length;
const coll = new Intl.Collator('ja');
(async () => {
  const { browser, page, errors } = await openPage(dir + 'mapgen7_test.html');
  const shots = dir + 'shots/v12/';
  fs.mkdirSync(shots, { recursive: true });
  const presets = await page.evaluate(() => MapGen.presets);
  const meta = await page.evaluate(() => ({ KINDS: MapGen.KINDS, same: MapGen.PRESETS === MapGen.presets, els: MapGen._elements, gs: MapGen._genso }));
  const kinds = {}; presets.forEach(p => { kinds[p.kind] = (kinds[p.kind] || 0) + 1; });
  const byKind = k => presets.filter(p => p.kind === k);

  /* ----- 見本の一覧 ----- */
  ok(kinds.yoji === 50 && kinds.kotowaza === 50 && kinds.eigo === 12 && kinds.rekishi === 50 && kinds.genso === 1, '数：yoji50 kotowaza50 eigo12 rekishi50 genso1', kinds);
  ok(JSON.stringify(meta.KINDS) === JSON.stringify(['yoji', 'kotowaza', 'eigo', 'rekishi', 'genso']), 'KINDS に genso', meta.KINDS);
  ok(meta.same, 'MapGen.PRESETS は presets と同じ一覧');
  ok(new Set(presets.map(p => p.id)).size === presets.length, 'id が重ならない');
  ok(new Set(presets.map(p => p.title)).size === presets.length, 'title が重ならない');
  ok(presets.every(p => {
    const want = ['id', 'kind', 'meaning', 'reading', 'title'].concat(p.kind === 'rekishi' ? ['year'] : []).concat(p.kind === 'genso' ? ['theme'] : []).sort().join();
    return Object.keys(p).sort().join() === want;
  }), '要素は {id,title,reading,kind,meaning} ＋ rekishi は year、genso は theme');
  ok(presets.every(p => typeof p.meaning === 'string' && p.meaning.trim().length > 0 && p.title && p.reading), 'title・reading・meaning が全部ある');
  const longM = presets.filter(p => zlen(p.meaning) > 40).map(p => p.id + ':' + zlen(p.meaning));
  ok(longM.length === 0, 'meaning は40字以内', longM);
  ok(byKind('eigo').every(p => /^[A-Z]+$/.test(p.title) && /^[ァ-ヶー]+$/.test(p.reading) && /^[ぁ-ゖー]+$/.test(p.meaning)), '英単語：大文字・読みカタカナ・意味ひらがな（今のまま）');
  ok(byKind('yoji').every(p => zlen(p.title) === 4), '四字熟語は4字');
  ok(presets.filter(p => p.kind === 'yoji' || p.kind === 'kotowaza' || p.kind === 'genso').every(p => /^[ぁ-ゖー]+$/.test(p.reading)), '四字熟語・ことわざ・げんその読みはひらがな');
  // 並び順：PRESETS の配列の中で、種類ごとに 五十音（Intl.Collator ja）・年号
  const unsorted = k => { const a = byKind(k); const bad = []; for (let i = 1; i < a.length; i++) if (coll.compare(a[i - 1].reading, a[i].reading) > 0) bad.push(a[i - 1].reading + '>' + a[i].reading); return bad; };
  ok(unsorted('yoji').length === 0, '四字熟語は五十音順', unsorted('yoji'));
  ok(unsorted('kotowaza').length === 0, 'ことわざは五十音順', unsorted('kotowaza'));
  const rk = byKind('rekishi');
  ok(rk.every((p, i) => Number.isInteger(p.year) && (i === 0 || rk[i - 1].year <= p.year)), 'れきしは年の順（year）', rk.map(p => p.year).join(','));
  ok(rk.every(p => /^[ぁ-ゖァ-ヶー]+$/.test(p.reading) && new RegExp('^' + p.year + '年').test(p.meaning)), 'れきし：読みはかな・meaning は year の年から');
  const VIOLENT = /たたか|戦|ころす|ころし|殺|せめ|攻|征|討|武器|戦争/;
  ok(rk.every(p => !VIOLENT.test(p.meaning)), 'れきしの meaning に争いの言葉がない', rk.filter(p => VIOLENT.test(p.meaning)).map(p => p.id));
  ok(presets.find(p => p.id === 'shotoku').meaning === '604年 十七条の憲法を つくった', '前の見本（聖徳太子）が残る');
  const v6 = ['himiko', 'shotoku', 'murasaki', 'seisho', 'basho', 'tadataka', 'hokusai', 'noguchi', 'kenji', 'galileo', 'newton', 'edison', 'wright', 'curie', 'armstrong', 'cat', 'dog', 'star', 'apple', 'book', 'moon', 'bird', 'frog', 'boat', 'happy', 'dream', 'friend'];
  ok(v6.every(id => presets.some(p => p.id === id)), '前の れきし15・えいご12 が残る');
  const gp = presets.find(p => p.kind === 'genso');
  ok(gp && gp.id === 'genso-shuki' && gp.title === '元素の周期表' && gp.reading === 'げんそのしゅうきひょう' && gp.theme === 'cyber' && /すいへーりーべー/.test(gp.meaning) && /20/.test(gp.meaning), 'げんそ：id・title・reading・theme・meaning', gp);
  ok(!/水兵|軍|兵隊|船長|海軍/.test(gp.meaning + gp.title), 'げんそ：水兵・軍隊の言葉なし');
  console.log('\nrekishi:'); rk.forEach(p => console.log('  ' + p.year + ' ' + p.title + '（' + p.reading + '）: ' + p.meaning));

  /* ----- pickSeries ----- */
  const ps = await page.evaluate(() => {
    const r = {}, ids = k => MapGen.presets.filter(p => k === 'all' || p.kind === k).map(p => p.id);
    r.k5 = MapGen.pickSeries('rekishi', 5, mulberry(3)); r.k5b = MapGen.pickSeries('rekishi', 5, mulberry(3)); r.k5c = MapGen.pickSeries('rekishi', 5, mulberry(4));
    r.eigo12 = MapGen.pickSeries('eigo', ids('eigo').length, mulberry(5)); r.eigo30 = MapGen.pickSeries('eigo', 30, mulberry(6));
    r.all10 = MapGen.pickSeries('all', 10, mulberry(7)); r.none = MapGen.pickSeries('illust', 3, mulberry(8)); r.zero = MapGen.pickSeries('yoji', 0);
    r.genso3 = MapGen.pickSeries('genso', 3, mulberry(8));
    MapGen._rand = mulberry(9); r.def = MapGen.pickSeries('yoji', 3);
    r.ids = { rekishi: ids('rekishi'), eigo: ids('eigo') };
    const cnt = {}; const rr = mulberry(11); for (let i = 0; i < 10000; i++) { const id = MapGen.pickSeries('rekishi', 1, rr)[0]; cnt[id] = (cnt[id] || 0) + 1; }
    r.cnt = cnt; return r;
  });
  const uniq = a => new Set(a).size === a.length;
  ok(ps.k5.length === 5 && uniq(ps.k5) && ps.k5.every(id => ps.ids.rekishi.includes(id)), 'pickSeries(rekishi,5)', ps.k5);
  ok(JSON.stringify(ps.k5) === JSON.stringify(ps.k5b) && JSON.stringify(ps.k5) !== JSON.stringify(ps.k5c), 'pickSeries：同じ乱数なら同じ、違えば違う');
  ok(uniq(ps.eigo12) && ps.eigo12.length === ps.ids.eigo.length, 'pickSeries：ちょうど全部なら全部1回ずつ');
  const cyc = ps.eigo30, E = ps.ids.eigo.length;
  ok(cyc.length === 30 && uniq(cyc.slice(0, E)) && uniq(cyc.slice(E, 2 * E)) && cyc.every((id, i) => i === 0 || id !== cyc[i - 1]), 'pickSeries：足りなければ一巡して重ねる（続けて同じは出ない）');
  ok(ps.all10.length === 10 && uniq(ps.all10), "pickSeries('all',10)", ps.all10);
  ok(ps.none.length === 0 && ps.zero.length === 0 && ps.def.length === 3 && uniq(ps.def), 'pickSeries：ない種類・0個は空、rnd 省略は MapGen._rand');
  ok(ps.genso3.length === 3 && ps.genso3.every(id => id === 'genso-shuki'), "pickSeries('genso',3) は周期表を3回", ps.genso3);
  const cv = Object.values(ps.cnt), mean = 10000 / ps.ids.rekishi.length;
  ok(cv.length === ps.ids.rekishi.length && Math.max(...cv.map(v => Math.abs(v - mean) / mean)) < 0.35, 'pickSeries：1個選びがほぼ一様');

  /* ----- 周期表の地図 ----- */
  const G = await page.evaluate(() => {
    MapGen._rand = mulberry(1);
    const m = MapGen.fromPreset('genso-shuki', { treasureCount: 10 }), gs = MapGen._genso, w = m.w, H = m.heights, C = m.colors;
    const cell = (r, c) => ({ x0: gs.margin + (c - 1) * gs.px + 1, z0: gs.margin + (r - 1) * gs.pz + 1, tw: gs.px - 1, th: gs.pz - 1 });
    const out = { w: m.w, h: m.h, theme: m.theme, title: m.title, reading: m.reading, pic: (m.picture || '').slice(0, 15), cells: [], els: MapGen._elements };
    const has = {}; MapGen._elements.forEach(e => has[e.row + ',' + e.col] = e);
    for (let r = 1; r <= gs.rows; r++) for (let c = 1; c <= gs.cols; c++) {
      const q = cell(r, c); let mn = 99, mx = 0, sym = 0, lumMax = 0, tileCol = null;
      for (let z = 0; z < q.th; z++) for (let x = 0; x < q.tw; x++) {
        const i = (q.z0 + z) * w + q.x0 + x, v = H[i]; mn = Math.min(mn, v); mx = Math.max(mx, v);
        if (v === gs.symH) { sym++; lumMax = Math.max(lumMax, (C[i * 3] + C[i * 3 + 1] + C[i * 3 + 2]) / 3); }
        if (x === 3 && z === 0) tileCol = [C[i * 3], C[i * 3 + 1], C[i * 3 + 2]];
      }
      out.cells.push({ r, c, el: has[r + ',' + c] ? has[r + ',' + c].sym : '', mn, mx, sym, lumMax });
    }
    // 色：地面（左上の角）、文字の色
    const g0 = [C[0], C[1], C[2]];
    const symCols = {}; for (let i = 0; i < w * m.h; i++) if (H[i] === gs.symH) symCols[C[i * 3] + ',' + C[i * 3 + 1] + ',' + C[i * 3 + 2]] = 1;
    out.ground = g0; out.symCols = Object.keys(symCols);
    const enc = MapGen.decode(JSON.parse(JSON.stringify(MapGen.encode(m))));
    out.rtTheme = enc.theme; out.rtPlain = MapGen.decode(JSON.parse(JSON.stringify(MapGen.encode(MapGen.fromPreset('cat', { treasureCount: 10 }))))).theme;
    out.textTheme = MapGen.fromPreset('cat', { treasureCount: 10 }).theme;
    let maxText = 0; MapGen.presets.forEach(p => { if (p.kind !== 'genso') { const t = MapGen.fromPreset(p.id, { treasureCount: 1 }); maxText = Math.max(maxText, t.w * t.h); } });
    out.maxText = maxText;
    out.shot = render(m, 4);
    out.color = MapGen.presetCanvas('genso-shuki').toDataURL('image/png');
    return out;
  });
  fs.writeFileSync(shots + 'p7_map_genso_heights.png', Buffer.from(G.shot.split(',')[1], 'base64'));
  fs.writeFileSync(shots + 'p7_map_genso_color.png', Buffer.from(G.color.split(',')[1], 'base64'));
  const POS = { H: [1, 1], He: [1, 18], Li: [2, 1], Be: [2, 2], B: [2, 13], C: [2, 14], N: [2, 15], O: [2, 16], F: [2, 17], Ne: [2, 18], Na: [3, 1], Mg: [3, 2], Al: [3, 13], Si: [3, 14], P: [3, 15], S: [3, 16], Cl: [3, 17], Ar: [3, 18], K: [4, 1], Ca: [4, 2] };
  ok(G.els.length === 20 && G.els.every(e => POS[e.sym] && POS[e.sym][0] === e.row && POS[e.sym][1] === e.col), '20元素（H〜Ca）が周期表の正しい位置', G.els.map(e => e.sym + e.row + '-' + e.col).join(' '));
  ok(G.els.map(e => e.sym).join() === 'H,He,Li,Be,B,C,N,O,F,Ne,Na,Mg,Al,Si,P,S,Cl,Ar,K,Ca', '原子番号の順に20個');
  ok(meta.gs.cols === 18 && meta.gs.rows === 7, '18列 x 7行');
  const elCells = G.cells.filter(c => c.el), empty = G.cells.filter(c => !c.el);
  ok(elCells.length === 20 && elCells.every(c => c.mn >= 2 && c.mx === meta.gs.symH && c.sym >= 12), '元素のますはタイル（高さ2以上）で記号が浮き彫り', elCells.map(c => c.el + ':' + c.sym));
  ok(empty.every(c => c.mx <= 1 || c.mn >= 10), '空きのますは低い（高さ1以下）か壁', empty.filter(c => !(c.mx <= 1 || c.mn >= 10)).map(c => c.r + '-' + c.c));
  ok(G.theme === 'cyber' && G.title === '元素の周期表' && G.reading === 'げんそのしゅうきひょう' && G.pic.indexOf('data:image/') === 0, "map.theme='cyber'・title・reading・picture");
  ok(G.rtTheme === 'cyber' && !G.rtPlain && !G.textTheme, 'encode/decode で theme が運ばれる（ふつうの地図は無し）');
  const [gr, gg, gb] = G.ground;
  ok(gb > gr && gb > gg && (gr + gg + gb) / 3 < 50, '地面は暗い紺', G.ground);
  const symOk = G.symCols.every(s => { const [r, g, b] = s.split(',').map(Number); return (g > 200 && b > 200) || (g > 200 && r < 140) || (r > 220 && g > 220 && b > 220); });
  ok(symOk && G.symCols.length >= 3, '文字の色はシアン・緑・白', G.symCols);
  ok(G.w * G.h <= 1.5 * G.maxText, '周期表のマス数は字の見本の最大の1.5倍まで', { genso: G.w * G.h, maxText: G.maxText, limit: 1.5 * G.maxText });

  /* ----- 全見本：宝石・スタート・部屋 ----- */
  const rows = [];
  let fairWorst = { rel: 0 };
  for (const p of presets) {
    const r = await page.evaluate(([id, SEEDS]) => {
      const t0 = performance.now(); MapGen._rand = mulberry(1); const m0 = MapGen.fromPreset(id, { treasureCount: 10 }); const ms = performance.now() - t0;
      const info = MapGen._textInfo(id), rooms = checkRooms(m0), st = checkStarts(m0);
      const bads = {}; let pmin = 100, rt = true, stBad = st.bad.slice(), maxDig = 0, fair = [], det = true, sepDrop = 0;
      for (let seed = 1; seed <= SEEDS; seed++) for (const count of [1, 10]) {
        MapGen._rand = mulberry(seed * 7919 + count);
        const m = MapGen.fromPreset(id, { treasureCount: count });
        const g = checkGems(m, count); g.bad.forEach(b => { bads[b] = (bads[b] || 0) + 1; });
        pmin = Math.min(pmin, g.pct); maxDig = Math.max(maxDig, g.maxDig);
        if (g.fair) fair.push(g.fair);
        if (m.placement.sepDropped) sepDrop++;
        checkStarts(m).bad.forEach(b => stBad.push(b));
        rt = rt && roundtrip(m);
        if (seed <= 2) { MapGen._rand = mulberry(seed * 7919 + count); const m2 = MapGen.fromPreset(id, { treasureCount: count }); det = det && JSON.stringify(m2.treasures) === JSON.stringify(m.treasures) && JSON.stringify(m2.starts) === JSON.stringify(m.starts); }
      }
      const fw = fair.reduce((a, f) => f.rel > a.rel ? f : a, { rel: 0 });
      return { w: m0.w, h: m0.h, ms, info, rooms, sep: st.sep, stBad: [...new Set(stBad)], bads, pmin, rt, maxDig, fairMaxDiff: Math.max(...fair.map(f => f.diff)), fw, det, sepDrop, shot: render(m0, 3) };
    }, [p.id, SEEDS]);
    fs.writeFileSync(shots + 'p7_map_' + p.id + '.png', Buffer.from(r.shot.split(',')[1], 'base64'));
    const problems = [], genso = p.kind === 'genso';
    if (Object.keys(r.bads).length) problems.push('gems:' + JSON.stringify(r.bads));
    if (r.stBad.length) problems.push('starts:' + r.stBad.join(','));
    if (!r.rt) problems.push('roundtrip');
    if (!r.det) problems.push('not-deterministic');
    if (!genso) { // 字の地図：部屋（閉じた床）がある・つぶれない
      if (r.rooms.rooms < 1) problems.push('no-room');
      if (r.rooms.maxBreak > 10) problems.push('room-break' + r.rooms.maxBreak);
      if (r.rooms.maxD > 10) problems.push('thick' + r.rooms.maxD);
      if (r.w * r.h > 16384) problems.push('cells' + r.w * r.h);
    } else if (r.w * r.h > 24576) problems.push('cells' + r.w * r.h);
    if (r.pmin < 15) problems.push('pct' + r.pmin);
    if (r.maxDig > 0) problems.push('dig' + r.maxDig); // JUMP_UP=10：壊さずに全部の宝石へ届く
    if (r.fw.rel > 0.5 && r.fw.diff > 8) problems.push('unfair' + JSON.stringify(r.fw));
    if (problems.length) fails++;
    if (r.fw.rel > fairWorst.rel) fairWorst = Object.assign({ id: p.id }, r.fw);
    rows.push({ id: p.id, kind: p.kind, title: p.title, size: r.w + 'x' + r.h, cells: r.w * r.h, ms: r.ms.toFixed(0), stroke: r.info.stroke0.toFixed(2) + '->' + r.info.stroke.toFixed(2), lines: (r.info.lines || []).join('/'), rooms: r.rooms.rooms, brk: r.rooms.maxBreak, thick: r.rooms.maxD, wall: r.rooms.wallPct + '%', sep: r.sep.toFixed(0), Dpct: r.pmin, fair: r.fairMaxDiff + ' (' + r.fw.rel.toFixed(2) + ')', sepDrop: r.sepDrop, res: problems.length ? 'NG ' + problems.join(' ') : 'OK' });
  }
  console.log('\n| id | kind | title | lines | map | cells | ms | stroke(px) | rooms | break | thick | wall | startSep | D%min | race diff max | result |');
  console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  rows.forEach(r => console.log(`| ${r.id} | ${r.kind} | ${r.title} | ${r.lines} | ${r.size} | ${r.cells} | ${r.ms} | ${r.stroke} | ${r.rooms} | ${r.brk} | ${r.thick} | ${r.wall} | ${r.sep} | ${r.Dpct} | ${r.fair} | ${r.res} |`));
  console.log('legend: rooms=閉じた床(8マス以上) / break=部屋に入るのに壊す壁の最大マス数 / thick=壁マスから床までの最大距離 / D%min=宝とスタートの距離の比率の最小 / race diff=1つのモードで2つのスタートからの道のり（歩く1）の差の最大（かっこは差の比の最大） / seeds=' + SEEDS + ' x {1,10}個 / 道のりは JUMP_UP=10（高さ10の壁にも上れる）');
  console.log('race fairness worst (rel = 差/近い方):', JSON.stringify(fairWorst));
  ok(rows.every(r => r.res === 'OK'), '全見本：宝石10個・1個が置けて届く、スタート・部屋・往復・同じ種で同じ', rows.filter(r => r.res !== 'OK').map(r => r.id + ' ' + r.res));

  /* ----- 宝石の偏り：ふち(d1)の割合が地図のブロック全体とほぼ同じ ----- */
  const dist = await page.evaluate(() => {
    const per = { gem: [], all: [] };
    const frac = a => { const o = { d: {} }; for (const k in a.d) o.d[k] = a.d[k] / a.n; return o; };
    MapGen.presets.forEach(p => {
      MapGen._rand = mulberry(1); const m = MapGen.fromPreset(p.id, { treasureCount: 10 }); const rd = rimDist(m);
      const allBlocks = []; for (let i = 0; i < m.w * m.h; i++) if (m.heights[i] >= 2) allBlocks.push(i);
      per.all.push(frac(tally(m, allBlocks, null, rd)));
      const g = { n: 0, h: {}, d: {} };
      for (let seed = 1; seed <= 4; seed++) { MapGen._rand = mulberry(seed * 7919 + 10); const m2 = MapGen.fromPreset(p.id, { treasureCount: 10 }); tally(m2, m2.treasures.map(t => t.z * m2.w + t.x), g, rd); }
      per.gem.push(frac(g));
    });
    const avg = list => { const o = { d: {} }; list.forEach(f => { for (const k in f.d) o.d[k] = (o.d[k] || 0) + f.d[k] / list.length; }); return o; };
    return { gem: avg(per.gem), all: avg(per.all) };
  });
  ok(Math.abs((dist.gem.d.d1 || 0) - (dist.all.d.d1 || 0)) < 0.06, '宝石はふち(d1)に偏らない（ブロック全体と同じくらい）', { gem: dist.gem.d.d1, all: dist.all.d.d1 });

  /* ----- 一覧の画像 ----- */
  for (const k of ['yoji', 'kotowaza', 'rekishi', 'eigo']) {
    const sheet = await page.evaluate((k) => {
      const ps = MapGen.presets.filter(p => p.kind === k), cols = 6, cw = 300, chh = 200, c = document.createElement('canvas'); c.width = cols * cw; c.height = Math.ceil(ps.length / cols) * chh; const g = c.getContext('2d');
      g.fillStyle = '#ddd'; g.fillRect(0, 0, c.width, c.height);
      ps.forEach((p, i) => { MapGen._rand = mulberry(1); const m = MapGen.fromPreset(p.id, { treasureCount: 10 }); const im = document.createElement('canvas'); im.width = m.w; im.height = m.h; const ig = im.getContext('2d'), d = ig.createImageData(m.w, m.h);
        for (let q = 0; q < m.w * m.h; q++) { const v = m.heights[q] >= 10 ? 0 : 255; d.data[q * 4] = d.data[q * 4 + 1] = d.data[q * 4 + 2] = v; d.data[q * 4 + 3] = 255; }
        m.treasures.forEach(t => { const q = t.z * m.w + t.x; d.data[q * 4] = 255; d.data[q * 4 + 1] = 40; d.data[q * 4 + 2] = 40; });
        m.starts.forEach(s => { const q = s.z * m.w + s.x; d.data[q * 4] = 0; d.data[q * 4 + 1] = 90; d.data[q * 4 + 2] = 255; });
        ig.putImageData(d, 0, 0); const sc = Math.min((cw - 10) / m.w, (chh - 24) / m.h), x = (i % cols) * cw + 5, y = Math.floor(i / cols) * chh + 20;
        g.imageSmoothingEnabled = false; g.drawImage(im, x, y, m.w * sc, m.h * sc); g.fillStyle = '#000'; g.font = '14px sans-serif'; g.fillText((i + 1) + ' ' + p.id + ' ' + p.title, x, y - 5); });
      return c.toDataURL('image/png');
    }, k);
    fs.writeFileSync(shots + 'p7_presets_' + k + '.png', Buffer.from(sheet.split(',')[1], 'base64'));
  }

  /* ----- フォントが違っても成り立つか（iPad のヒラギノの代わりに、この PC にある形の違うフォント） ----- */
  const VARIANTS = [{ ja: "'Noto Sans JP',sans-serif" }, { ja: "'Meiryo',sans-serif" }, { ja: "'MS Gothic',monospace" }, { ja: "'Yu Mincho',serif" }, { en: "'Arial Black',sans-serif" }, { en: "'Verdana',sans-serif" }];
  for (const v of VARIANTS) {
    const res = await page.evaluate(([v, ids]) => {
      MapGen._fontJa = v.ja; MapGen._fontEn = v.en; const out = [];
      ids.forEach(id => {
        const bad = []; MapGen._rand = mulberry(13); const m = MapGen.fromPreset(id, { treasureCount: 10 });
        checkGems(m, 10).bad.forEach(b => bad.push(b)); checkStarts(m).bad.forEach(b => bad.push(b));
        const rooms = checkRooms(m); if (rooms.rooms < 1) bad.push('no-room'); if (rooms.maxBreak > 10) bad.push('break' + rooms.maxBreak); if (rooms.maxD > 10) bad.push('thick' + rooms.maxD);
        out.push({ id, bad: [...new Set(bad)] });
      });
      MapGen._fontJa = MapGen._fontEn = undefined;
      return out;
    }, [v, presets.filter(p => p.kind !== 'genso' && (v.ja ? p.kind !== 'eigo' : p.kind === 'eigo')).map(p => p.id)]);
    const ng = res.filter(r => r.bad.length);
    console.log('font ' + JSON.stringify(v) + ': ' + (res.length - ng.length) + '/' + res.length + ' OK' + (ng.length ? '  NG: ' + ng.map(r => r.id + '(' + r.bad.join(',') + ')').join(' ') : ''));
  }
  const src = fs.readFileSync(dir + '../src/mapgen.js', 'utf8');
  ok(/var JUMP_UP = 10;/.test(src) && /var WALL_H = 10;/.test(src), 'mapgen.js：JUMP_UP=10・WALL_H=10');
  ok(!/つちのやま|土の山|水兵|すいへい/.test(src) && !/'illust'/.test(src), 'mapgen.js に「つちのやま」・水兵・illust なし');
  const realErr = errors.filter(e => !/404/.test(e)); ok(realErr.length === 0, 'ページエラーなし(404は無視)', realErr);
  console.log(fails ? 'FAILS ' + fails : 'ALL OK');
  await browser.close(); process.exit(fails ? 1 : 0);
})();
