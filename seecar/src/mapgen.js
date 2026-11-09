/* mapgen.js : 「見つけて！PixSee」v12.0（第7期）。画像 -> 地図データ（MapData）、宝石の位置と種類、既定地図。公開する名前は window.MapGen だけ。 */
(function () {
  'use strict';

  /* ===== M01. 定数・宝石の種類 ===== */

  var MAX_AREA = 64 * 64;   // v10：（v9 は「長い辺64画素」）縮小後の画素の数の上限（=見本の地図と同じ 128x128 マス = 16384 マス）
  var MAX_SIDE = 96;        // v10：縮小後の長い辺の上限（細長い絵で地図が長くなりすぎないように）
  var BLOCK = 2;            // 画像1画素 = 2x2マス
  var PIC_LONG = 512;       // みつけた！画面用の元画像の長い辺
  var WALL_H = 10;          // 高さ10（真っ黒）だけが壁。濃い青や赤の塗りは壁にしない
  var MIN_PIXELS = 4;       // 4画素（=16マス）未満の領域は除外
  var DX = [0, 1, 0, -1], DZ = [-1, 0, 1, 0];
  var KID_ERROR = 'この え は つかえないよ';

  // 宝石 10種類（順番とidは固定）。color=主色、glow=光の色
  var GEMS = [
    { id: 'diamond',    name: 'ダイヤモンド', color: '#e8f6ff', glow: '#b9e4ff' },  // 無色透明（虹色の輝きは光の色と演出で）
    { id: 'ruby',       name: 'ルビー',       color: '#e0143c', glow: '#ff5a78' },  // 赤
    { id: 'sapphire',   name: 'サファイア',   color: '#1f4fd8', glow: '#5b8cff' },  // 青
    { id: 'emerald',    name: 'エメラルド',   color: '#12a85a', glow: '#4be08c' },  // 緑
    { id: 'amethyst',   name: 'アメシスト',   color: '#9b4fd0', glow: '#c98cff' },  // 紫
    { id: 'topaz',      name: 'トパーズ',     color: '#f5a623', glow: '#ffd36a' },  // 黄〜橙
    { id: 'aquamarine', name: 'アクアマリン', color: '#4fd3e0', glow: '#9af0f7' },  // 水色
    { id: 'garnet',     name: 'ガーネット',   color: '#9c1030', glow: '#d94a68' },  // 深紅
    { id: 'peridot',    name: 'ペリドット',   color: '#a6d32a', glow: '#d3f06a' },  // 黄緑
    { id: 'opal',       name: 'オパール',     color: '#f3ece6', glow: '#ffc8e8' }   // 乳白色（遊色）
  ];

  /* ===== M02. 小さな道具 ===== */
  function newCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, w); c.height = Math.max(1, h);
    return c;
  }
  function whiteCanvas(w, h) {
    var c = newCanvas(w, h), g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingEnabled = true;
    try { g.imageSmoothingQuality = 'high'; } catch (e) { /* 古いブラウザ */ }
    return c;
  }
  // src（canvas か img）を、長い辺が maxLong 以下になるまで縮小。半分ずつ縮めて画質を保ち、大きな写真でも速い。
  // 透明部分は白になる。小さい画像は拡大しない。
  // 地図にするときの画素の大きさ：面積が MAX_AREA 以下、長い辺が MAX_SIDE 以下（小さい画像は拡大しない）
  function mapSize(sw, sh) {
    var lim = api._limits || { area: MAX_AREA, side: MAX_SIDE }; // _limits：テストで v9 の大きさ（{area:1e9, side:64}）と比べる
    var k = Math.min(1, lim.side / Math.max(sw, sh), Math.sqrt(lim.area / (sw * sh)));
    var tw = Math.max(1, Math.floor(sw * k + 1e-6)), th = Math.max(1, Math.floor(sh * k + 1e-6));
    return { w: tw, h: th };
  }
  function shrink(src, sw, sh, maxLong, size) {
    var k = Math.min(1, maxLong / Math.max(sw, sh));
    var tw = Math.max(1, Math.round(sw * k)), th = Math.max(1, Math.round(sh * k));
    if (size) { tw = size.w; th = size.h; }
    var cur = src, cw = sw, ch = sh;
    while (cw > tw * 2 || ch > th * 2) {
      var nw = Math.max(tw, Math.ceil(cw / 2)), nh = Math.max(th, Math.ceil(ch / 2));
      var c = whiteCanvas(nw, nh);
      c.getContext('2d').drawImage(cur, 0, 0, cw, ch, 0, 0, nw, nh);
      cur = c; cw = nw; ch = nh;
    }
    var out = whiteCanvas(tw, th);
    out.getContext('2d').drawImage(cur, 0, 0, cw, ch, 0, 0, tw, th);
    return out;
  }

  /* ===== M03. 画像の解析（高さ・色・領域） ===== */
  // 画素(pw x ph)のRGBA -> MapData（絵の部分）。picture/title/reading は呼び出し側で入れる。
  function analyze(rgba, pw, ph, darkL, binary, opts) {
    var w = pw * BLOCK, h = ph * BLOCK, n = w * h;
    var heights = new Uint8Array(n), colors = new Uint8Array(n * 3);
    var px, pz, i, j, dx, dz;
    for (pz = 0; pz < ph; pz++) {
      for (px = 0; px < pw; px++) {
        var p = (pz * pw + px) * 4;
        var a = rgba[p + 3] / 255;
        // 透明は白扱い
        var r = Math.round(rgba[p] * a + 255 * (1 - a));
        var g = Math.round(rgba[p + 1] * a + 255 * (1 - a));
        var b = Math.round(rgba[p + 2] * a + 255 * (1 - a));
        var L = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        // 高さは「その画素が受け持つ範囲で一番濃い色」で決める（縮小で細い線が薄れて壁が途切れるのを防ぐ）
        if (darkL) L = Math.min(L, darkL[pz * pw + px]);
        var hh = Math.round((1 - L) * 10);
        if (hh < 0) hh = 0; if (hh > 10) hh = 10;
        // 白黒モード：明るさ0.5未満は高さ10・黒、それ以外は高さ0・白（色も白黒にそろえる）
        if (binary) { if (L < 0.5) { hh = WALL_H; r = g = b = 0; } else { hh = 0; r = g = b = 255; } }
        for (dz = 0; dz < BLOCK; dz++) {
          for (dx = 0; dx < BLOCK; dx++) {
            i = (pz * BLOCK + dz) * w + (px * BLOCK + dx);
            heights[i] = hh;
            colors[i * 3] = r; colors[i * 3 + 1] = g; colors[i * 3 + 2] = b;
          }
        }
      }
    }

    return analyzeCells(heights, colors, w, h, opts);
  }
  function analyzeCells(heights, colors, w, h, opts) {
    var n = w * h, label = new Int32Array(n).fill(-1), queue = new Int32Array(n), regions = [], i, j, x, z;
    for (i = 0; i < n; i++) {
      if (heights[i] >= WALL_H || label[i] !== -1) continue;
      var id = regions.length, qh = 0, qt = 0, reg = { id: id, size: 0, edge: false, sx: 0, sz: 0 };
      label[i] = id; queue[qt++] = i;
      while (qh < qt) {
        j = queue[qh++]; x = j % w; z = (j - x) / w;
        reg.size++; reg.sx += x; reg.sz += z;
        if (x === 0 || z === 0 || x === w - 1 || z === h - 1) reg.edge = true;
        if (x > 0 && label[j - 1] === -1 && heights[j - 1] < WALL_H) { label[j - 1] = id; queue[qt++] = j - 1; }
        if (x < w - 1 && label[j + 1] === -1 && heights[j + 1] < WALL_H) { label[j + 1] = id; queue[qt++] = j + 1; }
        if (z > 0 && label[j - w] === -1 && heights[j - w] < WALL_H) { label[j - w] = id; queue[qt++] = j - w; }
        if (z < h - 1 && label[j + w] === -1 && heights[j + w] < WALL_H) { label[j + w] = id; queue[qt++] = j + w; }
      }
      regions.push(reg);
    }
    // 外の領域（スタートを置く所）: 端に触れる最大の非壁領域。無ければ最大の領域。
    var main = null;
    for (i = 0; i < regions.length; i++) if (regions[i].edge && (!main || regions[i].size > main.size)) main = regions[i];
    if (!main) for (i = 0; i < regions.length; i++) if (!main || regions[i].size > main.size) main = regions[i];
    if (!main) { // 全面が壁：中央に小さな空き地を掘ってやり直す
      var cx = Math.floor(w / 2), cz = Math.floor(h / 2), ex, ez;
      for (ez = -1; ez <= 1; ez++) for (ex = -1; ex <= 1; ex++) {
        x = Math.min(w - 1, Math.max(0, cx + ex)); z = Math.min(h - 1, Math.max(0, cz + ez));
        heights[z * w + x] = 0;
      }
      return analyzeCells(heights, colors, w, h, opts);
    }
    return finish(heights, colors, w, h, label, regions, main, opts);
  }

  /* ===== M04. スタート・宝の置き方（第4期：スタートを先に決め、宝は地図のブロックの中へ） ===== */
  var START_SEP = 12;              // スタート同士の最小の距離（マス）
  var MIN_BLOCK_H = 2;             // 宝を入れるブロックの最小の高さ
  var JUMP_UP = 10;                // ジャンプで上れる段数（第7期：5→10。高さ10の壁にも上れる。道のりの計算もこの前提）
  var D_START = 0.30, D_MIN = 0.15, D_STEP = 0.05; // 距離 D（短辺に対する比率）：30%から5%ずつ緩め、最小15%
  var GEM_SEP = 3;                 // 第6期：宝石どうしの最小の距離（マス）。置けなければ外す
  var DIG_COST = 3;                // 第6期：道のりの計算で、壁を1マス壊して進む重み（歩く1マス=1）
  var FAIR_TOL = 4, FAIR_RATIOS = [0.1, 0.2, 0.3, 0.5], FAIR_MIN = 12; // 第6期：1つのモードの公平さ。2つのスタートからの道のりの差が max(4, 近い方の10%) 以内の候補から。
                                 // 地図の形で FAIR_MIN 個に足りなければ 20%→30%→50% と緩め、それでも足りなければ差の比がいちばん小さい FAIR_MIN 個

  // 乱数。テストでは MapGen._rand を差し替えて種を固定できる
  function rnd() { return api._rand(); }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  /* ===== M05. 道のり（宝石の公平さの計算に使う） ===== */
  // 第6期：start（マス番号）から各マスまでの道のり。歩いて入れるマス（登り JUMP_UP 段まで）は1、壁を壊して入るマスは DIG_COST。
  // 壊して入ったマスは床（高さ0）になるので、そこから先の壁もまた壊す（壁の上を歩いたことにしない）。状態＝(マス, 壊して入ったか)。
  // 重みが小さい整数なので、バケツの列でダイクストラ。返り値は各マスの小さい方。
  function pathCost(heights, w, h, start) {
    var n = w * h, cost = new Int32Array(n * 2).fill(0x3fffffff), buckets = [[start * 2]], d = 0, left = 1;
    cost[start * 2] = 0;
    while (left > 0) {
      var b = buckets[d];
      if (!b || !b.length) { d++; continue; }
      var st = b.pop(); left--;
      if (cost[st] !== d) continue;
      var c = st >> 1, hs = (st & 1) ? 0 : heights[c], cx = c % w, cz = (c - cx) / w;
      for (var k = 0; k < 4; k++) {
        var nx = cx + DX[k], nz = cz + DZ[k];
        if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
        var j = nz * w + nx, dig = heights[j] > hs + JUMP_UP, ns = j * 2 + (dig ? 1 : 0), nc = d + (dig ? DIG_COST : 1);
        if (nc < cost[ns]) { cost[ns] = nc; (buckets[nc] || (buckets[nc] = [])).push(ns); left++; }
      }
    }
    var out = new Int32Array(n);
    for (var i = 0; i < n; i++) out[i] = Math.min(cost[i * 2], cost[i * 2 + 1]);
    return out;
  }

  function finish(heights, colors, w, h, label, regions, main, opts) {
    var n = w * h, i, x, z;
    var count = opts && opts.treasureCount === 10 ? 10 : 1;
    function d2(a, b) { var ax = a % w, az = (a - ax) / w, bx = b % w, bz = (b - bx) / w; return (ax - bx) * (ax - bx) + (az - bz) * (az - bz); }
    function edgeDist(c) { var cx = c % w, cz = (c - cx) / w; return Math.min(cx, cz, w - 1 - cx, h - 1 - cz); }

    var minH = 255; // 外の領域でいちばん低い高さ（スタートの高さ）
    for (i = 0; i < n; i++) if (label[i] === main.id && heights[i] < minH) minH = heights[i];

    /* ----- スタート2つ：外の領域の高さ最小のマス。ふちから離し、歩いて行けるいちばん広い範囲の中 ----- */
    var picked = null;
    for (var margin = 6; margin >= 0 && !picked; margin--) {
      var pool = [];
      for (i = 0; i < n; i++) if (label[i] === main.id && heights[i] === minH && edgeDist(i) >= margin) pool.push(i);
      var flat = pool.filter(function (c) {
        var cx = c % w, cz = (c - cx) / w;
        for (var zz = -1; zz <= 1; zz++) for (var xx = -1; xx <= 1; xx++) {
          var nx = cx + xx, nz = cz + zz;
          if (nx < 0 || nz < 0 || nx >= w || nz >= h || Math.abs(heights[nz * w + nx] - minH) > 1) return false;
        }
        return true;
      });
      if (flat.length) picked = flat; else if (pool.length && margin === 0) picked = pool;
    }
    if (!picked) { picked = []; for (i = 0; i < n; i++) if (label[i] === main.id) picked.push(i); if (!picked.length) picked = [0, n - 1]; }
    (function () { // 段差1以内でつながるいちばん広い範囲
      var wl = new Int32Array(n).fill(-1), wsz = [], wq = new Int32Array(n);
      for (var s = 0; s < n; s++) {
        if (label[s] !== main.id || wl[s] !== -1) continue;
        var wid = wsz.length, a0 = 0, a1 = 0; wl[s] = wid; wq[a1++] = s;
        while (a0 < a1) {
          var cc = wq[a0++], cx2 = cc % w, cz2 = (cc - cx2) / w;
          for (var kk = 0; kk < 4; kk++) {
            var ax = cx2 + DX[kk], az = cz2 + DZ[kk];
            if (ax < 0 || az < 0 || ax >= w || az >= h) continue;
            var aj = az * w + ax;
            if (wl[aj] !== -1 || heights[aj] >= WALL_H || Math.abs(heights[aj] - heights[cc]) > 1) continue;
            wl[aj] = wid; wq[a1++] = aj;
          }
        }
        wsz.push(a1);
      }
      var bigW = 0; for (var q = 1; q < wsz.length; q++) if (wsz[q] > wsz[bigW]) bigW = q;
      var inBig = picked.filter(function (c) { return wl[c] === bigW; });
      if (inBig.length > 1) picked = inBig;
    })();
    function runLen(cell, d) { // 向き d にまっすぐ進める長さ（最大8）
      var cx = cell % w, cz = (cell - cx) / w, run = 0, ph = heights[cell];
      for (;;) {
        var qx = cx + DX[d] * (run + 1), qz = cz + DZ[d] * (run + 1);
        if (qx < 0 || qz < 0 || qx >= w || qz >= h) break;
        if (Math.abs(heights[qz * w + qx] - ph) > 1 || heights[qz * w + qx] >= WALL_H) break;
        run++; if (run >= 8) break;
      }
      return run;
    }
    var mcx = (w - 1) / 2, mcz = (h - 1) / 2;
    function dirFor(c) { // 前に7マス以上進める向きのうち、地図の中心にいちばん向いている向き
      var cx = c % w, cz = (c - cx) / w, vx = mcx - cx, vz = mcz - cz, len = Math.sqrt(vx * vx + vz * vz) || 1, best = null;
      for (var d = 0; d < 4; d++) {
        if (runLen(c, d) < 7) continue;
        var cs = (vx * DX[d] + vz * DZ[d]) / len;
        if (!best || cs > best.cs) best = { d: d, cs: cs };
      }
      return best;
    }
    function wallsAhead(c, d) { // 前方に見える黒い壁の数（出発してすぐ字や絵が画面に入る所を選ぶ）
      var cx = c % w, cz = (c - cx) / w, cnt = 0, rx = DZ[d] === 0 ? 0 : 1, rz = DX[d] === 0 ? 0 : 1;
      for (var f = 3; f <= 18; f++) for (var sd = -7; sd <= 7; sd++) {
        var qx = cx + DX[d] * f + rx * sd, qz = cz + DZ[d] * f + rz * sd;
        if (qx >= 0 && qz >= 0 && qx < w && qz < h && heights[qz * w + qx] >= WALL_H) cnt++;
      }
      return cnt;
    }
    var short = Math.min(w, h), cand = [];
    picked.forEach(function (c) {
      var bd = dirFor(c); if (!bd) return;
      cand.push({ c: c, key: (1 - bd.cs) * 16 - Math.min(wallsAhead(c, bd.d), 90) * 0.12 });
    });
    cand.sort(function (p, q) { return p.key - q.key; });
    var s0 = -1, s1 = -1, bestPair = null, top = cand.slice(0, 400);
    for (var a = 0; a < top.length; a++) for (var b = a + 1; b < top.length; b++) {
      var dd = Math.sqrt(d2(top[a].c, top[b].c)); if (dd < START_SEP) continue;
      var sc = top[a].key + top[b].key - 0.6 * Math.min(dd, 0.6 * short); // 離れているほどよい（短辺の6割まで）
      if (!bestPair || sc < bestPair.sc) bestPair = { sc: sc, a: top[a].c, b: top[b].c };
    }
    if (bestPair) { s0 = bestPair.a; s1 = bestPair.b; }
    else { // 条件に合う所が無い：離れた2マス
      var pl = picked.length ? picked : [0, n - 1]; s0 = pl[0]; s1 = pl[0];
      var fb = -1; pl.forEach(function (c) { var d3 = d2(c, s0); if (d3 > fb) { fb = d3; s1 = c; } });
    }
    function pickDir(cell) { // すぐ前に進める所が長く続く向き。同じなら中心の方へ
      var cx = cell % w, cz = (cell - cx) / w, bestDir = 0, bestScore = -1e9;
      for (var d = 0; d < 4; d++) {
        var run = runLen(cell, d), tvx = mcx - cx, tvz = mcz - cz, toward = 100 * (tvx * DX[d] + tvz * DZ[d]) / (Math.sqrt(tvx * tvx + tvz * tvz) || 1);
        var score = (run >= 7 ? 100000 : run * 1000) + (run >= 1 ? toward : -999);
        if (score > bestScore) { bestScore = score; bestDir = d; }
      }
      return bestDir;
    }
    // 第7期：固定の地図（周期表）は、スタートを決めて渡せる（opts.fixedStarts = [{x,z,dir},{x,z,dir}]）
    var fs0 = opts && opts.fixedStarts;
    if (fs0 && fs0.length === 2) { s0 = fs0[0].z * w + fs0[0].x; s1 = fs0[1].z * w + fs0[1].x; }
    var starts = fs0 && fs0.length === 2
      ? [{ x: fs0[0].x, z: fs0[0].z, dir: fs0[0].dir }, { x: fs0[1].x, z: fs0[1].z, dir: fs0[1].dir }]
      : [{ x: s0 % w, z: (s0 - s0 % w) / w, dir: pickDir(s0) }, { x: s1 % w, z: (s1 - s1 % w) / w, dir: pickDir(s1) }];

    /* ===== M06. 宝（宝石）の置き方（第6期）：地図のすべてのブロックから一様にランダム ===== */
    // 第5期までは「歩いて行ける所に隣り合うブロック」＝文字のふち（輪郭）のマスだけが候補で、ふちに偏っていた。
    // 第6期：高さ2以上のすべてのマス（文字の壁の中も）を同じ重みで候補にする。どのマスも掘れば届く。
    //   opts.gemPool === 'all' のときは床（高さ0〜1）も候補にする（World は床の宝石のマスを高さ2の出っぱりにするので、
    //   見た目で分かってしまう。既定は 'blocks'）。
    // 守ること：スタートとそのすぐ隣（8近傍）には置かない／スタートから平面距離 D 以上（短辺の30%→最小15%）／
    //   同じマスに2つ置かない／宝石どうし GEM_SEP マス以上（足りなければ外す）／
    //   1つのモード（どっちが はやい？）は、2つのスタートから宝石までの「掘って進む道のり」の差が小さい所だけ（公平）。
    var gemPool = opts && opts.gemPool === 'all' ? 'all' : 'blocks';
    function nearStart(c) {
      var cx = c % w, cz = (c - cx) / w;
      return [s0, s1].some(function (s) { var sx = s % w, sz = (s - sx) / w; return Math.abs(sx - cx) <= 1 && Math.abs(sz - cz) <= 1; });
    }
    var blockAll = [], anyCell = []; // 候補（高さ2以上のすべて。'all' なら床も）／ スタートのそば以外のすべて
    for (i = 0; i < n; i++) {
      if (nearStart(i)) continue;
      anyCell.push(i);
      if (gemPool === 'all' || heights[i] >= MIN_BLOCK_H) blockAll.push(i);
    }
    function minStartDist(c) { return Math.min(Math.sqrt(d2(c, s0)), Math.sqrt(d2(c, s1))); }
    var info = { D: 0, pct: 0, relaxed: false, dropped: false, candidates: 0, fallback: '', pool: gemPool, fair: null };
    function tryPool(pool, withDist) {
      if (!withDist) return pool.length >= count ? { list: pool, D: 0, pct: 0 } : null;
      for (var pc = D_START; pc >= D_MIN - 1e-9; pc -= D_STEP) {
        var D = short * pc, list = pool.filter(function (c) { return minStartDist(c) >= D; });
        if (list.length >= count) return { list: list, D: D, pct: Math.round(pc * 100) };
      }
      return null;
    }
    var r = tryPool(blockAll, true);
    if (r) { info.D = r.D; info.pct = r.pct; info.relaxed = r.pct < Math.round(D_START * 100); }
    else if ((r = tryPool(blockAll, false))) { info.dropped = true; info.fallback = 'distance-dropped'; }
    else if ((r = tryPool(anyCell, false))) { info.dropped = true; info.fallback = 'any-cell'; }
    else { r = { list: anyCell.length ? anyCell : [s0], D: 0, pct: 0 }; info.dropped = true; info.fallback = 'tiny-map'; }
    var chosen = r.list;
    // 公平さ（1つのモード）：2つのスタートからの道のり（歩く1・壊す1マスごとに DIG_COST）の差が小さい候補だけにする
    if (count === 1 && s0 !== s1) {
      var c0 = pathCost(heights, w, h, s0), c1 = pathCost(heights, w, h, s1);
      var relOf = function (c) { var a0 = c0[c], a1 = c1[c]; return Math.abs(a0 - a1) / Math.max(1, Math.min(a0, a1)); };
      var fair = null;
      for (var fr = 0; fr < FAIR_RATIOS.length && !fair; fr++) {
        var lim = FAIR_RATIOS[fr], f2 = chosen.filter(function (c) { var a0 = c0[c], a1 = c1[c]; return Math.abs(a0 - a1) <= Math.max(FAIR_TOL, lim * Math.min(a0, a1)); });
        if (f2.length >= Math.min(FAIR_MIN, chosen.length)) { fair = f2; info.fair = { ratio: lim, of: chosen.length, kept: f2.length }; }
      }
      if (!fair) { fair = chosen.slice().sort(function (p, q) { return relOf(p) - relOf(q) || p - q; }).slice(0, FAIR_MIN); info.fair = { ratio: 'best', of: chosen.length, kept: fair.length }; }
      chosen = fair;
    }
    info.candidates = chosen.length;
    // 一様にランダム：候補をランダムな順に見て、宝石どうしが近すぎない（GEM_SEP 未満）ものは後回し。足りなければ後回しから足す。
    var arr = chosen.slice(), picks = [], later = [], sep2 = GEM_SEP * GEM_SEP;
    for (i = 0; i < arr.length && picks.length < count; i++) {
      var j = i + Math.floor(rnd() * (arr.length - i)), tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
      var cc = arr[i], close = false;
      for (var q2 = 0; q2 < picks.length && !close; q2++) if (d2(cc, picks[q2]) < sep2) close = true;
      if (close) later.push(cc); else picks.push(cc);
    }
    while (picks.length < count && later.length) { picks.push(later.shift()); info.sepDropped = true; }
    var pickN = picks.length;
    var gems = count === 10 ? shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) : [Math.floor(rnd() * GEMS.length)];
    var tr = [];
    for (i = 0; i < pickN; i++) tr.push({ x: picks[i] % w, z: (picks[i] - picks[i] % w) / w, gem: gems[i] });
    return {
      w: w, h: h, heights: heights, colors: colors,
      treasure: tr[0], treasures: tr,
      starts: starts,
      placement: info,
      title: '', reading: '', picture: ''
    };
  }

  /* ===== M07. 画像 -> 地図（共通処理・fromCanvas・fromFile） ===== */
  // src: canvas か img。大きい画像でも半分ずつ縮めるので速い。
  function build(src, sw, sh, title, reading, opts) {
    if (!(sw > 0 && sh > 0)) throw new Error(KID_ERROR);
    var pic = shrink(src, sw, sh, PIC_LONG);
    var small = shrink(pic, pic.width, pic.height, 0, mapSize(sw, sh));
    var pw = small.width, ph = small.height;
    var rgba = small.getContext('2d').getImageData(0, 0, pw, ph).data;
    var map = analyze(rgba, pw, ph, darkest(src, sw, sh, pw, ph), !!(opts && opts.binary === true), opts);
    map.title = title; map.reading = reading;
    map.picture = pic.toDataURL('image/jpeg', 0.82);
    return map;
  }
  // 元画像（長辺2048まで）を見て、縮小後の各画素が受け持つ範囲の最も暗い輝度を求める。
  // 3x3 の近傍で2番目に暗い値を使い、写真の1画素だけの汚れは拾わない。
  function darkest(src, sw, sh, pw, ph) {
    var big = shrink(src, sw, sh, 2048), bw = big.width, bh = big.height;
    var d = big.getContext('2d').getImageData(0, 0, bw, bh).data;
    var lum = new Float32Array(bw * bh), i;
    for (i = 0; i < bw * bh; i++) {
      var a = d[i * 4 + 3] / 255;
      lum[i] = ((0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) * a + 255 * (1 - a)) / 255;
    }
    var out = new Float32Array(pw * ph);
    for (var pz = 0; pz < ph; pz++) {
      var z0 = Math.floor(pz * bh / ph), z1 = Math.max(z0 + 1, Math.floor((pz + 1) * bh / ph));
      for (var px = 0; px < pw; px++) {
        var x0 = Math.floor(px * bw / pw), x1 = Math.max(x0 + 1, Math.floor((px + 1) * bw / pw));
        var m1 = 1, m2 = 1;
        for (var z = z0; z < z1; z++) for (var x = x0; x < x1; x++) {
          var v = lum[z * bw + x];
          if (v < m1) { m2 = m1; m1 = v; } else if (v < m2) m2 = v;
        }
        out[pz * pw + px] = (z1 - z0) * (x1 - x0) > 1 ? m2 : m1;
      }
    }
    return out;
  }
  function fromCanvas(canvas, title, reading, opts) {
    return build(canvas, canvas.width, canvas.height, title || 'よみこんだ え', reading || 'よみこんだ え', opts);
  }
  function fromFile(file, opts) {
    return new Promise(function (resolve, reject) {
      var fail = function () { reject(new Error(KID_ERROR)); };
      if (!file || !file.size || (file.type && file.type.indexOf('image/') !== 0)) { fail(); return; }
      var url;
      try { url = URL.createObjectURL(file); } catch (e) { fail(); return; }
      var img = new Image();
      img.onload = function () {
        // 描画を一度ブラウザに返してから重い処理（固まった感じを減らす）
        setTimeout(function () {
          try {
            var m = build(img, img.naturalWidth, img.naturalHeight, 'よみこんだ え', 'よみこんだ え', opts);
            URL.revokeObjectURL(url);
            resolve(m);
          } catch (e) { URL.revokeObjectURL(url); fail(); }
        }, 0);
      };
      img.onerror = function () { URL.revokeObjectURL(url); fail(); };
      img.src = url;
    });
  }

  /* ===== M08. encode / decode（宝石の種類 gem も運ぶ） ===== */
  function toB64(u8) {
    var s = '', CH = 0x2000;
    for (var i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
    return btoa(s);
  }
  function fromB64(str) {
    var s = atob(str), u8 = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
    return u8;
  }
  function encode(map) {
    return {
      w: map.w, h: map.h,
      heights: toB64(map.heights), colors: toB64(map.colors),
      treasures: (map.treasures || [map.treasure]).map(function (t) { return { x: t.x, z: t.z, gem: t.gem | 0 }; }),
      starts: map.starts.map(function (s) { return { x: s.x, z: s.z, dir: s.dir }; }),
      title: map.title, reading: map.reading, picture: map.picture,
      theme: map.theme || ''   // 第7期：'cyber'（周期表）。ふつうの地図は ''
    };
  }
  function decode(o) {
    var m = {
      w: o.w, h: o.h, heights: fromB64(o.heights), colors: fromB64(o.colors),
      treasures: (o.treasures || [o.treasure]).map(function (t) { return { x: t.x, z: t.z, gem: t.gem | 0 }; }),
      starts: o.starts.map(function (s) { return { x: s.x, z: s.z, dir: s.dir }; }),
      title: o.title, reading: o.reading, picture: o.picture
    };
    m.treasure = m.treasures[0];
    if (o.theme) m.theme = String(o.theme);
    if (m.heights.length !== m.w * m.h || m.colors.length !== m.w * m.h * 3) throw new Error('map size mismatch');
    return m;
  }

  /* ===== M09. 見本の地図（字の見本は白黒だけ。周期表は色つきの固定地図） ===== */
  // kind: 'yoji'（四字熟語 50）・'kotowaza'（ことわざ 50）・'eigo'（英単語 12）・'rekishi'（れきし：歴史の人物 50）・'genso'（周期表 1）
  // 第7期：配列の順＝表示の順。yoji・kotowaza は reading の五十音順、rekishi は year（その人の代表的な年）の順。
  // lines：地図に描く字の行（無ければ title から作る。四字熟語は 2字x2行）。画数が多くて地図の解像度でつぶれる字は、
  //   ひらがな（読み）や画数の少ない字にする。ことわざは 2〜3行、1行6字まで。
  // meaning：言葉の意味（プレイ中の上の欄・ロード画面・結果画面に出す）。子どもに分かる短い文、全角40字くらいまで。
  // どれも mapgen7_test で「宝石10個が置ける・スタートから届く・部屋がつぶれない」を確かめたもの。
  var PRESETS = [
    // ----- 四字熟語（五十音順） -----
    { id: 'igudouon', kind: 'yoji', title: '異口同音', reading: 'いくどうおん', meaning: 'みんなが 口を そろえて おなじ ことを いう' },
    { id: 'ichigo', kind: 'yoji', title: '一期一会', reading: 'いちごいちえ', meaning: 'いちどきりの であいを たいせつに する' },
    { id: 'ichinichi', kind: 'yoji', title: '一日千秋', reading: 'いちじつせんしゅう', meaning: 'まちどおしくて 1日が とても ながく かんじる' },
    { id: 'ichizen', kind: 'yoji', title: '一日一善', reading: 'いちにちいちぜん', lines: ['一日', '一ぜん'], meaning: '1日に 1つ よい ことを しよう' },
    { id: 'ichibu', kind: 'yoji', title: '一部始終', reading: 'いちぶしじゅう', lines: ['一部', 'しじゅう'], meaning: 'はじめから おわりまで ぜんぶ' },
    { id: 'issho', kind: 'yoji', title: '一生懸命', reading: 'いっしょうけんめい', lines: ['一生', 'けん命'], meaning: 'ちからいっぱい がんばる こと' },
    { id: 'isshin', kind: 'yoji', title: '一心同体', reading: 'いっしんどうたい', meaning: 'みんなの こころが ひとつに なる こと' },
    { id: 'ishinfu', kind: 'yoji', title: '一心不乱', reading: 'いっしんふらん', meaning: 'ひとつの ことに むちゅうに なる こと' },
    { id: 'isseki', kind: 'yoji', title: '一石二鳥', reading: 'いっせきにちょう', lines: ['一石', '二ちょう'], meaning: '1つの ことで 2つの いい ことが ある' },
    { id: 'icchouisseki', kind: 'yoji', title: '一朝一夕', reading: 'いっちょういっせき', meaning: 'とても みじかい あいだ。「一朝一夕には できない」と つかう' },
    { id: 'icchou', kind: 'yoji', title: '一長一短', reading: 'いっちょういったん', meaning: 'よい ところも あれば よくない ところも ある' },
    { id: 'uou', kind: 'yoji', title: '右往左往', reading: 'うおうさおう', meaning: 'あわてて あっちへ こっちへ うろうろ する' },
    { id: 'onko', kind: 'yoji', title: '温故知新', reading: 'おんこちしん', meaning: 'むかしの ことを まなんで あたらしい ことを しる' },
    { id: 'kiki', kind: 'yoji', title: '危機一髪', reading: 'ききいっぱつ', lines: ['きき', '一ぱつ'], meaning: 'あと すこしで あぶない ところ だった' },
    { id: 'kishou', kind: 'yoji', title: '起承転結', reading: 'きしょうてんけつ', lines: ['きしょう', 'てんけつ'], meaning: 'おはなしの くみたて（はじめ・つづき・かわる・おわり）' },
    { id: 'kido', kind: 'yoji', title: '喜怒哀楽', reading: 'きどあいらく', lines: ['きど', 'あいらく'], meaning: 'よろこび・いかり・かなしみ・たのしみ の きもち' },
    { id: 'koumei', kind: 'yoji', title: '公明正大', reading: 'こうめいせいだい', meaning: 'かくしごとが なく ただしくて りっぱな こと' },
    { id: 'kokon', kind: 'yoji', title: '古今東西', reading: 'ここんとうざい', meaning: 'むかしから 今まで、どこの 国でも' },
    { id: 'gori', kind: 'yoji', title: '五里霧中', reading: 'ごりむちゅう', lines: ['五里', 'む中'], meaning: 'どうしたら いいか まったく わからない こと' },
    { id: 'jiga', kind: 'yoji', title: '自画自賛', reading: 'じがじさん', lines: ['自が', '自さん'], meaning: 'じぶんの ことを じぶんで ほめる こと' },
    { id: 'shikou', kind: 'yoji', title: '試行錯誤', reading: 'しこうさくご', lines: ['試行', 'さくご'], meaning: 'ためしたり しっぱい したりして やりかたを 見つける' },
    { id: 'jigou', kind: 'yoji', title: '自業自得', reading: 'じごうじとく', lines: ['自ごう', '自とく'], meaning: 'じぶんの した ことの けっかが じぶんに かえる' },
    { id: 'jucchu', kind: 'yoji', title: '十中八九', reading: 'じっちゅうはっく', meaning: 'ほとんど まちがいなく そうだ という こと' },
    { id: 'shiho', kind: 'yoji', title: '四方八方', reading: 'しほうはっぽう', meaning: 'あちらこちら すべての ほうこう' },
    { id: 'jiyu', kind: 'yoji', title: '自由自在', reading: 'じゆうじざい', meaning: 'じぶんの おもうとおりに なんでも できる' },
    { id: 'juunin', kind: 'yoji', title: '十人十色', reading: 'じゅうにんといろ', meaning: '人に よって すきなものや かんがえは ちがう' },
    { id: 'shunka', kind: 'yoji', title: '春夏秋冬', reading: 'しゅんかしゅうとう', lines: ['しゅんか', '秋冬'], meaning: 'はる・なつ・あき・ふゆ の 4つの きせつ' },
    { id: 'shiroku', kind: 'yoji', title: '四六時中', reading: 'しろくじちゅう', meaning: '1日じゅう いつでも ずっと' },
    { id: 'shinki', kind: 'yoji', title: '心機一転', reading: 'しんきいってん', lines: ['心き', '一てん'], meaning: 'きもちを 入れかえて あたらしく がんばる' },
    { id: 'shinshou', kind: 'yoji', title: '針小棒大', reading: 'しんしょうぼうだい', lines: ['針小', 'ぼう大'], meaning: '小さな ことを 大げさに いう こと' },
    { id: 'sensa', kind: 'yoji', title: '千差万別', reading: 'せんさばんべつ', meaning: 'いろいろな ものが あって みんな ちがう' },
    { id: 'zendai', kind: 'yoji', title: '前代未聞', reading: 'ぜんだいみもん', lines: ['前代', '未もん'], meaning: 'いままで きいた ことが ない めずらしい こと' },
    { id: 'taiki', kind: 'yoji', title: '大器晩成', reading: 'たいきばんせい', meaning: '大きな 人は じっくり 時間を かけて そだつ' },
    { id: 'daidou', kind: 'yoji', title: '大同小異', reading: 'だいどうしょうい', meaning: '小さな ちがいは あるが だいたい おなじ' },
    { id: 'tantou', kind: 'yoji', title: '単刀直入', reading: 'たんとうちょくにゅう', meaning: 'まわりくどく せず すぐに 大事な ことを いう' },
    { id: 'tekizai', kind: 'yoji', title: '適材適所', reading: 'てきざいてきしょ', lines: ['てき材', 'てき所'], meaning: 'その 人に あった やくわりを まかせる こと' },
    { id: 'tenka', kind: 'yoji', title: '天下一品', reading: 'てんかいっぴん', meaning: 'ほかに ないほど すばらしい もの' },
    { id: 'denkou', kind: 'yoji', title: '電光石火', reading: 'でんこうせっか', lines: ['でん光', '石火'], meaning: 'いなずまの ように とても すばやい こと' },
    { id: 'touzai', kind: 'yoji', title: '東西南北', reading: 'とうざいなんぼく', meaning: 'ひがし・にし・みなみ・きた の 4つの ほうがく' },
    { id: 'nisshin', kind: 'yoji', title: '日進月歩', reading: 'にっしんげっぽ', meaning: '日に日に どんどん すすんで よくなる' },
    { id: 'baji', kind: 'yoji', title: '馬耳東風', reading: 'ばじとうふう', lines: ['馬耳', '東ふう'], meaning: '人の いう ことを 気に せず ききながす こと' },
    { id: 'hanshin', kind: 'yoji', title: '半信半疑', reading: 'はんしんはんぎ', lines: ['半信', '半ぎ'], meaning: 'ほんとうか どうか まよって いる こと' },
    { id: 'hyappatsu', kind: 'yoji', title: '百発百中', reading: 'ひゃっぱつひゃくちゅう', meaning: 'ねらうと かならず あたる こと' },
    { id: 'hinkou', kind: 'yoji', title: '品行方正', reading: 'ひんこうほうせい', meaning: 'おこないが ただしくて きちんと している' },
    { id: 'mikka', kind: 'yoji', title: '三日坊主', reading: 'みっかぼうず', meaning: 'あきやすくて ながく つづかない こと' },
    { id: 'muga', kind: 'yoji', title: '無我夢中', reading: 'むがむちゅう', lines: ['む我', 'む中'], meaning: 'ほかの ことを わすれるほど むちゅうに なる' },
    { id: 'meimei', kind: 'yoji', title: '明明白白', reading: 'めいめいはくはく', meaning: 'とても はっきり していて うたがいが ない' },
    { id: 'yuumei', kind: 'yoji', title: '有名無実', reading: 'ゆうめいむじつ', lines: ['有名', 'む実'], meaning: '名前だけ りっぱで なかみが ない こと' },
    { id: 'yudan', kind: 'yoji', title: '油断大敵', reading: 'ゆだんたいてき', lines: ['油だん', '大てき'], meaning: 'ゆだんすると しっぱいする。気を つけよう' },
    { id: 'rinki', kind: 'yoji', title: '臨機応変', reading: 'りんきおうへん', lines: ['りんき', 'おう', 'へん'], meaning: 'その ときの ようすに あわせて うまく やる' },
    // ----- ことわざ（五十音順）：title は正しい形、lines は地図に描く形（ひらがなと 画数の少ない漢字。1行6字まで） -----
    { id: 'amadare', kind: 'kotowaza', title: '雨垂れ石を穿つ', reading: 'あまだれいしをうがつ', lines: ['あまだれ', '石を', 'うがつ'], meaning: '小さな ことでも つづければ 大きな ことが できる' },
    { id: 'anzuru', kind: 'kotowaza', title: '案ずるより産むが易し', reading: 'あんずるよりうむがやすし', lines: ['あんずるより', 'うむが', 'やすし'], meaning: 'しんぱい するより やってみると かんたん' },
    { id: 'ishinoue', kind: 'kotowaza', title: '石の上にも三年', reading: 'いしのうえにもさんねん', lines: ['石の上にも', '三年'], meaning: 'がまんして つづければ いつか うまく いく' },
    { id: 'ishibashi', kind: 'kotowaza', title: '石橋をたたいて渡る', reading: 'いしばしをたたいてわたる', lines: ['石ばしを', 'たたいて', 'わたる'], meaning: 'よく たしかめてから ようじんして する' },
    { id: 'isogaba', kind: 'kotowaza', title: 'いそがば まわれ', reading: 'いそがばまわれ', lines: ['いそがば', 'まわれ'], meaning: 'いそぐ ときほど あんぜんな みちを えらぼう' },
    { id: 'ichiwo', kind: 'kotowaza', title: '一を聞いて十を知る', reading: 'いちをきいてじゅうをしる', lines: ['一をきいて', '十をしる'], meaning: 'すこし きいただけで ぜんぶ わかる ほど かしこい' },
    { id: 'inumo', kind: 'kotowaza', title: '犬も歩けば棒に当たる', reading: 'いぬもあるけばぼうにあたる', lines: ['犬も', 'あるけば', 'ぼうにあたる'], meaning: 'なにか すると おもいがけない ことに であう' },
    { id: 'inonaka', kind: 'kotowaza', title: '井の中の蛙大海を知らず', reading: 'いのなかのかわずたいかいをしらず', lines: ['井の中の', 'かわず'], meaning: 'せまい ところに いて 広い せかいを しらない' },
    { id: 'umanomimi', kind: 'kotowaza', title: '馬の耳に念仏', reading: 'うまのみみにねんぶつ', lines: ['うまの耳に', 'ねんぶつ'], meaning: 'いくら いっても ききめが ない こと' },
    { id: 'ebi', kind: 'kotowaza', title: 'えびで鯛を釣る', reading: 'えびでたいをつる', lines: ['えびで', 'たいをつる'], meaning: '小さな ことで 大きな とくを する' },
    { id: 'oni', kind: 'kotowaza', title: '鬼に金棒', reading: 'おににかなぼう', lines: ['おにに', 'かなぼう'], meaning: 'つよい ものが もっと つよく なる' },
    { id: 'kaeru', kind: 'kotowaza', title: 'かえるの子はかえる', reading: 'かえるのこはかえる', lines: ['かえるの', '子は', 'かえる'], meaning: '子どもは おやに にて くる' },
    { id: 'kappa', kind: 'kotowaza', title: '河童の川流れ', reading: 'かっぱのかわながれ', lines: ['かっぱの', '川ながれ'], meaning: 'とくいな ことでも ゆだんすると しっぱい する' },
    { id: 'kahou', kind: 'kotowaza', title: '果報は寝て待て', reading: 'かほうはねてまて', lines: ['かほうは', 'ねてまて'], meaning: 'できる ことを したら あせらず まとう' },
    { id: 'kawaii', kind: 'kotowaza', title: 'かわいい子には旅をさせよ', reading: 'かわいいこにはたびをさせよ', lines: ['かわいい子', 'には', 'たびをさせよ'], meaning: '大切な 子ほど くろうを させて そだてよう' },
    { id: 'kuchi', kind: 'kotowaza', title: '口は災いの門', reading: 'くちはわざわいのかど', lines: ['口は', 'わざわいの', 'かど'], meaning: 'よけいな ことを いうと こまった ことに なる' },
    { id: 'keizoku', kind: 'kotowaza', title: '継続は力なり', reading: 'けいぞくはちからなり', lines: ['けいぞくは', '力なり'], meaning: 'つづける ことが ちからに なる' },
    { id: 'kouin', kind: 'kotowaza', title: '光陰矢のごとし', reading: 'こういんやのごとし', lines: ['こういん', '矢のごとし'], meaning: '月日が たつのは とても はやい' },
    { id: 'koubou', kind: 'kotowaza', title: '弘法も筆の誤り', reading: 'こうぼうもふでのあやまり', lines: ['こうぼうも', 'ふでの', 'あやまり'], meaning: 'じょうずな 人でも まちがえる ことが ある' },
    { id: 'korobanu', kind: 'kotowaza', title: '転ばぬ先の杖', reading: 'ころばぬさきのつえ', lines: ['ころばぬ', '先のつえ'], meaning: 'しっぱい しないように まえもって よういする' },
    { id: 'saru', kind: 'kotowaza', title: '猿も木から落ちる', reading: 'さるもきからおちる', lines: ['さるも', '木から', 'おちる'], meaning: '名人でも ときには しっぱい する' },
    { id: 'sannin', kind: 'kotowaza', title: '三人寄れば文殊の知恵', reading: 'さんにんよればもんじゅのちえ', lines: ['三人よれば', 'もんじゅの', 'ちえ'], meaning: '3人で かんがえれば よい ちえが うかぶ' },
    { id: 'shiranu', kind: 'kotowaza', title: '知らぬが仏', reading: 'しらぬがほとけ', lines: ['しらぬが', 'ほとけ'], meaning: 'しらなければ 気に せず おだやかで いられる' },
    { id: 'sukikoso', kind: 'kotowaza', title: '好きこそ物の上手なれ', reading: 'すきこそもののじょうずなれ', lines: ['すきこそ', 'ものの', '上手なれ'], meaning: 'すきな ことは どんどん じょうずに なる' },
    { id: 'sumeba', kind: 'kotowaza', title: '住めば都', reading: 'すめばみやこ', lines: ['すめば', 'みやこ'], meaning: 'すんで なれれば どこでも よい ところに なる' },
    { id: 'zenwa', kind: 'kotowaza', title: '善は急げ', reading: 'ぜんはいそげ', lines: ['ぜんは', 'いそげ'], meaning: 'よいと おもった ことは すぐに やろう' },
    { id: 'senri', kind: 'kotowaza', title: '千里の道も一歩から', reading: 'せんりのみちもいっぽから', lines: ['千りの', 'みちも', '一ぽから'], meaning: '大きな ことも 小さな 一歩から はじまる' },
    { id: 'sonae', kind: 'kotowaza', title: '備えあれば憂いなし', reading: 'そなえあればうれいなし', lines: ['そなえ', 'あれば', 'うれいなし'], meaning: 'じゅんびして おけば しんぱい いらない' },
    { id: 'daiwa', kind: 'kotowaza', title: '大は小をかねる', reading: 'だいはしょうをかねる', lines: ['大は小を', 'かねる'], meaning: '大きい ものは 小さい ものの かわりにも なる' },
    { id: 'tatsutori', kind: 'kotowaza', title: '立つ鳥跡を濁さず', reading: 'たつとりあとをにごさず', lines: ['立つとり', 'あとを', 'にごさず'], meaning: 'その ばしょを はなれる ときは きれいに しよう' },
    { id: 'tana', kind: 'kotowaza', title: '棚からぼたもち', reading: 'たなからぼたもち', lines: ['たなから', 'ぼたもち'], meaning: 'おもいがけず いい ことが ある' },
    { id: 'chirimo', kind: 'kotowaza', title: 'ちりも積もれば山となる', reading: 'ちりもつもればやまとなる', lines: ['ちりも', 'つもれば', '山となる'], meaning: '小さな ものも あつまれば 大きく なる' },
    { id: 'tsuki', kind: 'kotowaza', title: '月とすっぽん', reading: 'つきとすっぽん', lines: ['月と', 'すっぽん'], meaning: 'にて いるようで まったく ちがう こと' },
    { id: 'toudai', kind: 'kotowaza', title: '灯台下暗し', reading: 'とうだいもとくらし', lines: ['とうだい', 'もとくらし'], meaning: 'みぢかな ことほど 気が つかない' },
    { id: 'tokiwa', kind: 'kotowaza', title: '時は金なり', reading: 'ときはかねなり', lines: ['時は', '金なり'], meaning: '時間は お金と おなじくらい たいせつ' },
    { id: 'nasake', kind: 'kotowaza', title: '情けは人のためならず', reading: 'なさけはひとのためならず', lines: ['なさけは', '人の', 'ためならず'], meaning: '人に やさしく すると いつか じぶんに かえって くる' },
    { id: 'naseba', kind: 'kotowaza', title: 'なせば なる', reading: 'なせばなる', lines: ['なせば', 'なる'], meaning: 'やろうと すれば きっと できる' },
    { id: 'nanakorobi', kind: 'kotowaza', title: '七転び八起き', reading: 'ななころびやおき', lines: ['七ころび', '八おき'], meaning: 'なんど ころんでも また おきて がんばる' },
    { id: 'narau', kind: 'kotowaza', title: '習うより慣れよ', reading: 'ならうよりなれよ', lines: ['ならうより', 'なれよ'], meaning: 'おそわるより じぶんで やって なれよう' },
    { id: 'nikai', kind: 'kotowaza', title: '二階から目薬', reading: 'にかいからめぐすり', lines: ['二かいから', '目ぐすり'], meaning: 'おもうように いかず もどかしい こと' },
    { id: 'neko', kind: 'kotowaza', title: '猫に小判', reading: 'ねこにこばん', lines: ['ねこに', '小ばん'], meaning: 'ねうちが わからない 人には やくに たたない' },
    { id: 'nokori', kind: 'kotowaza', title: '残り物には福がある', reading: 'のこりものにはふくがある', lines: ['のこり', 'ものには', 'ふくがある'], meaning: 'さいごに のこった ものに いい ことが ある' },
    { id: 'hana', kind: 'kotowaza', title: '花より団子', reading: 'はなよりだんご', lines: ['花より', 'だんご'], meaning: '見て たのしむより やくに たつ ものが よい' },
    { id: 'hayaoki', kind: 'kotowaza', title: '早起きは三文の徳', reading: 'はやおきはさんもんのとく', lines: ['早おきは', '三文のとく'], meaning: 'はやおき すると いい ことが ある' },
    { id: 'hyakubun', kind: 'kotowaza', title: '百聞は一見にしかず', reading: 'ひゃくぶんはいっけんにしかず', lines: ['百ぶんは', '一見に', 'しかず'], meaning: 'なんども きくより 1回 見る ほうが よく わかる' },
    { id: 'hotoke', kind: 'kotowaza', title: '仏の顔も三度まで', reading: 'ほとけのかおもさんどまで', lines: ['ほとけの', 'かおも', '三どまで'], meaning: 'やさしい 人でも なんども されると おこる' },
    { id: 'mitsugo', kind: 'kotowaza', title: '三つ子の魂百まで', reading: 'みつごのたましいひゃくまで', lines: ['三つ子の', 'たましい', '百まで'], meaning: '小さい ころの せいかくは 大人に なっても かわらない' },
    { id: 'ryouyaku', kind: 'kotowaza', title: '良薬は口に苦し', reading: 'りょうやくはくちににがし', lines: ['りょうやくは', '口に', 'にがし'], meaning: 'ためになる ことばは きくのが つらい ことも ある' },
    { id: 'ron', kind: 'kotowaza', title: '論より証拠', reading: 'ろんよりしょうこ', lines: ['ろんより', 'しょうこ'], meaning: 'いろいろ いうより しょうこを 見せる ほうが よい' },
    { id: 'warau', kind: 'kotowaza', title: '笑う門には福来る', reading: 'わらうかどにはふくきたる', lines: ['わらう', 'かどには', 'ふくきたる'], meaning: 'いつも わらって いる 家には しあわせが くる' },
    // ----- 英単語：大文字。reading はカタカナ、meaning は ひらがな。閉じた部分のある字（A B D O P Q R）を含む短い単語 -----
    { id: 'cat', kind: 'eigo', title: 'CAT', reading: 'キャット', meaning: 'ねこ' },
    { id: 'dog', kind: 'eigo', title: 'DOG', reading: 'ドッグ', meaning: 'いぬ' },
    { id: 'star', kind: 'eigo', title: 'STAR', reading: 'スター', meaning: 'ほし' },
    { id: 'apple', kind: 'eigo', title: 'APPLE', reading: 'アップル', meaning: 'りんご' },
    { id: 'book', kind: 'eigo', title: 'BOOK', reading: 'ブック', meaning: 'ほん' },
    { id: 'moon', kind: 'eigo', title: 'MOON', reading: 'ムーン', meaning: 'つき' },
    { id: 'bird', kind: 'eigo', title: 'BIRD', reading: 'バード', meaning: 'とり' },
    { id: 'frog', kind: 'eigo', title: 'FROG', reading: 'フロッグ', meaning: 'かえる' },
    { id: 'boat', kind: 'eigo', title: 'BOAT', reading: 'ボート', meaning: 'ふね' },
    { id: 'happy', kind: 'eigo', title: 'HAPPY', reading: 'ハッピー', meaning: 'しあわせ' },
    { id: 'dream', kind: 'eigo', title: 'DREAM', reading: 'ドリーム', meaning: 'ゆめ' },
    { id: 'friend', kind: 'eigo', title: 'FRIEND', reading: 'フレンド', meaning: 'ともだち' },
    // ----- れきし（年の順）：教科書によく出る人物。title は名前（日本の人は漢字、海外の人はカタカナ）、reading はひらがな／カタカナ。
    // year：その人の代表的な年。meaning は「年＋したこと」（たたかいの言葉は使わず、したこと＝政治・文化・発明などで書く）。
    // 漢字の名前は地図ではつぶれるので、lines は ひらがな／カタカナの名前と 年（全角の数字。0・4・6・8・9 の輪が部屋になる）。
    { id: 'himiko', kind: 'rekishi', year: 239, title: '卑弥呼', reading: 'ひみこ', lines: ['ひみこ', '２３９'], meaning: '239年 中国に つかいを おくった くにの 女王' },
    { id: 'shotoku', kind: 'rekishi', year: 604, title: '聖徳太子', reading: 'しょうとくたいし', lines: ['しょうとく', 'たいし', '６０４'], meaning: '604年 十七条の憲法を つくった' },
    { id: 'imoko', kind: 'rekishi', year: 607, title: '小野妹子', reading: 'おののいもこ', lines: ['おのの', 'いもこ', '６０７'], meaning: '607年 つかいとして 中国（隋）に わたった' },
    { id: 'nakanooe', kind: 'rekishi', year: 645, title: '中大兄皇子', reading: 'なかのおおえのおうじ', lines: ['なかの', 'おおえの', 'おうじ', '６４５'], meaning: '645年 大化の改新で 新しい 政治を はじめた' },
    { id: 'shomu', kind: 'rekishi', year: 743, title: '聖武天皇', reading: 'しょうむてんのう', lines: ['しょうむ', 'てんのう', '７４３'], meaning: '743年 奈良の 大仏を つくる ことを きめた' },
    { id: 'ganjin', kind: 'rekishi', year: 753, title: '鑑真', reading: 'がんじん', lines: ['がんじん', '７５３'], meaning: '753年 中国から 日本に きて 仏教を つたえた' },
    { id: 'kanmu', kind: 'rekishi', year: 794, title: '桓武天皇', reading: 'かんむてんのう', lines: ['かんむ', 'てんのう', '７９４'], meaning: '794年 都を 平安京（京都）に うつした' },
    { id: 'michizane', kind: 'rekishi', year: 894, title: '菅原道真', reading: 'すがわらのみちざね', lines: ['すがわらの', 'みちざね', '８９４'], meaning: '894年 遣唐使を やめる ことを ていあんした' },
    { id: 'seisho', kind: 'rekishi', year: 1000, title: '清少納言', reading: 'せいしょうなごん', lines: ['せいしょう', 'なごん', '１０００'], meaning: '1000年ごろ 「まくらのそうし」を かいた' },
    { id: 'murasaki', kind: 'rekishi', year: 1008, title: '紫式部', reading: 'むらさきしきぶ', lines: ['むらさき', 'しきぶ', '１００８'], meaning: '1008年ごろ 「げんじものがたり」を かいた' },
    { id: 'michinaga', kind: 'rekishi', year: 1016, title: '藤原道長', reading: 'ふじわらのみちなが', lines: ['ふじわらの', 'みちなが', '１０１６'], meaning: '1016年 摂政に なり 政治の 中心に なった' },
    { id: 'kiyomori', kind: 'rekishi', year: 1167, title: '平清盛', reading: 'たいらのきよもり', lines: ['たいらの', 'きよもり', '１１６７'], meaning: '1167年 武士で はじめて 太政大臣に なった' },
    { id: 'yoritomo', kind: 'rekishi', year: 1192, title: '源頼朝', reading: 'みなもとのよりとも', lines: ['みなもとの', 'よりとも', '１１９２'], meaning: '1192年 将軍に なり 鎌倉幕府を ひらいた' },
    { id: 'takauji', kind: 'rekishi', year: 1338, title: '足利尊氏', reading: 'あしかがたかうじ', lines: ['あしかが', 'たかうじ', '１３３８'], meaning: '1338年 将軍に なり 室町幕府を ひらいた' },
    { id: 'yoshimitsu', kind: 'rekishi', year: 1397, title: '足利義満', reading: 'あしかがよしみつ', lines: ['あしかが', 'よしみつ', '１３９７'], meaning: '1397年 京都に 金閣を たてはじめた' },
    { id: 'yoshimasa', kind: 'rekishi', year: 1489, title: '足利義政', reading: 'あしかがよしまさ', lines: ['あしかが', 'よしまさ', '１４８９'], meaning: '1489年 京都に 銀閣を たてた' },
    { id: 'columbus', kind: 'rekishi', year: 1492, title: 'コロンブス', reading: 'コロンブス', lines: ['コロンブス', '１４９２'], meaning: '1492年 大西洋を わたって アメリカの 島に ついた' },
    { id: 'xavier', kind: 'rekishi', year: 1549, title: 'ザビエル', reading: 'ザビエル', lines: ['ザビエル', '１５４９'], meaning: '1549年 日本に キリスト教を つたえた' },
    { id: 'nobunaga', kind: 'rekishi', year: 1577, title: '織田信長', reading: 'おだのぶなが', lines: ['おだ', 'のぶなが', '１５７７'], meaning: '1577年 楽市・楽座で 商売を さかんに した' },
    { id: 'hideyoshi', kind: 'rekishi', year: 1590, title: '豊臣秀吉', reading: 'とよとみひでよし', lines: ['とよとみ', 'ひでよし', '１５９０'], meaning: '1590年 全国を 統一した' },
    { id: 'ieyasu', kind: 'rekishi', year: 1603, title: '徳川家康', reading: 'とくがわいえやす', lines: ['とくがわ', 'いえやす', '１６０３'], meaning: '1603年 将軍に なり 江戸幕府を ひらいた' },
    { id: 'galileo', kind: 'rekishi', year: 1609, title: 'ガリレオ', reading: 'ガリレオ', lines: ['ガリレオ', '１６０９'], meaning: '1609年 ぼうえんきょうで 月や 星を しらべた' },
    { id: 'iemitsu', kind: 'rekishi', year: 1635, title: '徳川家光', reading: 'とくがわいえみつ', lines: ['とくがわ', 'いえみつ', '１６３５'], meaning: '1635年 参勤交代の きまりを つくった' },
    { id: 'newton', kind: 'rekishi', year: 1687, title: 'ニュートン', reading: 'ニュートン', lines: ['ニュートン', '１６８７'], meaning: '1687年 「いんりょく」の きまりを 本に まとめた' },
    { id: 'basho', kind: 'rekishi', year: 1689, title: '松尾芭蕉', reading: 'まつおばしょう', lines: ['まつお', 'ばしょう', '１６８９'], meaning: '1689年 「おくのほそ道」の たびに でた' },
    { id: 'yoshimune', kind: 'rekishi', year: 1716, title: '徳川吉宗', reading: 'とくがわよしむね', lines: ['とくがわ', 'よしむね', '１７１６'], meaning: '1716年 将軍に なり 享保の改革を はじめた' },
    { id: 'genpaku', kind: 'rekishi', year: 1774, title: '杉田玄白', reading: 'すぎたげんぱく', lines: ['すぎた', 'げんぱく', '１７７４'], meaning: '1774年 オランダの 医学の 本を 「解体新書」に した' },
    { id: 'tadataka', kind: 'rekishi', year: 1800, title: '伊能忠敬', reading: 'いのうただたか', lines: ['いのう', 'ただたか', '１８００'], meaning: '1800年 日本じゅうを あるいて 地図を つくりはじめた' },
    { id: 'hokusai', kind: 'rekishi', year: 1831, title: '葛飾北斎', reading: 'かつしかほくさい', lines: ['かつしか', 'ほくさい', '１８３１'], meaning: '1831年ごろ 富士山の 絵を たくさん かいた' },
    { id: 'perry', kind: 'rekishi', year: 1853, title: 'ペリー', reading: 'ペリー', lines: ['ペリー', '１８５３'], meaning: '1853年 浦賀に 来て 日本に 開国を もとめた' },
    { id: 'nightingale', kind: 'rekishi', year: 1860, title: 'ナイチンゲール', reading: 'ナイチンゲール', lines: ['ナイチン', 'ゲール', '１８６０'], meaning: '1860年 看護師を そだてる 学校を つくった' },
    { id: 'lincoln', kind: 'rekishi', year: 1863, title: 'リンカーン', reading: 'リンカーン', lines: ['リンカーン', '１８６３'], meaning: '1863年 どれい解放宣言を 出した' },
    { id: 'ryoma', kind: 'rekishi', year: 1866, title: '坂本龍馬', reading: 'さかもとりょうま', lines: ['さかもと', 'りょうま', '１８６６'], meaning: '1866年 薩摩藩と 長州藩が 手を むすぶ なかだちを した' },
    { id: 'yukichi', kind: 'rekishi', year: 1872, title: '福沢諭吉', reading: 'ふくざわゆきち', lines: ['ふくざわ', 'ゆきち', '１８７２'], meaning: '1872年 「学問のすすめ」を かいた' },
    { id: 'eiichi', kind: 'rekishi', year: 1873, title: '渋沢栄一', reading: 'しぶさわえいいち', lines: ['しぶさわ', 'えいいち', '１８７３'], meaning: '1873年 日本で はじめての 銀行を つくった' },
    { id: 'edison', kind: 'rekishi', year: 1879, title: 'エジソン', reading: 'エジソン', lines: ['エジソン', '１８７９'], meaning: '1879年 ながく ひかる 電球を つくった' },
    { id: 'hirobumi', kind: 'rekishi', year: 1885, title: '伊藤博文', reading: 'いとうひろぶみ', lines: ['いとう', 'ひろぶみ', '１８８５'], meaning: '1885年 はじめての 内閣総理大臣に なった' },
    { id: 'kitasato', kind: 'rekishi', year: 1890, title: '北里柴三郎', reading: 'きたざとしばさぶろう', lines: ['きたざと', 'しばさぶろう', '１８９０'], meaning: '1890年 はしょうふうの ちりょうほうを 見つけた' },
    { id: 'ichiyo', kind: 'rekishi', year: 1895, title: '樋口一葉', reading: 'ひぐちいちよう', lines: ['ひぐち', 'いちよう', '１８９５'], meaning: '1895年 小説「たけくらべ」を かいた' },
    { id: 'curie', kind: 'rekishi', year: 1898, title: 'キュリー', reading: 'キュリー', lines: ['キュリー', '１８９８'], meaning: '1898年 ラジウムを 見つけた' },
    { id: 'umeko', kind: 'rekishi', year: 1900, title: '津田梅子', reading: 'つだうめこ', lines: ['つだ', 'うめこ', '１９００'], meaning: '1900年 女子の ための 英語の 学校を つくった' },
    { id: 'akiko', kind: 'rekishi', year: 1901, title: '与謝野晶子', reading: 'よさのあきこ', lines: ['よさの', 'あきこ', '１９０１'], meaning: '1901年 歌集「みだれ髪」を 出した' },
    { id: 'wright', kind: 'rekishi', year: 1903, title: 'ライト兄弟', reading: 'ライトきょうだい', lines: ['ライト', 'きょうだい', '１９０３'], meaning: '1903年 はじめて ひこうきで 空を とんだ' },
    { id: 'soseki', kind: 'rekishi', year: 1905, title: '夏目漱石', reading: 'なつめそうせき', lines: ['なつめ', 'そうせき', '１９０５'], meaning: '1905年 「吾輩は猫である」を かきはじめた' },
    { id: 'einstein', kind: 'rekishi', year: 1905, title: 'アインシュタイン', reading: 'アインシュタイン', lines: ['アイン', 'シュタイン', '１９０５'], meaning: '1905年 「相対性理論」を 発表した' },
    { id: 'noguchi', kind: 'rekishi', year: 1918, title: '野口英世', reading: 'のぐちひでよ', lines: ['のぐち', 'ひでよ', '１９１８'], meaning: '1918年 南アメリカで おうねつびょうを しらべた' },
    { id: 'kenji', kind: 'rekishi', year: 1924, title: '宮沢賢治', reading: 'みやざわけんじ', lines: ['みやざわ', 'けんじ', '１９２４'], meaning: '1924年 はじめての どうわの 本を だした' },
    { id: 'yukawa', kind: 'rekishi', year: 1949, title: '湯川秀樹', reading: 'ゆかわひでき', lines: ['ゆかわ', 'ひでき', '１９４９'], meaning: '1949年 日本人で はじめて ノーベル賞を うけた' },
    { id: 'tezuka', kind: 'rekishi', year: 1952, title: '手塚治虫', reading: 'てづかおさむ', lines: ['てづか', 'おさむ', '１９５２'], meaning: '1952年 まんが「鉄腕アトム」を かきはじめた' },
    { id: 'armstrong', kind: 'rekishi', year: 1969, title: 'アームストロング', reading: 'アームストロング', lines: ['アーム', 'ストロング', '１９６９'], meaning: '1969年 はじめて 月の 上を あるいた' },
    // ----- げんそ（第7期）：元素の周期表（H〜Ca の 20個）。字ではなく、固定の地図（M09b）を作る -----
    { id: 'genso-shuki', kind: 'genso', theme: 'cyber', title: '元素の周期表', reading: 'げんそのしゅうきひょう', meaning: 'すいへーりーべー ぼくのふね… 水素から カルシウムまでの 20の げんそ' }
  ];
  // 字の形はフォントで描く。この PC（Windows：游ゴシック など）と iPad（ヒラギノ）で形・太さが違うので、
  // 1) 一般的なフォントの並びを使い、2) 描いたあとに線の太さを測って、決まった太さ（地図の画素で STROKE_PX）にそろえる。
  var FONT_JA = "'Hiragino Sans','Hiragino Kaku Gothic ProN','Yu Gothic','YuGothic','Meiryo','Noto Sans JP',sans-serif";
  var FONT_EN = "'Helvetica Neue','Arial','Hiragino Sans','Yu Gothic',sans-serif"; // iPad=Helvetica Neue Bold、Windows=Arial Bold（どちらにもある形に近いもの）
  var STROKE_PX = 2.6;       // 字の線の太さの目標（地図の画素。1画素=2マス）。字が小さいときは 1em の STROKE_EM 倍まで細く
  var STROKE_EM = 0.085, STROKE_MIN = 1.8;
  var STROKE_MAX_ADD = 1.4;  // 太らせる量の上限（地図の画素）。太らせすぎると小さな部屋がつぶれる
  var STROKE_MAX_CUT = 1.2;  // 細くする量の上限（地図の画素）
  var TEXT_ASPECT = 2.2;     // 絵の縦横比の上限（細長すぎる地図にしない。足りない所は白い余白）
  var SCALE = 10;            // 見本の絵：地図の1画素 = 絵の10px

  function charsOf(str) { return Array.from ? Array.from(str) : str.split(''); }
  function textLines(def) {
    if (def.lines) return def.lines.slice();
    var t = def.title.replace(/\s+/g, '');
    if (def.kind === 'yoji' && t.length === 4) return [t.slice(0, 2), t.slice(2)];
    return [t];
  }
  // 線の太さの目安：黒い画素の数 A と、ふちの画素の数 P から 2A/P（細長い線ならほぼ線の幅）
  function strokeWidth(g, w, h) {
    var d = g.getImageData(0, 0, w, h).data, A = 0, P = 0, x, z;
    function blk(xx, zz) { return xx >= 0 && zz >= 0 && xx < w && zz < h && d[(zz * w + xx) * 4] < 128; }
    for (z = 0; z < h; z++) for (x = 0; x < w; x++) {
      if (!blk(x, z)) continue;
      A++;
      if (!blk(x - 1, z) || !blk(x + 1, z) || !blk(x, z - 1) || !blk(x, z + 1)) P++;
    }
    return P ? 2 * A / P : 0;
  }
  // 字の見本（四字熟語・ことわざ・英単語）：行の数と字の数に合わせて大きさを決める
  function textLayout(def) {
    var lines = textLines(def), en = def.kind === 'eigo', font = (en ? api._fontEn : api._fontJa) || (en ? FONT_EN : FONT_JA); // _font*：テストで別のフォントを試す
    var meas = newCanvas(8, 8).getContext('2d'), EM = 100, i, k;
    meas.font = '900 ' + EM + 'px ' + font;
    var adv = en ? 0.12 : 1.0, lh = en ? 1.15 : 1.0;    // 英字は字幅＋すきま、漢字・かなは 1em のます目（字の大きさは 0.82em）
    var rows = lines.map(function (ln) {
      var cs = charsOf(ln), xs = [], wsum = 0;
      for (k = 0; k < cs.length; k++) {
        var cw = en ? meas.measureText(cs[k]).width / EM + adv : adv;
        xs.push(wsum + cw / 2); wsum += cw;
      }
      return { chars: cs, xs: xs, w: wsum };
    });
    var cw0 = 0; for (i = 0; i < rows.length; i++) cw0 = Math.max(cw0, rows[i].w);
    var pad = en ? 0.3 : 0.0;                             // 字のまわりの余白（em）。スタートを置く床
    var W = cw0 + pad * 2, H = rows.length * lh + pad * 2;
    if (W / H > TEXT_ASPECT) H = W / TEXT_ASPECT;         // 細長すぎるときは上下に余白
    if (H / W > TEXT_ASPECT) W = H / TEXT_ASPECT;
    var ms = mapSize(W * 1000, H * 1000);                 // 地図の画素（面積 MAX_AREA 以下）
    var em = SCALE * ms.w / W;                            // 絵の 1em の px
    return { rows: rows, font: font, en: en, lh: lh, W: W, H: H, em: em, cw: Math.round(W * em), ch: Math.round(H * em) };
  }
  function drawText(def, info) {
    var L = textLayout(def), c = newCanvas(L.cw, L.ch), g = c.getContext('2d');
    var size = L.em * (L.en ? 1 : 0.82), top = (L.ch - L.rows.length * L.lh * L.em) / 2;
    function each(fn) {
      L.rows.forEach(function (row, r) {
        var left = (L.cw - row.w * L.em) / 2, cz = top + (r + 0.5) * L.lh * L.em + L.em * 0.02;
        row.chars.forEach(function (ch, k) { fn(ch, left + row.xs[k] * L.em, cz); });
      });
    }
    function paint(extra) {
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.font = '900 ' + size + 'px ' + L.font;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      g.fillStyle = '#000'; g.strokeStyle = '#000';
      each(function (ch, x, z) { g.fillText(ch, x, z); if (extra > 0.5) { g.lineWidth = extra; g.strokeText(ch, x, z); } });
      if (extra < -0.5) { g.strokeStyle = '#fff'; g.lineWidth = -extra; each(function (ch, x, z) { g.strokeText(ch, x, z); }); } // 白でなぞって細くする
    }
    paint(0);
    var sw0 = strokeWidth(g, c.width, c.height), target = Math.max(STROKE_MIN * SCALE, Math.min(STROKE_PX * SCALE, L.em * STROKE_EM));
    var lo = -STROKE_MAX_CUT * SCALE, hi = STROKE_MAX_ADD * SCALE;
    var extra = Math.max(lo, Math.min(hi, target - sw0));
    if (Math.abs(extra) > 0.5) {
      paint(extra);
      // もう1回：太さの変わり方（傾き）から直す（フォントによって、なぞった量どおりに変わらないため）
      var sw1 = strokeWidth(g, c.width, c.height), slope = (sw1 - sw0) / extra;
      if (Math.abs(sw1 - target) > 0.15 * SCALE && slope > 0.2) {
        var e2 = Math.max(lo, Math.min(hi, extra + (target - sw1) / slope));
        if (Math.abs(e2 - extra) > 0.5) { extra = e2; paint(extra); }
      }
    }
    if (info) { info.stroke0 = sw0 / SCALE; info.extra = extra / SCALE; info.stroke = strokeWidth(g, c.width, c.height) / SCALE; info.cw = c.width; info.ch = c.height; info.lines = L.rows.map(function (r) { return r.chars.join(''); }); }
    return c;
  }

  function findPreset(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i];
    return PRESETS[0];
  }
  /* ===== M09b. 周期表の固定地図（第7期 'genso'） ===== */
  // 18列 x 7行のます目。1ます = GS_PX x GS_PZ マス（まわりの 1マスは方眼の線＝床）。元素のあるます（H〜Ca の 20個）は
  // 高さ GS_TILE_H のタイルで、その上に元素記号を 5x7 のドット文字で浮き彫り（高さ GS_SYM_H）にする。
  // 周期表に元素がある所（4周期の3〜18列と 5〜7周期）は高さ1の「空きのます」（床と同じ高さ。うすい紺）。
  // 周期表にもともと何もない所（1周期の2〜17列、2・3周期の3〜12列）と まわりは高さ0の低い溝（暗い紺）。
  // 色はサイバー：暗い紺の地面、青緑のタイル、文字は 金属＝シアン・非金属＝緑・貴ガス＝白、方眼の線は暗いシアン。
  var GS_COLS = 18, GS_ROWS = 7, GS_PX = 14, GS_PZ = 12, GS_MARGIN = 4, GS_TILE_H = 2, GS_SYM_H = 6;
  // [記号, 周期(行), 族(列), 種類 m=金属 n=非金属 g=貴ガス]
  var ELEMENTS = [
    ['H', 1, 1, 'n'], ['He', 1, 18, 'g'],
    ['Li', 2, 1, 'm'], ['Be', 2, 2, 'm'], ['B', 2, 13, 'n'], ['C', 2, 14, 'n'], ['N', 2, 15, 'n'], ['O', 2, 16, 'n'], ['F', 2, 17, 'n'], ['Ne', 2, 18, 'g'],
    ['Na', 3, 1, 'm'], ['Mg', 3, 2, 'm'], ['Al', 3, 13, 'm'], ['Si', 3, 14, 'n'], ['P', 3, 15, 'n'], ['S', 3, 16, 'n'], ['Cl', 3, 17, 'n'], ['Ar', 3, 18, 'g'],
    ['K', 4, 1, 'm'], ['Ca', 4, 2, 'm']
  ];
  // 5x7 のドット文字（上の行から。'#' が浮き彫り）
  var GLYPH = {
    H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
    L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
    B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
    C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'],
    N: ['#...#', '##..#', '##..#', '#.#.#', '#..##', '#..##', '#...#'],
    O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
    F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
    M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
    A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
    S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
    P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
    K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
    e: ['.....', '.....', '.###.', '#...#', '#####', '#....', '.###.'],
    i: ['..#..', '.....', '.##..', '..#..', '..#..', '..#..', '.###.'],
    a: ['.....', '.....', '.###.', '....#', '.####', '#...#', '.####'],
    g: ['.....', '.####', '#...#', '#...#', '.####', '....#', '.###.'],
    l: ['.##..', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
    r: ['.....', '.....', '#.##.', '##..#', '#....', '#....', '#....']
  };
  var GS_COL = {
    ground: [8, 18, 42],      // 低い溝・まわり（暗い紺）
    grid: [22, 74, 108],      // 方眼の線（暗いシアン）
    slot: [16, 32, 66],       // 空きのます（少し明るい紺）
    tile: [14, 74, 92],       // 元素のタイル（青緑）
    rim: [24, 110, 132],      // タイルのふち（明るい青緑）
    m: [64, 232, 255],        // 金属の記号：シアン
    n: [96, 255, 156],        // 非金属の記号：緑
    g: [236, 250, 255]        // 貴ガスの記号：白
  };
  // その周期表のますに、本物の周期表で元素があるか
  function gsExists(row, col) {
    if (row === 1) return col === 1 || col === 18;
    if (row <= 3) return col <= 2 || col >= 13;
    return true;
  }
  // 周期表の地図の高さと色（Uint8Array）
  function gensoCells() {
    var w = GS_MARGIN * 2 + GS_COLS * GS_PX + 1, h = GS_MARGIN * 2 + GS_ROWS * GS_PZ + 1, n = w * h;
    var heights = new Uint8Array(n), colors = new Uint8Array(n * 3), i, x, z, r, c;
    function put(px, pz, hh, col) { var k = pz * w + px; heights[k] = hh; colors[k * 3] = col[0]; colors[k * 3 + 1] = col[1]; colors[k * 3 + 2] = col[2]; }
    for (z = 0; z < h; z++) for (x = 0; x < w; x++) {
      // 方眼の線：周期表のますの区切りを、地図全体に（まわりの余白にも）のばす
      var gx = ((x - GS_MARGIN) % GS_PX + GS_PX) % GS_PX === 0, gz = ((z - GS_MARGIN) % GS_PZ + GS_PZ) % GS_PZ === 0;
      put(x, z, 0, (gx || gz) ? GS_COL.grid : GS_COL.ground);
    }
    var byPos = {}; ELEMENTS.forEach(function (e) { byPos[e[1] + ',' + e[2]] = e; });
    for (r = 1; r <= GS_ROWS; r++) for (c = 1; c <= GS_COLS; c++) {
      var x0 = GS_MARGIN + (c - 1) * GS_PX + 1, z0 = GS_MARGIN + (r - 1) * GS_PZ + 1, tw = GS_PX - 1, th = GS_PZ - 1, el = byPos[r + ',' + c];
      if (!el) {
        if (gsExists(r, c)) for (z = 0; z < th; z++) for (x = 0; x < tw; x++) put(x0 + x, z0 + z, 1, GS_COL.slot);
        continue;
      }
      for (z = 0; z < th; z++) for (x = 0; x < tw; x++) put(x0 + x, z0 + z, GS_TILE_H, (x === 0 || z === 0 || x === tw - 1 || z === th - 1) ? GS_COL.rim : GS_COL.tile);
      // 元素記号：5x7 の字を 1マスずつ。2字なら 1マスあける
      var sym = el[0], gw = sym.length * 5 + (sym.length - 1), sx = x0 + Math.floor((tw - gw) / 2), sz = z0 + Math.floor((th - 7) / 2);
      for (var k = 0; k < sym.length; k++) {
        var gl = GLYPH[sym.charAt(k)];
        for (z = 0; z < 7; z++) for (x = 0; x < 5; x++) if (gl[z].charAt(x) === '#') put(sx + k * 6 + x, sz + z, GS_SYM_H, GS_COL[el[3]]);
      }
    }
    return { w: w, h: h, heights: heights, colors: colors };
  }
  // 周期表の絵（地図の色を 1マス = s px で描く。カードの小さな絵・みつけた！画面用）
  function gensoCanvas(s) {
    var g0 = gensoCells(), c = newCanvas(g0.w * s, g0.h * s), g = c.getContext('2d'), img = g.createImageData(g0.w, g0.h), d = img.data;
    for (var i = 0; i < g0.w * g0.h; i++) { d[i * 4] = g0.colors[i * 3]; d[i * 4 + 1] = g0.colors[i * 3 + 1]; d[i * 4 + 2] = g0.colors[i * 3 + 2]; d[i * 4 + 3] = 255; }
    var t = newCanvas(g0.w, g0.h); t.getContext('2d').putImageData(img, 0, 0);
    g.imageSmoothingEnabled = false; g.drawImage(t, 0, 0, c.width, c.height);
    return c;
  }
  function fromGenso(def, opts) {
    var g0 = gensoCells(), o = {}; if (opts) for (var key in opts) o[key] = opts[key];
    // スタート：まん中の列（10列）の左の方眼の線の上。上（1周期の H と He の間の空き）から南向き、下（6周期）から北向き。
    // 2つのスタートのまん中の線が 3周期と4周期の境目なので、どちらからも同じくらいの道のりの元素タイルが多い（公平）。
    var cx = GS_MARGIN + 9 * GS_PX, zTop = GS_MARGIN + Math.floor(GS_PZ / 2), zBot = GS_MARGIN + 5 * GS_PZ + Math.floor(GS_PZ / 2);
    o.fixedStarts = [{ x: cx, z: zTop, dir: 2 }, { x: cx, z: zBot, dir: 0 }];
    var map = analyzeCells(g0.heights, g0.colors, g0.w, g0.h, o);
    map.title = def.title; map.reading = def.reading; map.theme = 'cyber';
    map.picture = gensoCanvas(2).toDataURL('image/jpeg', 0.85);
    return map;
  }

  // 見本の元の絵（canvas）。確認用にも使う。周期表は地図の色の絵。
  function presetCanvas(id) {
    var def = findPreset(id);
    if (def.kind === 'genso') return gensoCanvas(2);
    return drawText(def);
  }
  function fromPreset(id, opts) {
    var def = findPreset(id);
    if (def.kind === 'genso') return fromGenso(def, opts);
    // 見本は常に白黒（高さ0の白と高さ10の黒だけ）。字や線のふちの灰色の小さな段を作らない。
    var o = {}; if (opts) for (var key in opts) o[key] = opts[key];
    o.binary = true;
    return fromCanvas(presetCanvas(def.id), def.title, def.reading, o);
  }
  // 第6期：連戦の順番。kind の見本から n 個を重ならずにランダムに選んで id の配列を返す。
  // 足りなければ一巡ごとに並べ直して足す（一巡の切れ目で同じものが続かないようにする）。kind が 'all' なら全部から。
  // rand：0〜1 の乱数の関数（省略すると MapGen._rand）
  function pickSeries(kind, n, rand) {
    var r = typeof rand === 'function' ? rand : rnd;
    var pool = PRESETS.filter(function (p) { return kind === 'all' || p.kind === kind; }).map(function (p) { return p.id; });
    n = Math.max(0, Math.floor(+n || 0));
    var out = [];
    if (!pool.length) return out;
    while (out.length < n) {
      var a = pool.slice();
      for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
      if (out.length && a.length > 1 && a[0] === out[out.length - 1]) { var t2 = a[0]; a[0] = a[a.length - 1]; a[a.length - 1] = t2; }
      for (var k = 0; k < a.length && out.length < n; k++) out.push(a[k]);
    }
    return out;
  }

  /* ===== M10. 公開 ===== */
  var api = window.MapGen = {
    GEMS: GEMS,
    _rand: Math.random,   // テスト用：差し替えて種を固定できる
    // 見本の一覧（配列の順＝表示の順）。{id,title,reading,kind,meaning} ＋ rekishi は year、genso は theme:'cyber'
    presets: PRESETS.map(function (p) {
      var o = { id: p.id, title: p.title, reading: p.reading, kind: p.kind, meaning: p.meaning };
      if (p.year !== undefined) o.year = p.year;
      if (p.theme) o.theme = p.theme;
      return o;
    }),
    KINDS: ['yoji', 'kotowaza', 'eigo', 'rekishi', 'genso'],
    pickSeries: pickSeries,
    _textInfo: function (id) { var info = {}, def = findPreset(id); if (def.kind === 'genso') return { stroke0: 0, extra: 0, stroke: 0, lines: ['周期表'] }; drawText(def, info); return info; }, // テスト用：字の線の太さなど
    _elements: ELEMENTS.map(function (e) { return { sym: e[0], row: e[1], col: e[2], type: e[3] }; }), // テスト用：周期表の元素の位置
    _genso: { cols: GS_COLS, rows: GS_ROWS, px: GS_PX, pz: GS_PZ, margin: GS_MARGIN, tileH: GS_TILE_H, symH: GS_SYM_H },
    fromPreset: fromPreset,
    presetCanvas: presetCanvas,
    fromFile: fromFile,
    fromCanvas: fromCanvas,
    encode: encode,
    decode: decode
  };
  api.PRESETS = api.presets; // 第7期：仕様の名前（MapGen.PRESETS）でも同じ一覧を読める
})();
