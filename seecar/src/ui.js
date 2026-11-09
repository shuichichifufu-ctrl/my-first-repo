// ui.js : 「見つけて！PixSee v12.0」の画面と操作。7ステート（boot・title・setting・play・ending・total・quit）、ボタン、モーダル、カウントダウン、
// 獲得宣言、擬音、ソナー、スワイプ、上の帯（ことばの いみ）、連戦（1・3・5・10かい）、そら視点の 安全な四角（World.setSafeArea）、全体の配線。
// 公開するのは window.App だけ。World / MapGen / Net / Sfx / SeekerModel が無くても落ちないよう、すべて call() 経由で呼ぶ。
(function () {
  'use strict';

  /* ===== U01. 定数と小さな道具 ===== */
  var VERSION = 'v12.0';
  var INK = '#2b2f3a';
  // 視点の名前（ボタンには いまの視点の名前を出す）。第6期は 3つ（0 おいかけ／1 みわたし／2 そら）。
  // World.CAMERAS が あれば その順（古い World の 4つ ['め',…] でも うごく）
  var CAM_FALLBACK = ['おいかけ', 'みわたし', 'そら'];
  function camNames() { var c = prop('World', 'CAMERAS'); return (c && c.length) ? c : CAM_FALLBACK; }
  function chaseCam() { var i = camNames().indexOf('おいかけ'); return i >= 0 ? i : 0; }
  function miwaCam() { var i = camNames().indexOf('みわたし'); return i >= 0 ? i : Math.min(1, camNames().length - 1); }
  var SERIES_NS = [1, 3, 5, 10];                        // 連戦の かいすう
  var LEVELS = ['easy', 'normal', 'hard'];
  var LEVEL_NAME = { easy: 'やさしい', normal: 'ふつう', hard: 'むずかしい' };
  var SPEEDS = ['fast', 'normal', 'slow'];               // はやい（×1.5）／ふつう（×1.25）／ゆっくり（×1.0 ＝ v9 の速さ）
  var SPEED_NAME = { fast: 'はやい', normal: 'ふつう', slow: 'ゆっくり' };
  var KIND_NAME = { race: 'どっちが はやい？', count: 'どっちが おおい？', solo: 'ひとりで れんしゅう' };
  var OPP_NAME = { cpu: 'コンピューター', net: 'ともだち' };
  var DEFAULT_ERR = 'つながらなかったよ。ばんごうを たしかめてね';
  var COUNT_SEC = 600;        // どっちが おおい？ の じかん（10ぷん）
  var SONAR_R = 10;           // ソナーの はんけい（ブロック）
  var SONAR_FAR = 200;        // 円の外の宝の方向を しらべる はんけい
  var CD_STEP = 1.0;          // カウントダウン「3」「2」「1」の ながさ（秒）
  var CD_GO = 0.8;            // 「GO!」の ながさ（秒）
  var ANN_SEC = 3.5;          // 獲得宣言の ながさ（秒）
  var ANN_FAILSAFE = 6.0;     // クライアント：ホストの resume が来なくても ここで解く（秒）
  var READY_FAILSAFE = 10000; // ホスト：クライアントの ready が来なくても カウントダウンを始める（ミリ秒）
  // 曲（Sfx.PLAY_TRACKS が無いときの控え）。既定は わくわく。タイトル・せってい・プレイで 同じ曲（settings.bgm）
  var TRACKS_FALLBACK = [{ name: 'wakuwaku', label: 'わくわく' }, { name: 'genki', label: 'げんき' }, { name: 'kakkoii', label: 'かっこいい' }, { name: 'shissou', label: 'しっそう' },
    { name: 'yukai', label: 'ゆかい' }, { name: 'nonbiri', label: 'のんびり' }, { name: 'iyashi', label: 'いやし' }];
  // スワイプの感度：ステージの横幅の 1/3 を なぞると 90度（＝ 横幅いっぱいで 270度）。
  // World.swipeTurn(dx) は「dx × SWIPE_GAIN（ラジアン）」回すので、UI で倍率を掛ける（SWIPE_GAIN は world.js では π）
  var SWIPE_TURN_PER_WIDTH = Math.PI * 1.5;
  var SWIPE_START = 1.2;      // なぞり始めの しきい値（cqmin）。これより小さい ゆれは 無視
  var MAP_KINDS = [            // ちずの種類（見出し・タブの順）。第6期：イラストを なくし れきし を たした
    { kind: 'yoji', name: 'よじじゅくご' }, { kind: 'kotowaza', name: 'ことわざ' }, { kind: 'eigo', name: 'えいご' }, { kind: 'rekishi', name: 'れきし' }, { kind: 'genso', name: 'げんそ' }];
  var ONO_TEXT = { jump: 'ビョーン！', drill: 'ゴゴゴゴゴ', bump: 'ガン！', 'break': 'ガラッ' };
  var doc = document;

  function $(id) { return doc.getElementById(id); }
  function call(obj, name) {
    var o = window[obj];
    if (o && typeof o[name] === 'function') {
      try { return o[name].apply(o, Array.prototype.slice.call(arguments, 2)); }
      catch (e) { try { console.warn(obj + '.' + name + ' failed', e); } catch (_) {} }
    }
    return undefined;
  }
  function prop(obj, name) { var o = window[obj]; return o ? o[name] : undefined; }
  function hasFn(obj, name) { var o = window[obj]; return !!(o && typeof o[name] === 'function'); }
  function sfx(name) { call('Sfx', 'play', name); }
  function unlock() { call('Sfx', 'unlock'); }
  function num(v) { return Math.max(0, Math.floor(+v) || 0); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  // 色を明るく（k>0）・暗く（k<0）する
  function shade(hex, k) {
    var m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return hex;
    var n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, t = k < 0 ? 0 : 255, p = Math.abs(k);
    r = Math.round((t - r) * p + r); g = Math.round((t - g) * p + g); b = Math.round((t - b) * p + b);
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }
  var uid = 0; function nid(p) { return p + (++uid); }

  /* ===== U02. 設定と記録（localStorage。読めなくても既定値で動く） ===== */
  // 保存は 'pixsee.settings'。版の番号 v を入れる（第7期は v:12）。
  //   v の無い（v9 までの）保存：swipeRev と search を 新しい既定（はんたい・ソナーだけ）に。
  //   v<11 の保存：おんがく（bgm）を 新しい既定の わくわく に（ほかの値は そのまま引きつぐ）
  //   v<12 の保存：スピードを 新しい既定の ふつう に（第7期 6b）。視点は 保存しない（毎回 みわたしで はじまる：6c）
  var KEY_SET = 'pixsee.settings', KEY_REC = 'pixsee.record', SET_VER = 12;
  // コレクションカード（第7期 2）：見本ごとの クリア回数 { "<見本の id>": 回数 }
  var KEY_CLR = 'pixy_clear_records';
  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) {} }
  function readJSON(k) { try { var t = lsGet(k); return t ? JSON.parse(t) : null; } catch (e) { return null; } }
  function defaultSettings() { return { swipeRev: true, binary: false, level: 'normal', palette: 0, search: 'sonar', speed: 'normal', bgm: 'wakuwaku', rounds: 1 }; }
  function playTracks() {
    var t = prop('Sfx', 'PLAY_TRACKS');
    if (t && t.length) { var ok = t.filter(function (x) { return x && typeof x.name === 'string'; }); if (ok.length) return ok.map(function (x) { return { name: x.name, label: x.label || x.name }; }); }
    return TRACKS_FALLBACK;
  }
  function trackOk(n) { return typeof n === 'string' && playTracks().some(function (t) { return t.name === n; }); }
  // いま ならす曲：せっていの曲（Sfx に その曲が 無ければ 一覧の さいしょ）
  function curTrack() { return trackOk(settings.bgm) ? settings.bgm : playTracks()[0].name; }
  function loadSettings() {
    var d = defaultSettings(), o = readJSON(KEY_SET);
    if (o && typeof o === 'object') {
      var v = typeof o.v === 'number' ? o.v : 0;
      var since10 = v >= 10;                           // v10 からの保存（スワイプ・さがしかたは そのまま）
      if (since10 && typeof o.swipeRev === 'boolean') d.swipeRev = o.swipeRev;
      if (typeof o.binary === 'boolean') d.binary = o.binary;
      if (LEVELS.indexOf(o.level) >= 0) d.level = o.level;
      if (typeof o.palette === 'number' && o.palette >= 0 && o.palette <= 9) d.palette = Math.floor(o.palette);
      if (since10 && (o.search === 'light' || o.search === 'sonar')) d.search = o.search;
      if (v >= 12 && SPEEDS.indexOf(o.speed) >= 0) d.speed = o.speed; // v<12 は ふつう
      if (v >= 11 && typeof o.bgm === 'string' && TRACKS_FALLBACK.concat(playTracks()).some(function (t) { return t.name === o.bgm; })) d.bgm = o.bgm; // v<11 は わくわく
      if (SERIES_NS.indexOf(o.rounds) >= 0) d.rounds = o.rounds;
    }
    return d;
  }
  // 記録：モード（race／count／solo）× あいて（cpu／net）× むずかしさ。me=きみ opp=あいて same=おなじ
  function blank() { return { me: 0, opp: 0, same: 0 }; }
  function cleanR(o) { var r = blank(); if (o && typeof o === 'object') { r.me = num(o.me); r.opp = num(o.opp); r.same = num(o.same); } return r; }
  function defaultRecord() {
    function pair() { return { cpu: { easy: blank(), normal: blank(), hard: blank() }, net: blank() }; }
    return { race: pair(), count: pair(), solo: { n: 0 } };
  }
  function loadRecord() {
    var d = defaultRecord(), o = readJSON(KEY_REC);
    if (o && typeof o === 'object') {
      ['race', 'count'].forEach(function (k) {
        if (!o[k] || typeof o[k] !== 'object') return;
        LEVELS.forEach(function (l) { d[k].cpu[l] = cleanR(o[k].cpu && o[k].cpu[l]); });
        d[k].net = cleanR(o[k].net);
      });
      if (o.solo) d.solo.n = num(o.solo.n);
    }
    return d;
  }
  var settings = defaultSettings(), record = defaultRecord();
  function saveSettings() { var o = JSON.parse(JSON.stringify(settings)); o.v = SET_VER; lsSet(KEY_SET, JSON.stringify(o)); }
  function saveRecord() { lsSet(KEY_REC, JSON.stringify(record)); }
  // クリア回数：読めない・こわれた値は 0 として あつかう
  function loadClears() {
    var o = readJSON(KEY_CLR), d = {};
    if (o && typeof o === 'object' && !Array.isArray(o)) for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) { var n = num(o[k]); if (n > 0) d[k] = n; }
    return d;
  }
  var clears = {};
  function clearsOf(id) { return num(clears[id]); }
  function addClear(id) { if (!id || id === 'file') return; clears = loadClears(); clears[id] = clearsOf(id) + 1; lsSet(KEY_CLR, JSON.stringify(clears)); }
  function clearTotal() { var t = 0; for (var k in clears) t += num(clears[k]); return t; }
  // 色の 段：0回 0／1〜9回 1／10〜19回 2 … 90〜99回 10／100回〜 11（ダイヤ）
  function clearTier(n) { n = num(n); return n <= 0 ? 0 : Math.min(11, Math.floor(n / 10) + 1); }
  function recOf(kind, o, level) {
    if (kind === 'solo') return record.solo;
    return o === 'net' ? record[kind].net : record[kind].cpu[level];
  }
  // 記録の文（争いの言葉なし）。o='cpu' のときは「コンピューター」、通信は「あいて」
  function recLines(kind, r, o) {
    var who = o === 'cpu' ? OPP_NAME.cpu : 'あいて';
    var sp = String.fromCharCode(160); // 「おおい 0かい」は 折らない（折るのは「…が」のあと）
    if (kind === 'race') return ['きみが さき' + sp + r.me + 'かい', who + 'が さき' + sp + r.opp + 'かい'];
    if (kind === 'count') return ['きみが おおい' + sp + r.me + 'かい', who + 'が おおい' + sp + r.opp + 'かい', 'おなじ' + sp + r.same + 'かい'];
    return ['れんしゅう ' + (r.n || 0) + 'かい'];
  }
  function recTotals() {
    var t = { me: 0, opp: 0, same: 0, all: record.solo.n };
    ['race', 'count'].forEach(function (k) {
      var list = LEVELS.map(function (l) { return record[k].cpu[l]; }).concat([record[k].net]);
      list.forEach(function (r) { t.me += r.me; t.opp += r.opp; t.same += r.same; t.all += r.me + r.opp + r.same; });
    });
    return t;
  }

  /* ===== U03. シーカーの色（10パターン）と宝石（10種類）。本物（SeekerModel / MapGen）が無いときの控え ===== */
  var PAL_FALLBACK = [
    { id: 'orange', name: 'オレンジ', body: '#e08524', accent: '#f6d38c', track: '#5d6673' },
    { id: 'sky', name: 'そらいろ', body: '#2f8be0', accent: '#cfe6ff', track: '#4a5563' },
    { id: 'green', name: 'みどり', body: '#35a35a', accent: '#d9f2c9', track: '#4a5563' },
    { id: 'red', name: 'あか', body: '#d64545', accent: '#ffd9cf', track: '#4a5563' },
    { id: 'purple', name: 'むらさき', body: '#8a5cc7', accent: '#eadcff', track: '#4a5563' },
    { id: 'yellow', name: 'きいろ', body: '#f2c230', accent: '#fff4c4', track: '#5d6673' },
    { id: 'pink', name: 'ピンク', body: '#f07aa8', accent: '#ffe3ee', track: '#5d6673' },
    { id: 'white', name: 'しろ', body: '#f1f1ec', accent: '#c9d0da', track: '#5d6673' },
    { id: 'black', name: 'くろ', body: '#383b44', accent: '#a7adba', track: '#262830' },
    { id: 'brown', name: 'ちゃいろ', body: '#9a6a3e', accent: '#f0d8b4', track: '#4a5563' }
  ];
  function palettes() {
    var p = prop('SeekerModel', 'PALETTES');
    return (p && p.length >= 10) ? p : PAL_FALLBACK;
  }
  function pal(n) {
    var list = palettes(), q = list[clamp(n | 0, 0, list.length - 1)] || PAL_FALLBACK[0], f = PAL_FALLBACK[clamp(n | 0, 0, 9)];
    return { name: q.name || f.name, body: q.body || f.body, accent: q.accent || f.accent, track: q.track || f.track };
  }
  // コンピューターの色：プレイヤーと かぶらない色（見分けやすい順に えらぶ）
  function cpuPalette(mine) { var order = [1, 0, 3, 2, 5, 4, 6, 9, 8, 7]; for (var i = 0; i < order.length; i++) if (order[i] !== mine) return order[i]; return 1; }
  // 色のプレビュー：この中の SVG（キャタピラが いちばん 手前。第7期 6d。SeekerModel.preview の 絵は キャタピラが 体の うしろに なるので つかわない）
  function seekerPic(n, cls) {
    return '<i class="sk ' + (cls || '') + '">' + mascot(pal(n)) + '</i>';
  }
  var GEM_FALLBACK = [
    { id: 'diamond', name: 'ダイヤモンド', color: '#e9f6ff', glow: '#ffffff' },
    { id: 'ruby', name: 'ルビー', color: '#e0115f', glow: '#ff6f9a' },
    { id: 'sapphire', name: 'サファイア', color: '#2456d6', glow: '#7aa6ff' },
    { id: 'emerald', name: 'エメラルド', color: '#12a65c', glow: '#6ff0a8' },
    { id: 'amethyst', name: 'アメシスト', color: '#9b59d0', glow: '#d9b0ff' },
    { id: 'topaz', name: 'トパーズ', color: '#ffae00', glow: '#ffe08a' },
    { id: 'aquamarine', name: 'アクアマリン', color: '#5fd0e6', glow: '#bdf5ff' },
    { id: 'garnet', name: 'ガーネット', color: '#8f1c2e', glow: '#e3657c' },
    { id: 'peridot', name: 'ペリドット', color: '#9acd32', glow: '#dcff8f' },
    { id: 'opal', name: 'オパール', color: '#f4efe6', glow: '#ffd9f2' }
  ];
  function gemOf(gi) {
    var list = prop('MapGen', 'GEMS'), f = GEM_FALLBACK[clamp(gi | 0, 0, 9)];
    var g = (list && list[gi]) || f;
    return { id: g.id || f.id, name: g.name || f.name, color: g.color || f.color, glow: g.glow || f.glow, idx: gi | 0 };
  }

  /* ===== U04. 絵（SVG）：アイソメトリックのブロック、シーカー、ロゴ、アイコン。輪郭の太い線は使わない ===== */
  // ブロック1つ（上面・左面・右面）。(X,Y) は上面の いちばん上の点
  function cube(X, Y, s, c) {
    var w = s * 0.866, h = s * 0.5, top = c.t || shade(c.c, 0.2), l = c.l || c.c, r = c.r || shade(c.c, -0.16);
    function P(a) { return a.map(function (v) { return v.toFixed(1); }).join(' '); }
    return '<path d="M' + P([X, Y]) + 'L' + P([X + w, Y + h]) + 'L' + P([X, Y + 2 * h]) + 'L' + P([X - w, Y + h]) + 'Z" fill="' + top + '"/>' +
      '<path d="M' + P([X - w, Y + h]) + 'L' + P([X, Y + 2 * h]) + 'L' + P([X, Y + 2 * h + s]) + 'L' + P([X - w, Y + h + s]) + 'Z" fill="' + l + '"/>' +
      '<path d="M' + P([X, Y + 2 * h]) + 'L' + P([X + w, Y + h]) + 'L' + P([X + w, Y + h + s]) + 'L' + P([X, Y + 2 * h + s]) + 'Z" fill="' + r + '"/>' +
      '<path d="M' + P([X - w, Y + h]) + 'L' + P([X, Y]) + 'L' + P([X + w, Y + h]) + '" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="' + (s * 0.04).toFixed(2) + '" stroke-linejoin="round"/>';
  }
  var BLK = {
    grass: { t: '#a5dc7a', l: '#e7b27a', r: '#cf9358' },
    dirt: { t: '#efc08c', l: '#e2a96c', r: '#c98e52' },
    orange: { c: '#ff9800' }, sky: { c: '#2a9fd4' }, cream: { t: '#ffffff', l: '#fbf1dc', r: '#eadcbf' },
    gold: { c: '#ffd54f' }, ink: { t: '#5a6070', l: '#3d4250', r: '#2f3340' }, leaf: { t: '#7fd36a', l: '#5fbb52', r: '#4aa443' },
    trunk: { t: '#c08a5a', l: '#a8743f', r: '#8d6034' }, pink: { c: '#ef8aa6' }, mint: { c: '#4fc493' }
  };
  // 島：cells = [[gx,gy,gz,'色'],...]。extra(X,Y) は 上に のせる絵（シーカーや宝石）
  function island(cells, s, extra, haze) {
    var w = s * 0.866, h = s * 0.5, out = '', minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    var list = cells.slice().sort(function (a, b) { return (a[0] + a[1]) - (b[0] + b[1]) || a[2] - b[2] || a[0] - b[0]; });
    list.forEach(function (q) {
      var X = (q[0] - q[1]) * w, Y = (q[0] + q[1]) * h - q[2] * s, c = BLK[q[3]] || BLK.cream;
      if (haze) c = { t: mix(c.t || shade(c.c, 0.2), haze), l: mix(c.l || c.c, haze), r: mix(c.r || shade(c.c, -0.16), haze) };
      out += cube(X, Y, s, c);
      minX = Math.min(minX, X - w); maxX = Math.max(maxX, X + w); minY = Math.min(minY, Y); maxY = Math.max(maxY, Y + 2 * h + s);
    });
    function mix(c, k) { return shade(c, k); }
    var top = { minX: minX, minY: minY, w: w, h: h, s: s };
    var ex = extra ? extra(function (gx, gy, gz) { return { x: (gx - gy) * w, y: (gx + gy) * h - gz * s + h }; }) : '';
    var pad = s * 0.3, vy = minY - (extra ? s * 3.2 : pad);
    return '<svg viewBox="' + (minX - pad).toFixed(1) + ' ' + vy.toFixed(1) + ' ' + (maxX - minX + 2 * pad).toFixed(1) + ' ' + (maxY - vy + pad * 2.2).toFixed(1) + '">' +
      '<ellipse cx="' + ((minX + maxX) / 2).toFixed(1) + '" cy="' + (maxY + pad * 1.2).toFixed(1) + '" rx="' + ((maxX - minX) * 0.36).toFixed(1) + '" ry="' + (s * 0.22).toFixed(1) + '" fill="rgba(43,47,58,' + (haze ? 0.05 : 0.10) + ')"/>' +
      out + ex + '</svg>';
  }
  function slab(nx, ny, kind, z) { var a = []; for (var x = 0; x < nx; x++) for (var y = 0; y < ny; y++) a.push([x, y, z || 0, kind]); return a; }
  // 小さな宝石（島の上で光る）
  function gemMini(x, y, r, col) {
    var g = nid('gm');
    return '<g transform="translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ')"><defs><radialGradient id="' + g + '"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="' + col + '" stop-opacity="0"/></radialGradient></defs>' +
      '<circle r="' + (r * 2.4).toFixed(1) + '" fill="url(#' + g + ')"/>' +
      '<path d="M0 ' + (-r) + 'L' + (r * 0.8) + ' ' + (-r * 0.25) + 'L0 ' + r + 'L' + (-r * 0.8) + ' ' + (-r * 0.25) + 'Z" fill="' + col + '"/>' +
      '<path d="M0 ' + (-r) + 'L' + (r * 0.8) + ' ' + (-r * 0.25) + 'L0 ' + (-r * 0.05) + 'Z" fill="#fff" opacity=".55"/></g>';
  }
  // シーカー（デザイン画：ロールケーキの体、端面の輪と白い穴とピンクの星、黒いバイザーに緑の目、しましまのドリルハット、棒、キャタピラ）
  function mascot(p) {
    p = p || pal(0);
    var body = p.body, acc = p.accent, trk = p.track || '#5d6673';
    var gb = nid('mb'), gc = nid('mc'), gd = nid('md'), cl = nid('mk');
    var dark = shade(body, -0.22), lite = shade(body, 0.28);
    return '<svg viewBox="0 0 124 108"><defs>' +
      '<linearGradient id="' + gb + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + lite + '"/><stop offset=".55" stop-color="' + body + '"/><stop offset="1" stop-color="' + dark + '"/></linearGradient>' +
      '<linearGradient id="' + gc + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + shade(acc, 0.3) + '"/><stop offset="1" stop-color="' + shade(acc, -0.12) + '"/></linearGradient>' +
      '<linearGradient id="' + gd + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + shade(trk, 0.25) + '"/><stop offset="1" stop-color="' + shade(trk, -0.15) + '"/></linearGradient>' +
      '<clipPath id="' + cl + '"><path d="M55 22h34L72 2z"/></clipPath></defs>' +
      '<ellipse cx="62" cy="101" rx="46" ry="5.5" fill="rgba(43,47,58,.16)"/>' +
      '<ellipse cx="44" cy="55" rx="23" ry="29" fill="url(#' + gb + ')"/>' +
      '<rect x="44" y="26" width="30" height="58" fill="url(#' + gb + ')"/>' +
      '<path d="M44 30h30" stroke="rgba(255,255,255,.35)" stroke-width="3" stroke-linecap="round"/>' +
      '<ellipse cx="74" cy="55" rx="23" ry="29" fill="url(#' + gc + ')"/>' +
      '<ellipse cx="74" cy="56" rx="14" ry="18.5" fill="#fff"/>' +
      '<path d="M74 45l3.300 6.700 7.400.9-5.400 5.100 1.500 7.300-6.800-3.700-6.800 3.700 1.500-7.300-5.400-5.100 7.400-.9z" fill="#ef6c8f"/>' +
      '<rect x="20" y="45" width="24" height="15" rx="7.5" fill="' + INK + '"/>' +
      '<ellipse cx="28" cy="52.5" rx="3" ry="4.6" fill="#3be8a0"/><ellipse cx="37" cy="52.5" rx="3" ry="4.6" fill="#3be8a0"/>' +
      '<circle cx="27" cy="50.6" r="1.1" fill="#fff"/><circle cx="36" cy="50.6" r="1.1" fill="#fff"/>' +
      '<rect x="69.8" y="19" width="4.4" height="9" rx="2" fill="' + INK + '"/>' +
      '<g clip-path="url(#' + cl + ')"><rect x="50" y="0" width="44" height="24" fill="#2a9fd4"/>' +
      '<path d="M50 20 94 2M50 12 94-6M50 28 94 10" stroke="#ffd54f" stroke-width="4.5"/>' +
      '<path d="M72 2 89 22H72z" fill="rgba(0,0,0,.12)"/></g>' +
      // キャタピラは 体の あとに かく（いちばん 手前。第7期 6d）
      '<rect x="18" y="77" width="90" height="20" rx="10" fill="url(#' + gd + ')"/>' +
      '<rect x="22" y="80" width="82" height="3" rx="1.5" fill="rgba(255,255,255,.22)"/>' +
      '<circle cx="36" cy="87.5" r="6.5" fill="' + shade(trk, 0.5) + '"/><circle cx="62" cy="87.5" r="6.5" fill="' + shade(trk, 0.5) + '"/><circle cx="88" cy="87.5" r="6.5" fill="' + shade(trk, 0.5) + '"/>' +
      '<circle cx="36" cy="87.5" r="2.4" fill="' + trk + '"/><circle cx="62" cy="87.5" r="2.4" fill="' + trk + '"/><circle cx="88" cy="87.5" r="2.4" fill="' + trk + '"/>' +
      '</svg>';
  }
  function robot() { // コンピューター（だれと？の絵）
    return '<svg viewBox="0 0 124 104"><defs><linearGradient id="rbg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bfe8fa"/><stop offset="1" stop-color="#7cc7ea"/></linearGradient></defs>' +
      '<ellipse cx="62" cy="98" rx="40" ry="5" fill="rgba(43,47,58,.15)"/>' +
      '<rect x="59.500" y="12" width="5" height="16" rx="2.500" fill="' + INK + '"/><circle cx="62" cy="10" r="6.500" fill="#ef6c8f"/>' +
      '<rect x="24" y="26" width="76" height="56" rx="16" fill="url(#rbg)"/>' +
      '<rect x="34" y="38" width="56" height="32" rx="11" fill="' + INK + '"/><ellipse cx="50" cy="54" rx="5" ry="8" fill="#3be8a0"/><ellipse cx="74" cy="54" rx="5" ry="8" fill="#3be8a0"/>' +
      '<rect x="10" y="44" width="14" height="22" rx="7" fill="#ffd54f"/><rect x="100" y="44" width="14" height="22" rx="7" fill="#ffd54f"/>' +
      '<rect x="34" y="82" width="56" height="11" rx="5.500" fill="#6b7480"/></svg>';
  }
  // よみ：7文字以上は まん中で 2行に わける（小さい「ゃゅょっ」の前では わけない）。横に つぶさない
  // ことわざ（particle=true）は 助詞（は・も・ば・て…）の あとで わける
  function setYomi(el, t, particle) {
    el.textContent = '';
    if (t.length < 7) { el.textContent = t; el.classList.remove('two'); return; }
    var k = Math.floor(t.length / 2);
    if (particle) {
      // 助詞の つよさの 順（は・も・ば・て・を・が・の・に・ど）に、両がわが 8字までの ところを さがす
      var P = 'はもばてをがのにど', best = -1, bs = 1e9;
      for (var i = 3; i <= t.length - 3; i++) {
        var r = P.indexOf(t.charAt(i - 1)); if (r < 0 || Math.max(i, t.length - i) > 8) continue;
        var sc = r * 10 + Math.abs(i - t.length / 2) + (Math.max(i, t.length - i) > 7 ? 30 : 0);
        if (sc < bs) { bs = sc; best = i; }
      }
      if (best > 0) k = best;
    }
    while (k < t.length - 1 && /[ゃゅょっぁぃぅぇぉャュョッァィゥェォー]/.test(t.charAt(k))) k++;
    el.appendChild(doc.createTextNode(t.slice(0, k))); el.appendChild(doc.createElement('br')); el.appendChild(doc.createTextNode(t.slice(k)));
    el.classList.add('two');
  }
  function nest(svg, x, y, w, h) { return svg.replace('<svg viewBox', '<svg x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" viewBox'); }
  function inner(svg) { return svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, ''); }
  // 宝石（ファセットのある形。輪郭線なし。色の明暗で立体に）
  function gemSvg(col, glow) {
    col = col || '#2a9fd4';
    var hi = shade(col, 0.45), mid = col, lo = shade(col, -0.25), g = nid('gg');
    return '<svg viewBox="0 0 24 24"><defs><radialGradient id="' + g + '"><stop offset="0" stop-color="' + (glow || hi) + '" stop-opacity=".9"/><stop offset="1" stop-color="' + (glow || hi) + '" stop-opacity="0"/></radialGradient></defs>' +
      (glow ? '<circle cx="12" cy="12" r="12" fill="url(#' + g + ')"/>' : '') +
      '<path d="M12 21.500 2.800 9 6.500 3.500h11L21.200 9z" fill="' + mid + '"/>' +
      '<path d="M2.800 9h18.400L12 21.500z" fill="' + lo + '"/>' +
      '<path d="M6.500 3.500 9 9h6l2.500-5.500z" fill="' + hi + '"/>' +
      '<path d="M9 9l3 12.500L15 9z" fill="' + shade(col, 0.15) + '"/>' +
      '<path d="M7.500 5.200l1.300 2.300" stroke="#fff" stroke-width="1.200" stroke-linecap="round" opacity=".9"/></svg>';
  }
  // 宝石（宣言用の大きな絵）。ダイヤモンドは虹、オパールは遊色
  function bigGem(gm) {
    var g = nid('bg'), r = nid('br'), cols;
    if (gm.id === 'diamond') cols = ['#ffffff', '#d9f1ff', '#ffe3f4', '#e6ffe0', '#fff6cf'];
    else if (gm.id === 'opal') cols = ['#fbf6ee', '#d8f3ff', '#ffd8ef', '#e3ffd8', '#fff1c8'];
    else cols = [shade(gm.color, 0.55), shade(gm.color, 0.2), gm.color, shade(gm.color, -0.18), shade(gm.color, -0.32)];
    return '<svg viewBox="-20 -20 140 140"><defs><radialGradient id="' + r + '"><stop offset="0" stop-color="' + gm.glow + '" stop-opacity=".95"/><stop offset=".6" stop-color="' + gm.glow + '" stop-opacity=".25"/><stop offset="1" stop-color="' + gm.glow + '" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="' + g + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + cols[0] + '"/><stop offset="1" stop-color="' + cols[3] + '"/></linearGradient></defs>' +
      '<circle cx="50" cy="52" r="68" fill="url(#' + r + ')"/>' +
      '<path d="M50 94 6 36 24 12h52l18 24z" fill="url(#' + g + ')"/>' +
      '<path d="M6 36h88L50 94z" fill="' + cols[3] + '"/>' +
      '<path d="M24 12l12 24h28l12-24z" fill="' + cols[0] + '"/>' +
      '<path d="M36 36l14 58 14-58z" fill="' + cols[1] + '"/>' +
      '<path d="M6 36 24 12l12 24zM94 36 76 12 64 36z" fill="' + cols[2] + '"/>' +
      '<path d="M6 36l30 0 14 58z" fill="' + cols[4] + '" opacity=".55"/>' +
      '<path d="M28 18l6 11" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".9"/>' +
      '<circle cx="78" cy="22" r="3" fill="#fff" opacity=".9"/></svg>';
  }
  // ロゴ「見つけて！PixSee」：立体の文字（厚み）＋ やわらかい影。輪郭は白いふちだけ
  function logoHTML() {
    var L = [['P', '#ff9800'], ['i', '#2a9fd4'], ['x', '#ffc928'], ['S', '#ef6c8f'], ['e', '#3dbb85'], ['e', '#ff9800']];
    function tsp(dark) { return L.map(function (l) { return '<tspan fill="' + (dark ? shade(l[1], -0.3) : l[1]) + '">' + l[0] + '</tspan>'; }).join(''); }
    var depth = '', base = 196, TL = 'textLength="452" lengthAdjust="spacingAndGlyphs"';
    for (var k = 7; k >= 1; k--) depth += '<text x="292" y="' + (base + k * 2.2).toFixed(1) + '" ' + TL + '>' + tsp(true) + '</text>';
    var pg = nid('lp');
    return '<svg class="logo" viewBox="0 0 640 250" role="img" aria-label="見つけて！PixSee">' +
      '<defs><linearGradient id="' + pg + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4fb8e6"/><stop offset="1" stop-color="#1f8fc4"/></linearGradient></defs>' +
      '<ellipse cx="300" cy="232" rx="230" ry="12" fill="rgba(43,47,58,.10)"/>' +
      '<g class="lg-pill"><rect x="168" y="12" width="250" height="62" rx="31" fill="#14699a"/><rect x="168" y="6" width="250" height="62" rx="31" fill="url(#' + pg + ')"/>' +
      '<rect x="186" y="12" width="214" height="8" rx="4" fill="rgba(255,255,255,.28)"/>' +
      '<text x="293" y="50" text-anchor="middle" font-size="38" font-weight="800" fill="#fff" letter-spacing="2">見つけて！</text></g>' +
      '<g class="lg-letters" font-family="inherit" font-weight="900" font-size="150" text-anchor="middle">' +
      '<text x="292" y="' + (base + 16) + '" ' + TL + ' fill="#fff" stroke="#fff" stroke-width="26" stroke-linejoin="round">PixSee</text>' +
      '<text x="292" y="' + base + '" ' + TL + ' fill="#fff" stroke="#fff" stroke-width="26" stroke-linejoin="round">PixSee</text>' +
      depth +
      '<text x="292" y="' + base + '" ' + TL + '>' + tsp(false) + '</text>' +
      '</g>' +
      // マスコット：文字の列から はなして 右上（「見つけて！」の となり）に のせる。目とキャタピラのある 乗りもの
      nest(mascot(pal(0)), 434, 0, 112, 97.5) +
      '</svg>';
  }
  var ICON = { // 進行ボタンのアイコン（文字の色）
    play: '<svg viewBox="0 0 24 24"><path d="M7 4.200c0-1 1.100-1.600 1.900-1.100l11 7.300c.8.500.8 1.700 0 2.200l-11 7.300C8.100 20.400 7 19.800 7 18.800z"/></svg>',
    go: '<svg viewBox="0 0 24 24"><path d="M3 5.200c0-.9 1-1.400 1.700-.9L12 9.600V5.200c0-.9 1-1.400 1.700-.9l8 6c.6.500.6 1.400 0 1.900l-8 6c-.7.500-1.700 0-1.700-.9v-4.400l-7.300 5.300C4 18.200 3 17.700 3 16.800z"/></svg>',
    again: '<svg viewBox="0 0 24 24"><path d="M12 4V1.500c0-.5-.6-.8-1-.4L7 4.800c-.3.300-.3.700 0 1l4 3.700c.4.400 1 .1 1-.4V7a5.500 5.500 0 1 1-5.500 5.500c0-.8-.7-1.500-1.500-1.500S3.500 11.700 3.500 12.500A8.500 8.500 0 1 0 12 4z"/></svg>',
    stop: '<svg viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="14" rx="3.500"/></svg>',
    home: '<svg viewBox="0 0 24 24"><path d="M12 3.200c.4 0 .7.100 1 .4l8.400 7.600c.6.600.2 1.600-.6 1.600H19v7c0 .7-.6 1.200-1.200 1.200h-3.600v-5.500h-4.400V21H6.200C5.600 21 5 20.500 5 19.800v-7H3.200c-.8 0-1.200-1-.6-1.600L11 3.600c.3-.3.600-.4 1-.4z"/></svg>',
    link: '<svg viewBox="0 0 24 24"><circle cx="5.500" cy="12" r="4"/><circle cx="18.500" cy="12" r="4"/><rect x="8" y="10.500" width="8" height="3" rx="1.500"/></svg>',
    pic: '<svg viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="3.500" fill="#ffd54f"/><circle cx="8" cy="10" r="2.400" fill="#ef6c8f"/><path d="M4 19l5.500-5.500 4 4 3-3L21 19z" fill="#2a9fd4"/></svg>',
    dice: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="4.500" fill="#fff"/><circle cx="8" cy="8" r="1.900" fill="#ef6c8f"/><circle cx="16" cy="8" r="1.900" fill="#2a9fd4"/><circle cx="12" cy="12" r="1.900" fill="#ff9800"/><circle cx="8" cy="16" r="1.900" fill="#3dbb85"/><circle cx="16" cy="16" r="1.900" fill="#9b6fd6"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><path d="M19.400 13a7.500 7.500 0 0 0 0-2l2.100-1.600-2-3.500-2.500 1a7.500 7.500 0 0 0-1.700-1L14.900 3h-4l-.4 2.900a7.500 7.500 0 0 0-1.700 1l-2.500-1-2 3.500L6.400 11a7.500 7.500 0 0 0 0 2l-2.100 1.600 2 3.500 2.500-1a7.500 7.500 0 0 0 1.700 1l.4 2.900h4l.4-2.900a7.500 7.500 0 0 0 1.700-1l2.500 1 2-3.500zM12.900 15.500a3.500 3.500 0 1 1 0-7 3.500 3.500 0 0 1 0 7z"/></svg>'
  };
  // 部品の絵（操作ボタン・設定）：塗りの面と明暗だけ。線の太いふちは使わない
  var SETICO = {
    fwd: '<svg viewBox="0 0 48 56"><path d="M24 3c1 0 1.900.400 2.500 1.200l12 15c1.200 1.500.1 3.800-1.900 3.800H31v8H17v-8h-5.600c-2 0-3.100-2.300-1.900-3.800l12-15C22.100 3.400 23 3 24 3z" fill="#fff"/><path d="M12 38l12-9 12 9M12 50l12-9 12 9" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" opacity=".75"/></svg>',
    back: '<svg viewBox="0 0 48 32"><path d="M24 29c-.8 0-1.500-.3-2-.9l-9-10.500c-1-1.200-.1-3 1.400-3H19V4h10v10.600h4.600c1.500 0 2.400 1.800 1.400 3l-9 10.500c-.5.600-1.200.9-2 .9z" fill="#fff"/></svg>',
    jump: '<svg viewBox="0 0 64 64"><rect x="12" y="55" width="40" height="6" rx="3" fill="#c79a1a" opacity=".55"/>' +
      '<path d="M22 52 42 47 22 42 42 37 22 32" fill="none" stroke="#8a6a00" stroke-width="4.500" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M32 3c.9 0 1.700.400 2.300 1.100l11 12.500c1.100 1.300.2 3.400-1.600 3.400H39v8.500c0 1.100-.9 2-2 2H27c-1.100 0-2-.9-2-2V20h-4.700c-1.800 0-2.700-2.100-1.600-3.400l11-12.500C30.300 3.400 31.100 3 32 3z" fill="' + INK + '"/></svg>',
    attack: '<svg viewBox="0 0 64 64"><rect x="44" y="12" width="17" height="40" rx="3.500" fill="#e2a96c"/><rect x="44" y="12" width="17" height="6" rx="3" fill="#efc08c"/><path d="M44 31h17M52.500 12v19M52.500 31v21" stroke="#c98e52" stroke-width="2"/>' +
      '<path d="M3 32 38 15v34z" fill="#2a9fd4"/><path d="M3 32 38 15v17z" fill="#5cc0ec"/><path d="M14 38 26 22M21 42 33 27M28 46 36 36" stroke="#ffd54f" stroke-width="3.500" stroke-linecap="round"/>' +
      '<path d="M41 6 44 1M51 6V0M59 8l4-4" stroke="#1a6baf" stroke-width="3" stroke-linecap="round"/></svg>',
    jumpdrill: '<svg viewBox="0 0 64 64"><rect x="4" y="52" width="56" height="10" rx="3.500" fill="#e2a96c"/><rect x="4" y="52" width="56" height="4" rx="2" fill="#efc08c"/><path d="M22 52v10M42 52v10" stroke="#c98e52" stroke-width="2"/>' +
      '<path d="M18 22h28L32 54z" fill="#2a9fd4"/><path d="M18 22h14v32z" fill="#5cc0ec"/><path d="M23 29 41 25M27 38 38 35" stroke="#ffd54f" stroke-width="3.500" stroke-linecap="round"/>' +
      '<path d="M10 18A24 22 0 0 1 54 18" fill="none" stroke="#b83a5c" stroke-width="5" stroke-linecap="round"/>' +
      '<path d="M46 8 57 17 43 21z" fill="#b83a5c"/>' +
      // 上むきの 矢印（ジャンプの 役も あると わかるように。みじかく おすと ジャンプ）
      '<path d="M7 47V30" stroke="#ff9800" stroke-width="5" stroke-linecap="round"/><path d="M7 21l7.500 10h-15z" fill="#ff9800"/></svg>',
    swipe: '<svg viewBox="0 0 48 48"><path d="M5 24h38M13 15 5 24l8 9M35 15l8 9-8 9" fill="none" stroke="#2a9fd4" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="24" cy="24" r="7" fill="#ff9800"/></svg>',
    bw: '<svg viewBox="0 0 48 48"><rect x="3" y="6" width="42" height="36" rx="7" fill="#fff"/><path d="M24 6h14a7 7 0 0 1 7 7v22a7 7 0 0 1-7 7H24z" fill="' + INK + '"/><circle cx="14" cy="18" r="4" fill="' + INK + '"/><path d="M8 36l8-8 5 5" fill="none" stroke="' + INK + '" stroke-width="3.500" stroke-linecap="round"/><rect x="3" y="6" width="42" height="36" rx="7" fill="none" stroke="#d8cdb8" stroke-width="2"/></svg>',
    trophy: '<svg viewBox="0 0 48 48"><path d="M14 5h20v14a10 10 0 0 1-20 0z" fill="#ffd54f"/><path d="M14 9H7c0 8 3 12 8 13M34 9h7c0 8-3 12-8 13" fill="none" stroke="#f5bf1f" stroke-width="3.500" stroke-linecap="round"/><rect x="21" y="28" width="6" height="9" fill="#f5a623"/><rect x="13" y="37" width="22" height="7" rx="2.500" fill="#ff9800"/><path d="M18 8v9" stroke="#fff" stroke-width="2.500" stroke-linecap="round" opacity=".7"/></svg>',
    clock: '<svg viewBox="0 0 48 48"><circle cx="24" cy="26" r="19" fill="#2a9fd4"/><circle cx="24" cy="26" r="14.500" fill="#fff"/><path d="M24 16v11l7 4" fill="none" stroke="' + INK + '" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><rect x="17" y="2" width="14" height="5" rx="2.500" fill="#2a9fd4"/></svg>',
    palette: '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="20" fill="#ffe0b2"/><circle cx="15" cy="18" r="5" fill="#ff9800"/><circle cx="26" cy="12" r="5" fill="#2a9fd4"/><circle cx="35" cy="21" r="5" fill="#3dbb85"/><circle cx="32" cy="33" r="5" fill="#ef6c8f"/><circle cx="17" cy="31" r="5" fill="#9b6fd6"/></svg>',
    search: '<svg viewBox="0 0 48 48"><circle cx="20" cy="20" r="13" fill="#e3f4fc"/><circle cx="20" cy="20" r="13" fill="none" stroke="#2a9fd4" stroke-width="5"/><path d="M30 30l11 11" stroke="#ff9800" stroke-width="7" stroke-linecap="round"/><path d="M14 16a7 7 0 0 1 6-4" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none"/></svg>',
    beam: '<svg viewBox="0 0 48 48"><defs><linearGradient id="bmg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3b0" stop-opacity="0"/><stop offset="1" stop-color="#ffd54f"/></linearGradient></defs><path d="M17 2h14l4 38H13z" fill="url(#bmg)"/><path d="M9 38l15-7 15 7-15 7z" fill="#e2a96c"/><path d="M24 31l15 7-15 7z" fill="#c98e52"/>' + inner(gemSvg('#2a9fd4')).replace('<defs>', '<g transform="translate(15 20) scale(.75)"><defs>') + '</g></svg>',
    sonar: '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="21" fill="#1d4e63"/><circle cx="24" cy="24" r="13" fill="none" stroke="#7fd6f5" stroke-width="2" stroke-dasharray="3 4"/><path d="M24 24 24 3A21 21 0 0 1 43 15z" fill="#7fd6f5" opacity=".35"/><circle cx="33" cy="15" r="4" fill="#ffd54f"/><path d="M24 17l5 11-5-3-5 3z" fill="#ff9800"/></svg>',
    gem: gemSvg('#2a9fd4'),
    speed: '<svg viewBox="0 0 48 48"><path d="M6 34a18 18 0 0 1 36 0" fill="none" stroke="#e3f4fc" stroke-width="8" stroke-linecap="round"/><path d="M6 34a18 18 0 0 1 9-15.600" fill="none" stroke="#3dbb85" stroke-width="8" stroke-linecap="round"/><path d="M15 18.400a18 18 0 0 1 18 0" fill="none" stroke="#ffd54f" stroke-width="8"/><path d="M33 18.400A18 18 0 0 1 42 34" fill="none" stroke="#ff9800" stroke-width="8" stroke-linecap="round"/><path d="M24 34 33.500 21" stroke="' + INK + '" stroke-width="4" stroke-linecap="round"/><circle cx="24" cy="34" r="4.500" fill="' + INK + '"/></svg>',
    music: '<svg viewBox="0 0 48 48"><path d="M18 9l22-5v27" fill="none" stroke="#2a9fd4" stroke-width="5" stroke-linejoin="round"/><path d="M18 9v27" stroke="#2a9fd4" stroke-width="5"/><ellipse cx="12.500" cy="37" rx="7.500" ry="6" fill="#ff9800"/><ellipse cx="34.500" cy="32" rx="7.500" ry="6" fill="#ef6c8f"/><path d="M18 15l22-5" stroke="#2a9fd4" stroke-width="5"/></svg>'
  };
  // むずかしさの絵：かめ・うさぎ・ロケット（面の明暗だけ）
  var LVPIC = {
    easy: '<svg viewBox="0 0 64 64"><ellipse cx="30" cy="48" rx="24" ry="4" fill="rgba(43,47,58,.12)"/><rect x="15" y="40" width="9" height="10" rx="4" fill="#79c98d"/><rect x="35" y="40" width="9" height="10" rx="4" fill="#79c98d"/><circle cx="53" cy="34" r="8" fill="#8fdba2"/><circle cx="55.500" cy="32" r="2" fill="' + INK + '"/><path d="M10 40c0-12 9-20 20-20s20 8 20 20z" fill="#3dbb85"/><path d="M18 40c0-8 5-14 12-14s12 6 12 14" fill="#5fd3a0"/><path d="M30 26v14M21 33h18" stroke="#2c9a6a" stroke-width="2.500" stroke-linecap="round"/></svg>',
    normal: '<svg viewBox="0 0 64 64"><ellipse cx="33" cy="60" rx="17" ry="3" fill="rgba(43,47,58,.12)"/><ellipse cx="25" cy="18" rx="5.500" ry="14" fill="#fff"/><ellipse cx="25" cy="19" rx="2.500" ry="10" fill="#ffc6d4"/><ellipse cx="41" cy="18" rx="5.500" ry="14" fill="#fff"/><ellipse cx="41" cy="19" rx="2.500" ry="10" fill="#ffc6d4"/><circle cx="33" cy="42" r="17" fill="#fff"/><circle cx="27" cy="39" r="2.600" fill="' + INK + '"/><circle cx="39" cy="39" r="2.600" fill="' + INK + '"/><ellipse cx="33" cy="45" rx="2.600" ry="2" fill="#ef6c8f"/><circle cx="22" cy="46" r="3" fill="#ffc6d4" opacity=".7"/><circle cx="44" cy="46" r="3" fill="#ffc6d4" opacity=".7"/></svg>',
    hard: '<svg viewBox="0 0 64 64"><path d="M26 44h12l-6 17z" fill="#ffd54f"/><path d="M28.500 44h7l-3.500 10z" fill="#ff9800"/><path d="M22 34 11 47l11-3zM42 34l11 13-11-3z" fill="#ff9800"/><path d="M32 3c10 8 13 21 10 37H22C19 24 22 11 32 3z" fill="#fff"/><path d="M32 3c10 8 13 21 10 37h-10z" fill="#e8edf3"/><circle cx="32" cy="24" r="6.500" fill="#2a9fd4"/><circle cx="30" cy="22" r="2" fill="#fff"/></svg>'
  };
  // 見本（イラスト）の小さな絵
  var ILLUST = {
    'いえ': '<svg viewBox="0 0 48 48"><path d="M24 6 5 24h6v18h26V24h6z" fill="none" stroke="' + INK + '" stroke-width="4" stroke-linejoin="round"/><rect x="20" y="28" width="8" height="14" fill="' + INK + '"/></svg>',
    'さかな': '<svg viewBox="0 0 48 48"><path d="M5 24c8-12 22-12 30 0-8 12-22 12-30 0zM35 24l9-9v18z" fill="none" stroke="' + INK + '" stroke-width="4" stroke-linejoin="round"/><circle cx="14" cy="22" r="2.500" fill="' + INK + '"/></svg>',
    'くるま': '<svg viewBox="0 0 48 48"><path d="M4 32v-8l6-2 6-8h16l6 8 6 2v8z" fill="none" stroke="' + INK + '" stroke-width="4" stroke-linejoin="round"/><circle cx="14" cy="34" r="5" fill="#fff" stroke="' + INK + '" stroke-width="4"/><circle cx="34" cy="34" r="5" fill="#fff" stroke="' + INK + '" stroke-width="4"/></svg>',
    'はな': '<svg viewBox="0 0 48 48"><circle cx="24" cy="14" r="7" fill="none" stroke="' + INK + '" stroke-width="3.500"/><circle cx="14" cy="22" r="7" fill="none" stroke="' + INK + '" stroke-width="3.500"/><circle cx="34" cy="22" r="7" fill="none" stroke="' + INK + '" stroke-width="3.500"/><circle cx="24" cy="24" r="4" fill="' + INK + '"/><path d="M24 30v14" stroke="' + INK + '" stroke-width="4"/></svg>',
    'ほし': '<svg viewBox="0 0 48 48"><path d="M24 4l6 14 14 1-11 9 4 14-13-8-13 8 4-14L4 19l14-1z" fill="none" stroke="' + INK + '" stroke-width="4" stroke-linejoin="round"/></svg>',
    'ロケット': '<svg viewBox="0 0 48 48"><path d="M24 4c7 6 9 16 7 28H17C15 20 17 10 24 4z" fill="none" stroke="' + INK + '" stroke-width="4" stroke-linejoin="round"/><circle cx="24" cy="19" r="4" fill="' + INK + '"/><path d="M17 26 9 38l8-2M31 26l8 12-8-2M20 38l4 8 4-8" fill="none" stroke="' + INK + '" stroke-width="3.500" stroke-linejoin="round"/></svg>'
  };
  // 選択画面の大きな絵（ジオラマ：ブロックの島の上のシーカーと宝石）
  var ART = {
    race: function () {
      return '<svg viewBox="0 0 200 110">' + nest(island(slab(3, 2, 'grass').concat([[2, 0, 1, 'orange'], [2, 1, 1, 'sky']]), 20), 6, 30, 120, 78) +
        nest(mascot(pal(settings.palette)), 22, 10, 56, 48) + nest(mascot(pal(cpuPalette(settings.palette))), 66, 30, 50, 43) +
        '<path d="M124 64h22m-7-7 7 7-7 7" stroke="#2a9fd4" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>' +
        nest(island([[0, 0, 0, 'gold'], [1, 0, 0, 'cream'], [0, 1, 0, 'cream']], 16), 146, 50, 50, 44) + gemMini(170, 44, 9, '#2a9fd4') + '</svg>';
    },
    count: function () {
      var g = '', cols = ['#2a9fd4', '#ffc928', '#ef6c8f', '#3dbb85', '#ff9800', '#9b59d0', '#5fd0e6', '#e0115f', '#9acd32', '#f4efe6'];
      for (var r = 0; r < 2; r++) for (var i = 0; i < 5; i++) g += gemMini(28 + i * 36 + (r ? 18 : 0), 32 + r * 40, 10, cols[r * 5 + i]);
      return '<svg viewBox="0 0 200 110">' + g + '</svg>';
    },
    solo: function () {
      return '<svg viewBox="0 0 200 110">' + nest(island(slab(3, 3, 'grass').concat([[0, 2, 1, 'cream'], [2, 2, 1, 'orange']]), 18), 30, 26, 130, 84) +
        nest(mascot(pal(settings.palette)), 60, 8, 64, 56) + gemMini(158, 34, 10, '#ffc928') + '</svg>';
    },
    cpu: function () { return '<svg viewBox="0 0 200 110">' + nest(robot(), 56, 6, 88, 74) + nest(island(slab(4, 2, 'cream'), 14), 50, 74, 100, 34) + '</svg>'; },
    friends: function () {
      return '<svg viewBox="0 0 200 110">' + nest(island(slab(4, 3, 'grass'), 16), 30, 44, 140, 66) +
        nest(mascot(pal(settings.palette)), 30, 10, 76, 64) + nest(mascot(pal(cpuPalette(settings.palette))), 96, 10, 76, 64) + '</svg>';
    },
    host: function () {
      return '<svg viewBox="0 0 200 110">' + nest(island(slab(3, 3, 'grass').concat([[0, 0, 1, 'orange'], [1, 0, 1, 'orange'], [0, 1, 1, 'orange'], [0, 0, 2, 'gold']]), 18), 40, 14, 120, 92) + '</svg>';
    },
    join: function () {
      return '<svg viewBox="0 0 200 110">' + nest(island(slab(3, 2, 'grass'), 18), 70, 40, 110, 66) + nest(mascot(pal(settings.palette)), 92, 10, 66, 56) +
        '<path d="M24 66h40m-12-12 12 12-12 12" stroke="#ff9800" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    }
  };
  // カメラの絵
  // カメラの絵：0 め（目）／1 おいかけ（シーカー）／2 みわたし（ななめ上から見た 地図）／3 そら（真上から見た 地図）
  function camIcon(name, p) {
    var m = ({ 'め': 0, 'おいかけ': 1, 'みわたし': 2, 'そら': 3 })[name]; if (m === undefined) m = 1;
    if (m === 0) return '<svg viewBox="0 0 48 48"><path d="M3 24C10 12 38 12 45 24 38 36 10 36 3 24z" fill="#fff"/><path d="M3 24C10 12 38 12 45 24" fill="none" stroke="#c9d6e0" stroke-width="2"/><circle cx="24" cy="24" r="9" fill="#3be8a0"/><circle cx="24" cy="24" r="4.500" fill="' + INK + '"/><circle cx="21" cy="21" r="2.400" fill="#fff"/></svg>';
    if (m === 1) return mascot(p);
    if (m === 2) return '<svg viewBox="0 0 48 48"><path d="M10 17h28l8 23H2z" fill="#e3f4fc"/><path d="M6 28.500h36M24 17v23M17 17l-4.500 23M31 17l4.500 23" stroke="#8cc8e6" stroke-width="2.500" fill="none"/><path d="M14 30h9l-.5 8h-10z" fill="' + p.body + '"/><path d="M31.500 19.500h5l1.500 6h-5.500z" fill="#ffd54f"/><path d="M24 3v8m-4-4 4 4 4-4" stroke="#ff9800" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    return '<svg viewBox="0 0 48 48"><rect x="4" y="6" width="40" height="36" rx="7" fill="#e3f4fc"/><path d="M4 19h22v10h18M17 6v13M31 29v13" stroke="#8cc8e6" stroke-width="3.500" fill="none"/><rect x="9" y="30" width="9" height="9" rx="2.500" fill="' + p.body + '"/><circle cx="37" cy="14" r="4" fill="#ffd54f"/></svg>';
  }
  var SAD = '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#ffd54f"/><circle cx="22" cy="27" r="3.500" fill="' + INK + '"/><circle cx="42" cy="27" r="3.500" fill="' + INK + '"/><path d="M21 45q11-9 22 0" stroke="' + INK + '" stroke-width="4" fill="none" stroke-linecap="round"/></svg>';
  var HAPPY = '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#8fdba2"/><circle cx="22" cy="27" r="3.500" fill="' + INK + '"/><circle cx="42" cy="27" r="3.500" fill="' + INK + '"/><path d="M20 38q12 11 24 0" stroke="' + INK + '" stroke-width="4" fill="none" stroke-linecap="round"/></svg>';

  // 背景の島（遠い島はかすむ。ゆっくり上下に漂う）
  var ISLES = [
    { x: 3, y: 5, w: 18, far: 0.55, d: 11, cells: function () { return slab(2, 2, 'grass').concat([[0, 0, 1, 'sky']]); } },
    { x: 148, y: 4, w: 20, far: 0.5, d: 12, cells: function () { return slab(3, 2, 'grass').concat([[0, 0, 1, 'orange'], [0, 1, 1, 'cream']]); } },
    { x: 26, y: 24, w: 11, far: 0.68, d: 13, cells: function () { return slab(2, 1, 'grass').concat([[1, 0, 1, 'gold']]); } },
    { x: 142, y: 30, w: 12, far: 0.68, d: 10, cells: function () { return slab(1, 2, 'grass').concat([[0, 0, 1, 'pink']]); } }
  ];
  function buildIsles() {
    var box = $('isles'); if (!box) return;
    var h = '';
    ISLES.forEach(function (s, i) {
      h += '<i class="isle far" style="left:' + s.x + 'cqmin;top:' + s.y + 'cqmin;width:' + s.w + 'cqmin;animation-duration:' + s.d + 's;animation-delay:-' + (i * 2.3).toFixed(1) + 's">' + island(s.cells(), 20, null, s.far) + '</i>';
    });
    box.innerHTML = h;
  }
  // タイトル（第6期 1a・1b）：かたむいた ロゴ（字ごとに 色）・大きな ピクシー（島の上で ふわふわ）・ただよう 丸・星・宝石。
  // どれも この中の 絵（CSS と SVG）。よその ゲームの 絵・ロゴは まねしない
  var TL_LETTERS = [['P', '#ff9800'], ['i', '#2a9fd4'], ['x', '#ffc928'], ['S', '#ef6c8f'], ['e', '#3dbb85'], ['e', '#9b6fd6']];
  function titleLogoHTML() {
    return '<div class="tl-pill">見つけて！</div><div class="tl-word">' + TL_LETTERS.map(function (l, k) {
      return '<b style="--k:' + k + '"><i style="--c:' + l[1] + ';--d:' + shade(l[1], -0.32) + '">' + l[0] + '</i></b>';
    }).join('') + '</div>';
  }
  // ただよう かざり：[x, y, 大きさ（cqmin）, 種類, 色, 周期（秒）]。ロゴ・ピクシー・ボタンの 上には 大きく かからない 場所
  var TDECO = [
    [34, 4.5, 5, 'star', '#ffd54f', 9], [52, 11, 3.4, 'bub', '#9fd8f5', 11], [76, 5, 4, 'gem', '#ef6c8f', 10], [104, 9, 5.5, 'bub', '#ffc6d4', 12],
    [128, 4, 3.6, 'star', '#ffffff', 8.5], [148, 16, 3, 'gem', '#3dbb85', 9.5], [6, 30, 4.4, 'bub', '#ffe48a', 13], [8, 62, 5.4, 'gem', '#2a9fd4', 11],
    [22, 82, 4.2, 'star', '#ffd54f', 10], [40, 70, 3.6, 'bub', '#cfeefb', 12], [124, 80, 4.6, 'star', '#ff9800', 9], [147, 84, 4, 'bub', '#d9b0ff', 11.5],
    [172, 44, 3.8, 'gem', '#ffae00', 10.5], [99, 64, 3.2, 'gem', '#9b59d0', 12]
  ];
  function buildTitleArt() {
    var lg = $('tlogo'); if (lg && !lg.firstChild) lg.innerHTML = titleLogoHTML();
    var body = $('tp-body'); if (body) body.innerHTML = mascot(pal(settings.palette));
    var isle = $('tp-isle');
    if (isle) isle.innerHTML = island(slab(5, 4, 'grass').concat(slab(5, 4, 'dirt', -1)).concat([[0, 0, 1, 'cream'], [1, 0, 1, 'sky'], [4, 0, 1, 'gold'], [4, 1, 1, 'orange'], [0, 3, 1, 'pink'], [4, 3, 1, 'mint'], [4, 0, 2, 'cream']]), 20);
    var dc = $('tdeco');
    if (dc && !dc.firstChild) dc.innerHTML = TDECO.map(function (d, i) {
      var st = 'left:' + d[0] + 'cqmin;top:' + d[1] + 'cqmin;width:' + d[2] + 'cqmin;height:' + d[2] + 'cqmin;--c:' + d[4] + ';--d:' + d[5] + 's;--dl:-' + (i * 1.7).toFixed(1) + 's;--r:' + (i % 2 ? -10 : 10) + 'deg';
      return '<i class="' + d[3] + '" style="' + st + '">' + (d[3] === 'gem' ? gemSvg(d[4], shade(d[4], 0.5)) : '') + '</i>';
    }).join('');
  }

  /* ===== U05. 状態 ===== */
  var state = 'boot', sub = 'how';
  var gameMode = 'solo';          // 'race' | 'count' | 'solo'
  var opp = '';                   // 'cpu' | 'net' | ''
  var netRole = '', netOn = false, netTok = 0, netConnected = false, joined = false;
  var code = '', remotePal = null, netPals = null, netSearch = null;
  var sel = null, loading = false, loadTok = 0, loadingPlay = false;
  var map = null, myIndex = 0, camMode = 0, running = false, modalOpen = false, isPaused = false;
  // 連戦：{ n, ids:[見本の id], i:いまの回（0から）, rounds:[{title, res, a, b, time}], kind }。1かいの ときは null
  var series = null, slots = [], slotAt = 0, queuedMap = null, queueTimer = 0, pickHead = '', lastSafe = null;
  var pressed = {}, guard = false, hostRetry = 0, recorded = false, ended = false, modalKind = 'quit', sw = null, tipTimer = 0, endTimer = 0, readyTimer = 0;
  var navKey = '', noticeTimer = 0;
  var remotePaused = false, sentPause = false; // 通信：ともだちが ホームのモーダルを開いている／自分が止めたことを 知らせたか
  var timeLeft = COUNT_SEC, shownSec = -1, scores = [0, 0], totalTreasure = 1;
  var lastT = 0, rafId = 0, curLevel = 'normal', curSpeed = 'normal', gemGlowT = -1;
  // プレイの段階：'wait'（通信のそろい待ち）| 'count'（3・2・1・GO!）| 'run' | 'announce'（獲得宣言）| 'end'
  var phase = 'idle', cdT = 0, cdStep = -1, counting = false;
  var elapsed = 0, raceTime = null, winner = -1;
  var owners = {}, announced = {}, annQueue = [], ann = null;
  var onoSide = 0, myPal = 0, oppPal = 1;
  var bootReady = false;
  var els = {};

  /* ===== U06. ボタンの共通の登録（すべて e.stopPropagation(); e.preventDefault();） ===== */
  function stopEv(e) { e.stopPropagation(); e.preventDefault(); }
  function tap(el, fn) {
    var armed = false;
    el.addEventListener('pointerdown', function (e) { e.stopPropagation(); e.preventDefault(); armed = true; el.classList.add('down'); unlock(); });
    el.addEventListener('pointerup', function (e) {
      e.stopPropagation(); e.preventDefault();
      var was = armed; armed = false; el.classList.remove('down');
      if (was) { sfx('tap'); fn(e); }
    });
    function off(e) { e.stopPropagation(); e.preventDefault(); armed = false; el.classList.remove('down'); }
    el.addEventListener('pointercancel', off);
    el.addEventListener('pointerleave', off);
    el.addEventListener('click', stopEv);
    el.addEventListener('contextmenu', stopEv);
  }
  function setBtnDown(act, on) {
    var list = doc.querySelectorAll('[data-act="' + act + '"]');
    for (var i = 0; i < list.length; i++) list[i].classList.toggle('down', on);
  }
  function press(act, on) {
    if (!!pressed[act] === on) return;
    pressed[act] = on;
    setBtnDown(act, on);
    call('World', 'press', act, on);
  }
  function releaseAll() { Object.keys(pressed).forEach(function (a) { if (pressed[a]) press(a, false); }); }
  function inputLocked() { return modalOpen || isPaused || ended || phase !== 'run'; }
  // 押している間だけ効く操作ボタン（すすむ・ドリルアタック・ジャンプドリル。第6期：ジャンプの ボタンは なく、ジャンプドリルを みじかく おすと ジャンプ）
  function hold(el, act) {
    var pid = null;
    el.addEventListener('pointerdown', function (e) {
      e.stopPropagation(); e.preventDefault(); unlock();
      if (inputLocked()) return;
      pid = e.pointerId;
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
      press(act, true);
    });
    function up(e) { e.stopPropagation(); e.preventDefault(); if (pid === null || e.pointerId === pid) { pid = null; press(act, false); } }
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', function (e) { if (pid !== null && e.pointerId === pid) { pid = null; press(act, false); } });
    el.addEventListener('click', stopEv);
    el.addEventListener('contextmenu', stopEv);
  }

  function buildLogos() {
    var list = doc.querySelectorAll('[data-logo]');
    for (var i = 0; i < list.length; i++) list[i].innerHTML = logoHTML();
  }

  /* ===== U07. 進行ボタン #nav ===== */
  function navItems() {
    // タイトル：「はじめる」だけ（下の中央）。「せってい」は 左上の 歯車のボタン（#gear）
    if (state === 'title') return [{ label: 'はじめる', icon: 'play', kind: 'primary hero', fn: startHow }];
    if (state === 'setting') {
      if (sub === 'pick' && !loading && !loadingPlay && (seriesMode() || sel)) return [{ label: 'しゅっぱつ！', icon: 'go', kind: 'primary', fn: depart }];
      if (sub === 'keypad' && code.length === 4) return [{ label: 'つなぐ！', icon: 'link', kind: 'primary', fn: doJoin }];
      if (sub === 'error') return [{ label: 'もういちど', icon: 'again', kind: 'primary', fn: retry }];
      return [];
    }
    if (state === 'ending') {
      if (loadingPlay) return [];
      // 連戦：つぎの回へ（クライアントは ホストを まつ「まってね」）／さいごの回の あとは ごうけい
      if (series && series.i < series.n - 1) {
        if (opp === 'net' && netRole === 'join') return [{ label: 'まってね', icon: 'again', kind: 'secondary wait', fn: function () {} }];
        return [{ label: 'つぎへ（' + (series.i + 2) + '/' + series.n + '）', icon: 'go', kind: 'primary', fn: nextRound }];
      }
      if (series) return [{ label: 'ごうけいを みる', icon: 'go', kind: 'primary', fn: showTotal }];
      return [
        { label: 'もういちど', icon: 'again', kind: 'primary', fn: again },
        { label: 'おわる', icon: 'stop', kind: 'secondary', fn: function () { go('quit'); } }];
    }
    if (state === 'total') return [
      { label: 'もういちど', icon: 'again', kind: 'primary', fn: again },
      { label: 'おわる', icon: 'stop', kind: 'secondary', fn: function () { go('quit'); } }];
    if (state === 'quit') return [{ label: 'はじめから', icon: 'home', kind: 'primary', fn: function () { resetGame(); } }];
    return [];
  }
  function renderNav() {
    var items = navItems();
    var key = state + '|' + sub + '|' + (loadingPlay ? 'L' : '') + items.map(function (i) { return i.label || '-'; }).join('/');
    if (key === navKey) return;
    navKey = key;
    els.nav.innerHTML = '';
    items.forEach(function (it) {
      if (it.brk) { var br = doc.createElement('div'); br.className = 'brk'; els.nav.appendChild(br); return; }
      var b = doc.createElement('button');
      b.type = 'button'; b.tabIndex = -1; b.className = 'nbtn ' + it.kind;
      b.innerHTML = '<i>' + ICON[it.icon] + '</i><span>' + it.label + '</span>';
      b.setAttribute('data-nav', it.label);
      tap(b, it.fn);
      els.nav.appendChild(b);
    });
  }

  /* ===== U08. 画面遷移（BGM もここで切り替える） ===== */
  function go(name) {
    var from = state;
    clearTimeout(endTimer); doc.body.classList.remove('endwait');
    if (from === 'play' && name !== 'play') { releaseAll(); leavePlayFx(); remotePaused = false; sentPause = false; if (els.waitnote) els.waitnote.classList.remove('on'); }
    if (name === 'title' || name === 'quit') { stopGame(); closeNet(); gameMode = 'solo'; opp = ''; sel = null; loading = false; hideNotice(); endSeries(); }
    if (name === 'ending') stopGame();
    state = name;
    doc.body.setAttribute('data-state', name);
    if (name !== 'setting') sub = 'how';
    if (from === 'play' && name !== 'play') { sw = null; hideTip(); }
    if (name === 'title') buildTitleArt();
    // BGM（第6期 7a）：タイトル・せってい・プレイは せっていの曲（settings.bgm）を ながしつづける（同じ名前なら Sfx が つづける）。
    // 結果・ごうけいは ジングル。Quit は全部止める
    if (name === 'title' || name === 'setting' || name === 'play') call('Sfx', 'bgm', curTrack());
    else if (name === 'ending' || name === 'total') call('Sfx', 'bgm', null);
    else if (name === 'quit') call('Sfx', 'stopAll');
    if (name === 'ending') fillEnding.apply(null, [].slice.call(arguments, 1));
    if (name === 'total') fillTotal();
    if (name === 'ending' && queuedMap) { // クライアント：結果の 前に ホストの つぎの 地図が とどいていた
      clearTimeout(queueTimer);
      queueTimer = setTimeout(function () { var d = queuedMap; queuedMap = null; if (d && state === 'ending' && series) takeMap(d); }, 2500);
    }
    if (from === 'play' && name !== 'play') applyPause(); // ともだちの一時停止は プレイの外へは もちこまない
    renderNav();
  }
  function leavePlayFx() {
    counting = false; phase = 'idle'; ann = null; annQueue = [];
    doc.body.classList.remove('counting', 'announcing', 'frozen', 'camtop', 'noband', 'prestart');
    gemGlowT = -1; clearTimeout(glowTimer); if (els.sonar) els.sonar.classList.remove('glow');
    call('Sfx', 'engine', 'idle', 0);
    clearOno();
  }

  var HEADS = { how: 'あそびかたを えらんでね', who: 'だれと あそぶ？', choice: 'どちらに する？', code: 'この ばんごうを ともだちに おしえてね', keypad: 'ばんごうを いれてね', msg: 'ちょっと まってね', error: 'あれれ？', pick: 'ちずを えらんでね', level: 'むずかしさを えらんでね', opts: 'せってい' };
  function setSub(s, headText) {
    sub = s;
    els.setting.setAttribute('data-sub', s);
    els.sethead.textContent = headText || HEADS[s] || '';
    renderNav();
  }
  function enterSetting(s, head) { go('setting'); setSub(s, head); }
  function setMode(k) { gameMode = k; doc.body.setAttribute('data-mode', k); }

  /* ===== U09. 設定・選択の流れ：タイトル → あそびかた → だれと？ → むずかしさ → ちず → しゅっぱつ ===== */
  function startHow() { setMode('solo'); opp = ''; sel = null; loading = false; netRole = ''; renderArts(); enterSetting('how'); }
  function chooseKind(k) {
    setMode(k); sel = null; loading = false;
    if (k === 'solo') { opp = ''; goPick(); } else { opp = ''; setSub('who'); }
  }
  function chooseWho(o) {
    opp = o; sel = null; loading = false;
    if (o === 'cpu') { renderLevels(); setSub('level'); } else { netRole = ''; setSub('choice'); }
  }
  function goPick(head) { sel = null; loading = false; resetSlots(false); clears = loadClears(); pickHead = head || HEADS.pick; renderCards(); renderPreview(); setSub('pick', head); updatePickHead(); rowEdges(); } // 列が 見えてから はしの ぼかし・矢印を きめる
  function openSettings() { renderSettings(); enterSetting('opts'); }
  function backFromSetting() {
    var s = sub;
    if (s === 'how' || s === 'opts') { go('title'); return; }
    if (s === 'who') { setSub('how'); return; }
    if (s === 'level') { setSub('who'); return; }
    if (s === 'pick') {
      if (gameMode === 'solo') setSub('how');
      else if (opp === 'cpu') { sel = null; loading = false; renderLevels(); setSub('level'); }
      else { closeNet(); sel = null; loading = false; setSub('choice'); }
      return;
    }
    if (s === 'choice') { setSub('who'); return; }
    if (opp === 'net') { closeNet(); sel = null; loading = false; setSub('choice'); return; }
    go('title');
  }
  function again() {
    endSeries();
    if (opp === 'net') { startHow(); return; }
    enterSetting('pick'); goPick();
  }
  function renderArts() {
    var arts = doc.querySelectorAll('[data-art]');
    for (var a = 0; a < arts.length; a++) { var f = ART[arts[a].getAttribute('data-art')]; arts[a].innerHTML = f ? f() : ''; }
  }

  /* ===== U10. むずかしさ・せってい（シーカーの いろ／さがしかた ほか） ===== */
  function renderLevels() {
    var list = doc.querySelectorAll('.lvcard');
    for (var i = 0; i < list.length; i++) {
      var lv = list[i].getAttribute('data-level');
      list[i].querySelector('.lvpic').innerHTML = LVPIC[lv];
      var k = gameMode === 'count' ? 'count' : 'race';
      list[i].querySelector('em').innerHTML = recLines(k, recOf(k, 'cpu', lv), 'cpu').slice(0, 2).join('<br>');
      list[i].classList.toggle('on', settings.level === lv);
    }
  }
  function chooseLevel(lv) {
    if (LEVELS.indexOf(lv) < 0) return;
    settings.level = lv; saveSettings(); renderLevels();
    goPick();
  }
  function buildSwatches() {
    var box = els.swatches; if (!box) return;
    box.innerHTML = '';
    for (var n = 0; n < 10; n++) (function (n) {
      var b = doc.createElement('button');
      b.type = 'button'; b.tabIndex = -1; b.className = 'swatch'; b.setAttribute('data-pal', n);
      b.innerHTML = seekerPic(n) + '<span></span>';
      b.querySelector('span').textContent = pal(n).name;
      b.setAttribute('aria-label', pal(n).name);
      tap(b, function () { settings.palette = n; saveSettings(); renderSettings(); });
      box.appendChild(b);
    })(n);
  }
  function renderSettings() {
    var segs = doc.querySelectorAll('.seg button[data-set]');
    for (var i = 0; i < segs.length; i++) {
      var k = segs[i].getAttribute('data-set'), raw = segs[i].getAttribute('data-val');
      var v = optVal(k, raw);
      var on = (settings[k] === v);
      segs[i].classList.toggle('on', on);
      segs[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    var sw2 = doc.querySelectorAll('.swatch');
    for (var j = 0; j < sw2.length; j++) sw2[j].classList.toggle('on', +sw2[j].getAttribute('data-pal') === settings.palette);
    var h = function (id, t) { var e = $(id); if (e) e.textContent = t; };
    h('hint-swipeRev', settings.swipeRev ? 'みぎに なぞると ひだりを むく' : 'みぎに なぞると みぎを むく');
    h('hint-binary', settings.binary ? 'しろと くろの 2いろ' : 'いろの こさで つくる');
    h('hint-search', settings.search === 'sonar' ? 'ひかりの はしらは でないよ' : 'たからの ばしょから ひかりが でるよ');
    h('hint-speed', { fast: 'シーカーも コンピューターも はやいよ', normal: 'ちょうど いい はやさだよ', slow: 'ゆっくり すすむよ' }[settings.speed] || '');
    // おんがくは えらぶと すぐ かわるので 説明の 行は ない（高さを とらない）
    var t = recTotals();
    h('hint-record', 'くらべっこ ' + t.all + 'かい・カード ★' + clearTotal());
  }
  // ボタンの data-val を 設定の値に：さがしかた・スピード・おんがく は 文字のまま、ほかは 1/0 → true/false
  function optVal(k, raw) { return (k === 'search' || k === 'speed' || k === 'bgm') ? raw : (raw === '1'); }
  function setOpt(k, v) {
    settings[k] = v; saveSettings(); renderSettings();
    // 第6期 7a：えらんだ曲に すぐ きりかえて、そのまま ながしつづける（試し鳴らしで もどさない。タイトル・プレイでも この曲）
    if (k === 'bgm') call('Sfx', 'bgm', curTrack());
  }
  // おんがくの ボタン（Sfx.PLAY_TRACKS の順。無ければ 控えの7曲）
  function buildTrackSeg() {
    var box = $('seg-bgm'); if (!box) return;
    box.innerHTML = '';
    playTracks().forEach(function (t) {
      var b = doc.createElement('button');
      b.type = 'button'; b.tabIndex = -1; b.setAttribute('data-set', 'bgm'); b.setAttribute('data-val', t.name);
      b.textContent = t.label;
      box.appendChild(b);
    });
  }
  // 第6期 1c：タイトルには くらべっこの きろくを 出さない（記録の 保存と、せっていの「きろくを けす」は そのまま）
  // きろくを けす：くらべっこの きろく と コレクションカードの クリア回数（pixy_clear_records）の 両方（確認の モーダルの あと）
  function resetRecord() { record = defaultRecord(); saveRecord(); clears = {}; try { window.localStorage.removeItem(KEY_CLR); } catch (e) {} renderSettings(); renderLevels(); }

  /* ===== U11. ちずえらび（見本・よみこみ。きみの シーカーの プレビューつき） ===== */
  var thumbs = {};
  function thumb(id) {
    if (thumbs[id] !== undefined) return thumbs[id];
    var u = '';
    try {
      var cv = call('MapGen', 'presetCanvas', id);
      if (cv && cv.width) {
        var k = 96 / Math.max(cv.width, cv.height), t = doc.createElement('canvas');
        t.width = Math.max(1, Math.round(cv.width * k)); t.height = Math.max(1, Math.round(cv.height * k));
        var g = t.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(cv, 0, 0, t.width, t.height);
        u = t.toDataURL('image/png');
      }
    } catch (e) { u = ''; }
    thumbs[id] = u; return u;
  }
  // ちずえらび：上に 種類の タブ（よじじゅくご・ことわざ・えいご・イラスト）、その下に 1列の カードが 横に ならび、指で 横に なぞって 次々に 見られる
  // （ブラウザの横スクロール：慣性・scroll-snap。iPad Safari でも うごくよう 列とその中は touch-action:pan-x。列では touchmove を止めない）。
  // 右はしの カードは 少しだけ 見えて「まだ つづく」ことが わかる。下に「ランダム」と「えを よみこむ」
  var mapTab = 'yoji', rowDragAt = 0;
  // 種類：yoji|kotowaza|eigo|rekishi（kind の無い 古い見本は yoji。イラストなど ほかの種類は 出さない）
  function kindOf(p) { var k = p && p.kind; if (!k) return 'yoji'; return MAP_KINDS.some(function (m) { return m.kind === k; }) ? k : ''; }
  function allPresets() { var l = prop('MapGen', 'presets'); return (l && l.length) ? l.filter(function (p) { return p && p.id && kindOf(p); }) : []; }
  function presetById(id) { return allPresets().filter(function (q) { return q.id === id; })[0] || null; }
  function kindName(k) { var m = MAP_KINDS.filter(function (x) { return x.kind === k; })[0]; return m ? m.name : ''; }
  // れきしの カードに 小さく 出す 年（いみの 文の さいしょの「〇〇年」）
  function yearOf(t) { var m = /(\d+)\s*年/.exec(String(t || '')); return m ? m[1] + '年' : ''; }
  // 人の 名前を 2行に（「・」や 空白で。無ければ まん中で）
  function nameLines(t) {
    t = String(t || ''); if (t.length <= 6) return [t];
    var at = -1, half = t.length / 2;
    for (var i = 1; i < t.length; i++) if (/[・\s]/.test(t.charAt(i)) && (at < 0 || Math.abs(i - half) < Math.abs(at - half))) at = i;
    if (at > 0) return [t.slice(0, t.charAt(at) === '・' ? at + 1 : at).trim(), t.slice(at + 1).trim()];
    var k = Math.ceil(half); return [t.slice(0, k), t.slice(k)];
  }
  // ことわざの 字を 行に わける（1行 6字まで。空白、または ひらがな→漢字 の かわりめで わける。それが無ければ 6字で）
  //   例：石の上にも／三年、ちりも／積もれば／山となる、好きこそ物の／上手なれ
  function splitLines(t, max) {
    max = max || 6;
    var words = String(t || '').split(/\s+/).filter(Boolean), src = words.join(''), cuts = {}, pos = 0;
    words.forEach(function (w, i) { pos += w.length; if (i < words.length - 1) cuts[pos] = 2; });
    var hira = /[ぁ-んー]/, kanji = /[一-龥々]/;
    for (var i = 1; i < src.length; i++) if (!cuts[i] && hira.test(src.charAt(i - 1)) && kanji.test(src.charAt(i))) cuts[i] = 1;
    if (src.length <= max) return [src];
    var out = [], st = 0;
    while (src.length - st > max) {
      var best = -1;
      for (var k = st + max; k > st + 1; k--) if (cuts[k]) { best = k; break; }
      if (best < 0) best = st + max;
      out.push(src.slice(st, best)); st = best;
    }
    out.push(src.slice(st));
    return out;
  }
  function twoLines(t) { return splitLines(t, 6); }
  // コレクションカード（第7期 2）：上に 文字、下に よみ、左上の 角に クリア回数「★12」。クリア回数で 背景と 枠の 色が かわる（clearTier）
  function cardFor(p) {
    var k = kindOf(p), c = doc.createElement('button'), n = clearsOf(p.id), tier = clearTier(n);
    c.type = 'button'; c.tabIndex = -1; c.className = 'card ' + k + ' tier t' + tier; c.setAttribute('data-id', p.id); c.setAttribute('data-kind', k); c.setAttribute('data-tier', tier);
    var mean = k === 'eigo' ? (p.meaning || '') : (k === 'rekishi' ? (p.year ? p.year + '年' : yearOf(p.meaning)) : '');
    c.innerHTML = '<span class="kan"></span><span class="yomi"></span>' + (mean ? '<span class="mean"></span>' : '') + (n > 0 ? '<b class="clr"></b>' : '');
    var kan = c.querySelector('.kan');
    var lines = k === 'kotowaza' ? twoLines(p.title) : (k === 'rekishi' ? nameLines(p.title) : (k === 'genso' ? splitLines(p.title, 4) : null));
    if (lines) {
      lines.forEach(function (ln, i) { if (i) kan.appendChild(doc.createElement('br')); kan.appendChild(doc.createTextNode(ln)); });
      kan.classList.toggle('two', lines.length === 2); kan.classList.toggle('three', lines.length > 2);
      if (k === 'rekishi') kan.classList.toggle('long', lines.length === 1 && String(p.title || '').length >= 5);
    } else { kan.textContent = p.title; if (k === 'eigo') kan.classList.toggle('long', String(p.title || '').length >= 6); }
    var yo = p.reading || '';
    if (yo && yo.replace(/\s/g, '') === String(p.title || '').replace(/\s/g, '')) yo = '';
    setYomi(c.querySelector('.yomi'), yo, k === 'kotowaza' || k === 'genso');
    if (mean) c.querySelector('.mean').textContent = mean;
    if (n > 0) { c.querySelector('.clr').textContent = '★' + n; c.setAttribute('aria-label', p.title + ' ' + n + 'かい クリア'); }
    tap(c, function () { if (Date.now() - rowDragAt < 300) return; if (seriesMode()) putSlot(p.id); else choosePreset(p); });
    return c;
  }
  function renderCards() {
    var presets = allPresets(), grid = els.cards;
    grid.innerHTML = ''; grid.className = 'maps';
    var by = {}; MAP_KINDS.forEach(function (m) { by[m.kind] = []; });
    presets.forEach(function (p) { by[kindOf(p)].push(p); });
    if (!by[mapTab] || !by[mapTab].length) { var f0 = MAP_KINDS.filter(function (m) { return by[m.kind].length; })[0]; mapTab = f0 ? f0.kind : 'yoji'; }
    // タブ（見出し）
    var tabs = doc.createElement('div'); tabs.className = 'mtabs'; tabs.setAttribute('role', 'tablist');
    MAP_KINDS.forEach(function (m) {
      if (!by[m.kind].length) return;
      var t = doc.createElement('button');
      t.type = 'button'; t.tabIndex = -1; t.className = 'mtab ' + m.kind; t.setAttribute('data-tab', m.kind); t.setAttribute('role', 'tab');
      t.innerHTML = '<i></i><span></span><b></b>';
      t.querySelector('span').textContent = m.name; t.querySelector('b').textContent = by[m.kind].length;
      tap(t, function () { showTab(m.kind, true); });
      tabs.appendChild(t);
    });
    grid.appendChild(tabs);
    // カードの列（種類ごとに 1列。見えるのは えらんだ タブの 列だけ）
    var wrap = doc.createElement('div'); wrap.className = 'mrows';
    MAP_KINDS.forEach(function (m) {
      if (!by[m.kind].length) return;
      var row = doc.createElement('div'); row.className = 'mrow ' + m.kind; row.setAttribute('data-kind', m.kind); row.setAttribute('aria-label', m.name);
      by[m.kind].forEach(function (p) { row.appendChild(cardFor(p)); });
      var end = doc.createElement('i'); end.className = 'mend'; row.appendChild(end); // 右はしの あき（さいごの カードの ✓ が 切れない）
      bindRow(row);
      wrap.appendChild(row);
    });
    ['prev', 'next'].forEach(function (d) {
      var b = doc.createElement('button');
      b.type = 'button'; b.tabIndex = -1; b.className = 'mnav ' + d; b.setAttribute('aria-label', d === 'next' ? 'つぎ' : 'まえ');
      b.innerHTML = '<svg viewBox="0 0 24 24"><path d="' + (d === 'next' ? 'M9 5l7 7-7 7' : 'M15 5l-7 7 7 7') + '" fill="none" stroke="currentColor" stroke-width="3.400" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      tap(b, function () { var r = curRow(); if (r) r.scrollBy({ left: (d === 'next' ? 1 : -1) * r.clientWidth * 0.75, behavior: 'smooth' }); });
      wrap.appendChild(b);
    });
    grid.appendChild(wrap);
    // ランダム と えを よみこむ
    var tools = doc.createElement('div'); tools.className = 'mtools';
    grid.classList.toggle('series', seriesMode()); // 連戦：えを よみこむ は 出さない（よみこんだ えは 1かい だけ）
    var rnd = doc.createElement('button');
    rnd.type = 'button'; rnd.tabIndex = -1; rnd.className = 'card tool random'; rnd.id = 'm-random';
    rnd.innerHTML = '<i class="ic dice">' + ICON.dice + '</i><span class="kan">ランダム</span>';
    tap(rnd, pickRandom);
    tools.appendChild(rnd);
    var f = doc.createElement('div');
    f.className = 'card tool file'; f.setAttribute('data-id', 'file');
    f.innerHTML = '<i class="ic">' + ICON.pic + '</i><span class="kan">えを よみこむ</span>' + (settings.binary ? '<span class="bw">しろくろ</span>' : '') + '<input type="file" accept="image/*" aria-label="えを よみこむ">';
    var inp = f.querySelector('input');
    // ファイル選択欄だけは既定動作を止めない（止めると選択画面が開かない）。他へ伝わらないよう伝播だけ止める
    ['pointerdown', 'pointerup'].forEach(function (n) { inp.addEventListener(n, function (e) { e.stopPropagation(); unlock(); }); });
    inp.addEventListener('change', function () {
      var file = inp.files && inp.files[0];
      inp.value = '';
      if (file) chooseFile(file);
    });
    tools.appendChild(f);
    grid.appendChild(tools);
    showTab(mapTab, false);
    markCards();
  }
  function curRow() { return els.cards.querySelector('.mrow.on'); }
  function showTab(kind, user) {
    mapTab = kind;
    var tabs = els.cards.querySelectorAll('.mtab'), rows = els.cards.querySelectorAll('.mrow');
    for (var i = 0; i < tabs.length; i++) { var on = tabs[i].getAttribute('data-tab') === kind; tabs[i].classList.toggle('on', on); tabs[i].setAttribute('aria-selected', on ? 'true' : 'false'); }
    for (var j = 0; j < rows.length; j++) rows[j].classList.toggle('on', rows[j].getAttribute('data-kind') === kind);
    if (user) { var r = curRow(); if (r) r.scrollLeft = 0; }
    rowEdges();
    updatePickHead();
  }
  // 列の はし：まだ 先が あるときは 右（左）を うすく ぼかし、矢印を出す
  function rowEdges() {
    var r = curRow(), w = els.cards.querySelector('.mrows'); if (!w) return;
    var max = r ? r.scrollWidth - r.clientWidth : 0, x = r ? r.scrollLeft : 0;
    w.classList.toggle('more-r', max > 2 && x < max - 2);
    w.classList.toggle('more-l', x > 2);
  }
  // 列の うごき：指（touch）は ブラウザの 横スクロールに まかせる（ここでは 止めない）。
  // マウスは つかんで 横に うごかせる（うごかしたら カードの タップは しない）。ホイールの たて回しは 横へ
  function bindRow(row) {
    var dr = null;
    row.addEventListener('scroll', rowEdges, { passive: true });
    row.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      dr = { x: e.clientX, sl: row.scrollLeft, moved: false, id: e.pointerId };
    }, true);
    function mv(e) {
      if (!dr || e.pointerId !== dr.id) return;
      var dx = e.clientX - dr.x;
      if (!dr.moved && Math.abs(dx) > 6) { dr.moved = true; row.classList.add('drag'); }
      if (dr.moved) { row.scrollLeft = dr.sl - dx; rowDragAt = Date.now(); }
    }
    function up(e) { if (!dr || (e && e.pointerId !== dr.id)) return; if (dr.moved) rowDragAt = Date.now(); dr = null; row.classList.remove('drag'); }
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    row.addEventListener('wheel', function (e) {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { row.scrollLeft += e.deltaY; e.preventDefault(); }
    }, { passive: false });
  }
  // ランダム：1かいの ときは 見本の中から 1つ えらび、カードを おしたときと おなじように すすむ（その種類の タブへ うつり、カードを 見えるところへ）。
  // 3かい 以上の ときは 枠を ぜんぶ「おまかせ」に して すぐ スタート（第7期 4：えらんでいる 種類から 重ならない ランダム）
  function pickRandom() {
    var list = allPresets(); if (!list.length || loading || loadingPlay) return;
    if (seriesMode()) { resetSlots(false); renderPreview(); markCards(); depart(); return; }
    var cur = sel && sel.id, pool = list.filter(function (q) { return q.id !== cur; });
    if (!pool.length) pool = list;
    var p = pool[Math.floor(Math.random() * pool.length)];
    showTab(kindOf(p), false);
    var r = curRow(), c = r && r.querySelector('.card[data-id="' + p.id + '"]');
    if (r && c) {
      var x = Math.max(0, c.offsetLeft - (r.clientWidth - c.offsetWidth) / 2);
      try { r.scrollTo({ left: x, behavior: 'smooth' }); } catch (e) { r.scrollLeft = x; }
    }
    choosePreset(p);
  }
  // 連戦の かいすう（1・3・5・10）。せっていに 保存して つぎも おなじ
  function roundsN() { return SERIES_NS.indexOf(settings.rounds) >= 0 ? settings.rounds : 1; }
  // 連戦の 事前指定（第7期 4）：3かい 以上では 回数ぶんの 枠を ならべ、1つずつ 地図を きめる（null＝おまかせ）。
  // よみこんだ え を えらんでいる ときは 1かい（枠は 出さない）
  function seriesMode() { return roundsN() > 1 && !(sel && sel.id === 'file'); }
  function resetSlots(keep) {
    var n = roundsN(), old = keep ? slots : [];
    slots = []; for (var i = 0; i < n; i++) slots.push(old[i] || null);
    if (keep && sel && sel.id && sel.id !== 'file' && n > 1 && slots.indexOf(sel.id) < 0 && !slots[0]) slots[0] = sel.id;
    slotAt = 0; for (var k = 0; k < n; k++) if (!slots[k]) { slotAt = k; break; }
  }
  // カードを おした：いまの 枠に 入れて、つぎの あいている 枠へ（なければ となりの 枠へ）
  function putSlot(id) {
    if (!seriesMode() || loadingPlay) return;
    var n = slots.length; if (!n) return;
    slots[slotAt] = id;
    var nx = -1;
    for (var d = 1; d < n; d++) { var q = (slotAt + d) % n; if (!slots[q]) { nx = q; break; } }
    slotAt = nx >= 0 ? nx : Math.min(slotAt + 1, n - 1);
    renderSlots(); markCards(); renderNav();
  }
  // 枠を おした：ちがう 枠なら その枠を えらぶ。いまの 枠を もう一度 おすと「おまかせ」に もどす
  function tapSlot(i) {
    if (i < 0 || i >= slots.length || loadingPlay) return;
    if (i === slotAt && slots[i]) slots[i] = null; else slotAt = i;
    renderSlots(); markCards();
  }
  function setRounds(n) {
    if (SERIES_NS.indexOf(n) < 0) return;
    settings.rounds = n; saveSettings();
    if (sel && sel.id === 'file' && n > 1) { sel = null; } // よみこんだ えは 1かい だけ
    resetSlots(true);
    var g = els.cards; if (g) g.classList.toggle('series', seriesMode());
    renderRounds(); renderPreview(); markCards(); navKey = ''; renderNav(); updatePickHead();
  }
  function renderRounds() {
    var bs = els.preview.querySelectorAll('.rounds button');
    for (var i = 0; i < bs.length; i++) { var on = +bs[i].getAttribute('data-n') === roundsN(); bs[i].classList.toggle('on', on); bs[i].setAttribute('aria-pressed', on ? 'true' : 'false'); }
  }
  // 見出し：3かい 以上の ときは「3かい ぶんの ちずを えらんでね」
  function updatePickHead() {
    if (state !== 'setting' || sub !== 'pick') return;
    var n = roundsN(), t = pickHead || HEADS.pick;
    if (n > 1) t = n + 'かい ぶんの ちずを えらんでね';
    els.sethead.textContent = t;
    els.sethead.classList.toggle('series', n > 1);
  }
  function markCards() {
    var list = els.cards.querySelectorAll('.card'), ser = seriesMode();
    for (var i = 0; i < list.length; i++) {
      var id = list[i].getAttribute('data-id');
      list[i].classList.toggle('on', ser ? (!!id && slots.indexOf(id) >= 0) : !!(sel && sel.id === id));
    }
  }
  // 右の 箱：いちばん上に「なんかい あそぶ？」（1・3・5・10かい）、その下に えらんだ ちず（1かい）か 枠（3かい 以上）
  function roundsHTML() {
    return '<div class="rounds"><span class="rl">なんかい あそぶ？</span><div class="rg">' +
      SERIES_NS.map(function (n) { return '<button type="button" tabindex="-1" data-n="' + n + '">' + n + 'かい</button>'; }).join('') + '</div></div>';
  }
  // 枠：ばんごう・ことば（おまかせ は さいころ）。いまの 枠は オレンジの 輪
  function renderSlots() {
    var box = els.preview.querySelector('.slots'); if (!box) return;
    box.innerHTML = '';
    box.className = 'slots c' + (slots.length > 5 ? 2 : 1) + ' n' + slots.length;
    slots.forEach(function (id, i) {
      var b = doc.createElement('button'), p = id ? presetById(id) : null;
      b.type = 'button'; b.tabIndex = -1; b.className = 'slot' + (i === slotAt ? ' at' : '') + (p ? ' fill' : ' omakase');
      b.setAttribute('data-si', i);
      b.innerHTML = '<b></b>' + (p ? '' : '<i class="sd">' + ICON.dice + '</i>') + '<span></span>';
      b.querySelector('b').textContent = i + 1;
      b.querySelector('span').textContent = p ? String(p.title || '').replace(/\s+/g, '') : 'おまかせ';
      b.setAttribute('aria-label', (i + 1) + 'かいめ ' + (p ? p.title : 'おまかせ'));
      tap(b, function () { tapSlot(i); });
      box.appendChild(b);
    });
  }
  function renderPreview(msg) {
    var p = els.preview, h = '', ser = seriesMode() && !msg;
    if (ser) h = '<div class="slots"></div>';
    else if (loading) h = '<div class="spin"></div><div class="hint">つくっているよ…</div>';
    else if (msg) h = '<div class="hint">' + msg + '</div>';
    else if (sel && sel.map) h = (sel.map.picture && sel.id === 'file' ? '<img class="mapimg" alt="">' : '') + // 見本は カードに 字が あるので 絵は よみこんだ ときだけ
       '<div class="pt"></div><div class="py"></div><div class="pm"></div>';
    else h = '<div class="hint">すきな ちずを<br>えらんでね</div>';
    p.innerHTML = roundsHTML() + '<div class="pinfo' + (ser ? ' ser' : '') + '">' + h + '</div>';
    var rb = p.querySelectorAll('.rounds button');
    for (var ri = 0; ri < rb.length; ri++) (function (b) { tap(b, function () { setRounds(+b.getAttribute('data-n')); }); })(rb[ri]);
    renderRounds();
    if (ser) { renderSlots(); return; }
    if (!loading && sel && sel.map && !msg) {
      var img = p.querySelector('img.mapimg'); if (img) img.src = sel.map.picture;
      var pt = p.querySelector('.pt'), ttl = sel.map.title || '';
      if (ttl.replace(/\s/g, '').length > 6) { pt.innerHTML = ''; splitLines(ttl, 7).forEach(function (ln, i) { if (i) pt.appendChild(doc.createElement('br')); pt.appendChild(doc.createTextNode(ln)); }); pt.classList.add('long'); }
      else { pt.textContent = ttl; pt.classList.remove('long'); }
      // よみは カードに あるので 見本では 出さない（いみを 3行まで 出せるように）。よみこんだ えだけ
      p.querySelector('.py').textContent = (sel.id === 'file' && sel.map.reading && sel.map.reading !== sel.map.title) ? sel.map.reading : '';
      var mean = mapMeaning(sel), pm = p.querySelector('.pm'); if (mean) pm.textContent = mean; else pm.parentNode.removeChild(pm);
    }
  }
  // ちずの 意味（第6期：どの 見本にも ある）。地図に無ければ 見本の一覧から
  function mapMeaning(sl) {
    if (!sl) return '';
    if (sl.map && sl.map.meaning) return sl.map.meaning;
    var id = sl.id || (sl.map && sl.map.presetId); if (!id || id === 'file') return '';
    var p = presetById(id);
    return (p && p.meaning) || '';
  }
  function treasureCount() { return gameMode === 'count' ? 10 : 1; }
  // 見本から 地図を つくる。UI が 見本の id と 意味を 地図に そえる（上の帯・通信で つかう）
  function buildPreset(id) {
    var m = null;
    try { m = call('MapGen', 'fromPreset', id, { treasureCount: treasureCount(), binary: true }); } catch (e) { m = null; }
    if (m) { var p = presetById(id); m.presetId = id; if (!m.meaning && p && p.meaning) m.meaning = p.meaning; }
    return m;
  }
  function choosePreset(p) {
    if (loading || loadingPlay) return;
    loading = true; sel = null; markCards(); renderPreview(); renderNav();
    setTimeout(function () {
      var m = buildPreset(p.id);
      loading = false;
      if (m) sel = { id: p.id, map: m };
      markCards(); renderPreview(m ? '' : 'うまく つくれなかったよ'); renderNav(); updatePickHead();
    }, 40);
  }
  function chooseFile(file) {
    if (loading || loadingPlay) return;
    loading = true; sel = null; markCards(); renderPreview(); renderNav();
    var pr = call('MapGen', 'fromFile', file, { treasureCount: treasureCount(), binary: !!settings.binary });
    function done(m) {
      loading = false;
      if (m) sel = { id: 'file', map: m };
      markCards(); renderPreview(m ? '' : 'えを よみこめなかったよ<br>ほかの えを ためしてね'); renderNav(); updatePickHead();
    }
    if (pr && pr.then) pr.then(done, function () { done(null); }); else done(null);
  }

  /* ===== U12. 出発（連戦は ここで 順番を きめる。通信は ホストが {t:'series', ids, n} を 送る） ===== */
  // 連戦の おまかせ：kind の 見本から n こ（MapGen.pickSeries。足りなければ 重ねてよい）
  function seriesIds(kind, n) {
    var ids = call('MapGen', 'pickSeries', kind, n);
    if (!ids || !ids.length) { // MapGen.pickSeries が 無いときの 控え（同じ きまり）
      var pool = allPresets().filter(function (q) { return kind === 'all' || kindOf(q) === kind; }).map(function (q) { return q.id; });
      ids = [];
      while (pool.length && ids.length < n) {
        var a = pool.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
        ids = ids.concat(a);
      }
    }
    return ids.slice(0, n);
  }
  // 枠の 順番を きめる：えらんだ 枠は そのまま、おまかせは いま えらんでいる 種類（タブ）から、えらんだ ものと 重ならない ランダム
  function slotIds() {
    var n = slots.length, chosen = slots.filter(Boolean), pool = seriesIds(mapTab, n + chosen.length).filter(function (id) { return chosen.indexOf(id) < 0; });
    var used = {}, out = [];
    for (var i = 0; i < n; i++) {
      var id = slots[i];
      if (!id) {
        while (pool.length && used[pool[0]]) pool.shift();
        id = pool.shift() || (seriesIds(mapTab, 1)[0]) || chosen[0] || null;
      }
      if (id) { out.push(id); used[id] = true; }
    }
    return out;
  }
  function depart() {
    if (loadingPlay || loading) return;
    if (opp === 'net' && !netConnected) return;
    series = null;
    if (seriesMode()) {
      var ids = slotIds(); if (!ids.length) return;
      series = { n: ids.length, ids: ids, i: 0, rounds: [], kind: mapTab };
      if (opp === 'net') call('Net', 'send', { t: 'series', ids: ids, n: ids.length });
      loadAndLaunch(ids[0], null, 0);
      return;
    }
    if (!sel || !sel.map) return;
    loadAndLaunch(sel.id, sel.map, 0);
  }
  // ロード画面（第7期 5c）：地図を つくっている 間、学習の 文字（文字・よみ・意味）を まん中に 大きく 出す。
  // すぐ できても 1.2秒は 見せる（ぱっと 出て 消える 点滅のような 見え方に しない）
  var LOAD_MIN = 1200;
  function loadAndLaunch(id, built, si) {
    var tok = ++loadTok, t0 = Date.now(), from = state;
    var p = id && id !== 'file' ? presetById(id) : null, info0 = built || p || {};
    loadingPlay = true;
    var hasText = fillLearn($('load-learn'), info0);
    doc.body.classList.add('loadingplay');
    doc.body.classList.toggle('loadnotext', !hasText);
    fitLearn($('load-learn'));
    renderNav();
    setTimeout(function () {
      if (tok !== loadTok) return;
      var m = built || buildPreset(id);
      (function fire() {
        if (tok !== loadTok) return;
        if (modalOpen || Date.now() - t0 < LOAD_MIN) { setTimeout(fire, 120); return; }
        loadingPlay = false; doc.body.classList.remove('loadingplay', 'loadnotext');
        if (state !== from) return;
        if (!m) { if (series && si > 0) { series.n = si; showTotal(); } else { renderPreview('うまく つくれなかったよ'); renderNav(); } return; }
        launch(m, si);
      })();
    }, 40);
  }
  function cancelLoad() { loadTok++; if (loadingPlay) { loadingPlay = false; doc.body.classList.remove('loadingplay', 'loadnotext'); } }
  // 1かいぶんを はじめる（相手・色・さがしかた・スピードは せっていから。通信は 地図を 送る）
  function launch(m, si) {
    var pals = [settings.palette, cpuPalette(settings.palette)];
    if (opp === 'net') {
      if (!netConnected) return false;
      var enc = call('MapGen', 'encode', m);
      pals = [settings.palette, remotePal == null ? cpuPalette(settings.palette) : remotePal];
      // スピードは ホストの設定を 地図と いっしょに送り、両方が 同じ速さで あそぶ（曲は それぞれの設定）。意味・見本の id（クリア回数）・連戦の 回（si）も そえる
      call('Net', 'send', { t: 'map', map: enc, mode: gameMode, pals: pals, search: settings.search, speed: settings.speed, meaning: m.meaning || mapMeaning({ map: m }) || '', pid: m.presetId || '', si: si | 0 });
      startGame(m, 0, true, null, pals, settings.search, settings.speed);
    } else if (opp === 'cpu') startGame(m, 0, false, { level: settings.level }, pals, settings.search, settings.speed);
    else startGame(m, 0, false, null, pals, settings.search, settings.speed);
    return true;
  }
  // つぎへ（2/5）：つぎの 見本の 地図を つくって（ロード画面）カウントダウンから
  var nextBusy = false;
  function nextRound() {
    if (!series || nextBusy || loadingPlay || series.i >= series.n - 1) return;
    if (opp === 'net' && !netConnected) { series.n = series.rounds.length; showTotal(); return; } // ともだちが いなくなった
    series.i++;
    loadAndLaunch(series.ids[series.i], null, series.i);
  }
  function showTotal() { if (series) go('total'); }
  function endSeries() { series = null; slots = []; slotAt = 0; queuedMap = null; clearTimeout(queueTimer); nextBusy = false; cancelLoad(); }

  /* ===== U12b. 学習の 文字（文字・よみ・意味）：上の 欄・ロード画面・カウントダウン・結果で つかう ===== */
  // 意味を 2行に：文の 区切り（。！？）→ 読点（、）→ 空白 の 順に、まん中に 近い ところで わける。短ければ 1行
  function meaningLines(t, max) {
    t = String(t || '').trim(); max = max || 20;
    if (t.length <= max) return [t];
    var best = -1, bs = 1e9, half = t.length / 2;
    for (var i = 1; i < t.length; i++) {
      var ch = t.charAt(i - 1), r = /[。！？!?]/.test(ch) ? 0 : (/[、，,]/.test(ch) ? 1 : (/\s/.test(t.charAt(i)) ? 2 : -1));
      if (r < 0) continue;
      var sc = Math.abs(i - half) + r * 4;
      if (sc < bs) { bs = sc; best = i; }
    }
    if (best < 0) { // 区切りが ない：ひらがなの あと（漢字・カタカナの 前）で
      for (var k = Math.floor(half), d = 0; d < half - 1; d++) {
        var a = k + d, b = k - d;
        if (/[ぁ-ん]/.test(t.charAt(a - 1)) && /[^ぁ-んー、。]/.test(t.charAt(a))) { best = a; break; }
        if (b > 1 && /[ぁ-ん]/.test(t.charAt(b - 1)) && /[^ぁ-んー、。]/.test(t.charAt(b))) { best = b; break; }
      }
      if (best < 0) best = Math.ceil(half);
    }
    return [t.slice(0, best).trim(), t.slice(best).trim()].filter(Boolean);
  }
  function setLines(el, lines) {
    el.textContent = '';
    lines.forEach(function (ln, i) { if (i) el.appendChild(doc.createElement('br')); var s2 = doc.createElement('span'); s2.textContent = ln; el.appendChild(s2); });
  }
  // m：地図か 見本（title・reading・meaning・kind）。文字を 入れる。意味が 無い（よみこんだ え）ときは false
  function learnOf(m) {
    m = m || {};
    var p = m.presetId ? presetById(m.presetId) : (m.id ? presetById(m.id) : null);
    var title = String(m.title || (p && p.title) || ''), reading = String(m.reading || (p && p.reading) || ''), meaning = String(m.meaning || (p && p.meaning) || '');
    if (reading.replace(/\s/g, '') === title.replace(/\s/g, '')) reading = '';
    return { title: title, reading: reading, meaning: meaning, kind: (p && kindOf(p)) || m.kind || '' };
  }
  function fillLearn(el, m) {
    if (!el) return false;
    var L = learnOf(m);
    el.innerHTML = '<div class="lc-t"></div><div class="lc-y"></div><div class="lc-m"></div>';
    var t = el.querySelector('.lc-t'), tl = L.title.replace(/\s+/g, '').length > 7 ? splitLines(L.title, 7) : [L.title.replace(/\s+/g, ' ')];
    setLines(t, tl);
    el.querySelector('.lc-y').textContent = L.reading;
    setLines(el.querySelector('.lc-m'), L.meaning ? meaningLines(L.meaning, 18) : []);
    el.setAttribute('data-kind', L.kind);
    el.classList.toggle('nomean', !L.meaning);
    return !!L.meaning;
  }
  // 大きな 学習の 文字：行が はばに おさまるよう 字を 小さくする（下限 はじめの 55%）
  function fitLearn(el) {
    if (!el || !el.clientWidth) return;
    ['.lc-t', '.lc-y', '.lc-m'].forEach(function (q) {
      var e = el.querySelector(q); if (!e) return;
      e.style.fontSize = '';
      var fs = parseFloat(getComputedStyle(e).fontSize), f0 = fs, avail = el.clientWidth - parseFloat(getComputedStyle(el).paddingLeft) - parseFloat(getComputedStyle(el).paddingRight);
      var widest = function () { var w = 0, sp = e.querySelectorAll('span'); if (!sp.length) return e.scrollWidth; for (var i = 0; i < sp.length; i++) w = Math.max(w, sp[i].offsetWidth); return w; };
      var lo = Math.max(f0 * 0.55, unitPx() * 3.4); // 字は 3.4cqmin より 小さく しない
      e.classList.remove('wrap');
      for (var n = 0; n < 20 && widest() > avail + 0.5 && fs > lo; n++) { fs = Math.max(lo, fs * 0.94); e.style.fontSize = fs.toFixed(2) + 'px'; }
      if (widest() > avail + 0.5) e.classList.add('wrap'); // それでも 入らなければ 折りかえす
    });
  }

  /* ===== U13. 通信：へや（つくる・はいる） ===== */
  function rand4() { return ('0000' + Math.floor(Math.random() * 10000)).slice(-4); }
  function errText(e) {
    var m = typeof e === 'string' ? e : (e && e.message);
    return (m && /[ぁ-ん]/.test(m)) ? m : DEFAULT_ERR;
  }
  function showDigits(el, str, n) {
    var h = '';
    for (var i = 0; i < n; i++) h += '<b>' + (str.charAt(i) || '') + '</b>';
    el.innerHTML = h;
  }
  function failNet(msg) {
    netTok++; closeNet();
    els.msgface.innerHTML = SAD;
    els.msgtext.textContent = msg || DEFAULT_ERR;
    setSub('error');
  }
  function infoNet(text, face) {
    els.msgface.innerHTML = face || '<div class="spin"></div>';
    els.msgtext.textContent = text;
    setSub('msg');
  }
  function closeNet() {
    netTok++;
    clearTimeout(readyTimer);
    var was = netConnected || netOn || netRole;
    netOn = false; netConnected = false; joined = false; remotePal = null;
    if (was) call('Net', 'close');
  }
  function startHost() {
    closeNet();
    netRole = 'host';
    var tok = ++netTok;
    code = call('Net', 'makeCode') || rand4();
    showDigits(els.codeshow, code, 4);
    setSub('code');
    var p = call('Net', 'host', code);
    if (!p || !p.then) { failNet('つうしんが つかえないよ'); return; }
    p.then(function () {
      if (tok !== netTok) return;
      if (prop('Net', 'connected')) hostConnected();
    }, function (e) {
      if (tok !== netTok) return;
      if (e && e.code === 'unavailable-id' && hostRetry < 4) { hostRetry++; startHost(); return; }
      failNet(errText(e));
    });
  }
  function hostConnected() {
    if (netConnected) return;
    netConnected = true; hostRetry = 0;
    call('Net', 'send', { t: 'hello', palette: settings.palette });
    goPick('つながったよ！ ちずを えらんでね');
  }
  function startJoin() {
    closeNet();
    netRole = 'join'; code = '';
    updateKeypad(); setSub('keypad');
  }
  function updateKeypad() { showDigits(els.codein, code, 4); renderNav(); }
  function doJoin() {
    if (code.length !== 4) return;
    var tok = ++netTok; joined = false;
    infoNet('さがしているよ…');
    var p = call('Net', 'join', code);
    if (!p || !p.then) { failNet('つうしんが つかえないよ'); return; }
    p.then(function () {
      if (tok !== netTok) return;
      joined = true; netConnected = true;
      call('Net', 'send', { t: 'hello', palette: settings.palette });
      if (state === 'setting') infoNet('つながったよ！ ちずが くるのを まっているよ…', HAPPY);
    }, function (e) {
      if (tok !== netTok) return;
      failNet(errText(e));
    });
  }
  function retry() { if (netRole === 'host') startHost(); else startJoin(); }
  function buildKeypad() {
    var kp = els.keypad;
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'nul'].forEach(function (k) {
      var b = doc.createElement('button');
      b.type = 'button'; b.tabIndex = -1;
      if (k === 'nul') { b.className = 'key nul'; kp.appendChild(b); return; }
      b.className = 'key' + (k === 'del' ? ' del' : '');
      b.textContent = k === 'del' ? 'けす' : k;
      tap(b, function () { keyIn(k); });
      kp.appendChild(b);
    });
  }
  function keyIn(k) {
    if (sub !== 'keypad') return;
    if (k === 'del') code = code.slice(0, -1);
    else if (code.length < 4) code += k;
    updateKeypad();
  }

  /* ===== U14. 通信の受け口（hello / map / ready / count / claim / award / resume ほか） ===== */
  function onNetOpen() { if (state === 'setting' && netRole === 'host' && sub === 'code') hostConnected(); }
  function netSend(o) { if (netOn && !guard) call('Net', 'send', o); }
  function onNetData(d) {
    if (!d || typeof d !== 'object') return;
    if (d.t === 'hello') { if (typeof d.palette === 'number') remotePal = clamp(d.palette | 0, 0, 9); return; }
    // 連戦：ホストが かいすうと 順番を きめて 送る（クライアントは ホストの「つぎへ」に あわせる）
    if (d.t === 'series') {
      if (netRole === 'join' && d.ids && d.ids.length > 1) series = { n: Math.min(d.ids.length, +d.n || d.ids.length), ids: d.ids.slice(), i: 0, rounds: [], kind: '' };
      return;
    }
    if (d.t === 'map') {
      if (netRole !== 'join') return;
      if (state === 'setting' || (state === 'ending' && series)) takeMap(d);
      else if (state === 'play' && series) { queuedMap = d; } // まだ 結果の 前：結果を すこし 見せてから
      return;
    }
    if (state !== 'play') return;
    var other = 1 - myIndex;
    if (d.t === 'st') call('World', 'applyRemoteState', other, d.s);
    else if (d.t === 'terrain') { guard = true; try { call('World', 'applyRemoteTerrain', d.cells); } finally { guard = false; } }
    else if (d.t === 'act') call('World', 'applyRemoteAction', other, d.name);
    else if (d.t === 'ready') { if (netRole === 'host' && phase === 'wait') { netSend({ t: 'count' }); startCountdown(); } }
    else if (d.t === 'count') { if (netRole === 'join' && phase === 'wait') startCountdown(); }
    else if (d.t === 'claim') { // クライアントが宝石のブロックを壊した：まだ持ち主がいなければ ホストが決める
      var ti = d.ti | 0;
      if (netRole === 'host' && owners[ti] === undefined && !gemOwned(ti)) { doAward(other, ti); netSend({ t: 'award', idx: other, ti: ti }); }
    }
    else if (d.t === 'award') { if (netRole === 'join') doAward(d.idx === 0 ? 0 : 1, d.ti | 0); }
    else if (d.t === 'resume') { if (netRole === 'join' && ann) ann.resume = true; }
    else if (d.t === 'end') endCount(true);
    else if (d.t === 'pause') { remotePaused = !!d.on; applyPause(); } // ともだちが ホームのモーダルを開いた／閉じた
  }
  // クライアント：ホストの 地図を うけとって はじめる（はじめての 地図・連戦の つぎの 地図）
  function takeMap(d) {
    var m = null;
    try { m = call('MapGen', 'decode', d.map); } catch (e) { m = null; }
    if (!m) { if (state === 'setting') failNet('ちずが うけとれなかったよ'); return; }
    if (d.meaning && !m.meaning) m.meaning = String(d.meaning);
    if (d.pid && !m.presetId && presetById(String(d.pid))) m.presetId = String(d.pid); // クリア回数を 数える 見本の id
    if (series && typeof d.si === 'number') series.i = clamp(d.si | 0, 0, series.n - 1);
    netTok++; setMode(d.mode === 'count' ? 'count' : 'race'); opp = 'net';
    var pals = (d.pals && d.pals.length === 2) ? [clamp(d.pals[0] | 0, 0, 9), settings.palette] : [remotePal == null ? 0 : remotePal, settings.palette];
    startGame(m, 1, true, null, pals, d.search === 'sonar' ? 'sonar' : 'light', SPEEDS.indexOf(d.speed) >= 0 ? d.speed : 'normal');
  }
  function onNetClose() {
    netConnected = false;
    if (state === 'ending' && series) { queuedMap = null; series.n = Math.max(1, series.rounds.length); navKey = ''; renderNav(); } // つづきは できないので ごうけいへ
    if (state === 'play' && netOn) {
      netOn = false;
      remotePaused = false; sentPause = false; applyPause(); // ともだちが 止めたままでも ひとりで つづける
      call('World', 'dropRemote', 1 - myIndex);
      showNotice('ともだちが いなくなったよ' + String.fromCharCode(10) + 'ひとりで つづけよう', true);
      if (phase === 'wait') startCountdown();          // まだ始まっていなければ ひとりで始める
      if (ann && netRole === 'join') ann.resume = true; // ホストを待たずに 宣言を終える
    } else if (state === 'setting' && opp === 'net') {
      failNet('あいてと つながらなくなったよ');
    }
    netOn = false;
  }

  /* ===== U15. プレイ開始とカウントダウン（3・2・1・GO!） ===== */
  function startGame(m, idx, net, cpu, pals, search, speed) {
    map = m; myIndex = idx; netOn = !!net; recorded = false; ended = false; sw = null;
    clearTimeout(endTimer); clearTimeout(readyTimer); doc.body.classList.remove('endwait');
    doc.body.setAttribute('data-mode', gameMode);
    curLevel = (opp === 'cpu') ? settings.level : '';
    pals = pals || [settings.palette, cpuPalette(settings.palette)];
    myPal = pals[idx]; oppPal = pals[1 - idx];
    totalTreasure = (m && m.treasures && m.treasures.length) || (gameMode === 'count' ? 10 : 1);
    scores = [0, 0]; timeLeft = COUNT_SEC; shownSec = -1; lastT = 0; elapsed = 0; raceTime = null; winner = -1;
    owners = {}; announced = {}; annQueue = []; ann = null; remotePaused = false; sentPause = false;
    renderHud(); updateTimer(true);
    hideNotice(); clearOno();
    var players = pals.map(function (n) { return { palette: n, color: pal(n).body }; });
    curSpeed = SPEEDS.indexOf(speed) >= 0 ? speed : 'normal';
    // 視点：開始演出の あとは みわたし（第7期 6c。学習の 文字が 見やすい）
    camMode = miwaCam();
    call('World', 'load', m, { myIndex: idx, players: players, net: netOn, isHost: !netOn || idx === 0, cpu: cpu || null, mode: gameMode, search: search || 'light', speed: curSpeed, cam: camMode });
    call('World', 'resetPitch');
    var tinfo = call('World', 'treasureInfo'); if (tinfo && tinfo.total) totalTreasure = tinfo.total;
    // 上の 学習の 欄（第7期 5b）：左上＝文字、左下＝よみ、右＝意味（2行まで）。意味の ない 地図（よみこんだ え）は 出さない
    fillBand(m);
    // カウントダウンの 前後：学習の 文字を まん中に 大きく（第7期 5c）
    var hasL = fillLearn($('play-learn'), m);
    doc.body.classList.toggle('prestart', hasL);
    if (els.sOpName) els.sOpName.textContent = opp === 'cpu' ? 'コンピューター' : 'あいて'; // 宣言・結果と おなじ よびかた
    updateCam();
    doc.body.classList.add('camtop');
    go('play');
    fitBand(); fitLearn($('play-learn'));
    // 視点は load の cam で わたす（ここで setCamera を よぶと 開始演出が とぎれる）
    updateSafeArea(true);
    call('World', 'start');
    call('World', 'freeze', true); // World は読み込み直後 止まっている。念のため
    running = true;
    applyPause();
    // 通信：クライアントは「読み終えた」を知らせ、ホストの合図でカウントダウン。ひとり・CPU はすぐ
    if (netOn) {
      phase = 'wait'; doc.body.classList.add('frozen');
      if (idx === 1) netSend({ t: 'ready' });
      else readyTimer = setTimeout(function () { if (state === 'play' && phase === 'wait') { netSend({ t: 'count' }); startCountdown(); } }, READY_FAILSAFE);
    } else startCountdown();
  }
  function startCountdown() {
    clearTimeout(readyTimer);
    phase = 'count'; cdT = 0; cdStep = -1; counting = true;
    doc.body.classList.add('counting', 'frozen');
    releaseAll(); hideTip();
    stepCountdown();
  }
  function showCount(step) {
    var b = els.countN;
    b.className = '';
    void b.offsetWidth;
    if (step < 3) { b.textContent = String(3 - step); b.className = 'pop'; sfx('count'); }
    else { b.textContent = 'GO!'; b.className = 'go'; sfx('go'); }
  }
  function stepCountdown() {
    var step = cdT < 3 * CD_STEP ? Math.floor(cdT / CD_STEP) : 3;
    if (step !== cdStep) {
      cdStep = step; showCount(step);
      if (step === 3) beginRun();
    }
    if (cdT >= 3 * CD_STEP + CD_GO) { counting = false; doc.body.classList.remove('counting'); if (phase === 'run') showTip(); } // 説明は GO! が消えてから（カウントダウンの場所に出す）
  }
  // GO!：World を動かし、時間を始める。曲は タイトルから ながれている せっていの曲（同じ名前なら Sfx が つづける）
  function beginRun() {
    phase = 'run';
    doc.body.classList.remove('frozen', 'prestart');
    call('World', 'go');
    call('Sfx', 'bgm', curTrack()); // 設定で えらんだ曲（通信でも それぞれの設定）
  }
  function stopGame() {
    if (running) { running = false; call('World', 'stop'); }
  }
  function fillBand(m) {
    var L = learnOf(m), mm = L.meaning || mapMeaning(sel && sel.map === m ? sel : { map: m, id: m.presetId });
    els.bdT.textContent = L.title;
    els.bdY.textContent = L.reading;
    setLines(els.bdM, mm ? meaningLines(mm, 16) : []);
    doc.body.classList.toggle('noband', !mm);
  }
  // 上の 学習の 欄の 字：文字は 左の 列（はばの 42% まで）に、意味は 右に 2行で おさまるよう 小さくする（はみ出さない）
  function fitBand() {
    var b = els.band; if (!b || !b.clientWidth || doc.body.classList.contains('noband')) return;
    [els.bdT, els.bdY, els.bdM].forEach(function (e) { e.style.fontSize = ''; });
    var maxL = b.clientWidth * 0.42, tfs = 5.2, yfs = 3.4, mfs = 3.6, m = els.bdM;
    var set = function (e, v) { e.style.fontSize = v.toFixed(1) + 'cqmin'; };
    while (tfs > 3.6 && els.bdT.scrollWidth > maxL) { tfs = Math.max(3.6, tfs - 0.2); set(els.bdT, tfs); }
    var wide = function () { var w = 0, sp = m.querySelectorAll('span'); for (var i = 0; i < sp.length; i++) w = Math.max(w, sp[i].offsetWidth); return w; };
    var over = function () { return wide() > m.clientWidth + 0.5 || m.scrollHeight > m.clientHeight + 1; };
    m.classList.remove('wrap');
    // 意味が 2行に 入らないときは：意味を 3.4cqmin まで → 文字（左上）を 3.6cqmin まで 小さく して 右の はばを ひろげる
    for (var n = 0; n < 40 && over(); n++) {
      if (mfs > 3.4) { mfs = Math.max(3.4, mfs - 0.1); set(m, mfs); }
      else if (tfs > 3.6) { tfs = Math.max(3.6, tfs - 0.2); set(els.bdT, tfs); }
      else break;
    }
    if (wide() > m.clientWidth + 0.5) m.classList.add('wrap'); // それでも 入らなければ ことばの 切れ目で 折りかえす
    void yfs;
  }
  // そら視点で 地図が ボタンに かくれないよう、ボタンの ない 四角を World に 知らせる（第6期 3c）。
  // 値は 3D の 絵（canvas）に 対する 割合 0〜1：left＝左の列（ソナー・すすむ）、right＝右の列（ホーム・タイム・視点・ドリルの ボタン）、
  // top＝上の帯（と どっちが おおい？の かず）、bottom＝下の あき。プレイ開始・画面の 大きさが かわったとき・帯が かわったときに よぶ
  function safeAreaNow() {
    var cv = els.worldbox && (els.worldbox.querySelector('canvas') || els.worldbox);
    if (!cv) return null;
    var c = cv.getBoundingClientRect(); if (!c.width || !c.height) return null;
    var pad = unitPx() * 1.5;
    var R = function (el) { if (!el) return null; var cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return null; var b = el.getBoundingClientRect(); return b.width && b.height ? b : null; };
    var L = [R(els.sonar), R($('fwd'))].filter(Boolean), Rt = [R(els.home), R(els.timer), R(els.cam), R($('b-attack')), R($('b-jd'))].filter(Boolean);
    var T = [R(els.band), R($('hud'))].filter(Boolean);
    var left = 0, right = 0, top = 0, bottom = 0;
    L.forEach(function (b) { left = Math.max(left, b.right - c.left + pad); });
    Rt.forEach(function (b) { right = Math.max(right, c.right - b.left + pad); });
    T.forEach(function (b) { top = Math.max(top, b.bottom - c.top + pad); });
    bottom = pad; // 下の まん中には ボタンが ない（すすむ・ジャンプドリルは 左右の 列に ふくまれる）。すこしの あきだけ
    var f = function (v, w) { return +clamp(v / w, 0, 0.45).toFixed(4); };
    return { left: f(left, c.width), right: f(right, c.width), top: f(top, c.height), bottom: f(bottom, c.height) };
  }
  function updateSafeArea(force) {
    if (state !== 'play' && !force) return;
    var a = safeAreaNow(); if (!a) return;
    var key = JSON.stringify(a);
    if (!force && key === JSON.stringify(lastSafe)) return;
    lastSafe = a;
    if (hasFn('World', 'setSafeArea')) call('World', 'setSafeArea', a);
  }
  // カメラの ボタン：いまの視点の 絵と 名前（おいかけ／みわたし／そら）と、いくつめかを しめす 点。おすと つぎの視点へ
  function updateCam() {
    var names = camNames(), n = names.length, m = ((camMode | 0) % n + n) % n, nx = (m + 1) % n;
    els.camIco.innerHTML = camIcon(names[m], pal(myPal));
    els.camLabel.textContent = names[m];
    var dots = ''; for (var i = 0; i < n; i++) dots += '<b class="' + (i === m ? 'on' : '') + '"></b>';
    if (els.camDots) els.camDots.innerHTML = dots;
    els.cam.setAttribute('data-cam', m);
    els.cam.setAttribute('aria-label', 'いまは ' + names[m] + '。おすと ' + names[nx] + 'に なる');
  }
  function cycleCam() {
    var n = camNames().length, m = call('World', 'cycleCamera');
    camMode = (typeof m === 'number' && m >= 0 && m < n) ? m : (camMode + 1) % n;
    updateCam();
  }
  function showNotice(t, big) {
    clearTimeout(noticeTimer);
    els.notice.textContent = t; els.notice.classList.add('on');
    els.notice.classList.toggle('big', !!big);
    // 大きいお知らせは 4.5秒で消す（小さく残すと 上の カウントダウン・説明の場所に かかるため）
    if (big) noticeTimer = setTimeout(hideNotice, 4500);
  }
  function hideNotice() { clearTimeout(noticeTimer); els.notice.classList.remove('on'); els.notice.classList.remove('big'); }

  /* ===== U16. 宝石の獲得（壊した人だけ。通信はホストが決める）と 3.5秒の獲得宣言 ===== */
  function gemOwned(ti) {
    var g = call('World', 'gemInfo', ti);
    return !!(g && g.owner !== undefined && g.owner !== null && g.owner >= 0);
  }
  // World の 'gemHit'(idx, ti)：自分または CPU が 宝石の入ったブロックを壊した
  function onGemHit(idx, ti) {
    if (state !== 'play' || ended) return;
    ti = ti | 0;
    if (owners[ti] !== undefined) return;
    if (netOn && netRole === 'join') { netSend({ t: 'claim', ti: ti }); return; } // クライアントは ホストに たずねる
    doAward(idx, ti);
    if (netOn) netSend({ t: 'award', idx: idx, ti: ti });
  }
  function doAward(idx, ti) {
    if (owners[ti] !== undefined) return;
    owners[ti] = idx;
    if (gameMode !== 'count' && raceTime === null) { raceTime = elapsed; winner = idx; } // タイムは獲得の瞬間に確定
    call('World', 'award', idx, ti);
    queueAnnounce(idx, ti);
  }
  function queueAnnounce(idx, ti) {
    if (announced[ti]) return;
    announced[ti] = true;
    if (ann) { annQueue.push([idx, ti]); return; }
    beginAnnounce(idx, ti);
  }
  function gemIndexOf(ti) {
    var g = call('World', 'gemInfo', ti);
    if (g && typeof g.gem === 'number') return g.gem;
    var t = map && map.treasures && map.treasures[ti];
    if (t && typeof t.gem === 'number') return t.gem;
    return gameMode === 'count' ? ti % 10 : 0;
  }
  function whoName(idx) { return idx === myIndex ? 'あなた' : (opp === 'cpu' ? 'コンピューター' : 'あいて'); }
  function beginAnnounce(idx, ti) {
    var gm = gemOf(gemIndexOf(ti));
    ann = { idx: idx, ti: ti, t: 0, resume: false };
    phase = 'announce';
    call('World', 'freeze', true);
    releaseAll(); sw = null; hideTip();
    // カウントダウン・擬音とは 同時に出さない（同じ場所を つかうため）
    if (counting) { counting = false; doc.body.classList.remove('counting'); if (els.countN) { els.countN.textContent = ''; els.countN.className = ''; } }
    clearOno();
    els.annGem.innerHTML = bigGem(gm);
    els.annWho.textContent = whoName(idx) + 'が';
    els.annWhat.textContent = gm.name + 'を ゲットした！';
    els.ann.style.setProperty('--g', gm.glow);
    doc.body.classList.add('announcing', 'frozen');
    fitAnn();
    // アニメーションを はじめから
    var card = els.ann.querySelector('.ann-card'); card.style.animation = 'none'; void card.offsetWidth; card.style.animation = '';
    els.annGem.style.animation = 'none'; void els.annGem.offsetWidth; els.annGem.style.animation = '';
    sfx('fanfare');
    refreshScores();
  }
  // 宣言の文字：8cqmin 以上で 2行。書体の差で はばが足りないときだけ 少し小さくする（下限 7cqmin）
  function fitAnn() {
    [els.annWho, els.annWhat].forEach(function (el) {
      el.style.fontSize = '';
      var card = els.ann.querySelector('.ann-card'), cs = getComputedStyle(card);
      var avail = card.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      var r = doc.createRange(); r.selectNodeContents(el);
      var k = card.getBoundingClientRect().width / (card.offsetWidth || 1) || 1; // 出てくる途中の 拡大・縮小を のぞく
      var w = r.getBoundingClientRect().width / k, fs = parseFloat(getComputedStyle(el).fontSize);
      if (w > avail && w > 0) {
        var cq = els.stage.getBoundingClientRect(); cq = Math.min(cq.width, cq.height) / 100;
        el.style.fontSize = Math.max(7, fs * avail / w / cq - 0.05).toFixed(2) + 'cqmin';
      }
    });
  }
  function stepAnnounce(dt) {
    if (!ann) return;
    ann.t += dt;
    var client = netOn && netRole === 'join';
    if (client ? (ann.resume || ann.t >= ANN_FAILSAFE) : ann.t >= ANN_SEC) endAnnounce();
  }
  function endAnnounce() {
    if (!ann) return;
    var a = ann; ann = null;
    doc.body.classList.remove('announcing');
    if (netOn && netRole === 'host') netSend({ t: 'resume' });
    refreshScores();
    if (gameMode !== 'count') { // どっちが はやい？ ・ ひとり：宣言のあと 結果へ
      phase = 'end'; ended = true;
      call('World', 'finish');
      go('ending', { winner: winner >= 0 ? winner : a.idx });
      return;
    }
    if (annQueue.length) { var n = annQueue.shift(); beginAnnounce(n[0], n[1]); return; }
    if (scores[0] + scores[1] >= totalTreasure) { endCount(false); return; }
    phase = 'run';
    doc.body.classList.remove('frozen');
    call('World', 'freeze', false);
  }
  // 'collect'(idx, ti, scores)：World がスコアを足した。宣言がまだなら（古い World の「さわって拾う」）ここで出す
  function onCollect(idx, ti, sc) {
    if (state !== 'play') return;
    if (sc && sc.length >= 2) { scores = [num(sc[0]), num(sc[1])]; renderHud(); } else refreshScores();
    ti = ti | 0;
    if (!announced[ti]) {
      if (owners[ti] === undefined) owners[ti] = idx;
      if (gameMode !== 'count' && raceTime === null) { raceTime = elapsed; winner = idx; }
      queueAnnounce(idx, ti);
    }
  }
  function curScores() {
    var s = call('World', 'scores');
    if (s && s.length >= 2) return [num(s[0]), num(s[1])];
    return [scores[0], scores[1]];
  }
  function refreshScores() { scores = curScores(); renderHud(); }
  function renderHud() { if (els.sMe) { els.sMe.textContent = scores[0]; els.sOp.textContent = scores[1]; } }
  function endLater(fn, ms) {
    ended = true; sw = null; releaseAll();
    doc.body.classList.add('endwait'); hideTip();
    clearTimeout(endTimer);
    endTimer = setTimeout(function () { if (state === 'play') fn(); }, ms || 900);
  }
  function endCount(fromNet) {
    if (state !== 'play' || ended) return;
    var s = curScores();
    if (netOn && !fromNet) netSend({ t: 'end' });
    phase = 'end';
    call('World', 'finish');
    endLater(function () { go('ending', { scores: s }); });
  }
  function onTerrain(cells) { if (cells && cells.length) netSend({ t: 'terrain', cells: cells }); }
  function onAction(name) { netSend({ t: 'act', name: name }); }
  function onState(s) { if (guard || !netOn || state !== 'play') return; call('Net', 'send', { t: 'st', s: s }); }

  /* ===== U17. 擬音（ビョーン！・ゴゴゴゴゴ・ガン！・ガラッ）。左右の決まった帯に 交互に出す ===== */
  function onOnomato(kind) {
    if (state !== 'play' || phase !== 'run' || isPaused) return;
    var t = ONO_TEXT[kind]; if (!t) return;
    var zone = onoSide ? els.onoR : els.onoL; onoSide = 1 - onoSide;
    zone.innerHTML = '';
    var e = doc.createElement('b');
    e.className = 'ono ' + (kind === 'break' ? 'break' : kind);
    e.textContent = t;
    zone.appendChild(e);
    e.addEventListener('animationend', function () { if (e.parentNode) e.parentNode.removeChild(e); });
  }
  function clearOno() { if (els.onoL) { els.onoL.innerHTML = ''; els.onoR.innerHTML = ''; } }

  /* ===== U18. 毎フレーム：カウントダウン・宣言・時間・ソナー（モーダル中と縦持ちのあいだは進めない） ===== */
  function isPortrait() { return !!(window.matchMedia && window.matchMedia('(orientation: portrait)').matches); }
  function fmtTime(sec) { var s = Math.max(0, Math.floor(sec)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
  function updateTimer(force) {
    var v = gameMode === 'count' ? Math.ceil(timeLeft) : Math.floor(raceTime !== null ? raceTime : elapsed);
    if (v !== shownSec || force) {
      shownSec = v; els.tVal.textContent = fmtTime(v);
      els.timer.classList.toggle('low', gameMode === 'count' && v <= 30);
    }
  }
  function frame(t) {
    rafId = window.requestAnimationFrame(frame);
    if (state !== 'play') { lastT = 0; return; }
    var dt = lastT ? Math.min(0.25, Math.max(0, (t - lastT) / 1000)) : 0; lastT = t;
    var stop = isPaused || isPortrait();
    if (!stop) {
      if (counting) { cdT += dt; stepCountdown(); }
      if (phase === 'announce') stepAnnounce(dt);
      else if (phase === 'run' && !ended) {
        elapsed += dt;
        if (gameMode === 'count') {
          timeLeft = Math.max(0, timeLeft - dt);
          if (timeLeft <= 0) endCount(false);
        }
        updateTimer();
        if (gameMode === 'count') refreshScoresLight();
      }
    }
    drawSonar(t);
  }
  var scoreTick = 0;
  function refreshScoresLight() {
    if (++scoreTick % 15) return;
    var s = call('World', 'scores');
    if (s && s.length >= 2 && (num(s[0]) !== scores[0] || num(s[1]) !== scores[1])) { scores = [num(s[0]), num(s[1])]; renderHud(); }
  }
  // ソナー（左上の円形レーダー。上が いま向いている方向。自分は中央の矢印、宝は光る点。ゆっくり脈うつ。点滅しない）
  function drawSonar(t) {
    var cv = els.sonarCv; if (!cv || !cv.getContext) return;
    var g = cv.getContext('2d'), W = cv.width, c = W / 2, R = c - 14;
    var s = call('World', 'sonar', SONAR_FAR) || { heading: 0, items: [] };
    var fx, fz;
    if (s.forward && isFinite(s.forward.x) && isFinite(s.forward.z)) { fx = +s.forward.x; fz = +s.forward.z; }
    else { var h = +s.heading || 0; fx = -Math.sin(h); fz = -Math.cos(h); }
    var fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    var T = t || 0;
    g.clearRect(0, 0, W, W);
    // ふち（クリーム色の太い輪）と 盤
    g.beginPath(); g.arc(c, c, R + 11, 0, Math.PI * 2); g.fillStyle = '#fffaf0'; g.fill();
    var bg = g.createRadialGradient(c, c - R * 0.3, 6, c, c, R);
    bg.addColorStop(0, '#2d6f86'); bg.addColorStop(1, '#173f52');
    g.beginPath(); g.arc(c, c, R, 0, Math.PI * 2); g.fillStyle = bg; g.fill();
    g.save(); g.beginPath(); g.arc(c, c, R, 0, Math.PI * 2); g.clip();
    g.lineWidth = 2.5; g.strokeStyle = 'rgba(127,214,245,.45)'; g.setLineDash([5, 9]);
    g.beginPath(); g.arc(c, c, R * 0.5, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
    g.beginPath(); g.moveTo(c, c - R); g.lineTo(c, c + R); g.moveTo(c - R, c); g.lineTo(c + R, c); g.strokeStyle = 'rgba(127,214,245,.2)'; g.stroke();
    var a = (T / 2600) % 1 * Math.PI * 2; // ゆっくり まわる走査線
    if (g.createConicGradient) {
      var sg = g.createConicGradient(a - Math.PI / 2, c, c);
      sg.addColorStop(0, 'rgba(127,214,245,0)'); sg.addColorStop(0.88, 'rgba(127,214,245,0)'); sg.addColorStop(1, 'rgba(127,214,245,.32)');
      g.fillStyle = sg; g.fillRect(0, 0, W, W);
    }
    g.restore();
    // 自分（中央の矢印。上むき。自分のシーカーの色）
    var me = pal(myPal);
    g.save(); g.translate(c, c);
    g.beginPath(); g.moveTo(0, -19); g.lineTo(13, 13); g.lineTo(0, 6); g.lineTo(-13, 13); g.closePath();
    g.lineJoin = 'round'; g.lineWidth = 6; g.strokeStyle = '#fffaf0'; g.stroke();
    g.fillStyle = me.body; g.fill();
    g.restore();
    // 宝：円の中は光る点（近いほど大きい）。円の外で いちばん近い宝は ふちのくさびで知らせる
    var items = s.items || [], far = null;
    var pulse = 0.5 + 0.5 * Math.sin(T / 520);
    g.save(); g.beginPath(); g.arc(c, c, R, 0, Math.PI * 2); g.clip();
    for (var i = 0; i < items.length; i++) {
      var it = items[i]; if (!it) continue;
      var dx = +it.dx || 0, dz = +it.dz || 0;
      var dist = isFinite(+it.dist) ? +it.dist : Math.hypot(dx, dz);
      if (dist > SONAR_R) { if (!far || dist < far.dist) far = { dx: dx, dz: dz, dist: dist }; continue; }
      var sx = (dx * -fz + dz * fx), sy = -(dx * fx + dz * fz);
      var px = c + sx * R / SONAR_R, py = c + sy * R / SONAR_R;
      var depth = Math.max(0, +it.depth || 0);
      var rad = Math.max(10, 16 - Math.min(depth, 6) * 0.8) * (1 + 0.08 * pulse);
      var gl = g.createRadialGradient(px, py, 0, px, py, rad * 2.6);
      gl.addColorStop(0, 'rgba(255,224,110,' + (0.65 + 0.25 * pulse).toFixed(2) + ')'); gl.addColorStop(1, 'rgba(255,213,79,0)');
      g.fillStyle = gl; g.beginPath(); g.arc(px, py, rad * 2.6, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(px, py, rad * 0.78, 0, Math.PI * 2); g.fillStyle = '#ffd54f'; g.fill();
      g.lineWidth = 3; g.strokeStyle = '#fffaf0'; g.stroke();
      if (dist < 2.2) {
        var rr = 25 + 3 * pulse;
        g.beginPath(); g.arc(c, c, rr, 0, Math.PI * 2); g.lineWidth = 6; g.strokeStyle = 'rgba(255,213,79,' + (0.7 + 0.3 * pulse).toFixed(2) + ')'; g.stroke();
      }
    }
    g.restore();
    // 宝石の真上に来た（World の 'overGem'）：盤が ふわっと 金色に 明るくなって もどる（1回だけ。点滅しない）
    var gk = gemGlowK(T);
    if (gk > 0) {
      g.save(); g.beginPath(); g.arc(c, c, R, 0, Math.PI * 2); g.clip();
      var hg = g.createRadialGradient(c, c, R * 0.15, c, c, R);
      hg.addColorStop(0, 'rgba(255,236,150,' + (0.42 * gk).toFixed(3) + ')'); hg.addColorStop(0.7, 'rgba(255,213,79,' + (0.22 * gk).toFixed(3) + ')'); hg.addColorStop(1, 'rgba(255,213,79,' + (0.5 * gk).toFixed(3) + ')');
      g.fillStyle = hg; g.fillRect(0, 0, W, W); g.restore();
      g.beginPath(); g.arc(c, c, R + 5.5, 0, Math.PI * 2); g.lineWidth = 9; g.strokeStyle = 'rgba(255,213,79,' + (0.85 * gk).toFixed(3) + ')'; g.stroke();
    }
    g.beginPath(); g.moveTo(c, c - R + 3); g.lineTo(c - 9, c - R - 8); g.lineTo(c + 9, c - R - 8); g.closePath(); g.fillStyle = '#ff9800'; g.fill();
    if (far) {
      var fsx = (far.dx * -fz + far.dz * fx), fsy = -(far.dx * fx + far.dz * fz);
      var ang = Math.atan2(fsy, fsx), kk = clamp(1 - (far.dist - SONAR_R) / 90, 0, 1);
      var len = 22 + 22 * kk, hw = 11 + 10 * kk, tip = R + 9, base = tip - len;
      g.save(); g.translate(c, c); g.rotate(ang);
      g.beginPath(); g.moveTo(tip, 0); g.lineTo(base, -hw); g.lineTo(base + len * 0.28, 0); g.lineTo(base, hw); g.closePath();
      g.shadowColor = 'rgba(255,213,79,.9)'; g.shadowBlur = 8 + 10 * kk;
      g.globalAlpha = 0.7 + 0.3 * kk;
      g.fillStyle = '#ffd54f'; g.fill();
      g.shadowBlur = 0; g.globalAlpha = 1;
      g.lineWidth = 3; g.lineJoin = 'round'; g.strokeStyle = '#fffaf0'; g.stroke();
      g.restore();
    }
  }

  // 光の強さ（0〜1）：0.35秒で ふわっと上がり、0.6秒 そのまま、1.2秒で ゆっくり もどる
  var GLOW_IN = 350, GLOW_HOLD = 600, GLOW_OUT = 1200;
  function gemGlowK(T) {
    if (gemGlowT < 0) return 0;
    var t = (T || 0) - gemGlowT; if (t < 0) return 0;
    var sm = function (x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    if (t < GLOW_IN) return sm(t / GLOW_IN);
    if (t < GLOW_IN + GLOW_HOLD) return 1;
    var k = 1 - sm((t - GLOW_IN - GLOW_HOLD) / GLOW_OUT);
    if (k <= 0) gemGlowT = -1;
    return Math.max(0, k);
  }
  // World の 'overGem'(ti)：自分が 宝石の真上の マスに 入った。音は World が鳴らすので ここでは 鳴らさない
  var glowTimer = 0;
  function onOverGem() {
    if (state !== 'play' || phase !== 'run' || isPaused) return;
    gemGlowT = (window.performance && performance.now) ? performance.now() : Date.now();
    var el = els.sonar; if (!el) return;
    clearTimeout(glowTimer);
    el.classList.add('glow');
    glowTimer = setTimeout(function () { el.classList.remove('glow'); }, GLOW_IN + GLOW_HOLD);
  }

  /* ===== U19. エンディング（争いの言葉なし。同数は「へいわの しょうり」） ===== */
  var END_BOX_W = 76, END_BOX_H = 42; // .endpic の中に入る大きさ（cqmin）
  function showEndPic(src) {
    var img = els.endPic;
    img.onload = function () {
      var nw = img.naturalWidth || 1, nh = img.naturalHeight || 1, k = Math.min(END_BOX_W / nw, END_BOX_H / nh);
      img.style.width = (nw * k).toFixed(2) + 'cqmin';
      img.style.height = (nh * k).toFixed(2) + 'cqmin';
      img.classList.toggle('pix', Math.max(nw, nh) < 256);
    };
    img.src = src;
  }
  function figure(n, label, ped, top) {
    return '<figure class="' + (top ? 'top' : '') + '">' + seekerPic(n) + '<div class="ped"></div></figure>';
  }
  function fillEnding(r) {
    r = r || {};
    var m = map || {}, who = OPP_NAME[opp] || 'あいて';
    var head = '', line = '', res = 'solo', kind = gameMode, rr = null, jingle = 'practice';
    var tStr = raceTime !== null ? fmtTime(raceTime) : fmtTime(elapsed);
    var teamHTML = '', peds = [];
    if (kind === 'race') {
      var meWon = (r.winner === myIndex);
      res = meWon ? 'me' : 'opp'; jingle = meWon ? 'win' : 'lose';
      head = meWon ? 'きみが はやかった！' : who + 'が はやかった';
      line = (meWon ? 'たからを さきに みつけたよ！' : 'たからを さきに みつけられたよ') + '　タイム ' + tStr;
      if (!recorded) { recorded = true; rr = recOf('race', opp, curLevel); rr[meWon ? 'me' : 'opp']++; saveRecord(); }
      teamHTML = figure(myPal, '', '', meWon) + figure(oppPal, '', '', !meWon);
      peds = ['きみ', opp === 'cpu' ? 'コンピューター' : 'あいて'];
    } else if (kind === 'count') {
      var s = r.scores || scores, a = num(s[0]), b = num(s[1]);
      res = a > b ? 'me' : (a < b ? 'opp' : 'same');
      jingle = res === 'me' ? 'win' : (res === 'opp' ? 'lose' : 'peace');
      head = res === 'me' ? 'きみの ほうが おおかった！' : (res === 'opp' ? who + 'の ほうが おおかった' : 'みんな なかよし！ へいわの しょうり！');
      line = res === 'same' ? 'どちらも ' + a + 'こ みつけたよ！' : 'きみは ' + a + 'こ、' + who + 'は ' + b + 'こ みつけたよ';
      if (!recorded) { recorded = true; rr = recOf('count', opp, curLevel); rr[res]++; saveRecord(); }
      teamHTML = figure(myPal, '', '', res !== 'opp') + figure(oppPal, '', '', res !== 'me');
      peds = ['きみ ' + a + 'こ', (opp === 'cpu' ? 'コンピューター ' : 'あいて ') + b + 'こ'];
    } else {
      head = 'みつけた！';
      line = 'たからを ほりだしたよ！　タイム ' + tStr;
      if (!recorded) { recorded = true; record.solo.n++; saveRecord(); }
      rr = record.solo;
      teamHTML = figure(myPal, '', '', true);
      peds = ['きみ'];
    }
    // コレクションカード：地図が さいごまで おわった（時間切れ・ぜんぶ 見つけた）ので その 見本の クリア回数を +1（よみこんだ えは 数えない。ホームで やめたときは ここへ 来ない）
    if (!m.clearCounted && m.presetId && !(sel && sel.id === 'file' && sel.map === m)) { m.clearCounted = true; addClear(m.presetId); }
    // 連戦：この回の けっかを おぼえる（ごうけいで「〜かい」に する）
    if (series && !series.rounds[series.i]) {
      var cs = kind === 'count' ? (r.scores || scores) : null;
      series.rounds[series.i] = { title: m.title || '', res: res, a: cs ? num(cs[0]) : 0, b: cs ? num(cs[1]) : 0, time: raceTime !== null ? raceTime : elapsed };
    }
    els.ending.setAttribute('data-res', res);
    els.ending.setAttribute('data-kind', kind);
    els.endFound.textContent = head;
    els.endFound.classList.toggle('long', head.length > 7 && head.length <= 11);
    els.endFound.classList.toggle('xlong', head.length > 11);
    els.endFound.style.fontSize = '';
    els.endTeam.innerHTML = teamHTML;
    var pe = els.endTeam.querySelectorAll('.ped');
    for (var i = 0; i < pe.length; i++) pe[i].textContent = peds[i] || '';
    var gi = 0; for (var k in owners) { if (owners[k] === myIndex) { gi = gemIndexOf(+k); break; } }
    var gm = gemOf(gi);
    els.endWho.innerHTML = '<i class="gemi">' + gemSvg(gm.id === 'diamond' || gm.id === 'opal' ? '#7fd6f5' : gm.color) + '</i><span></span>';
    els.endWho.querySelector('span').textContent = line;
    var lab = KIND_NAME[kind] + (opp === 'cpu' ? '・' + OPP_NAME.cpu + '・' + LEVEL_NAME[curLevel] : (opp === 'net' ? '・' + OPP_NAME.net : ''));
    els.endRec.innerHTML = '<span class="rc-ico">' + SETICO.trophy + '</span><span class="rc-col"><b></b><span class="rc-n"></span></span>';
    els.endRec.querySelector('b').textContent = lab;
    els.endRec.querySelector('.rc-n').innerHTML = recLines(kind, rr || record.solo, opp).map(function (t) { return '<span class="rl">' + t + '</span>'; }).join('');
    els.endTitle.textContent = m.title || '';
    els.endYomi.textContent = (m.reading && m.reading !== m.title) ? m.reading : '';
    els.endTitle.parentNode.style.display = m.title ? '' : 'none';
    if (m.picture) { showEndPic(m.picture); els.endPic.style.display = ''; } else els.endPic.style.display = 'none';
    // 学習の 文字（第7期 5c）：右の 列に 大きく（文字・よみ・意味）。意味の ない 地図は いままでの 名前の 札
    var hasL = fillLearn($('end-learn'), m);
    els.ending.classList.toggle('haslearn', hasL);
    if (hasL) { showEndPic.big = false; }
    // 紙ふぶき（ゆっくり）。へいわの しょうりは 全員の色で
    var c = els.confetti; c.innerHTML = '';
    var cols = res === 'same' ? [pal(myPal).body, pal(oppPal).body, '#ffd54f', '#ef6c8f', '#ffffff'] : ['#ff9800', '#2a9fd4', '#ffd54f', '#3dbb85', '#ef6c8f', '#ffffff'];
    for (var j = 0; j < 24; j++) {
      var sp = doc.createElement('i');
      // 文字の列（左がわ）の上は とおらない：左のはし と 右がわ（ちずの絵のまわり）だけ
      sp.style.left = (j < 3 ? j * 2.4 + Math.random() : 50 + (j - 3) * 2.3 + Math.random() * 1.5) + '%';
      sp.style.background = cols[j % cols.length];
      sp.style.animationDuration = (6 + Math.random() * 4) + 's';
      sp.style.animationDelay = (-Math.random() * 8) + 's';
      c.appendChild(sp);
    }
    fitEnding(); fitLearn($('end-learn'));
    call('Sfx', 'engine', 'idle', 0);
    call('Sfx', 'jingle', jingle);
  }
  // 結果の左の列：上から ならべ、入りきらないときは 見出しを 小さくする（上も下も 切れない）
  function fitEnding() {
    var box = doc.querySelector('.endleft'); if (!box || !box.clientHeight) return;
    var cq = els.stage.getBoundingClientRect(); cq = Math.min(cq.width, cq.height) / 100;
    for (var n = 0; n < 12 && box.scrollHeight > box.clientHeight + 1; n++) {
      var fs = parseFloat(getComputedStyle(els.endFound).fontSize) / cq;
      if (fs <= 5.2) break;
      els.endFound.style.fontSize = (fs - 0.4).toFixed(2) + 'cqmin';
    }
  }

  /* ===== U19b. 連戦の ごうけい（「あなた 3かい ／ コンピューター 2かい ／ おなじ 0かい」。ぜんぶ 同じ数なら「みんな なかよし！」） =====
     「〜かい」は その人が 先に 見つけた（多かった）回の 数。勝ち負けの ことば（まけ・ひきわけ）は つかわない。ひとりは 見つけた 数と タイムの ごうけい */
  function fillTotal() {
    var sr = series || { n: 0, rounds: [] }, rs = sr.rounds.filter(Boolean), kind = gameMode;
    var who = opp === 'cpu' ? 'コンピューター' : 'ともだち';
    var me = rs.filter(function (x) { return x.res === 'me'; }).length, op = rs.filter(function (x) { return x.res === 'opp'; }).length, same = rs.filter(function (x) { return x.res === 'same'; }).length;
    var el = $('total'), head, line, res = 'solo', team = '', peds = [];
    if (kind === 'solo') {
      var tsum = rs.reduce(function (s, x) { return s + (x.time || 0); }, 0);
      head = rs.length + 'かい あそんだよ！';
      line = 'ぜんぶで ' + rs.length + 'こ みつけたよ　タイムの ごうけい ' + fmtTime(tsum);
      team = '<figure class="top">' + seekerPic(myPal) + '<div class="ped"></div></figure>'; peds = ['あなた ' + rs.length + 'かい'];
    } else {
      var allSame = kind === 'count' ? (me === op && op === same) : (me === op);
      res = allSame ? 'same' : (me > op ? 'me' : (me < op ? 'opp' : 'same'));
      head = allSame ? 'みんな なかよし！' : rs.length + 'かい あそんだよ！';
      line = 'あなた ' + me + 'かい ／ ' + who + ' ' + op + 'かい' + (kind === 'count' ? ' ／ おなじ ' + same + 'かい' : '');
      team = '<figure class="' + (res !== 'opp' ? 'top' : '') + '">' + seekerPic(myPal) + '<div class="ped"></div></figure>' +
        '<figure class="' + (res !== 'me' ? 'top' : '') + '">' + seekerPic(oppPal) + '<div class="ped"></div></figure>';
      peds = ['あなた ' + me + 'かい', who + ' ' + op + 'かい'];
    }
    el.setAttribute('data-res', res); el.setAttribute('data-kind', kind);
    $('tot-head').textContent = head;
    $('tot-line').textContent = line;
    var tt = $('tot-team'); tt.innerHTML = team;
    var pe = tt.querySelectorAll('.ped'); for (var i = 0; i < pe.length; i++) pe[i].textContent = peds[i] || '';
    // 1かいごとの ふだ：ばんごう・ことば・だれが（ひとりは タイム）。左の 色は 先に 見つけた 人の シーカーの 色（おなじは 金色）
    var box = $('tot-rounds'); box.innerHTML = '';
    rs.forEach(function (x, k) {
      var d = doc.createElement('div'), c = x.res === 'me' || x.res === 'solo' ? pal(myPal).body : (x.res === 'opp' ? pal(oppPal).body : '#ffd54f');
      d.className = 'trd'; d.style.setProperty('--c', c);
      var sub = kind === 'solo' ? 'タイム ' + fmtTime(x.time || 0) : (kind === 'count' ? x.a + 'こ と ' + x.b + 'こ' : (x.res === 'me' ? 'あなた' : who)); // はやい？：さきに 見つけた 人
      d.innerHTML = '<span class="tr1"><b></b><em></em></span><small></small>';
      d.querySelector('b').textContent = k + 1; d.querySelector('em').textContent = x.title || '—'; d.querySelector('small').textContent = sub;
      box.appendChild(d);
    });
    call('Sfx', 'engine', 'idle', 0);
    call('Sfx', 'jingle', res === 'same' ? 'peace' : (res === 'me' ? 'win' : 'practice'));
  }

  /* ===== U20. スワイプ（プレイ中の画面なぞり） =====
     第5期（4e）の見直し：
     ・なぞりの面：#swipe（16:9 のステージ）に くわえて、4:3 の iPad で ステージの上下に出る 3D の帯（#worldbox）でも 受ける
       （前は 帯の上で なぞっても 何も起きなかった）。
     ・向きの判定：前は 動き出しの 1.6cqmin で「たて」と決まると、その指は 最後まで 回らなかった。
       いまは 横を優先（たてと決めるのは はっきり たての時だけ）。たてと決めたあとでも 横に動けば 回る。
     ・2本目の指：「すすむ」を押した指とは 別の pointerId で 受ける。前の指の「はなした」が 届かず 残っていても、新しい指に うつる
       （前は 残ったままだと そのあとの なぞりを 全部 無視していた）。どこで はなしても document で 受けて 終わらせる。
     ・感度：ステージの横幅の 1/3 で 90度（SWIPE_TURN_PER_WIDTH）。 */
  function unitPx() { var r = els.stage.getBoundingClientRect(); return Math.max(1, Math.min(r.width, r.height) / 100); }
  function swipeK() { var g = +prop('World', 'SWIPE_GAIN'); return SWIPE_TURN_PER_WIDTH / (g > 0 ? g : Math.PI); }
  function swipeDown(e) {
    if (state !== 'play') return;
    e.stopPropagation(); e.preventDefault(); unlock();
    if (inputLocked()) return;
    sw = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, axis: '', el: e.currentTarget };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
  }
  function swipeMove(e) {
    if (!sw || e.pointerId !== sw.id) return;
    e.stopPropagation(); e.preventDefault();
    if (inputLocked()) { sw = null; return; }
    var u = unitPx(), dx = e.clientX - sw.x, dy = e.clientY - sw.y;
    if (!sw.axis) {
      if (Math.hypot(dx, dy) < SWIPE_START * u) return;
      sw.axis = Math.abs(dy) > Math.abs(dx) * 1.8 ? 'v' : 'h'; // 横を優先
      sw.lx = sw.x; sw.ly = sw.y;                              // 動き出しの分も 回す
    }
    if (sw.axis === 'v' && Math.abs(dx) > 4 * u && Math.abs(dx) > Math.abs(dy) * 0.7) { sw.axis = 'h'; sw.lx = e.clientX; }
    if (sw.axis === 'h') {
      var mx = e.clientX - sw.lx; sw.lx = e.clientX;
      if (!mx) return;
      hideTip();
      var rw = els.stage.getBoundingClientRect().width || 1;
      call('World', 'swipeTurn', mx / rw * swipeK() * (settings.swipeRev ? -1 : 1));
    } else {
      var dd = e.clientY - sw.ly; sw.ly = e.clientY;
      if (dd) { hideTip(); call('World', 'nudgePitch', clamp(-dd / (30 * u), -1, 1)); }
    }
  }
  function swipeUp(e) { if (!sw || e.pointerId !== sw.id) return; e.stopPropagation(); e.preventDefault(); sw = null; }
  // どこで指を はなしても（とらえそこねて ほかの部品の上で はなしても）なぞりを 終わらせる
  function swipeEndAny(e) { if (sw && e.pointerId === sw.id) sw = null; }
  function bindSwipe(el) {
    if (!el) return;
    el.addEventListener('pointerdown', swipeDown);
    el.addEventListener('pointermove', swipeMove);
    el.addEventListener('pointerup', swipeUp);
    el.addEventListener('pointercancel', swipeUp);
    el.addEventListener('lostpointercapture', function (e) { if (sw && e.pointerId === sw.id && sw.el === el) sw = null; });
    el.addEventListener('click', stopEv);
    el.addEventListener('contextmenu', stopEv);
    ['touchstart', 'touchmove'].forEach(function (n) { el.addEventListener(n, function (e) { if (state === 'play') e.preventDefault(); }, { passive: false }); });
  }
  function showTip() { clearTimeout(tipTimer); els.tip.classList.add('on'); tipTimer = setTimeout(hideTip, 6500); }
  function hideTip() { clearTimeout(tipTimer); if (els.tip) els.tip.classList.remove('on'); }

  /* ===== U21. ホームボタン・確認モーダル・resetGame() ===== */
  function openModal(kind) {
    if (modalOpen) return;
    if (state === 'boot') return; // Boot から先へ進むのは「タップしてスタート」の click だけ
    modalKind = kind === 'reset' ? 'reset' : (state === 'title' ? 'quit' : 'back');
    var t = { reset: 'きろくと カードの ★を けしますか？', quit: 'しゅうりょうしますか？', back: 'タイトルへもどりますか？' }[modalKind];
    $('m-title').textContent = t;
    $('m-no-t').textContent = modalKind === 'reset' ? 'やめる' : 'いいえ';
    $('m-yes-t').textContent = modalKind === 'reset' ? 'けす' : 'はい';
    modalOpen = true; els.modal.classList.add('on'); sw = null;
    releaseAll();
    applyPause();
  }
  function closeModal() {
    if (!modalOpen) return;
    modalOpen = false; els.modal.classList.remove('on');
    applyPause();
  }
  function modalYes() {
    var k = modalKind;
    modalOpen = false; els.modal.classList.remove('on');
    if (k === 'reset') { applyPause(); resetRecord(); return; }
    if (k === 'quit') { // タイトル画面：Quit へ移って window.close() を ためす
      isPaused = false; doc.body.classList.remove('paused');
      call('Sfx', 'pause', false); call('Sfx', 'stopAll');
      stopGame(); closeNet(); go('quit');
      try { window.close(); } catch (e) {}
      return;
    }
    resetGame();
  }
  // モーダルと縦持ち：isPaused で ゲームループ・タイマー・BGM・演出・カウントダウンを止める
  // 通信のプレイ中は ともだちの画面も止める：自分が止めた／動かしたことを {t:'pause', on} で知らせる。
  // ともだちが止めている間は こちらも止めて「ともだちが まっているよ」を出す（自分のモーダルは いつでも開ける）
  function applyPause() {
    var mine = modalOpen || (state === 'play' && isPortrait());
    var playNet = state === 'play' && netOn;
    if (playNet && mine !== sentPause) { sentPause = mine; netSend({ t: 'pause', on: mine }); }
    if (!playNet) { remotePaused = false; sentPause = false; }
    var waiting = playNet && remotePaused;
    if (els.waitnote) els.waitnote.classList.toggle('on', waiting);
    var p = mine || waiting;
    if (p === isPaused) return;
    isPaused = p;
    doc.body.classList.toggle('paused', p);
    if (state === 'play') call('World', 'setPaused', p);
    call('Sfx', 'pause', p);
    if (p) releaseAll();
  }
  // すべてを はじめの状態に もどして タイトルへ
  function resetGame() {
    clearTimeout(endTimer); clearTimeout(noticeTimer); clearTimeout(tipTimer); clearTimeout(readyTimer);
    releaseAll(); pressed = {}; sw = null;
    if (running) call('World', 'freeze', false);
    stopGame();                                   // ゲームループ
    closeNet();                                   // 通信
    call('Sfx', 'pause', false);                  // モーダルで止めた音の「一時停止」を先に解く（解かないとタイトルの BGM も鳴らない）
    call('Sfx', 'stopAll');                       // BGM・効果音・ループ
    phase = 'idle'; counting = false; cdT = 0; cdStep = -1;          // カウントダウン
    ann = null; annQueue = []; owners = {}; announced = {};           // 獲得宣言
    elapsed = 0; raceTime = null; winner = -1; timeLeft = COUNT_SEC; shownSec = -1; scores = [0, 0]; // タイマー・スコア
    ended = false; recorded = false;                                  // 終了フラグ
    sel = null; loading = false; gameMode = 'solo'; opp = ''; netRole = ''; code = ''; remotePal = null; map = null; // 選択状態
    modalOpen = false; isPaused = false; els.modal.classList.remove('on');
    remotePaused = false; sentPause = false; if (els.waitnote) els.waitnote.classList.remove('on');
    doc.body.classList.remove('counting', 'announcing', 'frozen', 'endwait', 'camtop', 'paused', 'noband', 'prestart', 'loadingplay', 'loadnotext');
    endSeries();                                                      // 連戦
    doc.body.setAttribute('data-mode', 'solo');
    hideNotice(); hideTip(); clearOno(); renderHud(); updateTimer(true);
    if (els.countN) { els.countN.textContent = ''; els.countN.className = ''; }
    go('title');
  }

  /* ===== U22. キーボード（PC での確認用。Boot はキーでは進まない） ===== */
  var KEYS = { ArrowUp: 'fwd', w: 'fwd', W: 'fwd', ArrowDown: 'back', s: 'back', S: 'back', ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right',
    ' ': 'jumpDrill', z: 'drillAttack', Z: 'drillAttack', x: 'jumpDrill', X: 'jumpDrill' };
  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (state === 'boot') return;
    if (modalOpen) { if (e.key === 'Escape') { e.preventDefault(); closeModal(); } return; }
    if (state === 'play') {
      var act = KEYS[e.key];
      if (inputLocked() && e.key !== 'Escape') { if (act) e.preventDefault(); return; }
      if (act) { e.preventDefault(); if (!e.repeat) press(act, true); return; }
      if (e.key === 'c' || e.key === 'C') { e.preventDefault(); if (!e.repeat) cycleCam(); return; }
      if (e.key === 'Escape') { e.preventDefault(); openModal(); }
      return;
    }
    if (state === 'setting' && sub === 'keypad') {
      if (/^[0-9]$/.test(e.key)) { e.preventDefault(); keyIn(e.key); return; }
      if (e.key === 'Backspace') { e.preventDefault(); keyIn('del'); return; }
    }
  }
  function onKeyUp(e) { var act = KEYS[e.key]; if (act && state === 'play') { e.preventDefault(); press(act, false); } }

  /* ===== U23. Boot（読み込みが終わるまで「じゅんびちゅう...」。進むのはボタンの click だけ） ===== */
  function isIOS() {
    var ua = navigator.userAgent || '';
    return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }
  function setBootReady() {
    if (bootReady) return;
    bootReady = true;
    var b = $('bootbtn');
    b.disabled = false; b.classList.add('ready');
    $('bootbtn-t').textContent = 'タップしてスタート';
  }
  function leaveBoot(e) {
    if (e) { e.stopPropagation(); e.preventDefault(); }
    if (state !== 'boot' || !bootReady) return;
    unlock();                                           // AudioContext の初期化は OS を問わず必ず
    if (!isIOS()) {                                     // iOS・iPadOS では全画面をスキップ
      try {
        var de = doc.documentElement, rf = de.requestFullscreen || de.webkitRequestFullscreen;
        if (rf) { var pr = rf.call(de); if (pr && pr.catch) pr.catch(function () {}); }
      } catch (err) {}
    }
    sfx('tap');
    go('title');
  }

  /* ===== U24. 初期化と window.App ===== */
  function init() {
    ['stage', 'nav', 'home', 'modal', 'setting', 'sethead', 'cards', 'preview', 'keypad', 'codein', 'codeshow', 'msgface', 'msgtext',
      'cam', 'notice', 'confetti', 'swipe', 'tip', 'band', 'ending', 'timer', 'swatches', 'ann', 'waitnote', 'sonar', 'worldbox', 'gear'].forEach(function (id) { els[id] = $(id); });
    els.endFound = $('end-found'); els.endRec = $('end-rec'); els.endTeam = $('end-team');
    els.bdT = $('bd-t'); els.bdY = $('bd-y'); els.bdM = $('bd-m');
    els.camIco = $('cam-ico'); els.camLabel = $('cam-label'); els.camDots = $('cam-dots');
    els.endWho = $('end-who'); els.endTitle = $('end-title'); els.endYomi = $('end-yomi'); els.endPic = $('end-pic');
    els.sonarCv = $('sonar-cv'); els.tVal = $('t-val'); els.sMe = $('s-me'); els.sOp = $('s-op');
    els.countN = $('count-n'); els.annGem = $('ann-gem'); els.annWho = $('ann-who'); els.annWhat = $('ann-what');
    els.onoL = $('ono-l'); els.onoR = $('ono-r'); els.sOpName = $('s-op-n');

    document.addEventListener('contextmenu', e => { if(e.target.tagName !== 'INPUT') e.preventDefault(); }, { passive: false });
    ['gesturestart', 'gesturechange', 'gestureend', 'dblclick'].forEach(function (n) { doc.addEventListener(n, function (e) { e.preventDefault(); }); });
    doc.addEventListener('keydown', onKeyDown);
    doc.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', releaseAll);
    window.addEventListener('resize', function () {
      if (state === 'setting' && sub === 'pick') rowEdges();
      if (state === 'ending') fitLearn($('end-learn'));
      if (doc.body.classList.contains('loadingplay')) fitLearn($('load-learn'));
      if (state === 'play') { fitBand(); fitLearn($('play-learn')); updateSafeArea(); setTimeout(function () { updateSafeArea(); }, 250); } // 画面の 大きさ・向きが かわった（スマホを まわした など）
    });
    if (window.matchMedia) {
      var mq = window.matchMedia('(orientation: portrait)');
      if (mq.addEventListener) mq.addEventListener('change', applyPause); else if (mq.addListener) mq.addListener(applyPause);
    }

    settings = loadSettings(); record = loadRecord(); clears = loadClears();
    buildLogos(); buildIsles(); buildTitleArt();
    buildKeypad();
    var icos = doc.querySelectorAll('[data-ico]');
    for (var ii = 0; ii < icos.length; ii++) icos[ii].innerHTML = SETICO[icos[ii].getAttribute('data-ico')] || '';
    renderArts();
    buildSwatches(); buildTrackSeg();
    renderCards(); renderPreview();
    renderLevels(); renderSettings();
    updateCam();

    // Boot：ボタンの click だけで進む
    var bb = $('bootbtn');
    bb.addEventListener('pointerdown', function (e) { e.stopPropagation(); e.preventDefault(); if (bootReady) bb.classList.add('down'); });
    bb.addEventListener('pointerup', function (e) { e.stopPropagation(); e.preventDefault(); bb.classList.remove('down'); });
    bb.addEventListener('pointercancel', function (e) { e.stopPropagation(); e.preventDefault(); bb.classList.remove('down'); });
    bb.addEventListener('pointerleave', function (e) { e.stopPropagation(); e.preventDefault(); bb.classList.remove('down'); });
    bb.addEventListener('click', leaveBoot);
    tap(els.home, function () { openModal(); });
    tap($('m-no'), closeModal);
    tap($('m-yes'), modalYes);
    els.modal.addEventListener('pointerdown', stopEv);
    els.modal.addEventListener('pointerup', stopEv);
    els.modal.addEventListener('click', stopEv);
    tap($('back'), backFromSetting);
    tap($('c-host'), startHost);
    tap($('c-join'), startJoin);
    tap(els.cam, cycleCam);
    if (els.gear) { els.gear.querySelector('i').innerHTML = ICON.gear; tap(els.gear, openSettings); } // タイトルの 左上の 歯車「せってい」
    tap($('reset-rec'), function () { openModal('reset'); });
    var segs = doc.querySelectorAll('.seg button[data-set]');
    for (var j = 0; j < segs.length; j++) (function (b) {
      tap(b, function () { var k = b.getAttribute('data-set'); setOpt(k, optVal(k, b.getAttribute('data-val'))); });
    })(segs[j]);
    var lvs = doc.querySelectorAll('.lvcard');
    for (var q = 0; q < lvs.length; q++) (function (b) { tap(b, function () { chooseLevel(b.getAttribute('data-level')); }); })(lvs[q]);
    var hows = doc.querySelectorAll('.howcard');
    for (var hh = 0; hh < hows.length; hh++) (function (b) { tap(b, function () { chooseKind(b.getAttribute('data-kind')); }); })(hows[hh]);
    var whos = doc.querySelectorAll('[data-who]');
    for (var ww = 0; ww < whos.length; ww++) (function (b) { tap(b, function () { chooseWho(b.getAttribute('data-who')); }); })(whos[ww]);
    bindSwipe(els.swipe);
    bindSwipe(els.worldbox); // 4:3 で ステージの上下に出る 3D の帯でも なぞれる
    doc.addEventListener('pointerup', swipeEndAny, true);
    doc.addEventListener('pointercancel', swipeEndAny, true);
    var ctls = doc.querySelectorAll('.ctl[data-act]');
    for (var i = 0; i < ctls.length; i++) hold(ctls[i], ctls[i].getAttribute('data-act'));

    call('World', 'init', $('worldbox'));
    call('World', 'on', 'gemHit', onGemHit);
    call('World', 'on', 'collect', onCollect);
    call('World', 'on', 'onomato', onOnomato);
    call('World', 'on', 'overGem', onOverGem);
    call('World', 'on', 'terrain', onTerrain);
    call('World', 'on', 'action', onAction);
    call('World', 'on', 'cam', function (top, m) {
      doc.body.classList.toggle('camtop', !!top);
      if (typeof m === 'number' && m >= 0 && m < camNames().length && m !== camMode && state === 'play') { camMode = m; updateCam(); }
    });
    call('World', 'on', 'state', onState);
    call('Net', 'on', 'open', onNetOpen);
    call('Net', 'on', 'data', onNetData);
    call('Net', 'on', 'close', onNetClose);

    state = 'boot'; doc.body.setAttribute('data-state', 'boot');
    renderNav();
    if (window.requestAnimationFrame) rafId = window.requestAnimationFrame(frame);
    // 読み込みが終わったら「タップしてスタート」
    var ready = function () { setTimeout(setBootReady, 600); };
    if (doc.readyState === 'complete') ready(); else window.addEventListener('load', ready);
  }

  window.App = {
    version: VERSION,
    go: function (name) { if (['boot', 'title', 'setting', 'play', 'ending', 'total', 'quit'].indexOf(name) >= 0) go(name); },
    resetGame: function () { resetGame(); },
    get state() { return state; },
    // 確認用の手がかり（ゲームの進行には使わない）
    _info: function () { return { mode: gameMode, opp: opp, level: curLevel, phase: phase, left: timeLeft, elapsed: elapsed, raceTime: raceTime, scores: scores.slice(), total: totalTreasure, ended: ended, paused: isPaused, remotePaused: remotePaused, cdT: cdT, ann: ann ? { idx: ann.idx, ti: ann.ti, t: ann.t } : null, owners: JSON.parse(JSON.stringify(owners)), myPal: myPal, oppPal: oppPal, netRole: netRole, netOn: netOn, settings: JSON.parse(JSON.stringify(settings)), camMode: camMode, speed: curSpeed, series: series ? JSON.parse(JSON.stringify(series)) : null, slots: slots.slice(), slotAt: slotAt, clears: JSON.parse(JSON.stringify(clears)), loadingPlay: loadingPlay, safe: lastSafe, rounds: roundsN(), sw: sw ? { id: sw.id, axis: sw.axis } : null, glow: gemGlowK(window.performance ? performance.now() : 0) }; },
    _setTime: function (sec) { timeLeft = Math.max(0, +sec || 0); shownSec = -1; updateTimer(true); },
    _gemHit: function (idx, ti) { onGemHit(idx, ti); },
    _onomato: function (k) { onOnomato(k); },
    _finish: function () { endCount(false); },
    // 確認用：上の 学習の 欄に 見本（id か {title,reading,meaning}）を 入れて 字を あわせる（プレイ中だけ）
    _band: function (m) { if (typeof m === 'string') m = presetById(m) || {}; fillBand(m); fitBand(); return { t: els.bdT.style.fontSize, m: els.bdM.style.fontSize }; },
    _learnLines: function (t) { return meaningLines(t, 16); }
  };

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
})();
