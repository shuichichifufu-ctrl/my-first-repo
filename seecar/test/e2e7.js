// 「見つけて！PixSee v12.0」UI の通し確認（第7期。e2e6.js を土台に SPEC7 に合わせて直し、新しい確認を足した）
//   第7期で足したもの：設定 v:12（v<12 は スピード ふつう）／コレクションカード（pixy_clear_records・10回ごとの 色・ダイヤの ゆっくり 動く 光・
//   ふつうに おわったときだけ +1・きろくを けす）／げんそ の タブ／連戦の 枠（おまかせ・枠を おしなおすと おまかせ）／もどる（上 30%）・すすむ（下 70%）・↓キー／
//   上の 学習の 欄（左上 文字・左下 よみ・右 意味 2行）／ロード画面・カウントダウン・結果の 大きな 学習の 文字／設定ボタンの はみ出し（全部の ボタンを えらんで）／
//   キャタピラが 手前の シーカーの 絵／ゲットの 宝石 約2倍・カードより 手前／みわたし で はじまる（World.load の cam:1）
//   画面の比：16:9（1280×720）・4:3（1024×768）・19.5:9 の スマホ横（844×390）
// 使い方: node e2e7.js [file.html]   （既定は dist/seecar_v12.html。ONLY=static|solo|cpu|count|modal|overlap|net|leave|settings|title|pick|cam|swipe|series|netseries|safe|v12）
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const FILE = process.argv[2] || path.join(__dirname, '..', 'dist', 'seecar_v12.html');
const SRC = path.join(__dirname, '..', 'src');
const SH = path.join(__dirname, 'shots', 'v12');
fs.mkdirSync(SH, { recursive: true });
const PEER_PORT = +(process.env.PEER_PORT || 9881);
const ONLY = process.env.ONLY || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const ok = (name, cond, info) => { results.push(`${cond ? 'OK  ' : 'NG  '} ${name}${info !== undefined && !cond ? '  ' + JSON.stringify(info).slice(0, 400) : ''}`); if (!cond) console.log('NG', name, info !== undefined ? JSON.stringify(info).slice(0, 400) : ''); };
const BAD_WORDS = /(つちのやま|土の山|ドリルジャンプ|まけ|ひきわけ|たいけつ|たたかう|バトル|大砲|戦車|水兵|軍隊)/;
const VP3 = [{ width: 1280, height: 720 }, { width: 1024, height: 768 }, { width: 844, height: 390, mobile: true }];
const vtag = (vp) => `${vp.width}×${vp.height}`;

/* ---------- ページを開く（CDN を手元に差し替え。World/Sfx/Net の呼ばれ方を記録） ---------- */
const LOCAL = {
  'three.min.js': path.join(__dirname, 'node_modules/three/build/three.min.js'),
  'peerjs.min.js': path.join(__dirname, 'node_modules/peerjs/dist/peerjs.min.js'),
};
let server = null, serverPort = 0;
function startStatic() {
  if (server) return Promise.resolve(serverPort);
  return new Promise((res) => {
    server = http.createServer((req, resp) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1);
      fs.readFile(p, (err, data) => {
        if (err) { resp.writeHead(404); resp.end(); return; }
        resp.writeHead(200, { 'Content-Type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); resp.end(data);
      });
    });
    server.listen(0, '127.0.0.1', () => { serverPort = server.address().port; res(serverPort); });
  });
}
const INIT = () => {
  window.__log = []; window.__wh = {}; window.__in = {};
  const QUIET = new Set(['sonar', 'scores', 'gemInfo', 'engine', 'treasureInfo', 'speedStage', 'applyRemoteState']);
  const brief = (x) => (x && typeof x === 'object') ? (Array.isArray(x) ? JSON.stringify(x).slice(0, 120) : '{obj}') : x;
  function trap(name) {
    let real;
    Object.defineProperty(window, name, {
      configurable: true, get() { return real; },
      set(v) {
        if (!v || typeof v !== 'object') { real = v; return; }
        real = new Proxy(v, { get(t, k) {
          const f = t[k]; if (typeof f !== 'function') return f;
          return function (...a) {
            const key = name + '.' + String(k), outer = !window.__in[key];
            if (outer && !QUIET.has(k)) window.__log.push([key].concat(a.map(brief)));
            if (name === 'World' && k === 'load') window.__loadOpts = JSON.parse(JSON.stringify(a[1] || {}));
            if (name === 'Net' && k === 'send' && a[0] && a[0].t !== 'st') window.__log.push(['net>' + a[0].t, JSON.stringify(a[0]).slice(0, 160)]);
            if (name === 'World' && k === 'on') { const l = (window.__wh[a[0]] = window.__wh[a[0]] || []); if (l.indexOf(a[1]) < 0) l.push(a[1]); }
            window.__in[key] = (window.__in[key] || 0) + 1;
            try { return f.apply(t, a); } finally { window.__in[key]--; }
          };
        } });
      }
    });
  }
  ['World', 'Sfx', 'Net'].forEach(trap);
  window.__emit = (e, ...a) => (window.__wh[e] || []).forEach((f) => { try { f(...a); } catch (x) { console.error(x && x.message); } });
  window.__fs = 0;
  const rf = Element.prototype.requestFullscreen;
  Element.prototype.requestFullscreen = function () { window.__fs++; return rf ? rf.call(this).catch(() => {}) : Promise.resolve(); };
};
let browser = null;
async function open(viewport = { width: 1280, height: 720 }, opts = {}) {
  const port = await startStatic();
  if (!browser) browser = await chromium.launch(process.platform === 'win32' ? { channel: process.env.PW_CHANNEL || 'chrome', headless: false, args: ['--headless=new', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] } : { args: ['--use-gl=swiftshader'] });
  const context = await browser.newContext({ viewport, hasTouch: !!opts.touch, isMobile: !!opts.mobile });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console.error: ' + m.text()); });
  await page.route(/^https:\/\/(cdnjs\.cloudflare\.com|unpkg\.com|cdn\.jsdelivr\.net)\//, (route) => {
    const url = route.request().url(); const key = Object.keys(LOCAL).find((k) => url.endsWith(k));
    if (key) return route.fulfill({ path: LOCAL[key], contentType: 'text/javascript' });
    return route.abort();
  });
  await page.addInitScript(INIT);
  const q = opts.query || '';
  await page.goto(`http://127.0.0.1:${port}${FILE.split(path.sep).join('/').replace(/^([A-Za-z]:)/, '/$1')}${q}`);
  return { context, page, errors };
}

/* ---------- 小さな道具 ---------- */
const st = (p) => p.evaluate(() => document.body.dataset.state);
const info = (p) => p.evaluate(() => App._info());
const click = async (p, sel, ms = 300) => { await p.click(sel, { force: true }); await sleep(ms); };
// しゅっぱつ！・つぎへ は ロード画面（すくなくとも 1.2秒）の あとに プレイが はじまる：おわるまで まつ
const nav = async (p, label, ms) => { await click(p, `#nav [data-nav="${label}"]`, ms); if (/^(しゅっぱつ！|つぎへ)/.test(label)) { await waitFor(async () => { const i = await p.evaluate(() => App._info()); return !i.loadingPlay; }, 8000); await sleep(200); } };
const logOf = (p, name) => p.evaluate((n) => window.__log.filter((l) => l[0] === n), name);
const clearLog = (p) => p.evaluate(() => { window.__log.length = 0; });
const txt = (p, sel) => p.evaluate((s) => (document.querySelector(s) || {}).textContent || '', sel);
const shot = (p, n) => p.screenshot({ path: path.join(SH, `e2e7_${n}.png`) });
const PLAY_SONGS = /^(wakuwaku|genki|kakkoii|shissou|yukai|nonbiri|iyashi)$/;
const gear = (p, ms) => click(p, '#gear', ms);
const TITLE_REPORT = [];
// タイトルの並び：ロゴは 左（中心 x が まん中より左）・ピクシーは 右（左はしが まん中より右）・はじめるは 下の中央で 面積が v10 の 半分（80×18 の 50% ±8%）・歯車は 左上（ホームと 同じ高さ）
const titleLayout = (t) => { const R = t.rects, L = R.logo, P = R.pixie, S = R['はじめる'], G = R.gear, H = R.home, cx = 177.78 / 2;
  const area = (S[2] - S[0]) * (S[3] - S[1]);
  return (L[0] + L[2]) / 2 < cx && P[0] > cx - 2 && Math.abs((S[0] + S[2]) / 2 - cx) < 1.5 && S[1] > 60 && Math.abs(area / (80 * 18) - 0.5) < 0.08
    && G[0] < 10 && G[1] < 10 && Math.abs(G[1] - H[1]) < 0.6; };
// タイトル：画面の部品（はじめる・歯車・ロゴ・ピクシー・署名・版・ホーム）が どれも重ならないか（cqmin）。きろくの チップは ない
const titleOverlap = (p) => p.evaluate(() => {
  const st = document.getElementById('stage').getBoundingClientRect(), cq = Math.min(st.width, st.height) / 100;
  const els = { home: '#home', gear: '#gear', logo: '.tlogo', pixie: '#tpixie', copy: '.footrow .copy', ver: '.footrow .ver' };
  const R = {};
  [...document.querySelectorAll('#nav .nbtn')].forEach((b) => { els[b.dataset.nav] = b; });
  for (const k in els) { const e = typeof els[k] === 'string' ? document.querySelector(els[k]) : els[k]; const b = e.getBoundingClientRect(); R[k] = [b.left - st.left, b.top - st.top, b.right - st.left, b.bottom - st.top].map((v) => +(v / cq).toFixed(1)); }
  const keys = Object.keys(R), hits = []; let minGap = 1e9, minPair = '';
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
    const a = R[keys[i]], b = R[keys[j]], gap = Math.max(b[0] - a[2], a[0] - b[2], b[1] - a[3], a[1] - b[3]);
    if (gap < 0) hits.push(keys[i] + '×' + keys[j]);
    if (gap < minGap) { minGap = gap; minPair = keys[i] + '×' + keys[j]; }
  }
  const inside = keys.filter((k) => R[k][0] < -0.1 || R[k][1] < -0.1 || R[k][2] > st.width / cq + 0.1 || R[k][3] > 100.1);
  return { rects: R, hits, minGap: +minGap.toFixed(1), minPair, inside, rec: !!document.getElementById('recchip'), recText: /くらべっこ|きろく/.test(document.getElementById('title').innerText) };
});
// 音の様子（Sfx._debug）。BGM が鳴っているか・一時停止が残っていないか
const snd = (p) => p.evaluate(() => (window.Sfx && window.Sfx._debug) ? window.Sfx._debug() : null);
async function waitFor(fn, ms = 10000) { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(80); } return false; }
async function bootToTitle(p) {
  await waitFor(async () => !(await p.evaluate(() => document.getElementById('bootbtn').disabled)), 8000);
  await click(p, '#bootbtn', 500);
}
async function wordCheck(p, tag) {
  const t = await p.evaluate(() => document.getElementById('stage').innerText || '');
  const m = t.match(BAD_WORDS);
  ok(`${tag}：画面に禁止の言葉がない`, !m, m && m[0]);
}
async function fontCheck(p, tag) {
  const r = await p.evaluate(() => {
    const st = document.getElementById('stage').getBoundingClientRect(), cq = Math.min(st.width, st.height) / 100, bad = [];
    const w = document.createTreeWalker(document.getElementById('stage'), NodeFilter.SHOW_TEXT);
    let n; while ((n = w.nextNode())) {
      if (!n.textContent.trim()) continue;
      const e = n.parentElement; if (!e || e.closest('svg')) continue;
      const rr = e.getBoundingClientRect(); if (!rr.width || !rr.height) continue;
      const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
      let hid = false; for (let a = e; a; a = a.parentElement) { if (getComputedStyle(a).display === 'none') { hid = true; break; } } if (hid) continue;
      const fs = parseFloat(cs.fontSize) / cq;
      if (fs < 3.35) bad.push(n.textContent.trim().slice(0, 14) + ':' + fs.toFixed(2));
    }
    return bad;
  });
  ok(`${tag}：文字は 3.4cqmin 以上`, r.length === 0, r);
}

// 結果画面：見出しが上で切れない・左の列からはみ出さない・ちずの名前は絵の下・紙ふぶきは文字の後ろ
async function endingCheck(p, tag) {
  const r = await p.evaluate(() => {
    const st = document.getElementById('stage').getBoundingClientRect(), cq = Math.min(st.width, st.height) / 100;
    const box = document.querySelector('.endleft'), bb = box.getBoundingClientRect(), fe = document.getElementById('end-found'), f = fe.getBoundingClientRect();
    const kids = [...box.children].filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.getBoundingClientRect());
    const map = document.querySelector('.endmap'), pic = document.querySelector('.endpic');
    const z = (s) => +getComputedStyle(document.querySelector(s)).zIndex || 0;
    return { top: +((f.top - st.top) / cq).toFixed(1), fs: +(parseFloat(getComputedStyle(fe).fontSize) / cq).toFixed(2),
      inside: kids.every((k) => k.top >= bb.top - 1 && k.bottom <= bb.bottom + 1), over: box.scrollHeight - box.clientHeight,
      mapInPic: pic.contains(map), confettiBehind: z('#confetti') < z('.endleft') && z('#confetti') < z('.endpic'),
      lines: Math.round(f.height / (parseFloat(getComputedStyle(fe).lineHeight) || 1)) };
  });
  ok(`${tag}：見出しが上で切れない（y ${r.top}cqmin・${r.fs}cqmin・${r.lines}行）・左の列からはみ出さない`, r.top >= 0 && r.inside && r.over <= 1, r);
  ok(`${tag}：ちずの名前は ちずの絵の下・紙ふぶきは文字と絵の後ろ`, r.mapInPic && r.confettiBehind, r);
}

/* ---------- 1. 静的な確認 ---------- */
function staticChecks() {
  const html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(SRC, 'style.css'), 'utf8');
  const ui = fs.readFileSync(path.join(SRC, 'ui.js'), 'utf8');
  const pre = html.split('<!DOCTYPE')[0];
  ok('署名コメントが <!DOCTYPE> の直前', /<!--[\s\S]*© 2026 ニルナーリ博士とヤクナーリくんのツールキッチン[\s\S]*-->\s*$/.test(pre));
  ok('画面の版は v12.0（署名コメントと 画面）', /v12\.0/.test(html) && !/v11\.0/.test(html) && /VERSION = 'v12\.0'/.test(ui) && /PixSee  v12\.0/.test(pre));
  ok('contextmenu（§2-4 のとおり）', ui.includes("document.addEventListener('contextmenu', e => { if(e.target.tagName !== 'INPUT') e.preventDefault(); }, { passive: false });"));
  ok('html,body（§2-4 のとおり）', /html,body\{height:100vh;height:100dvh;position:fixed;inset:0;\}/.test(css));
  ok('* user-select（§2-4 のとおり）', css.includes('* { user-select:none; -webkit-user-select:none; -webkit-touch-callout:none; }'));
  const pxs = (css.match(/[\d.]+px/g) || []).filter((v) => v !== '8px');
  ok('CSS に px を使っていない（モーダルの blur(8px) は固定仕様）', pxs.length === 0, pxs);
  ok('ホームボタンの位置（固定仕様）', css.includes('top:max(env(safe-area-inset-top) + 1.5cqmin, 3cqmin);') && css.includes('right:max(env(safe-area-inset-right) + 1.5cqmin, 2.5cqmin);'));
  ok('ホームボタンの見た目（固定仕様）', css.includes('background:rgba(255,255,255,0.95);') && css.includes('border-radius:50%;') && css.includes('border:0.25cqmin solid #333;') && html.includes('>🏠</button>'));
  ok('モーダルの背景（固定仕様）', css.includes('background: rgba(0,0,0,0.45); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);'));
  ok('モーダルの箱（固定仕様）', /\.mcard\{background:#fff;border-radius:2cqmin;border:0\.3cqmin solid #444;box-shadow:/.test(css));
  ok('はい／いいえ（固定仕様）', css.includes('.mbtn.yes{background:linear-gradient(145deg,#ff9800,#f57c00);box-shadow:0 1cqmin 0 #e65100}') && css.includes('.mbtn.no{background:linear-gradient(145deg,#1a6baf,#2a9fd4);box-shadow:0 1cqmin 0 #0d47a1}') && /\.mbtn\{[^}]*border-radius:3cqmin/.test(css));
  const all = html + ui;
  const strip = all.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, '');
  const bad = strip.match(/(つちのやま|土の山|ドリルジャンプ|まけ|ひきわけ)/g);
  ok('ソースの文字に禁止の言葉がない（つちのやま・ドリルジャンプ・まけ・ひきわけ）', !bad, bad);
  ok('ジャンプドリルの名前（ジャンプの ボタンは ない）', html.includes('ジャンプ<br>ドリル') && html.includes('data-act="jumpDrill"') && !html.includes('id="b-jump"') && !html.includes('data-act="jump"') && !/#b-jump/.test(css));
  ok('キーボードの スペースも ジャンプドリルへ', /' ': 'jumpDrill'/.test(ui) && !/: 'jump',/.test(ui));
  ok('タイトルに くらべっこの きろくが ない（#recchip なし）', !html.includes('recchip') && !/renderRecChip/.test(ui));
  ok('ちずの種類に イラストが なく れきし が ある', /kind: 'rekishi', name: 'れきし'/.test(ui) && !/kind: 'illust', name/.test(ui));
  ok('せっていの 版 v:12・既定 スピード ふつう・おんがく わくわく', /SET_VER = 12/.test(ui) && /speed: 'normal'/.test(ui) && /bgm: 'wakuwaku'/.test(ui));
  ok('ちずの種類に げんそ（タブ「げんそ」）', /kind: 'genso', name: 'げんそ'/.test(ui));
  ok('キーボードの ↓ は もどる（back）', /ArrowDown: 'back'/.test(ui) && html.includes('data-act="back"'));
  ok('もどる・すすむ は 1つの 丸の 中（#fwd の 中に #b-back と #b-fwd）', /<div id="fwd"[^>]*><button[^>]*id="b-back"[^>]*data-act="back"[\s\S]*?id="b-fwd"[^>]*data-act="fwd"/.test(html));
  ok('World.load に cam（みわたし）を わたし、load の あとで setCamera を よばない', /cam: camMode/.test(ui) && !/call\('World', 'setCamera'/.test(ui));
  ok('動きを へらす 設定で ダイヤの カード・ゲットの 宝石・学習の カードの うごきを とめる', (() => { const t = css.replace(/\n/g, ' '), m = /@media \(prefers-reduced-motion: reduce\)\{([^}]*)\{animation:none/.exec(t); return !!m && ['.card.t11', '.ann-gem', '.lcard'].every((k) => m[1].includes(k)); })());
  ok('タイトル・せってい に Sfx.bgm(\'title\') を つかわない', !/bgm', 'title'/.test(ui));
  ok('World.setSafeArea は あるときだけ よぶ（部品の 準備が まだでも うごく）', /hasFn\('World', 'setSafeArea'\)/.test(ui));
  ok('動きを へらす 設定で タイトルの うごきを とめる', (() => { const m = /@media \(prefers-reduced-motion: reduce\)\{([^}]*)\{animation:none/.exec(css.replace(/\n/g, ' ')); return !!m && ['.tp-float', '.tl-word', '.trays', '.tdeco'].every((k) => m[1].includes(k)); })());
  ok('.card .yomi を横につぶさない（scaleX・字間つめ なし）', !/\.card \.yomi\{[^}]*(scaleX|letter-spacing:-)/.test(css));
  ok('Boot ではホームボタンを出さない・押してもモーダルを開かない', css.includes('body[data-state=boot] #home{display:none}') && /function openModal[^]*?if \(state === 'boot'\) return;/.test(ui));
  ok('連番のコメントブロック', /===== U01\./.test(ui) && /===== C01\./.test(css) && /===== H01\./.test(html));
  ok('Boot の文面（§9。ジャンプドリルの 説明は 第6期の 動きに）', ['覚えたい言葉や絵の中を探検し、形の特徴に気付いて親しむ。', '立体的なマップを理解し、地図を見ながら目的地を探す力を養う。', '「すすむ」で まえへ、うえの「もどる」で うしろへ。がめんを よこに なぞると むきが かわるよ', '「そら」で ちず ぜんたいを みて、ソナーで たからの ほうこうを たしかめよう', 'ドリルで ブロックを ほって、たからを みつけよう', '「ジャンプドリル」を みじかく おすと ジャンプ、ながく おすと したへ ほりすすめるよ'].every((t) => html.includes(t)));
}

/* ---------- 2. Boot → タイトル → せってい → ひとりで れんしゅう ---------- */
async function soloFlow() {
  const { page: p, errors, context } = await open();
  await sleep(150);
  ok('Boot：はじめは「じゅんびちゅう...」で押せない', (await txt(p, '#bootbtn')) === 'じゅんびちゅう...' && await p.evaluate(() => document.getElementById('bootbtn').disabled));
  await shot(p, '01boot_loading');
  await waitFor(async () => !(await p.evaluate(() => document.getElementById('bootbtn').disabled)), 8000);
  ok('Boot：読み込み後「タップしてスタート」', (await txt(p, '#bootbtn')) === 'タップしてスタート');
  await shot(p, '02boot_ready');
  await p.mouse.click(300, 300); await p.keyboard.press('Enter'); await p.keyboard.press('Space'); await sleep(300);
  ok('Boot：画面のほかの所やキーでは進まない', (await st(p)) === 'boot');
  await clearLog(p);
  await click(p, '#bootbtn', 600);
  ok('Boot：ボタンの click でタイトルへ', (await st(p)) === 'title');
  ok('Boot：Sfx.unlock を呼ぶ', (await logOf(p, 'Sfx.unlock')).length > 0);
  ok('Boot：iOS 以外は requestFullscreen を ためす', (await p.evaluate(() => window.__fs)) >= 1);
  ok('タイトル：せっていの曲（既定 わくわく）を ならす・Sfx.bgm("title") は つかわない', (await logOf(p, 'Sfx.bgm')).some((l) => l[1] === 'wakuwaku') && !(await logOf(p, 'Sfx.bgm')).some((l) => l[1] === 'title'), await logOf(p, 'Sfx.bgm'));
  ok('タイトル：#nav は「はじめる」だけ・歯車の「せってい」は 左上', await p.evaluate(() => { const n = [...document.querySelectorAll('#nav .nbtn')].map((b) => b.dataset.nav); const g = document.getElementById('gear').getBoundingClientRect(), st = document.getElementById('stage').getBoundingClientRect(); return n.join() === 'はじめる' && g.left - st.left < st.width * 0.1 && g.top - st.top < st.height * 0.1; }));
  await shot(p, '03title');
  const foot = await p.evaluate(() => {
    const c = document.querySelector('.footrow .copy'), v = document.querySelector('.footrow .ver');
    const cs = getComputedStyle(c), vs = getComputedStyle(v), R = (e) => e.getBoundingClientRect();
    const st = document.getElementById('stage').getBoundingClientRect();
    const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const others = [...document.querySelectorAll('#nav .nbtn')].map(R);
    return { same: cs.fontSize === vs.fontSize && cs.opacity === vs.opacity, op: cs.opacity, text: c.textContent + '|' + v.textContent,
      centre: Math.abs((R(c).left + R(c).right) / 2 - (st.left + st.right) / 2) < 2, right: st.right - R(v).right < st.width * 0.04,
      overlap: others.some((o) => hit(o, R(c)) || hit(o, R(v))) };
  });
  ok('タイトル：コピーライト中央下・v12.0 右下・同じ大きさと透明度', foot.same && foot.centre && foot.right && foot.text.includes('v12.0') && +foot.op < 1, foot);
  ok('タイトル：最下段は #nav に重ならない', !foot.overlap, foot);
  const tov = await titleOverlap(p);
  TITLE_REPORT.push(Object.assign({ vp: '1280x720' }, tov));
  ok(`タイトル 1280×720：はじめる・せってい・ロゴ・ピクシー・署名・版・ホームが どれも重ならない（最小のすきま ${tov.minGap}cqmin：${tov.minPair}）`, tov.hits.length === 0 && tov.minGap >= 0.5, tov);
  ok(`タイトル 1280×720：ロゴは 左（${tov.rects.logo}）・ピクシーは 右・はじめるは 下の中央で 半分・歯車は 左上`, titleLayout(tov), tov.rects);
  await fontCheck(p, 'タイトル'); await wordCheck(p, 'タイトル');
  // タイトルのモーダル
  await click(p, '#home');
  ok('タイトル：モーダル「しゅうりょうしますか？」', (await txt(p, '#m-title')) === 'しゅうりょうしますか？');
  ok('モーダル：Sfx.pause(true)', (await logOf(p, 'Sfx.pause')).some((l) => l[1] === true));
  await shot(p, '04modal_title');
  await click(p, '#m-no');
  ok('モーダル：いいえで閉じる', !(await p.evaluate(() => document.getElementById('modal').classList.contains('on'))) && (await st(p)) === 'title');
  // せってい
  await gear(p);
  ok('せってい：10この いろ', (await p.evaluate(() => document.querySelectorAll('.swatch').length)) === 10);
  const dflt = await p.evaluate(() => [...document.querySelectorAll('.seg button.on[data-set]')].map((b) => b.dataset.set + '=' + b.dataset.val).sort().join(','));
  ok('せってい：はじめの 既定は ソナーだけ・スワイプ はんたい・スピード ふつう・おんがく わくわく・しろくろ しない', dflt === 'bgm=wakuwaku,binary=0,search=sonar,speed=normal,swipeRev=1', dflt);
  await click(p, '.swatch[data-pal="4"]');
  await click(p, '.seg button[data-val="light"]');
  await click(p, '.seg button[data-val="sonar"]');
  await clearLog(p);
  await click(p, '.seg button[data-set="speed"][data-val="fast"]');
  await click(p, '.seg button[data-set="bgm"][data-val="yukai"]', 500);
  const sv = await p.evaluate(() => JSON.parse(localStorage.getItem('pixsee.settings') || '{}'));
  ok('せってい：いろ・さがしかた・スピード・おんがく を pixsee.settings に保存（版 v:12）', sv.palette === 4 && sv.search === 'sonar' && sv.speed === 'fast' && sv.bgm === 'yukai' && sv.v === 12, sv);
  const pv = await logOf(p, 'Sfx.bgm');
  ok('せってい：おんがくを えらぶと すぐ その曲に きりかえる（Sfx.bgm(yukai)。試し鳴らしの Sfx.preview は つかわない）', pv.some((l) => l[1] === 'yukai') && (await logOf(p, 'Sfx.preview')).length === 0, pv);
  const s0 = await snd(p);
  ok('せってい：試しの曲が ほんとうに鳴っている', !s0 || !s0.ready || s0.song === 'yukai', s0);
  await shot(p, '05settings');
  await fontCheck(p, 'せってい'); await wordCheck(p, 'せってい');
  await click(p, '#home');
  ok('せってい：モーダル「タイトルへもどりますか？」', (await txt(p, '#m-title')) === 'タイトルへもどりますか？');
  await clearLog(p);
  await click(p, '#m-yes', 500);
  ok('せってい：はい → タイトル', (await st(p)) === 'title');
  await sleep(500);
  const s0b = await snd(p);
  ok('せってい：タイトルへ もどっても えらんだ曲（ゆかい）が つづく（title の曲に もどらない）', (await logOf(p, 'Sfx.bgm')).every((l) => l[1] === 'yukai') && (!s0b || !s0b.ready || s0b.song === 'yukai'), { log: await logOf(p, 'Sfx.bgm'), s0b });
  // ひとりで れんしゅう
  await nav(p, 'はじめる');
  await fontCheck(p, 'あそびかた');
  await click(p, '.howcard[data-kind=solo]');
  await click(p, '.card[data-id]', 1500);
  await fontCheck(p, 'ちずえらび');
  const yo = await p.evaluate(() => [...document.querySelectorAll('.card .yomi')].filter((e) => e.textContent).map((e) => {
    const c = e.closest('.card').getBoundingClientRect(), r = e.getBoundingClientRect();
    return { t: e.textContent, tf: getComputedStyle(e).transform, in: r.left >= c.left - 1 && r.right <= c.right + 1 && r.top >= c.top - 1 && r.bottom <= c.bottom + 1 };
  }));
  ok('ちずえらび：よみは つぶさず カードの中に収まる（長いよみは 2行）', yo.length > 0 && yo.every((y) => y.tf === 'none' && y.in), yo.filter((y) => !(y.tf === 'none' && y.in)));
  await clearLog(p);
  await nav(p, 'しゅっぱつ！', 400);
  const lo = await p.evaluate(() => window.__loadOpts);
  ok('プレイ：World.load に palette・search・speed・cam:1（みわたし）', lo && lo.players && lo.players[0].palette === 4 && lo.search === 'sonar' && lo.speed === 'fast' && lo.cpu === null && lo.mode === 'solo' && lo.cam === 1, lo);
  ok('プレイ：視点の ボタンは はじめ「みわたし」・World.setCamera は よばない', (await txt(p, '#cam-label')) === 'みわたし' && (await logOf(p, 'World.setCamera')).length === 0, await logOf(p, 'World.setCamera'));
  ok('プレイ：カウントダウン中は World が止まり ボタンは押せない', await p.evaluate(() => document.body.classList.contains('counting') && document.body.classList.contains('frozen') && getComputedStyle(document.getElementById('b-fwd')).pointerEvents === 'none' && getComputedStyle(document.getElementById('b-back')).pointerEvents === 'none'));
  ok('プレイ：GO! の前は World.go が ない・曲は せっていの曲（ゆかい）の まま つづく', (await logOf(p, 'World.go')).length === 0 && (await logOf(p, 'Sfx.bgm')).every((l) => l[1] === 'yukai'), await logOf(p, 'Sfx.bgm'));
  await shot(p, '06count3');
  // モーダルで カウントダウンが止まる
  await sleep(700);
  await click(p, '#home', 200);
  const c1 = (await info(p)).cdT; await sleep(1500); const c2 = (await info(p)).cdT;
  ok('カウントダウン：モーダル中は止まる', Math.abs(c2 - c1) < 0.05 && (await logOf(p, 'World.setPaused')).some((l) => l[1] === true), [c1, c2]);
  await shot(p, '07count_modal');
  await click(p, '#m-no', 200);
  await waitFor(async () => (await info(p)).phase === 'run', 6000);
  const cnt = await logOf(p, 'Sfx.play');
  ok('カウントダウン：count 3回 と go 1回', cnt.filter((l) => l[1] === 'count').length === 3 && cnt.filter((l) => l[1] === 'go').length === 1, cnt.map((l) => l[1]));
  ok('GO!：World.go と せっていで えらんだ曲（ゆかい）', (await logOf(p, 'World.go')).length === 1 && (await logOf(p, 'Sfx.bgm')).some((l) => l[1] === 'yukai') && !(await logOf(p, 'Sfx.bgm')).some((l) => /^play/.test(l[1] || '')), await logOf(p, 'Sfx.bgm'));
  await shot(p, '08go');
  await sleep(1200);
  // 押している間ずっと：ドリルアタック・ジャンプドリル
  await clearLog(p);
  const b = await p.$('#b-attack'); const bb = await b.boundingBox();
  await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.mouse.down(); await sleep(600);
  const mid = await logOf(p, 'World.press');
  await p.mouse.up(); await sleep(200);
  const pr = await logOf(p, 'World.press');
  ok('ドリルアタック：押して down、離して up', mid.length === 1 && mid[0][1] === 'drillAttack' && mid[0][2] === true && pr.length === 2 && pr[1][2] === false, pr);
  const j = await p.$('#b-jd'); const jb = await j.boundingBox();
  await p.mouse.move(jb.x + jb.width / 2, jb.y + jb.height / 2); await p.mouse.down(); await sleep(400); await p.mouse.up(); await sleep(200);
  const pr2 = (await logOf(p, 'World.press')).slice(2);
  ok('ジャンプドリル：press(jumpDrill) を 押す/離す', pr2.length === 2 && pr2[0][1] === 'jumpDrill' && pr2[0][2] === true && pr2[1][2] === false, pr2);
  // 擬音
  await p.evaluate(() => window.__emit('onomato', 'jump')); await sleep(200);
  await p.evaluate(() => window.__emit('onomato', 'drill')); await sleep(250);
  const ono = await p.evaluate(() => [...document.querySelectorAll('.ono')].map((e) => e.textContent + '@' + e.parentElement.id));
  ok('擬音：ビョーン！ と ゴゴゴゴゴ が 左右の帯に', ono.length === 2 && ono.some((t) => t.startsWith('ビョーン！')) && ono.some((t) => t.startsWith('ゴゴゴゴゴ')), ono);
  await shot(p, '09onomato');
  await sleep(1200);
  ok('擬音：短い時間で消える', (await p.evaluate(() => document.querySelectorAll('.ono').length)) === 0);
  await fontCheck(p, 'プレイ'); await wordCheck(p, 'プレイ');
  // 獲得（直前に 擬音と説明を出しておく → 宣言が はじまると 消える）
  await p.evaluate(() => { window.__emit('onomato', 'drill'); document.getElementById('tip').classList.add('on'); }); await sleep(100);
  await clearLog(p);
  const el0 = (await info(p)).elapsed;
  const tHit = Date.now();
  await p.evaluate(() => window.__emit('gemHit', 0, 0)); await sleep(500);
  await p.evaluate(() => window.__emit('onomato', 'jump')); await sleep(50);
  const together = await p.evaluate(() => ({ counting: document.body.classList.contains('counting'), ono: document.querySelectorAll('#ono-l .ono,#ono-r .ono').length,
    tip: document.getElementById('tip').classList.contains('on') }));
  ok('獲得宣言：カウントダウン・擬音・説明とは 同時に出ない（宣言中は 擬音も出ない）', !together.counting && together.ono === 0 && !together.tip, together);
  const i1 = await info(p);
  ok('獲得：World.award(0,0)・freeze(true)・ファンファーレ', (await logOf(p, 'World.award')).length === 1 && (await logOf(p, 'World.freeze')).some((l) => l[1] === true) && (await logOf(p, 'Sfx.play')).some((l) => l[1] === 'fanfare'));
  ok('獲得：宣言「あなたが …を ゲットした！」', (await txt(p, '#ann-who')) === 'あなたが' && /を ゲットした！$/.test(await txt(p, '#ann-what')), await txt(p, '#ann-what'));
  ok('獲得：タイムは獲得の瞬間に確定', i1.raceTime !== null && Math.abs(i1.raceTime - el0) < 0.6, [el0, i1.raceTime]);
  ok('獲得：宣言中はボタン無効', await p.evaluate(() => getComputedStyle(document.getElementById('b-fwd')).pointerEvents === 'none' && getComputedStyle(document.getElementById('b-back')).pointerEvents === 'none' && document.body.classList.contains('announcing')));
  await shot(p, '10announce');
  await p.evaluate(() => window.__emit('gemHit', 0, 0)); await sleep(100);
  ok('獲得：同じ宝石は2回目なし', (await logOf(p, 'World.award')).length === 1);
  await sleep(2200);
  { const ms = Date.now() - tHit, s0 = await st(p); ok(`獲得：3.5秒たつまでは結果へ行かない（宣言から ${ms}ms）`, s0 === 'play' || ms >= 3500, { ms, s0 }); }
  await waitFor(async () => (await st(p)) === 'ending', 4000);
  ok('結果：宣言のあとに結果', (await st(p)) === 'ending');
  ok('結果：ジングル practice', (await logOf(p, 'Sfx.jingle')).some((l) => l[1] === 'practice'));
  const i2 = await info(p);
  ok('結果：タイムは宣言の3.5秒を含まない', Math.abs(i2.raceTime - i1.raceTime) < 0.01 && (await txt(p, '#end-who')).includes('タイム'));
  const endpic = await p.evaluate(() => { const a = document.querySelector('.endpic').getBoundingClientRect(), h = document.getElementById('home').getBoundingClientRect(); return { a: [a.left, a.top, a.right, a.bottom], h: [h.left, h.top, h.right, h.bottom], hit: a.left < h.right && h.left < a.right && a.top < h.bottom && h.top < a.bottom }; });
  ok('結果：.endpic がホームボタンにかからない', !endpic.hit, endpic);
  await shot(p, '11ending_solo');
  await endingCheck(p, '結果（ひとり）');
  await fontCheck(p, '結果'); await wordCheck(p, '結果');
  // 結果のモーダル → resetGame
  await clearLog(p);
  await click(p, '#home');
  ok('結果：モーダル「タイトルへもどりますか？」', (await txt(p, '#m-title')) === 'タイトルへもどりますか？');
  await click(p, '#m-yes', 500);
  ok('結果：はい → resetGame → タイトル（Sfx.stopAll）', (await st(p)) === 'title' && (await logOf(p, 'Sfx.stopAll')).length >= 1);
  ok('Boot 後に エラーなし（ひとり）', errors.length === 0, errors);
  await context.close();
}

/* ---------- 3. コンピューター × どっちが はやい？（あいてが獲得）とプレイ中の resetGame ---------- */
async function cpuRace() {
  const { page: p, errors, context } = await open({ width: 1024, height: 768 }, { touch: false });
  await bootToTitle(p);
  await nav(p, 'はじめる');
  await click(p, '.howcard[data-kind=race]'); await click(p, '[data-who=cpu]');
  await shot(p, '12level');
  await click(p, '.lvcard[data-level=easy]');
  await click(p, '.card[data-id]', 1500);
  await shot(p, '13pick_cpu');
  await nav(p, 'しゅっぱつ！', 400);
  const lo = await p.evaluate(() => window.__loadOpts);
  ok('CPU：World.load cpu=easy・色がかぶらない', lo.cpu && lo.cpu.level === 'easy' && lo.players[0].palette !== lo.players[1].palette && lo.mode === 'race', lo);
  await waitFor(async () => (await info(p)).phase === 'run', 7000);
  await sleep(500);
  await p.evaluate(() => window.__emit('gemHit', 1, 0)); await sleep(600);
  ok('CPU：宣言「コンピューターが」', (await txt(p, '#ann-who')) === 'コンピューターが');
  await shot(p, '14announce_cpu');
  await waitFor(async () => (await st(p)) === 'ending', 6000);
  ok('CPU：結果「コンピューターが はやかった」と lose のジングル', (await txt(p, '#end-found')) === 'コンピューターが はやかった' && (await logOf(p, 'Sfx.jingle')).some((l) => l[1] === 'lose'));
  await shot(p, '15ending_cpu_race');
  await endingCheck(p, '結果（コンピューターが はやかった）');
  const recT = await txt(p, '#end-rec');
  ok('CPU：結果の記録は「コンピューターが さき」（あいて と書かない）', recT.includes('コンピューターが さき') && !recT.includes('あいて'), recT);
  // 結果の見出し 全種類：上から並べて 切れない（fillEnding と同じ 大きさの きまり）
  const heads = ['みつけた！', 'きみが はやかった！', 'コンピューターが はやかった', 'ともだちが はやかった', 'きみの ほうが おおかった！', 'コンピューターの ほうが おおかった', 'ともだちの ほうが おおかった', 'みんな なかよし！ へいわの しょうり！'];
  const hr = await p.evaluate((hs) => hs.map((h) => {
    const f = document.getElementById('end-found'), st = document.getElementById('stage').getBoundingClientRect(), cq = Math.min(st.width, st.height) / 100;
    f.textContent = h; f.style.fontSize = ''; f.classList.toggle('long', h.length > 7 && h.length <= 11); f.classList.toggle('xlong', h.length > 11);
    const box = document.querySelector('.endleft'), r = f.getBoundingClientRect();
    return { h, top: +((r.top - st.top) / cq).toFixed(1), over: box.scrollHeight - box.clientHeight, w: r.width <= box.getBoundingClientRect().width + 1 };
  }), heads);
  ok('結果の見出し 全8種類：上が切れず 列からはみ出さない', hr.every((x) => x.top >= 0 && x.over <= 1 && x.w), hr);
  await wordCheck(p, 'CPU 結果');
  // もういちど → プレイ中にホーム → resetGame
  await nav(p, 'もういちど');
  await click(p, '.card[data-id]', 1500);
  await nav(p, 'しゅっぱつ！', 2500);
  await clearLog(p);
  await click(p, '#home');
  ok('プレイ：モーダル「タイトルへもどりますか？」', (await txt(p, '#m-title')) === 'タイトルへもどりますか？');
  await click(p, '#m-yes', 500);
  const i = await info(p);
  await sleep(700);
  const s1 = await snd(p);
  ok('プレイ：はい → resetGame のあと タイトルで せっていの曲（わくわく）が ほんとうに鳴っている（Sfx の一時停止が 残らない）', s1 && s1.song === 'wakuwaku' && s1.paused === false && s1.sources > 0, s1);
  ok('プレイ：はい → resetGame（World.stop・Sfx.stopAll・状態のリセット）→ タイトル', (await st(p)) === 'title' && (await logOf(p, 'World.stop')).length >= 1 && (await logOf(p, 'Sfx.stopAll')).length >= 1 && i.phase === 'idle' && i.opp === '' && i.mode === 'solo' && !i.paused && i.scores.join() === '0,0', i);
  ok('resetGame：カウントダウン・宣言の表示が消える', await p.evaluate(() => !document.body.classList.contains('counting') && !document.body.classList.contains('announcing') && !document.body.classList.contains('frozen')));
  // もう一度あそべる
  await nav(p, 'はじめる'); await click(p, '.howcard[data-kind=solo]'); await click(p, '.card[data-id]', 1500);
  await nav(p, 'しゅっぱつ！', 300);
  ok('resetGame のあと もう一度あそべる', await waitFor(async () => (await info(p)).phase === 'run', 7000));
  await sleep(300);
  const fb = await (await p.$('#fwd')).boundingBox();
  await p.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2); await p.mouse.down(); await sleep(900);
  const s2 = await snd(p);
  await p.mouse.up(); await sleep(200);
  ok('resetGame のあと 次のゲーム：プレイの BGM（既定 わくわく）と 走る音（キャタピラ）が 鳴る', s2 && s2.song === 'wakuwaku' && PLAY_SONGS.test(s2.song || '') && s2.paused === false && s2.tread === true && s2.sources > 0, s2);
  // Quit はタイトルからだけ
  await click(p, '#home'); await click(p, '#m-yes', 500);
  await click(p, '#home');
  await click(p, '#m-yes', 500);
  ok('タイトル：はい → Quit', (await st(p)) === 'quit');
  await shot(p, '16quit');
  await click(p, '#home');
  ok('Quit：モーダル「タイトルへもどりますか？」', (await txt(p, '#m-title')) === 'タイトルへもどりますか？');
  await click(p, '#m-yes', 500);
  ok('Quit：はい → タイトル', (await st(p)) === 'title');
  // Quit →「はじめから」→ タイトル：BGM が鳴る
  await click(p, '#home'); await click(p, '#m-yes', 500);
  ok('タイトル：はい → Quit（2回目）', (await st(p)) === 'quit');
  await nav(p, 'はじめから', 800);
  const s3 = await snd(p);
  ok('Quit →「はじめから」→ タイトルの BGM（わくわく）が ほんとうに鳴っている', (await st(p)) === 'title' && s3 && s3.song === 'wakuwaku' && s3.paused === false && s3.sources > 0, s3);
  const tov = await titleOverlap(p);
  TITLE_REPORT.push(Object.assign({ vp: '1024x768' }, tov));
  ok(`タイトル 1024×768：はじめる・せってい・ロゴ・ピクシー・署名・版・ホームが どれも重ならない（最小のすきま ${tov.minGap}cqmin：${tov.minPair}）`, tov.hits.length === 0 && tov.minGap >= 0.5, tov);
  ok(`タイトル 1024×768：ロゴは 左・ピクシーは 右・はじめるは 下の中央で 半分・歯車は 左上`, titleLayout(tov), tov.rects);
  // その次のゲームでも 音が鳴る
  await nav(p, 'はじめる'); await click(p, '.howcard[data-kind=solo]'); await click(p, '.card[data-id]', 1500);
  await nav(p, 'しゅっぱつ！', 300);
  await waitFor(async () => (await info(p)).phase === 'run', 7000); await sleep(300);
  const fb2 = await (await p.$('#fwd')).boundingBox();
  await p.mouse.move(fb2.x + fb2.width / 2, fb2.y + fb2.height / 2); await p.mouse.down(); await sleep(900);
  const s4 = await snd(p);
  await p.mouse.up(); await sleep(200);
  ok('Quit →「はじめから」のあと 次のゲーム：プレイの BGM と 走る音が 鳴る', s4 && PLAY_SONGS.test(s4.song || '') && s4.paused === false && s4.tread === true, s4);
  ok('エラーなし（CPU）', errors.length === 0, errors);
  await context.close();
}

/* ---------- 4. コンピューター × どっちが おおい？（毎回の宣言・へいわの しょうり） ---------- */
async function cpuCount() {
  const { page: p, errors, context } = await open();
  await bootToTitle(p);
  await nav(p, 'はじめる');
  await click(p, '.howcard[data-kind=count]'); await click(p, '[data-who=cpu]');
  const lvT = await p.evaluate(() => [...document.querySelectorAll('.lvcard em')].map((e) => e.textContent));
  ok('むずかしさ：記録は「コンピューターが おおい」（あいて と書かない）', lvT.length === 3 && lvT.every((t) => t.includes('コンピューターが おおい') && !t.includes('あいて')), lvT);
  await fontCheck(p, 'むずかしさ');
  const lvFit = await p.evaluate(() => [...document.querySelectorAll('.lvcard em')].every((e) => { const c = e.closest('.lvcard').getBoundingClientRect(), r = e.getBoundingClientRect(); return r.left >= c.left - 1 && r.right <= c.right + 1 && r.bottom <= c.bottom + 1; }));
  ok('むずかしさ：記録の文が カードの中に収まる', lvFit);
  await shot(p, '12b_level_count');
  await click(p, '.lvcard[data-level=hard]');
  await click(p, '.card[data-id]', 1800);
  await nav(p, 'しゅっぱつ！', 300);
  await waitFor(async () => (await info(p)).phase === 'run', 7000);
  ok('おおい（CPU）：スコアの名前は「コンピューター」', (await txt(p, '#s-op-n')) === 'コンピューター', await txt(p, '#s-op-n'));
  await sleep(1200);
  const t0 = (await info(p)).left;
  await p.evaluate(() => { window.__emit('gemHit', 0, 0); window.__emit('gemHit', 1, 1); }); await sleep(800);
  const a = await info(p);
  ok('おおい：獲得のたびに宣言（2つめは待つ）', a.phase === 'announce' && a.ann && a.ann.ti === 0);
  await sleep(1500);
  const t1 = (await info(p)).left;
  ok('おおい：宣言中は時間が止まる', Math.abs(t1 - t0) < 0.5, [t0, t1]);
  await waitFor(async () => { const x = await info(p); return x.ann && x.ann.ti === 1; }, 5000);
  ok('おおい：2つめの宣言「コンピューターが」', (await txt(p, '#ann-who')) === 'コンピューターが');
  await waitFor(async () => (await info(p)).phase === 'run', 5000);
  ok('おおい：宣言のあと プレイにもどる（World.freeze(false)）', (await info(p)).phase === 'run' && (await logOf(p, 'World.freeze')).some((l) => l[1] === false));
  await shot(p, '17count_run');
  await p.evaluate(() => App._finish());
  await waitFor(async () => (await st(p)) === 'ending', 4000);
  const head = await txt(p, '#end-found');
  ok('おおい：同数は「みんな なかよし！ へいわの しょうり！」＋ peace', head === 'みんな なかよし！ へいわの しょうり！' && (await logOf(p, 'Sfx.jingle')).some((l) => l[1] === 'peace'), head);
  ok('おおい：全員が勝者の見た目（全員に かんむり）', await p.evaluate(() => document.querySelectorAll('#end-team figure.top').length === 2));
  await shot(p, '18ending_peace');
  await endingCheck(p, '結果（へいわの しょうり）');
  const recC = await txt(p, '#end-rec');
  ok('おおい（CPU）：結果の記録は「コンピューターが おおい」', recC.includes('コンピューターが おおい') && !recC.includes('あいて'), recC);
  await wordCheck(p, 'へいわ');
  await fontCheck(p, 'へいわ');
  ok('エラーなし（おおい）', errors.length === 0, errors);
  await context.close();
}

/* ---------- 5. Boot とエンディングのモーダル、縦持ち ---------- */
async function modalBoot() {
  const { page: p, errors, context } = await open();
  await sleep(300);
  // Boot：ホームボタンは出ない。押す操作をしても モーダルは開かず Boot のまま（じゅんびちゅう… と 読み込み後の どちらも）
  const tapHome = () => p.evaluate(() => { const h = document.getElementById('home'); ['pointerdown', 'pointerup', 'click'].forEach((n) => h.dispatchEvent(new PointerEvent(n, { bubbles: true, cancelable: true }))); });
  ok('Boot：ホームボタンは 出ていない', await p.evaluate(() => getComputedStyle(document.getElementById('home')).display === 'none'));
  await tapHome(); await sleep(300);
  ok('Boot（じゅんびちゅう）：ホームを押しても モーダルは開かず Boot のまま', !(await p.evaluate(() => document.getElementById('modal').classList.contains('on'))) && (await st(p)) === 'boot');
  await waitFor(async () => !(await p.evaluate(() => document.getElementById('bootbtn').disabled)), 8000);
  await tapHome(); await sleep(300);
  ok('Boot（タップしてスタート）：ホームを押しても モーダルは開かず Boot のまま', !(await p.evaluate(() => document.getElementById('modal').classList.contains('on'))) && (await st(p)) === 'boot');
  await click(p, '#bootbtn', 500);
  ok('Boot：進むのは「タップしてスタート」の click だけ', (await st(p)) === 'title');
  ok('タイトル：ホームボタンが 出る', await p.evaluate(() => getComputedStyle(document.getElementById('home')).display !== 'none'));
  await context.close();
  const { page: q, context: c2 } = await open({ width: 600, height: 900 });
  await sleep(500);
  ok('縦持ちの警告', await q.evaluate(() => getComputedStyle(document.getElementById('portrait')).display === 'flex'));
  await shot(q, '19portrait');
  await c2.close();
  ok('エラーなし（Boot）', errors.length === 0, errors);
}

/* ---------- 6. 重なりの確認（プレイ画面。16:9・4:3・19.5:9 の スマホ横） ---------- */
// 上の帯は いちばん長い 文（いみ）で はかる
// いちばん長い 見本（MapGen.presets の 文字＋よみ＋意味が いちばん長い もの）は ページの 中で えらぶ
const LONG_BAND = null;
async function overlap() {
  const report = [];
  for (const vp of VP3) {
    const { page: p, errors, context } = await open({ width: vp.width, height: vp.height }, { touch: vp.height !== 720, mobile: !!vp.mobile });
    await bootToTitle(p);
    await nav(p, 'はじめる'); await click(p, '.howcard[data-kind=count]'); await click(p, '[data-who=cpu]'); await click(p, '.lvcard[data-level=normal]');
    await click(p, '.card[data-id]', 1500);
    await nav(p, 'しゅっぱつ！', 400);
    await waitFor(async () => (await info(p)).phase === 'run', 7000);
    await p.evaluate(() => { window.__curMap = { title: document.getElementById('bd-t').textContent, reading: document.getElementById('bd-y').textContent, meaning: document.getElementById('bd-m').textContent }; });
    if (vp.width === 1280) { // GO! の表示中に 宝石を取っても カウントダウンは すぐ消え、同時には出ない
      await p.evaluate(() => window.__emit('gemHit', 1, 2)); await sleep(150);
      const g = await p.evaluate(() => ({ counting: document.body.classList.contains('counting'), announcing: document.body.classList.contains('announcing'), n: document.getElementById('count-n').textContent, who: document.getElementById('ann-who').textContent }));
      ok('GO! のすぐ後の獲得：カウントダウンを消してから 宣言（同時に出ない）・「コンピューターが」', !g.counting && g.announcing && g.n === '' && g.who === 'コンピューターが', g);
      await sleep(700); await shot(p, '24announce_centre');
      await waitFor(async () => (await info(p)).phase === 'run', 6000);
    }
    // すべての 見本で 上の 欄に 入れて はみ出さないか（2行まで・3.4cqmin 以上）
    const allBand = await p.evaluate(() => { const bad = [], st = document.getElementById('stage').getBoundingClientRect(), cq = Math.min(st.width, st.height) / 100;
      MapGen.presets.forEach((q) => { App._band(q.id); const m = document.getElementById('bd-m'), t = document.getElementById('bd-t'), y = document.getElementById('bd-y');
        const lines = Math.round(m.scrollHeight / parseFloat(getComputedStyle(m).lineHeight)), fs = parseFloat(getComputedStyle(m).fontSize) / cq;
        if (lines > 2 || [m, t, y].some((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1) || fs < 3.35) bad.push(q.id + ':' + lines + '行:' + fs.toFixed(2)); });
      return bad; });
    ok(`上の 学習の 欄 ${vtag(vp)}：${await p.evaluate(() => MapGen.presets.length)}この 見本 すべて 意味は 2行まで・はみ出さない`, allBand.length === 0, allBand);
    const LBp = await p.evaluate(() => MapGen.presets.slice().sort((a, b) => (b.title + b.reading + b.meaning).length - (a.title + a.reading + a.meaning).length)[0]);
    const r = await p.evaluate((LB) => {
      document.body.classList.add('counting', 'announcing'); document.getElementById('tip').classList.add('on');
      // 上の帯は いちばん長い 文、大きいお知らせは 通信で ともだちが いなくなったときの 文で はかる
      // 上の 学習の 欄：いちばん長い 見本で（App._band が ui.js の fitBand と おなじ やりかたで 字を あわせる）
      const st = document.getElementById('stage').getBoundingClientRect(), cq = Math.min(st.width, st.height) / 100;
      const keepM = window.__curMap;
      App._band(LB);
      const bandEl = document.getElementById('band'), bb0 = bandEl.getBoundingClientRect(), bm = document.getElementById('bd-m'), bt = document.getElementById('bd-t'), by = document.getElementById('bd-y');
      const inB = (e) => { const a = e.getBoundingClientRect(); return a.left >= bb0.left - 0.5 && a.right <= bb0.right + 0.5 && a.top >= bb0.top - 0.5 && a.bottom <= bb0.bottom + 0.5; };
      const tb = bt.getBoundingClientRect(), yb = by.getBoundingClientRect(), mb = bm.getBoundingClientRect();
      const band = { fs: +(parseFloat(getComputedStyle(bm).fontSize) / cq).toFixed(2), tfs: +(parseFloat(getComputedStyle(bt).fontSize) / cq).toFixed(2),
        lines: +(bm.scrollHeight / parseFloat(getComputedStyle(bm).lineHeight)).toFixed(2), over: [bt, by, bm].filter((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1).map((e) => e.id),
        inBox: inB(bt) && inB(by) && inB(bm), layout: tb.bottom <= yb.top + 1 && Math.abs(tb.left - yb.left) < 1 && mb.left >= Math.max(tb.right, yb.right) - 0.5,
        h: +(bb0.height / cq).toFixed(1), bg: getComputedStyle(bandEl).backgroundColor };
      const nt = document.getElementById('notice'); nt.textContent = 'ともだちが いなくなったよ' + String.fromCharCode(10) + 'ひとりで つづけよう'; nt.classList.add('on', 'big'); nt.style.animation = 'none';
      const ids = { home: '#home', sonar: '#sonar', band: '#band', score: '#hud', timer: '#timer', 'お知らせ(大)': '#notice', camera: '#cam', 'すすむ': '#fwd', 'ドリルアタック': '#b-attack', 'ジャンプドリル': '#b-jd', '擬音(左)': '#ono-l', '擬音(右)': '#ono-r', '獲得宣言': '#ann', 'カウントダウン': '#count', '説明': '#tip' };
      const R = {};
      for (const k in ids) { const b = document.querySelector(ids[k]).getBoundingClientRect(); R[k] = [b.left - st.left, b.top - st.top, b.right - st.left, b.bottom - st.top].map((v) => +(v / cq).toFixed(1)); }
      // 擬音の文字そのもの（いちばん大きくなる瞬間）と、カウントダウン「GO!」・宣言の箱の中身が 帯の中に収まるか
      const fits = [];
      const inZone = (b, z) => b.left >= z.left - 0.5 * cq && b.right <= z.right + 0.5 * cq && b.top >= z.top - 0.5 * cq && b.bottom <= z.bottom + 0.5 * cq;
      [['jump', 'ビョーン！'], ['drill', 'ゴゴゴゴゴ'], ['bump', 'ガン！'], ['break', 'ガラッ']].forEach(([k, t]) => ['ono-l', 'ono-r'].forEach((zid) => {
        const z = document.getElementById(zid), e = document.createElement('b');
        e.className = 'ono ' + k; e.textContent = t; e.style.animationDelay = '-0.209s'; e.style.animationPlayState = 'paused';
        z.appendChild(e); const b = e.getBoundingClientRect(), zb = z.getBoundingClientRect();
        if (!inZone(b, zb)) fits.push(t + '@' + zid + ':' + [b.left - zb.left, b.top - zb.top, b.right - zb.right, b.bottom - zb.bottom].map((v) => (v / cq).toFixed(1)).join(','));
        e.remove();
      }));
      const cn = document.getElementById('count-n'); cn.textContent = 'GO!'; cn.className = 'go'; cn.style.animationDelay = '-0.25s'; cn.style.animationPlayState = 'paused';
      if (!inZone(cn.getBoundingClientRect(), document.getElementById('count').getBoundingClientRect())) fits.push('GO!');
      cn.textContent = '3'; cn.className = 'pop'; cn.style.animationDelay = '-0.55s';
      if (!inZone(cn.getBoundingClientRect(), document.getElementById('count').getBoundingClientRect())) fits.push('3');
      cn.textContent = ''; cn.className = ''; cn.style.animationDelay = ''; cn.style.animationPlayState = '';
      document.getElementById('ann-who').textContent = 'コンピューターが'; document.getElementById('ann-what').textContent = 'アクアマリンを ゲットした！';
      const ac = document.querySelector('.ann-card'); ac.style.animation = 'none';
      if (!inZone(ac.getBoundingClientRect(), document.getElementById('ann').getBoundingClientRect())) fits.push('ann-card');
      const card = ac.getBoundingClientRect(), cs = getComputedStyle(ac), inner = card.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const rw = (el) => { const rg = document.createRange(); rg.selectNodeContents(el); return rg.getBoundingClientRect().width; };
      const aw = document.getElementById('ann-what'), awho = document.getElementById('ann-who'), annT = [];
      const lines = (el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
      ['アクアマリンを ゲットした！', 'ダイヤモンドを ゲットした！'].forEach((t) => { aw.textContent = t; annT.push({ t, fs: +(parseFloat(getComputedStyle(aw).fontSize) / cq).toFixed(2), w: +(rw(aw) / cq).toFixed(1), inner: +(inner / cq).toFixed(1), lines: lines(aw) }); });
      annT.push({ t: 'コンピューターが', fs: +(parseFloat(getComputedStyle(awho).fontSize) / cq).toFixed(2), w: +(rw(awho) / cq).toFixed(1), inner: +(inner / cq).toFixed(1), lines: lines(awho) });
      // ゲットの 宝石（第7期 6e）：約2倍（10.4 → 20 以上）・カードの 上に はみ出し・カードの 字に かからない・帯・ソナー・ホームに かからない
      const gm = document.getElementById('ann-gem'); gm.style.animation = 'none';
      const gb = gm.getBoundingClientRect(), wb = awho.getBoundingClientRect(), hitR = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const annEl = document.getElementById('ann'); annEl.style.setProperty('pointer-events', 'auto', 'important'); annEl.querySelectorAll('*').forEach((e) => e.style.pointerEvents = 'auto');
      const gemC = document.elementFromPoint((gb.left + gb.right) / 2, (gb.top + gb.bottom) / 2);
      annEl.style.removeProperty('pointer-events'); annEl.querySelectorAll('*').forEach((e) => e.style.pointerEvents = '');
      const annGem = { w: +(gb.width / cq).toFixed(1), top: +((gb.top - st.top) / cq).toFixed(1), cardTop: +((card.top - st.top) / cq).toFixed(1), front: !!gemC && gm.contains(gemC),
        hitText: hitR(gb, wb) && (gb.bottom - wb.top) > 0.25 * (gb.bottom - gb.top), hitUi: ['band', 'sonar', 'home', 'timer', 'cam'].filter((id) => hitR(gb, document.getElementById(id).getBoundingClientRect())) };
      gm.style.animation = '';
      ac.style.animation = '';
      // カウントダウンの 前後の 学習の カード：GO! までは 数字（#count）・ボタン・帯に かからない
      document.body.classList.add('prestart'); const pl = document.getElementById('play-learn'); pl.style.transition = 'none';
      App._band(LB); // 帯は もとに もどす前に はかる
      const plB = pl.getBoundingClientRect(), cB = document.getElementById('count').getBoundingClientRect();
      const plHits = ['fwd', 'b-attack', 'b-jd', 'band', 'count', 'sonar', 'cam', 'timer'].filter((id) => { const b = document.getElementById(id).getBoundingClientRect(); return plB.left < b.right && b.left < plB.right && plB.top < b.bottom && b.top < plB.bottom; });
      const prestart = { hits: plHits, box: [plB.left - st.left, plB.top - st.top, plB.right - st.left, plB.bottom - st.top].map((v) => +(v / cq).toFixed(1)), count: [cB.top - st.top, cB.bottom - st.top].map((v) => +(v / cq).toFixed(1)), shown: getComputedStyle(pl).visibility === 'visible' && pl.textContent.length > 0 };
      document.body.classList.remove('prestart'); pl.style.transition = '';
      if (keepM) App._band(keepM);
      document.body.classList.remove('counting', 'announcing'); document.getElementById('tip').classList.remove('on');
      nt.classList.remove('on', 'big'); nt.textContent = ''; nt.style.animation = '';
      // 同じ時には出ないので 場所が かさなってよい組（宣言を はじめるとき カウントダウンを終わらせ・擬音を消し・説明を消す。宣言中は 擬音を出さない。説明は GO! が消えてから）
      const NEVER_TOGETHER = ['獲得宣言', 'カウントダウン', '擬音(左)', '擬音(右)', '説明'];
      const allowed = (x, y) => (x === '獲得宣言' || y === '獲得宣言') ? NEVER_TOGETHER.includes(x) && NEVER_TOGETHER.includes(y)
        : ((x === 'カウントダウン' && y === '説明') || (x === '説明' && y === 'カウントダウン'));
      const keys = Object.keys(R), hits = [], shared = [];
      let minGap = 1e9, minPair = '';
      for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
        const a = R[keys[i]], b = R[keys[j]], pair = keys[i] + '×' + keys[j];
        const gx = Math.max(b[0] - a[2], a[0] - b[2]), gy = Math.max(b[1] - a[3], a[1] - b[3]), gap = Math.max(gx, gy);
        if (allowed(keys[i], keys[j])) { if (gap < 0) shared.push(pair); continue; }
        if (gap < 0) hits.push(pair);
        if (gap < minGap) { minGap = gap; minPair = pair; }
      }
      const inside = keys.filter((k) => R[k][0] < -0.1 || R[k][1] < -0.1 || R[k][2] > st.width / cq + 0.1 || R[k][3] > 100.1);
      const fwd = document.getElementById('fwd').getBoundingClientRect();
      return { R, hits, shared, annT, annGem, prestart, fits, band, minGap: +minGap.toFixed(1), minPair, inside, stage: [Math.round(st.width), Math.round(st.height)], fwd: +(fwd.width / cq).toFixed(2) };
    }, LBp);
    const tag = vtag(vp);
    ok(`重なり ${tag}：絶対配置の要素どうしが重ならない（最小のすきま ${r.minGap}cqmin：${r.minPair}）`, r.hits.length === 0, r.hits);
    ok(`上の 学習の 欄 ${tag}：いちばん長い 見本でも 左上＝文字（${r.band.tfs}cqmin）・左下＝よみ・右＝意味 2行まで（${r.band.fs}cqmin・3.4 以上）・はみ出さない・欄の 高さ ${r.band.h}cqmin・半透明`, r.band.lines <= 2.05 && r.band.fs >= 3.4 && r.band.tfs >= 3.4 && r.band.inBox && r.band.layout && r.band.over.length === 0 && r.band.h <= 14.5 && /rgba\(.*0\.\d+\)/.test(r.band.bg), r.band);
    ok(`ゲットの 宝石 ${tag}：約2倍（${r.annGem.w}cqmin ≥ 20）・カードの 上に はみ出して（宝石の 上 ${r.annGem.top} < カードの 上 ${r.annGem.cardTop}）手前に 見える・字や 帯・ソナー・ホーム・タイム・視点に かからない`, r.annGem.w >= 20 && r.annGem.top < r.annGem.cardTop && r.annGem.front && !r.annGem.hitText && r.annGem.hitUi.length === 0, r.annGem);
    ok(`カウントダウンの 学習の カード ${tag}：出ている・数字・すすむ・ドリル・帯・ソナーに かからない（${r.prestart.box}）`, r.prestart.shown && r.prestart.hits.length === 0, r.prestart);
    const T = r.R.timer, H = r.R.home;
    ok(`タイム ${tag}：右上の ホームボタンの 下（タイムの 上 ${T[1]} ≥ ホームの 下 ${H[3]}・右の 列）`, T[1] >= H[3] && T[2] > 160 && Math.abs(T[2] - H[2]) < 1.5, { T, H });
    ok(`すすむ ${tag}：外形は v11 と おなじ（${r.fwd}cqmin ＝ 36 × 0.9）`, Math.abs(r.fwd - 32.4) < 0.3, r.fwd);
    ok(`大きいお知らせ ${tag}：すすむ・ドリルアタック・ジャンプドリルにかからない`, ['すすむ', 'ドリルアタック', 'ジャンプドリル'].every((k) => { const a = r.R['お知らせ(大)'], b = r.R[k]; return Math.max(b[0] - a[2], a[0] - b[2], b[1] - a[3], a[1] - b[3]) > 0; }), [r.R['お知らせ(大)'], r.R['ドリルアタック']]);
    ok(`重なり ${tag}：すべて 16:9 のステージの中`, r.inside.length === 0, r.inside);
    const A = r.R['獲得宣言'], cx = (A[0] + A[2]) / 2, cy = (A[1] + A[3]) / 2, sw = r.stage[0] / Math.min(r.stage[0], r.stage[1]) * 100;
    ok(`獲得宣言 ${tag}：画面中央（中心 x ${cx.toFixed(1)}/${(sw / 2).toFixed(1)}・y ${cy.toFixed(1)}）、上の y 12〜30 は 3Dの宝石のために あける`, Math.abs(cx - sw / 2) < 1 && cy > 40 && cy < 52 && A[1] >= 30, A);
    ok(`獲得宣言 ${tag}：文字 8cqmin・2行（だれが／なにを ゲットした！）でカードに収まる`, r.annT.every((x) => x.fs >= 8 && x.lines === 1 && x.w <= x.inner + 0.2), r.annT);
    ok(`重なり ${tag}：場所を わけあうのは 同時に出ない組だけ（${r.shared.join('・')}）`, r.shared.every((x) => /獲得宣言|カウントダウン×説明|説明×カウントダウン/.test(x)), r.shared);
    ok(`重なり ${tag}：擬音（最大の瞬間）・GO!・3・宣言の箱が 自分の帯の中に収まる`, r.fits.length === 0, r.fits);
    report.push({ vp: tag, stage: r.stage, minGap: r.minGap, minPair: r.minPair, rects: r.R, band: r.band, annText: r.annT, sharedNeverTogether: r.shared });
    await fontCheck(p, `プレイ ${tag}`);
    await camCheck(p, tag);
    await shot(p, '20play_' + vp.width + 'x' + vp.height);
    ok(`エラーなし（重なり ${tag}）`, errors.length === 0, errors);
    await context.close();
  }
  fs.writeFileSync(path.join(SH, 'overlap_report.json'), JSON.stringify({ play: report, title: TITLE_REPORT }, null, 1));
}

/* ---------- 7. 通信（ホストとクライアント。カウントダウンの同期・claim/award/resume） ---------- */
async function netFlow() {
  const { startPeerServer } = require('./harness.js');
  const srv = startPeerServer(PEER_PORT);
  const query = `?peerhost=127.0.0.1&peerport=${PEER_PORT}&peerpath=/myapp&peersecure=0`;
  const VPN = { width: 800, height: 450 };
  const H = await open(VPN, { query }), G = await open(VPN, { query });
  const h = H.page, g = G.page;
  try {
    await g.evaluate(() => localStorage.setItem('pixsee.settings', JSON.stringify({ v: 12, palette: 6, search: 'light', speed: 'slow', bgm: 'shissou' })));
    await g.reload(); await sleep(300);
    await h.evaluate(() => localStorage.setItem('pixsee.settings', JSON.stringify({ v: 12, palette: 2, search: 'sonar', speed: 'fast', bgm: 'kakkoii' })));
    await h.reload(); await sleep(300);
    await bootToTitle(h); await bootToTitle(g);
    await nav(h, 'はじめる'); await click(h, '.howcard[data-kind=race]'); await click(h, '[data-who=net]'); await click(h, '#c-host', 1500);
    const code = await h.evaluate(() => [...document.querySelectorAll('#codeshow b')].map((b) => b.textContent).join(''));
    ok('通信：へやの ばんごう', /^\d{4}$/.test(code), code);
    await nav(g, 'はじめる'); await click(g, '.howcard[data-kind=race]'); await click(g, '[data-who=net]'); await click(g, '#c-join');
    for (const d of code) await click(g, `.key:not(.del):not(.nul) >> text="${d}"`, 120);
    await nav(g, 'つなぐ！', 500);
    ok('通信：つながる', await waitFor(async () => (await h.evaluate(() => document.getElementById('setting').dataset.sub)) === 'pick', 15000));
    await sleep(800);
    await click(h, '.card[data-id]', 1500);
    await clearLog(h); await clearLog(g);
    await nav(h, 'しゅっぱつ！', 300);
    ok('通信：クライアントも プレイへ', await waitFor(async () => (await st(g)) === 'play', 10000));
    const glo = await g.evaluate(() => window.__loadOpts);
    ok('通信：hello の いろ交換（クライアントの World.load にホストの色）・ホストの さがしかた', glo.players[0].palette === 2 && glo.players[1].palette === 6 && glo.myIndex === 1 && glo.search === 'sonar' && glo.isHost === false, glo);
    const hlo = await h.evaluate(() => window.__loadOpts);
    ok('通信：スピードは ホストの設定（はやい）を map で送り 両方が同じ', glo.speed === 'fast' && hlo.speed === 'fast', [glo.speed, hlo.speed]);
    ok('通信：クライアントは ready を送る', await waitFor(async () => (await logOf(g, 'net>ready')).length === 1, 5000));
    ok('通信：ホストは ready を受けて count を送る', await waitFor(async () => (await logOf(h, 'net>count')).length === 1, 5000));
    ok('通信：両方 カウントダウン → run', await waitFor(async () => (await info(h)).phase === 'run' && (await info(g)).phase === 'run', 8000));
    ok('通信：曲は それぞれの設定（ホスト かっこいい・クライアント しっそう）', (await logOf(h, 'Sfx.bgm')).some((l) => l[1] === 'kakkoii') && (await logOf(g, 'Sfx.bgm')).some((l) => l[1] === 'shissou'));
    await shot(g, '21net_guest_play');
    await sleep(500);
    // ホストが ホームのモーダルを開く → クライアントも止まり「ともだちを まっているよ」→ いいえ で 両方 動く
    await clearLog(h); await clearLog(g);
    await click(h, '#home', 400);
    ok('通信：ホストが モーダルを開くと pause(on) を送る', (await logOf(h, 'net>pause')).some((l) => /"on":true/.test(l[1])));
    ok('通信：クライアントも止まる（World.setPaused・Sfx.pause・「ともだちを まっているよ」）', await waitFor(async () => (await info(g)).paused && (await info(g)).remotePaused, 4000)
      && (await logOf(g, 'World.setPaused')).some((l) => l[1] === true) && (await logOf(g, 'Sfx.pause')).some((l) => l[1] === true)
      && await g.evaluate(() => getComputedStyle(document.getElementById('waitnote')).display === 'flex' && document.getElementById('waitnote').textContent.includes('ともだちを まっているよ')));
    const ge0 = (await info(g)).elapsed; await sleep(1000); const ge1 = (await info(g)).elapsed;
    ok('通信：止まっている間 クライアントの時間は進まない', Math.abs(ge1 - ge0) < 0.05, [ge0, ge1]);
    const wn = await g.evaluate(() => { const st = document.getElementById('stage').getBoundingClientRect(), cq = Math.min(st.width, st.height) / 100, c = document.querySelector('.wn-card').getBoundingClientRect(), hm = document.getElementById('home').getBoundingClientRect();
      return { fs: +(parseFloat(getComputedStyle(document.querySelector('.wn-card span')).fontSize) / cq).toFixed(2), hitHome: c.left < hm.right && hm.left < c.right && c.top < hm.bottom && hm.top < c.bottom, pe: getComputedStyle(document.getElementById('waitnote')).pointerEvents, op: getComputedStyle(document.getElementById('waitnote')).opacity + '/' + getComputedStyle(document.querySelector('.wn-card')).opacity }; });
    ok('通信：「ともだちを まっているよ」は 大きく（7cqmin 以上）・ホームボタンに かからず 押せる', wn.fs >= 7 && !wn.hitHome && wn.pe === 'none' && wn.op === '1/1', wn);
    await shot(g, '21b_net_guest_waiting');
    await fontCheck(g, '通信 まっているよ');
    await click(h, '#m-no', 400);
    ok('通信：ホストが いいえ → クライアントも 動きだす', await waitFor(async () => !(await info(g)).paused && !(await info(g)).remotePaused, 4000)
      && await g.evaluate(() => getComputedStyle(document.getElementById('waitnote')).display === 'none'));
    const ge2 = (await info(g)).elapsed; await sleep(600); const ge3 = (await info(g)).elapsed;
    ok('通信：クライアントの時間が また進む', ge3 - ge2 > 0.3, [ge2, ge3]);
    // クライアントが モーダルを開く → ホストも止まる → いいえ
    await click(g, '#home', 400);
    ok('通信：クライアントが モーダルを開くと ホストも止まる', await waitFor(async () => (await info(h)).paused && (await info(h)).remotePaused, 4000));
    await click(g, '#m-no', 400);
    ok('通信：クライアントが いいえ → ホストも 動きだす', await waitFor(async () => !(await info(h)).paused, 4000));
    // クライアントが宝石を壊す → claim → ホストが award → resume
    await clearLog(h); await clearLog(g);
    // 同じ評価の中で しらべる（手元の中継は速く、ホストの award が すぐ届くため）
    const cl = await g.evaluate(() => { window.__emit('gemHit', 1, 0); return { claim: window.__log.filter((l) => l[0] === 'net>claim').length, award: window.__log.filter((l) => l[0] === 'World.award').length }; });
    ok('通信：クライアントは claim を送り 自分では award しない', cl.claim === 1 && cl.award === 0, cl);
    ok('通信：ホストが award を決めて送る', await waitFor(async () => (await logOf(h, 'net>award')).length === 1, 5000) && (await logOf(h, 'World.award')).some((l) => l[1] === 1 && l[2] === 0));
    ok('通信：クライアントも award', await waitFor(async () => (await logOf(g, 'World.award')).some((l) => l[1] === 1 && l[2] === 0), 5000));
    await h.evaluate(() => window.__emit('gemHit', 0, 0)); await sleep(200);
    ok('通信：横取りできない（ホストの同じ宝石は 2回目の award なし）', (await logOf(h, 'World.award')).length === 1);
    await sleep(400);
    ok('通信：宣言 ホスト「あいてが」・クライアント「あなたが」', (await txt(h, '#ann-who')) === 'あいてが' && (await txt(g, '#ann-who')) === 'あなたが');
    await shot(h, '22net_host_announce');
    ok('通信：ホストが 3.5秒後に resume', await waitFor(async () => (await logOf(h, 'net>resume')).length === 1, 6000));
    ok('通信：両方 結果へ', await waitFor(async () => (await st(h)) === 'ending' && (await st(g)) === 'ending', 6000));
    ok('通信：結果 ホスト「ともだちが はやかった」・クライアント「きみが はやかった！」', (await txt(h, '#end-found')) === 'ともだちが はやかった' && (await txt(g, '#end-found')) === 'きみが はやかった！', [await txt(h, '#end-found'), await txt(g, '#end-found')]);
    await shot(g, '23net_guest_ending');
  await endingCheck(g, '結果（きみが はやかった！・通信）');
    ok('エラーなし（通信）', H.errors.length === 0 && G.errors.length === 0, H.errors.concat(G.errors));
  } finally {
    await H.context.close(); await G.context.close();
    try { srv.close(); } catch (e) {}
  }
}

/* ---------- 8. 通信：とちゅうで 片方が「はい」（resetGame）→ もう片方は 止まったままに ならず ひとりで つづける ---------- */
async function netLeave() {
  const { startPeerServer } = require('./harness.js');
  const port = PEER_PORT + 1, srv = startPeerServer(port);
  const query = `?peerhost=127.0.0.1&peerport=${port}&peerpath=/myapp&peersecure=0`;
  const VPN = { width: 1024, height: 768 };
  const H = await open(VPN, { query }), G = await open(VPN, { query });
  const h = H.page, g = G.page;
  try {
    await bootToTitle(h); await bootToTitle(g);
    await nav(h, 'はじめる'); await click(h, '.howcard[data-kind=count]'); await click(h, '[data-who=net]'); await click(h, '#c-host', 1500);
    const code = await h.evaluate(() => [...document.querySelectorAll('#codeshow b')].map((b) => b.textContent).join(''));
    await nav(g, 'はじめる'); await click(g, '.howcard[data-kind=count]'); await click(g, '[data-who=net]'); await click(g, '#c-join');
    for (const d of code) await click(g, `.key:not(.del):not(.nul) >> text="${d}"`, 120);
    await nav(g, 'つなぐ！', 500);
    ok('通信（ぬける）：つながる', await waitFor(async () => (await h.evaluate(() => document.getElementById('setting').dataset.sub)) === 'pick', 15000));
    await sleep(800);
    await click(h, '.card[data-id]', 1500);
    await nav(h, 'しゅっぱつ！', 300);
    ok('通信（ぬける）：両方 run', await waitFor(async () => (await info(h)).phase === 'run' && (await info(g)).phase === 'run', 15000));
    await sleep(500);
    await click(g, '#home', 400);
    ok('通信（ぬける）：クライアントの モーダルで ホストも止まる', await waitFor(async () => (await info(h)).paused && (await info(h)).remotePaused, 4000));
    await shot(h, '25net_host_waiting_43');
    await clearLog(g);
    await click(g, '#m-yes', 800);
    ok('通信（ぬける）：クライアントは はい → タイトル', (await st(g)) === 'title');
    const gs = await snd(g);
    ok('通信（ぬける）：クライアントの タイトルで せっていの曲（わくわく）が 鳴っている', gs && gs.song === 'wakuwaku' && gs.paused === false && gs.sources > 0, gs);
    ok('通信（ぬける）：ホストは「ともだちが いなくなったよ」を出し 止まったままに ならない', await waitFor(async () => { const x = await info(h); return !x.paused && !x.remotePaused && !x.netOn; }, 8000)
      && await h.evaluate(() => document.getElementById('notice').classList.contains('big') && document.getElementById('notice').textContent.includes('ともだちが いなくなったよ') && getComputedStyle(document.getElementById('waitnote')).display === 'none'));
    const nb = await h.evaluate(() => { const R = (s) => document.querySelector(s).getBoundingClientRect(), n = R('#notice'); return ['#fwd', '#b-attack', '#b-jd'].filter((s) => { const b = R(s); return n.left < b.right && b.left < n.right && n.top < b.bottom && b.top < n.bottom; }); });
    ok('通信（ぬける）：大きいお知らせは 操作ボタンに かからない（4:3）', nb.length === 0, nb);
    await sleep(300);
    await shot(h, '26net_host_partner_left_43');
    const he0 = (await info(h)).left; await sleep(800); const he1 = (await info(h)).left;
    ok('通信（ぬける）：ホストは ひとりで つづける（時間が進む）', he0 - he1 > 0.4 && (await info(h)).phase === 'run', [he0, he1]);
    ok('通信（ぬける）：大きいお知らせは しばらくすると消える', await waitFor(async () => !(await h.evaluate(() => document.getElementById('notice').classList.contains('on'))), 6000));
    ok('エラーなし（通信 ぬける）', H.errors.length === 0 && G.errors.length === 0, H.errors.concat(G.errors));
  } finally {
    await H.context.close(); await G.context.close();
    try { srv.close(); } catch (e) {}
  }
}

/* ========== 第5期・第6期の確認 ========== */
const VPS = VP3;
const rectsCq = (p, sels) => p.evaluate((sels) => {
  const st = document.getElementById('stage').getBoundingClientRect(), cq = Math.min(st.width, st.height) / 100, R = {};
  for (const k in sels) { const e = document.querySelector(sels[k]); if (!e) { R[k] = null; continue; } const b = e.getBoundingClientRect(); R[k] = [b.left - st.left, b.top - st.top, b.right - st.left, b.bottom - st.top].map((v) => +(v / cq).toFixed(1)); }
  return R;
}, sels);
function pairHits(R) {
  const keys = Object.keys(R).filter((k) => R[k]), hits = []; let minGap = 1e9, minPair = '';
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
    const a = R[keys[i]], b = R[keys[j]], gap = Math.max(b[0] - a[2], a[0] - b[2], b[1] - a[3], a[1] - b[3]);
    if (gap < 0) hits.push(keys[i] + '×' + keys[j]);
    if (gap < minGap) { minGap = gap; minPair = keys[i] + '×' + keys[j]; }
  }
  return { hits, minGap: +minGap.toFixed(1), minPair };
}
// 字が 箱から はみ出していない（scrollWidth ≤ clientWidth）・中身が 親の箱の中
const fitCheck = (p, sel) => p.evaluate((sel) => [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length).map((e) => {
  const over = e.scrollWidth - e.clientWidth, overH = e.scrollHeight - e.clientHeight;
  return { t: (e.textContent || '').trim().slice(0, 16), over, overH };
}).filter((x) => x.over > 1 || x.overH > 1), sel);
const SONGS7 = 'わくわく,げんき,かっこいい,しっそう,ゆかい,のんびり,いやし';

/* ---------- 9. せってい：既定値・古い保存（v:11 で おんがくは わくわく）・おんがく 7曲・はみ出しと重なり（3つの 画面比） ---------- */
async function settingsFlow() {
  for (const vp of VPS) {
    const tag = vtag(vp);
    const { page: p, errors, context } = await open({ width: vp.width, height: vp.height }, { mobile: !!vp.mobile, touch: !!vp.mobile });
    await bootToTitle(p);
    const d = (await info(p)).settings;
    ok(`せってい ${tag}：保存が ないときの 既定 {swipeRev:true, search:'sonar', speed:'normal', bgm:'wakuwaku', rounds:1, level:'normal', palette:0, binary:false}`, d.swipeRev === true && d.search === 'sonar' && d.speed === 'normal' && d.bgm === 'wakuwaku' && d.rounds === 1 && d.level === 'normal' && d.palette === 0 && d.binary === false, d);
    await gear(p, 500);
    const fit = await fitCheck(p, '#setting .setcard, #setting .seg button, #setting .sc-hint, #setting .sc-head');
    ok(`せってい ${tag}：カード・ボタン・説明の 字が はみ出さない（scrollWidth ≤ clientWidth）`, fit.length === 0, fit);
    // 第7期 6a：どの ボタンを えらんでも（太字・✓・色が かわっても）字が はみ出さない。ボタンを 1つずつ えらんで 全部の ボタンを はかる
    const segBad = [];
    const segN = await p.evaluate(() => document.querySelectorAll('#setting .seg button[data-set]').length);
    for (let k = 0; k < segN; k++) {
      await p.evaluate((k) => { const b = document.querySelectorAll('#setting .seg button[data-set]')[k]; b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); }, k);
      await sleep(60);
      const bad = await p.evaluate(() => { const out = []; document.querySelectorAll('#setting .seg button, #setting .setcard').forEach((b) => { if (b.scrollWidth > b.clientWidth || b.scrollHeight > b.clientHeight + 1) out.push((b.dataset.set || b.dataset.card || '') + '=' + (b.dataset.val || '') + ':' + b.scrollWidth + '/' + b.clientWidth); });
        document.querySelectorAll('#setting .setcard').forEach((c) => { const cb = c.getBoundingClientRect(); c.querySelectorAll('.seg button').forEach((b) => { const r = b.getBoundingClientRect(); if (r.left < cb.left - 0.5 || r.right > cb.right + 0.5) out.push('out:' + b.dataset.val); }); });
        const on = [...document.querySelectorAll('#setting .seg button.on')].map((b) => b.dataset.set + '=' + b.dataset.val).join(',');
        return out.length ? [on + ' → ' + out.join(' ')] : []; });
      segBad.push(...bad);
    }
    ok(`せってい ${tag}：${segN}この ボタンを 1つずつ えらんでも、全部の ボタンで scrollWidth ≤ clientWidth（はみ出し・くずれ なし）`, segBad.length === 0, segBad.slice(0, 4));
    await p.evaluate(() => localStorage.removeItem('pixsee.settings')); await p.reload(); await bootToTitle(p); await gear(p, 500);
    const kids = await p.evaluate(() => {
      const bad = [];
      document.querySelectorAll('#setting .setcard').forEach((c) => { const cb = c.getBoundingClientRect(); c.querySelectorAll('button,.sc-hint,.sc-head').forEach((e) => { const b = e.getBoundingClientRect(); if (b.left < cb.left - 1 || b.right > cb.right + 1 || b.top < cb.top - 1 || b.bottom > cb.bottom + 1) bad.push(c.dataset.card + ':' + (e.textContent || '').trim().slice(0, 8)); }); });
      const pane = document.querySelector('#setting .sub-opts').getBoundingClientRect();
      document.querySelectorAll('#setting .setcard').forEach((c) => { const b = c.getBoundingClientRect(); if (b.bottom > pane.bottom + 1 || b.top < pane.top - 1) bad.push('pane:' + c.dataset.card); });
      return bad;
    });
    ok(`せってい ${tag}：ボタンと説明が カードの中・カードが 画面の 中に おさまる`, kids.length === 0, kids);
    const R = await rectsCq(p, { back: '#back', head: '#sethead', home: '#home', palette: '[data-card=palette]', search: '[data-card=search]', speed: '[data-card=speed]', swipeRev: '[data-card=swipeRev]', bgm: '[data-card=bgm]', binary: '[data-card=binary]', record: '[data-card=record]' });
    const ph = pairHits(R);
    ok(`せってい ${tag}：カードどうし・もどる・見出し・ホームが 重ならない（最小のすきま ${ph.minGap}cqmin：${ph.minPair}）`, ph.hits.length === 0, ph);
    const songs = await p.evaluate(() => [...document.querySelectorAll('[data-set=bgm]')].map((b) => b.textContent).join());
    ok(`せってい ${tag}：スピード（はやい／ふつう／ゆっくり）と おんがく 7曲（${songs}）`, await p.evaluate(() => [...document.querySelectorAll('[data-set=speed]')].map((b) => b.textContent).join() === 'はやい,ふつう,ゆっくり') && songs === SONGS7, songs);
    await fontCheck(p, `せってい ${tag}`);
    await shot(p, '30settings_' + vp.width + 'x' + vp.height);
    // 古い（v9 までの）保存：いろ・むずかしさは ひきつぎ、swipeRev と search は 新しい既定、おんがくは わくわく
    await p.evaluate(() => localStorage.setItem('pixsee.settings', JSON.stringify({ swipeRev: false, binary: true, level: 'hard', palette: 3, search: 'light', bgm: 'yukai' })));
    await p.reload(); await bootToTitle(p);
    const m = (await info(p)).settings;
    ok(`せってい ${tag}：古い保存（版なし）でも swipeRev=はんたい・search=ソナーだけ・bgm=わくわく に なり、ほかは ひきつぐ`, m.swipeRev === true && m.search === 'sonar' && m.palette === 3 && m.level === 'hard' && m.binary === true && m.speed === 'normal' && m.bgm === 'wakuwaku', m);
    await p.evaluate(() => localStorage.setItem('pixsee.settings', JSON.stringify({ v: 10, swipeRev: false, search: 'light', speed: 'slow', bgm: 'iyashi', palette: 5 })));
    await p.reload(); await bootToTitle(p);
    const n = (await info(p)).settings;
    ok(`せってい ${tag}：v10 の保存は おんがく わくわく・スピード ふつう に（スワイプ ふつう・ひかり・いろ 5 は そのまま）`, n.swipeRev === false && n.search === 'light' && n.speed === 'normal' && n.bgm === 'wakuwaku' && n.palette === 5, n);
    await p.evaluate(() => localStorage.setItem('pixsee.settings', JSON.stringify({ v: 11, swipeRev: false, search: 'light', speed: 'fast', bgm: 'shissou', rounds: 5 })));
    await p.reload(); await bootToTitle(p);
    const q = (await info(p)).settings;
    ok(`せってい ${tag}：v11 の保存は スピードだけ ふつう に（しっそう・5かい は そのまま。第7期 6b）`, q.bgm === 'shissou' && q.speed === 'normal' && q.rounds === 5, q);
    await p.evaluate(() => localStorage.setItem('pixsee.settings', JSON.stringify({ v: 12, speed: 'fast', bgm: 'kakkoii', rounds: 3 })));
    await p.reload(); await bootToTitle(p);
    const q12 = (await info(p)).settings;
    ok(`せってい ${tag}：v12 の保存は そのまま（はやい・かっこいい・3かい）`, q12.speed === 'fast' && q12.bgm === 'kakkoii' && q12.rounds === 3, q12);
    ok(`エラーなし（せってい ${tag}）`, errors.length === 0, errors);
    await context.close();
  }
}

/* ---------- 10. タイトル（3つの 画面比：重なり・並び・ピクシーの ゆれ・きろくなし・動きを減らす設定） ---------- */
async function titleFlow() {
  for (const vp of VPS) {
    const tag = vtag(vp);
    const { page: p, errors, context } = await open({ width: vp.width, height: vp.height }, { mobile: !!vp.mobile, touch: !!vp.mobile });
    await bootToTitle(p); await sleep(1500);
    const tov = await titleOverlap(p);
    TITLE_REPORT.push(Object.assign({ vp: tag }, tov));
    ok(`タイトル ${tag}：はじめる・せってい・ロゴ・ピクシー・署名・版・ホームが どれも重ならない（最小のすきま ${tov.minGap}cqmin：${tov.minPair}）・ステージの中`, tov.hits.length === 0 && tov.minGap >= 0.5 && tov.inside.length === 0, tov);
    const S = tov.rects['はじめる'];
    ok(`タイトル ${tag}：ロゴは 左・ピクシーは 右・はじめるは 下の中央で 面積が 半分（${(S[2] - S[0]).toFixed(1)}×${(S[3] - S[1]).toFixed(1)}＝v10 の ${((S[2] - S[0]) * (S[3] - S[1]) / 1440 * 100).toFixed(0)}%）・歯車は 左上`, titleLayout(tov), tov.rects);
    ok(`タイトル ${tag}：くらべっこの きろくは 出さない`, !tov.rec && !tov.recText, tov);
    const fsS = await p.evaluate(() => { const st = document.getElementById('stage').getBoundingClientRect(), cq = Math.min(st.width, st.height) / 100; return +(parseFloat(getComputedStyle(document.querySelector('#nav .nbtn span')).fontSize) / cq).toFixed(2); });
    ok(`タイトル ${tag}：はじめるの 字 ${fsS}cqmin（v10 の 8.4 × 0.71 ≒ 6・3.4 以上）`, fsS >= 3.4 && Math.abs(fsS - 6) < 0.3, fsS);
    await fontCheck(p, `タイトル ${tag}`); await wordCheck(p, `タイトル ${tag}`);
    // ピクシー：ゆっくり 上下に（周期 2.5〜3.5秒・上下 2〜3cqmin）＋ わずかに 拡大縮小（±3%）。点滅（opacity の 0⇔1）しない
    const an = await p.evaluate(() => { const e = document.querySelector('.tp-float'), cs = getComputedStyle(e); return { name: cs.animationName, dur: parseFloat(cs.animationDuration), iter: cs.animationIterationCount }; });
    const samp = [];
    for (let i = 0; i < 26; i++) {
      samp.push(await p.evaluate(() => { const st = document.getElementById('stage').getBoundingClientRect(), cq = Math.min(st.width, st.height) / 100, m = new DOMMatrix(getComputedStyle(document.querySelector('.tp-float')).transform); return { y: m.m42 / cq, s: Math.hypot(m.m11, m.m12) }; }));
      await sleep(130);
    }
    const ys = samp.map((x) => x.y), ss = samp.map((x) => x.s), yr = Math.max(...ys) - Math.min(...ys), smin = Math.min(...ss), smax = Math.max(...ss);
    ok(`タイトル ${tag}：ピクシーが ゆれる（周期 ${an.dur}秒・上下 ${yr.toFixed(2)}cqmin・大きさ ${smin.toFixed(3)}〜${smax.toFixed(3)}）`, an.name === 'pixFloat' && an.dur >= 2.5 && an.dur <= 3.5 && an.iter === 'infinite' && yr >= 2 && yr <= 3.05 && smin >= 0.965 && smax <= 1.035 && smax - smin > 0.04, { an, yr, smin, smax });
    // くりかえす（infinite）うごきの キーフレームに 不透明度 0⇔1 が ない（はじめに 1回 ぽよんと 出る tlPop は くりかえさない）・周期は 2秒 以上
    const flash = await p.evaluate(() => {
      const names = {}; document.querySelectorAll('#title *, .trays').forEach((e) => { const cs = getComputedStyle(e); const ns = cs.animationName.split(','), its = cs.animationIterationCount.split(','), ds = cs.animationDuration.split(',');
        ns.forEach((n, i) => { n = n.trim(); if (n !== 'none' && (its[i] || its[0]).trim() === 'infinite') names[n] = Math.min(names[n] || 1e9, parseFloat(ds[i] || ds[0])); }); });
      const bad = [];
      for (const sh of document.styleSheets) { let rules; try { rules = sh.cssRules; } catch (e) { continue; } for (const r of rules) if (r.type === 7 && names[r.name] !== undefined) { const ops = [...r.cssRules].map((k) => k.style.opacity).filter((o) => o !== '').map(Number); if (ops.length && Math.max(...ops) - Math.min(...ops) >= 0.5) bad.push(r.name + ':opacity'); if (names[r.name] < 2) bad.push(r.name + ':' + names[r.name] + 's'); } }
      return { bad, names };
    });
    ok(`タイトル ${tag}：くりかえす うごき（${Object.keys(flash.names).join('・')}）に 点滅（不透明度の 大きな 変化）や 速すぎる 周期が ない`, flash.bad.length === 0, flash);
    await shot(p, '31title_' + vp.width + 'x' + vp.height);
    ok(`エラーなし（タイトル ${tag}）`, errors.length === 0, errors);
    await context.close();
  }
  // 動きを減らす 設定（prefers-reduced-motion: reduce）：ピクシー・ロゴ・光のすじ・かざりが 止まる
  const { page: q, context: c2 } = await open({ width: 1280, height: 720 });
  await q.emulateMedia({ reducedMotion: 'reduce' });
  await bootToTitle(q); await sleep(400);
  const rm = await q.evaluate(() => ['.tp-float', '.tl-word i', '.tl-word b', '.trays', '.tdeco i', '.tp-shadow'].map((s) => s + ':' + getComputedStyle(document.querySelector(s)).animationName));
  ok('タイトル：動きを減らす 設定では ピクシー・ロゴ・光のすじ・かざりの うごきを 止める', rm.every((x) => x.endsWith(':none')), rm);
  await c2.close();
}

/* ---------- 11. ちずえらび：タブ（れきし あり・イラスト なし）・横スクロール（指）・ランダム・いみ・かいすう（3つの 画面比） ---------- */
async function pickFlow() {
  for (const vp of VPS) {
    const tag = vtag(vp);
    const { page: p, errors, context } = await open({ width: vp.width, height: vp.height }, { touch: true, mobile: !!vp.mobile });
    await bootToTitle(p);
    await nav(p, 'はじめる'); await click(p, '.howcard[data-kind=solo]', 500);
    const tabs = await p.evaluate(() => [...document.querySelectorAll('.mtab')].map((t) => ({ k: t.dataset.tab, name: t.querySelector('span').textContent, n: +t.querySelector('b').textContent, cards: document.querySelectorAll('.mrow[data-kind=' + t.dataset.tab + '] .card').length })));
    const names = tabs.map((t) => t.name).join('・');
    ok(`ちずえらび ${tag}：種類の タブ（${names}）・イラストは ない`, names === 'よじじゅくご・ことわざ・えいご・れきし・げんそ' && tabs.every((t) => t.n === t.cards && t.n > 0) && !(await p.evaluate(() => !!document.querySelector('.card.illust,.mrow.illust'))), tabs);
    const cnt = Object.fromEntries(tabs.map((t) => [t.k, t.n]));
    ok(`ちずえらび ${tag}：見本の数 よじじゅくご ${cnt.yoji}・ことわざ ${cnt.kotowaza}・えいご ${cnt.eigo}・れきし ${cnt.rekishi}・げんそ ${cnt.genso}（50/50/12/50/1。MapGen の担当）`, cnt.yoji === 50 && cnt.kotowaza === 50 && cnt.eigo === 12 && cnt.rekishi === 50 && cnt.genso === 1, cnt);
    const order = await p.evaluate(() => { const pr = MapGen.presets.filter((q) => q.kind !== 'eigo'); const by = {}; pr.forEach((q) => { (by[q.kind] = by[q.kind] || []).push(q.id); });
      const ok1 = Object.keys(by).every((k) => [...document.querySelectorAll('.mrow[data-kind=' + k + '] .card')].map((c) => c.dataset.id).join() === by[k].join()); return ok1; });
    ok(`ちずえらび ${tag}：カードの 並びは MapGen.presets の 順（五十音・年号）`, order);
    const allMean = await p.evaluate(() => (window.MapGen && MapGen.presets || []).map((q) => ({ id: q.id, k: q.kind, m: q.meaning || '' })).filter((q) => !q.m));
    ok(`ちずえらび ${tag}：すべての 見本に 意味（meaning）が ある（MapGen の担当）`, allMean.length === 0, allMean);
    const row = await p.evaluate(() => {
      const rows = [...document.querySelectorAll('.mrow')].filter((r) => getComputedStyle(r).display !== 'none'), r = rows[0], cs = getComputedStyle(r);
      const card = r.querySelector('.card'), kan = card.querySelector('.kan'), rb = r.getBoundingClientRect();
      const part = [...r.querySelectorAll('.card')].some((c) => { const b = c.getBoundingClientRect(); return b.left < rb.right - 4 && b.right > rb.right + 4; });
      return { shown: rows.length, ox: cs.overflowX, snap: cs.scrollSnapType, ta: cs.touchAction, cardTa: getComputedStyle(card).touchAction, kanTa: getComputedStyle(kan).touchAction, align: getComputedStyle(card).scrollSnapAlign, more: r.scrollWidth > r.clientWidth + 10, part, arrow: getComputedStyle(document.querySelector('.mnav.next')).display };
    });
    ok(`ちずえらび ${tag}：見えている列は 1つ・横スクロール（overflow-x auto・scroll-snap x）`, row.shown === 1 && row.ox === 'auto' && /x/.test(row.snap) && /start/.test(row.align), row);
    ok(`ちずえらび ${tag}：iPad の指の横スクロールのため 列・カード・カードの中の字が touch-action:pan-x`, row.ta === 'pan-x' && row.cardTa === 'pan-x' && row.kanTa === 'pan-x', row);
    ok(`ちずえらび ${tag}：右はしの カードが 少しだけ見えて「まだ つづく」とわかる（＋ 矢印）`, row.more && row.part && row.arrow !== 'none', row);
    const cdp = await context.newCDPSession(p);
    const T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id, radiusX: 4, radiusY: 4, force: 1 })) });
    const rb = await p.evaluate(() => { const r = document.querySelector('.mrow.on').getBoundingClientRect(); return { x: r.left + r.width * 0.7, y: r.top + r.height / 2, w: r.width }; });
    const sl0 = await p.evaluate(() => document.querySelector('.mrow.on').scrollLeft);
    await T('touchStart', [[rb.x, rb.y, 1]]);
    for (let i = 1; i <= 12; i++) { await T('touchMove', [[rb.x - i * rb.w * 0.045, rb.y, 1]]); await sleep(16); }
    await T('touchEnd', []); await sleep(900);
    const sl1 = await p.evaluate(() => document.querySelector('.mrow.on').scrollLeft);
    const sel1 = await p.evaluate(() => document.querySelectorAll('.card.on').length);
    ok(`ちずえらび ${tag}：指で 横に なぞると 列が スクロールする（scrollLeft ${sl0} → ${Math.round(sl1)}）・なぞっただけでは えらばない`, sl1 - sl0 > 30 && sel1 === 0, { sl0, sl1, sel1 });
    await click(p, '.mtab[data-tab=eigo]', 400);
    const eg = await p.evaluate(() => { const r = document.querySelector('.mrow.on'); return { k: r.dataset.kind, sl: r.scrollLeft, mean: [...r.querySelectorAll('.card')].map((c) => (c.querySelector('.mean') || {}).textContent || '') }; });
    ok(`ちずえらび ${tag}：えいごの タブ → えいごの列・すべての カードに 意味（${eg.mean.slice(0, 3).join('・')}…）`, eg.k === 'eigo' && eg.sl === 0 && eg.mean.length > 0 && eg.mean.every((m) => m.length > 0), eg);
    await click(p, '.mtab[data-tab=rekishi]', 400);
    const rk = await p.evaluate(() => { const r = document.querySelector('.mrow.on'); return { k: r.dataset.kind, cards: [...r.querySelectorAll('.card')].map((c) => c.querySelector('.kan').textContent + '|' + ((c.querySelector('.mean') || {}).textContent || '')) }; });
    ok(`ちずえらび ${tag}：れきしの タブ → 人の 名前の カード（${rk.cards.slice(0, 3).join('・')}…）・年が 小さく 出る`, rk.k === 'rekishi' && rk.cards.length >= 10 && rk.cards.filter((c) => /\d+年$/.test(c)).length >= rk.cards.length * 0.6, rk);
    await shot(p, '32pick_rekishi_' + vp.width + 'x' + vp.height);
    // どの種類の カードも 字が カードから はみ出さない
    const out = await p.evaluate(() => { const bad = []; document.querySelectorAll('.mrow').forEach((r) => { const keep = r.style.display; r.style.display = 'flex';
      r.querySelectorAll('.card').forEach((c) => { const cb = c.getBoundingClientRect(); c.querySelectorAll('.kan,.yomi,.mean,.ic').forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && (b.left < cb.left - 0.5 || b.right > cb.right + 0.5 || b.top < cb.top - 0.5 || b.bottom > cb.bottom + 0.5)) bad.push(c.dataset.id + ':' + e.className + ':' + e.textContent); }); });
      r.style.display = keep; }); return bad; });
    ok(`ちずえらび ${tag}：5種類 すべての カードで 字が カードの中`, out.length === 0, out);
    await fontCheck(p, `ちずえらび ${tag}`);
    // かいすう：1・3・5・10かい（既定 1）。3 以上で 見出しが「れきしから 5かい あそぶよ」
    const rs = await p.evaluate(() => [...document.querySelectorAll('.rounds button')].map((b) => b.textContent + (b.classList.contains('on') ? '*' : '')).join(','));
    ok(`ちずえらび ${tag}：かいすうの ボタン（${rs}）・既定は 1かい`, rs === '1かい*,3かい,5かい,10かい', rs);
    // 連戦の 枠（第7期 4）：5かい → 枠 5つ（はじめは ぜんぶ おまかせ）。カードを おすと いまの 枠に 入って つぎの 枠へ。いまの 枠を もう一度 おすと おまかせ
    await click(p, '.rounds button[data-n="5"]', 300);
    const hd = await txt(p, '#sethead');
    ok(`ちずえらび ${tag}：5かい → 見出し「${hd}」`, hd === '5かい ぶんの ちずを えらんでね', hd);
    const slA = await p.evaluate(() => [...document.querySelectorAll('#preview .slot')].map((b) => b.textContent));
    ok(`ちずえらび ${tag}：5かい → 枠が 5つ・ぜんぶ「おまかせ」（${slA.join(' ')}）・1つめが いまの 枠`, slA.length === 5 && slA.every((t, i) => t === (i + 1) + 'おまかせ') && (await info(p)).slotAt === 0, slA);
    const cids = await p.evaluate(() => [...document.querySelectorAll('.mrow.on .card')].slice(0, 3).map((c) => c.dataset.id));
    await click(p, `.mrow.on .card[data-id="${cids[0]}"]`, 250);
    await click(p, `.mrow.on .card[data-id="${cids[2]}"]`, 250);
    const i1 = await info(p);
    ok(`ちずえらび ${tag}：カードを 2まい おす → 1・2つめの 枠に 入り、3つめが いまの 枠・地図は まだ つくらない（しゅっぱつ！ は 出る）`, i1.slots[0] === cids[0] && i1.slots[1] === cids[2] && i1.slots[2] === null && i1.slotAt === 2 && !(await p.evaluate(() => !!document.querySelector('#preview .spin'))) && await p.evaluate(() => !!document.querySelector('#nav [data-nav="しゅっぱつ！"]')), i1.slots);
    await click(p, '#preview .slot[data-si="0"]', 200);
    const i2 = await info(p);
    await click(p, '#preview .slot[data-si="0"]', 200);
    const i3 = await info(p);
    ok(`ちずえらび ${tag}：枠を おすと その枠が いまの 枠・もう一度 おすと「おまかせ」に もどる`, i2.slotAt === 0 && i2.slots[0] === cids[0] && i3.slots[0] === null && i3.slots[1] === cids[2], { a: i2.slots, b: i3.slots });
    ok(`ちずえらび ${tag}：枠に 入れた カードには ✓`, await p.evaluate((id) => document.querySelector(`.mrow.on .card[data-id="${id}"]`).classList.contains('on'), cids[2]));
    await click(p, '.rounds button[data-n="10"]', 300);
    const hd2 = await txt(p, '#sethead');
    const s10 = await p.evaluate(() => [...document.querySelectorAll('#preview .slot')].length);
    ok(`ちずえらび ${tag}：10かい → 枠が 10・えらんだ 枠は のこる・えを よみこむ は 出ない（よみこんだ えは 1かい）`, s10 === 10 && (await info(p)).slots[1] === cids[2] && await p.evaluate(() => getComputedStyle(document.querySelector('.card.file')).display === 'none'), s10);
    const hdFit = await p.evaluate(() => { const h = document.getElementById('sethead').getBoundingClientRect(), b = document.getElementById('back').getBoundingClientRect(), m = document.getElementById('home').getBoundingClientRect(); return h.left > b.right && h.right < m.left; });
    ok(`ちずえらび ${tag}：いちばん長い 見出し「${hd2}」が もどる・ホームに かからない`, hdFit);
    const pv = await p.evaluate(() => { const box = document.getElementById('preview').getBoundingClientRect(), bad = []; document.querySelectorAll('#preview .rounds, #preview .rounds button, #preview .slot').forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && (b.left < box.left - 0.5 || b.right > box.right + 0.5 || b.top < box.top - 0.5 || b.bottom > box.bottom + 0.5)) bad.push(e.textContent); });
      const small = [...document.querySelectorAll('#preview .slot')].filter((e) => e.getBoundingClientRect().height < Math.min(document.getElementById('stage').clientWidth, document.getElementById('stage').clientHeight) * 0.042).length;
      return { bad, small }; });
    ok(`ちずえらび ${tag}：10この 枠が 右の 箱の 中に おさまる（高さ 4.2cqmin 以上）`, pv.bad.length === 0 && pv.small === 0, pv);
    const R = await rectsCq(p, { back: '#back', head: '#sethead', home: '#home', tabs: '.mtabs', row: '.mrows', tools: '.mtools', preview: '#preview', go: '#nav .nbtn' });
    const ph = pairHits(R);
    ok(`ちずえらび ${tag}：タブ・カードの列・ランダム・右の 箱（枠）・しゅっぱつ！・もどる・ホームが 重ならない（最小のすきま ${ph.minGap}cqmin：${ph.minPair}）`, ph.hits.length === 0, ph);
    const tabFit = await p.evaluate(() => { const m = document.querySelector('.mtabs').getBoundingClientRect(); return [...document.querySelectorAll('.mtab')].every((t) => t.getBoundingClientRect().right <= m.right + 0.5 && t.scrollWidth <= t.clientWidth + 0.5); });
    ok(`ちずえらび ${tag}：5つの タブが 列の はばに おさまる`, tabFit);
    await fontCheck(p, `ちずえらび（10かい） ${tag}`);
    await shot(p, '33pick_slots10_' + vp.width + 'x' + vp.height);
    // 1かいに もどして カードを えらぶ → しゅっぱつ（連戦では ない）
    await click(p, '.rounds button[data-n="1"]', 300);
    ok(`ちずえらび ${tag}：1かい → 見出しは「ちずを えらんでね」に もどる・枠は 出ない`, (await txt(p, '#sethead')) === 'ちずを えらんでね' && !(await p.evaluate(() => !!document.querySelector('#preview .slots'))));
    await click(p, '.mrow.on .card', 1500);
    ok(`ちずえらび ${tag}：1かいでは カードを おすと えらべて しゅっぱつ！ が 出る（いままで どおり）`, await p.evaluate(() => !!document.querySelector('.card.on') && !!document.querySelector('#nav [data-nav="しゅっぱつ！"]')));
    await nav(p, 'しゅっぱつ！', 400);
    ok(`ちずえらび ${tag}：1かいで しゅっぱつ → 連戦では ない プレイ`, (await st(p)) === 'play' && (await info(p)).series === null);
    ok(`エラーなし（ちずえらび ${tag}）`, errors.length === 0, errors);
    await context.close();
  }
}

/* ---------- 12. 視点ボタン：3つ（おいかけ・みわたし・そら）の名前が ボタンの内側に収まる（overlap() の中で よぶ） ---------- */
async function camCheck(p, tag) {
  const names = [];
  for (let k = 0; k < 4; k++) {
    const r = await p.evaluate(() => {
      const b = document.getElementById('cam'), l = document.getElementById('cam-label'), bb = b.getBoundingClientRect(), lb = l.getBoundingClientRect();
      const rg = document.createRange(); rg.selectNodeContents(l); const tb = rg.getBoundingClientRect(), cs = getComputedStyle(b);
      const st = document.getElementById('stage').getBoundingClientRect(), cq = Math.min(st.width, st.height) / 100;
      return { t: l.textContent, sw: l.scrollWidth, cw: l.clientWidth, inBtn: tb.left >= bb.left + parseFloat(cs.paddingLeft) - 0.5 && tb.right <= bb.right - parseFloat(cs.paddingRight) + 0.5 && lb.bottom <= bb.bottom + 0.5,
        fs: +(parseFloat(getComputedStyle(l).fontSize) / cq).toFixed(2), dots: document.querySelectorAll('#cam-dots b').length, on: [...document.querySelectorAll('#cam-dots b')].findIndex((d) => d.classList.contains('on')),
        world: window.World && window.World._debug ? window.World._debug().cam : null, cams: window.World && window.World.CAMERAS ? window.World.CAMERAS.join() : null };
    });
    names.push(r);
    await click(p, '#cam', 250);
  }
  const ls = names.slice(0, 3).map((r) => r.t).join('・');
  ok(`視点ボタン ${tag}：3つ（${ls}）→ 4回目で もとに もどる・World の視点と 同じ（World.CAMERAS ${names[0].cams}）`, ls === 'みわたし・そら・おいかけ' && names[3].t === 'みわたし' && names.every((r) => r.dots === 3 && (r.world === null || r.world === ['おいかけ', 'みわたし', 'そら'].indexOf(r.t))), names);
  ok(`視点ボタン ${tag}：3つの名前 すべて 字が ボタンの内側（${names.map((r) => r.t + ' ' + r.sw + '/' + r.cw).join('、')}）・3.4cqmin 以上`, names.every((r) => r.sw <= r.cw && r.inBtn && r.fs >= 3.35), names);
}

/* ---------- 13. 'overGem'：ソナーが ふわっと光って もどる（点滅しない・UI は音を鳴らさない） ---------- */
async function overGemFlow() {
  const { page: p, errors, context } = await open();
  await bootToTitle(p);
  await nav(p, 'はじめる'); await click(p, '.howcard[data-kind=solo]'); await click(p, '.card[data-id]', 1500);
  await nav(p, 'しゅっぱつ！', 300);
  await waitFor(async () => (await info(p)).phase === 'run', 8000);
  await clearLog(p);
  ok('overGem：UI が World.on("overGem") に 登録している', await p.evaluate(() => (window.__wh.overGem || []).length >= 1));
  await p.evaluate(() => window.__emit('overGem', 0));
  const ks = [];
  const t0 = Date.now();
  while (Date.now() - t0 < 2600) { ks.push(await p.evaluate(() => App._info().glow)); await sleep(120); }
  const cls = await p.evaluate(() => document.getElementById('sonar').classList.contains('glow'));
  let turns = 0; for (let i = 2; i < ks.length; i++) { const a = ks[i - 1] - ks[i - 2], b = ks[i] - ks[i - 1]; if (a > 0.02 && b < -0.02) turns++; if (a < -0.02 && b > 0.02) turns += 10; }
  ok(`overGem：光は 1回 上がって ゆっくり もどる（点滅しない。最大 ${Math.max(...ks).toFixed(2)}・おわり ${ks[ks.length - 1].toFixed(2)}）`, Math.max(...ks) > 0.9 && ks[ks.length - 1] === 0 && turns <= 1 && !cls, ks.map((k) => +k.toFixed(2)));
  const sp = (await logOf(p, 'Sfx.play')).filter((l) => l[1] === 'pinpin');
  ok('overGem：UI は 音を 鳴らさない（pinpin は World が鳴らす）', sp.length === 0, sp);
  await p.evaluate(() => window.__emit('overGem', 0)); await sleep(500);
  await shot(p, '34sonar_glow');
  ok('エラーなし（overGem）', errors.length === 0, errors);
  await context.close();
}

/* ---------- 14. スワイプ（4e）：すすむを 押したまま 別の指で なぞる（CDP の タッチ 2本）・4:3 の帯・感度・たて混じり ---------- */
async function swipeFlow() {
  for (const vp of VPS) {
    const tag = `${vp.width}×${vp.height}`;
    const { page: p, errors, context } = await open({ width: vp.width, height: vp.height }, { touch: true, mobile: !!vp.mobile });
    await bootToTitle(p);
    await nav(p, 'はじめる'); await click(p, '.howcard[data-kind=solo]'); await click(p, '.card[data-id]', 1500);
    await nav(p, 'しゅっぱつ！', 300);
    await waitFor(async () => (await info(p)).phase === 'run', 8000);
    await sleep(400);
    const cdp = await context.newCDPSession(p);
    const T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id, radiusX: 4, radiusY: 4, force: 1 })) });
    const geo = await p.evaluate(() => { const s = document.getElementById('stage').getBoundingClientRect(), f = document.getElementById('fwd').getBoundingClientRect(); return { sl: s.left, st: s.top, sw: s.width, sh: s.height, fx: f.left + f.width / 2, fy: f.top + f.height / 2, vh: innerHeight }; });
    const head = () => p.evaluate(() => window.World._debug().me.heading);
    const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
    // CDP のタッチ：touchStart・touchMove は「いま画面にある指 ぜんぶ」、touchEnd は「はなす指」を送る
    const FWD = [geo.fx, geo.fy, 1];
    const lift = async (pt) => { await T('touchEnd', [pt]); };
    const swipe = async (x0, y0, dx, dy, hold, id = 2, steps = 14) => {
      const base = hold === true ? [FWD] : (Array.isArray(hold) ? hold : []);
      await T('touchStart', base.concat([[x0, y0, id]])); await sleep(30);
      for (let i = 1; i <= steps; i++) { await T('touchMove', base.concat([[x0 + dx * i / steps, y0 + dy * i / steps, id]])); await sleep(16); }
      await lift([x0 + dx, y0 + dy, id]); await sleep(60);
    };
    // 1本目の指で すすむ を押す
    await clearLog(p);
    await T('touchStart', [[geo.fx, geo.fy, 1]]); await sleep(400);
    const pr0 = await logOf(p, 'World.press');
    ok(`スワイプ ${tag}：1本目の指で すすむ を押している`, pr0.some((l) => l[1] === 'fwd' && l[2] === true), pr0);
    // 2本目の指で ステージの横幅の 1/3 を なぞる（右へ）→ 90度（はんたい の既定なので 左へ まわる）
    const h0 = await head();
    await swipe(geo.sl + geo.sw * 0.38, geo.st + geo.sh * 0.55, geo.sw / 3, 0, true, 2);
    const h1 = await head(), d1 = wrap(h1 - h0);
    const pr1 = await logOf(p, 'World.press');
    const sw1 = (await info(p)).sw;
    ok(`スワイプ ${tag}：2本目の指を はなすと なぞりの状態が のこらない（のこると 次の なぞりを 受けない：v9 の 不具合）`, sw1 === null, sw1);
    ok(`スワイプ ${tag}：すすむを 押したまま 別の指で なぞると 向きが かわる（${(d1 * 180 / Math.PI).toFixed(1)}度）`, Math.abs(d1) > 0.3, { h0, h1 });
    ok(`スワイプ ${tag}：感度 ステージの横幅の 1/3 で 約90度（${(Math.abs(d1) * 180 / Math.PI).toFixed(1)}度・75〜105）`, Math.abs(d1) * 180 / Math.PI > 75 && Math.abs(d1) * 180 / Math.PI < 105, d1);
    ok(`スワイプ ${tag}：なぞっている間も すすむは 押されたまま（press(fwd,false) が 出ない）`, !pr1.some((l) => l[1] === 'fwd' && l[2] === false), pr1);
    // もう一度（反対へ）：2回目も 確実に 回る
    const h2a = await head();
    await swipe(geo.sl + geo.sw * 0.7, geo.st + geo.sh * 0.5, -geo.sw / 4, 0, true, 3);
    const d2 = wrap((await head()) - h2a);
    ok(`スワイプ ${tag}：2回目（逆むき）も 回る（${(d2 * 180 / Math.PI).toFixed(1)}度）・向きは 1回目と 反対`, Math.abs(d2) > 0.3 && Math.sign(d2) === -Math.sign(d1), d2);
    // たて混じりの なぞり（はじめに 少し たてに動いてから 横へ）でも 回る
    const h3a = await head();
    {
      const x0 = geo.sl + geo.sw * 0.45, y0 = geo.st + geo.sh * 0.45, base = [[geo.fx, geo.fy, 1]];
      await T('touchStart', base.concat([[x0, y0, 4]]));
      for (let i = 1; i <= 4; i++) { await T('touchMove', base.concat([[x0 + i, y0 + i * 6, 4]])); await sleep(16); }
      for (let i = 1; i <= 12; i++) { await T('touchMove', base.concat([[x0 + 4 + i * geo.sw / 40, y0 + 24, 4]])); await sleep(16); }
      await lift([x0 + 4 + 12 * geo.sw / 40, y0 + 24, 4]); await sleep(60);
    }
    const d3 = wrap((await head()) - h3a);
    ok(`スワイプ ${tag}：はじめに たてへ 動いてから 横へ なぞっても 回る（${(d3 * 180 / Math.PI).toFixed(1)}度）`, Math.abs(d3) > 0.3, d3);
    // 前の指が はなれないまま（のこったまま）でも 新しい指で 回る
    const h4a = await head();
    const STAY = [geo.sl + geo.sw * 0.3, geo.st + geo.sh * 0.3, 5];
    await T('touchStart', [FWD, STAY]); await sleep(30);
    await swipe(geo.sl + geo.sw * 0.5, geo.st + geo.sh * 0.6, geo.sw / 5, 0, [FWD, STAY], 6);
    const d4 = wrap((await head()) - h4a);
    ok(`スワイプ ${tag}：前の指（はなした しらせが とどかない指）が 画面に のこっていても 新しい指の なぞりで 回る（${(d4 * 180 / Math.PI).toFixed(1)}度）`, Math.abs(d4) > 0.3, d4);
    await T('touchEnd', []); await sleep(200);
    const pr2 = await logOf(p, 'World.press');
    ok(`スワイプ ${tag}：さいごに 指を ぜんぶ はなすと すすむも はなれる`, pr2.some((l) => l[1] === 'fwd' && l[2] === false), pr2);
    // 4:3：ステージの 上下の 3D の帯でも なぞれる
    if (geo.st > 20 && vp.width < geo.vh * 2) {
      const h5a = await head();
      await swipe(geo.sl + geo.sw * 0.4, geo.st * 0.5, geo.sw / 4, 0, false, 7);
      const d5 = wrap((await head()) - h5a);
      ok(`スワイプ ${tag}：ステージの上の 3D の帯（y ${Math.round(geo.st * 0.5)}px）で なぞっても 回る（${(d5 * 180 / Math.PI).toFixed(1)}度）`, Math.abs(d5) > 0.3, d5);
      const h6a = await head();
      await T('touchStart', [FWD]); await sleep(100);
      await swipe(geo.sl + geo.sw * 0.4, geo.vh - geo.st * 0.5, geo.sw / 4, 0, true, 8);
      const d6 = wrap((await head()) - h6a);
      ok(`スワイプ ${tag}：ステージの下の 帯でも、すすむを 押しながら 回る（${(d6 * 180 / Math.PI).toFixed(1)}度）`, Math.abs(d6) > 0.3, d6);
      await T('touchEnd', []);
    }
    const ta = await p.evaluate(() => ({ swipe: getComputedStyle(document.getElementById('swipe')).touchAction, wb: getComputedStyle(document.getElementById('worldbox')).touchAction, fwd: getComputedStyle(document.getElementById('fwd')).touchAction }));
    ok(`スワイプ ${tag}：なぞりの面（#swipe・#worldbox）と すすむ は touch-action:none`, ta.swipe === 'none' && ta.wb === 'none' && ta.fwd === 'none', ta);
    // マウスでも（PC）：右へ なぞると（はんたい なので）heading が ふえる
    const h7a = await head();
    await p.mouse.move(geo.sl + geo.sw * 0.4, geo.st + geo.sh * 0.5); await p.mouse.down();
    for (let i = 1; i <= 10; i++) { await p.mouse.move(geo.sl + geo.sw * 0.4 + i * geo.sw / 60, geo.st + geo.sh * 0.5); await sleep(16); }
    await p.mouse.up();
    const d7 = wrap((await head()) - h7a);
    ok(`スワイプ ${tag}：マウスでも 回る・スワイプの向き はんたい（右へ なぞると 左を むく）`, d7 > 0.3, d7);
    if (vp.height === 768) await shot(p, '35swipe_43');
    ok(`エラーなし（スワイプ ${tag}）`, errors.length === 0, errors);
    await context.close();
  }
}

/* ---------- 15. 連戦（コンピューター × どっちが はやい？ 3かい）：順番・つぎへ（2/3）・ごうけいの「〜かい」・ホームで やめる ---------- */
async function seriesFlow() {
  for (const vp of [VPS[0], VPS[2]]) {
    const tag = vtag(vp);
    const { page: p, errors, context } = await open({ width: vp.width, height: vp.height }, { mobile: !!vp.mobile, touch: !!vp.mobile });
    await bootToTitle(p);
    await nav(p, 'はじめる'); await click(p, '.howcard[data-kind=race]'); await click(p, '[data-who=cpu]'); await click(p, '.lvcard[data-level=easy]');
    await click(p, '.mtab[data-tab=kotowaza]', 300);
    await click(p, '.rounds button[data-n="3"]', 300);
    const first = await p.evaluate(() => document.querySelectorAll('.mrow.on .card')[1].dataset.id);
    await click(p, `.mrow.on .card[data-id="${first}"]`, 1600);
    await nav(p, 'しゅっぱつ！', 500);
    const s0 = (await info(p)).series;
    const kinds = await p.evaluate((ids) => ids.map((id) => (MapGen.presets.find((q) => q.id === id) || {}).kind), s0 ? s0.ids : []);
    ok(`連戦 ${tag}：3かい・押した カードが 1かいめ・のこりは 同じ 種類から 重ならずに（${s0 && s0.ids.join(',')}）`, s0 && s0.n === 3 && s0.ids.length === 3 && s0.ids[0] === first && new Set(s0.ids).size === 3 && kinds.every((k) => k === 'kotowaza'), { s0, kinds });
    const res = ['me', 'opp', 'me'];
    for (let r = 0; r < 3; r++) {
      ok(`連戦 ${tag}：${r + 1}かいめ の プレイが カウントダウンから はじまる`, await waitFor(async () => (await info(p)).phase === 'run', 9000));
      const lo = await p.evaluate(() => window.__loadOpts);
      const cur = (await info(p)).series;
      ok(`連戦 ${tag}：${r + 1}かいめ の 地図は 順番どおり（${cur.ids[r]}）・上の帯に その ことばの いみ`, cur.i === r && lo.cpu && lo.cpu.level === 'easy' && (await txt(p, '#bd-m')).length > 0 && (await txt(p, '#bd-t')) === (await p.evaluate((id) => MapGen.presets.find((q) => q.id === id).title, cur.ids[r])), { cur, bd: await txt(p, '#band') });
      await p.evaluate((w) => window.__emit('gemHit', w, 0), res[r] === 'me' ? 0 : 1);
      ok(`連戦 ${tag}：${r + 1}かいめ の けっか`, await waitFor(async () => (await st(p)) === 'ending', 8000));
      await sleep(400);
      const navs = await p.evaluate(() => [...document.querySelectorAll('#nav .nbtn')].map((b) => b.dataset.nav).join(','));
      if (r < 2) {
        ok(`連戦 ${tag}：${r + 1}かいめ の けっかに「つぎへ（${r + 2}/3）」だけ`, navs === `つぎへ（${r + 2}/3）`, navs);
        const nf = await fitCheck(p, '#nav .nbtn');
        ok(`連戦 ${tag}：「つぎへ」の 字が ボタンから はみ出さない`, nf.length === 0, nf);
        if (r === 0) await shot(p, '40series_ending1_' + vp.width + 'x' + vp.height);
        await nav(p, `つぎへ（${r + 2}/3）`, 600);
      } else {
        ok(`連戦 ${tag}：さいごの けっかに「ごうけいを みる」`, navs === 'ごうけいを みる', navs);
        await clearLog(p);
        await nav(p, 'ごうけいを みる', 900);
      }
    }
    ok(`連戦 ${tag}：ごうけいの 画面`, (await st(p)) === 'total');
    const tl = await txt(p, '#tot-line'), th = await txt(p, '#tot-head');
    ok(`連戦 ${tag}：ごうけい「${tl}」（あなた 2かい ／ コンピューター 1かい）・見出し「${th}」`, tl === 'あなた 2かい ／ コンピューター 1かい' && th === '3かい あそんだよ！', { tl, th });
    const chips = await p.evaluate(() => [...document.querySelectorAll('.trd')].map((d) => d.textContent));
    ok(`連戦 ${tag}：1かいごとの ふだ 3まい（${chips.join(' / ')}）`, chips.length === 3 && /あなた$/.test(chips[0]) && /コンピューター$/.test(chips[1]) && /^1/.test(chips[0]), chips);
    const tov = await p.evaluate(() => {
      const st = document.getElementById('stage').getBoundingClientRect(), cq = Math.min(st.width, st.height) / 100, R = {};
      const els = { head: '.tot-head', team: '.tot-team', line: '.tot-line', rounds: '.tot-rounds', home: '#home' };
      [...document.querySelectorAll('#nav .nbtn')].forEach((b, i) => { els['nav' + i] = b; });
      for (const k in els) { const e = typeof els[k] === 'string' ? document.querySelector(els[k]) : els[k]; const b = e.getBoundingClientRect(); R[k] = [b.left - st.left, b.top - st.top, b.right - st.left, b.bottom - st.top].map((v) => +(v / cq).toFixed(1)); }
      const ov = [...document.querySelectorAll('.trd small,.tot-line,.tot-head,.tot-team .ped')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent);
      return { R, ov };
    });
    const ph = pairHits(tov.R);
    ok(`連戦 ${tag}：ごうけいの 見出し・台・文・ふだ・ボタン・ホームが 重ならない（最小のすきま ${ph.minGap}cqmin：${ph.minPair}）・字が はみ出さない`, ph.hits.length === 0 && tov.ov.length === 0, { ph, ov: tov.ov });
    await wordCheck(p, `連戦 ごうけい ${tag}`); await fontCheck(p, `連戦 ごうけい ${tag}`);
    ok(`連戦 ${tag}：ごうけいの ジングル（あなたが おおい → win）`, (await logOf(p, 'Sfx.jingle')).some((l) => l[1] === 'win'));
    await shot(p, '41series_total_' + vp.width + 'x' + vp.height);
    // もういちど → ちずえらび（連戦は おわり）
    await nav(p, 'もういちど', 500);
    ok(`連戦 ${tag}：もういちど → ちずえらび・連戦の 状態は のこらない`, (await st(p)) === 'setting' && (await info(p)).series === null);
    // 5かいで「ランダム」→ ぜんぶ おまかせで すぐ スタート（えらんでいる 種類から 重ならず）。2かいめの プレイ中に ホーム → はい → 連戦は やめて タイトルへ
    await click(p, '.rounds button[data-n="5"]', 300);
    await click(p, '.mtab[data-tab=rekishi]', 300);
    await click(p, '#m-random', 300);
    ok(`連戦 ${tag}：5かいで ランダム → ロード画面（学習の 文字）`, await p.evaluate(() => document.body.classList.contains('loadingplay') && getComputedStyle(document.getElementById('loadscr')).display !== 'none' && document.querySelector('#load-learn .lc-t').textContent.length > 0));
    await waitFor(async () => (await st(p)) === 'play', 8000);
    const s5 = (await info(p)).series;
    const k5 = await p.evaluate((ids) => ids.map((id) => (MapGen.presets.find((q) => q.id === id) || {}).kind), s5 ? s5.ids : []);
    ok(`連戦 ${tag}：ランダムは ぜんぶ おまかせ＝れきしから 5つ 重ならず（${s5 && s5.ids.join(',')}）`, s5 && s5.n === 5 && new Set(s5.ids).size === 5 && k5.every((k) => k === 'rekishi'), { s5, k5 });
    await waitFor(async () => (await info(p)).phase === 'run', 9000);
    await p.evaluate(() => window.__emit('gemHit', 0, 0));
    await waitFor(async () => (await st(p)) === 'ending', 8000); await sleep(300);
    await nav(p, 'つぎへ（2/5）', 600);
    await waitFor(async () => (await info(p)).phase === 'run', 9000);
    await click(p, '#home'); await click(p, '#m-yes', 600);
    ok(`連戦 ${tag}：とちゅうで ホーム → はい → 連戦を やめて タイトルへ`, (await st(p)) === 'title' && (await info(p)).series === null);
    ok(`エラーなし（連戦 ${tag}）`, errors.length === 0, errors);
    await context.close();
  }
  // どっちが おおい？ ぜんぶ おなじ → 「みんな なかよし！」（3かい：あなた 1・コンピューター 1・おなじ 1）
  const { page: p, errors, context } = await open({ width: 1024, height: 768 });
  await bootToTitle(p);
  await nav(p, 'はじめる'); await click(p, '.howcard[data-kind=count]'); await click(p, '[data-who=cpu]'); await click(p, '.lvcard[data-level=normal]');
  await click(p, '.rounds button[data-n="3"]', 300);
  await click(p, '.mrow.on .card', 1600);
  await nav(p, 'しゅっぱつ！', 500);
  const plan = [[0], [1], []];
  for (let r = 0; r < 3; r++) {
    await waitFor(async () => (await info(p)).phase === 'run', 9000); await sleep(200);
    for (const w of plan[r]) { await p.evaluate((w) => window.__emit('gemHit', w, 0), w); await sleep(300); }
    await waitFor(async () => (await info(p)).phase === 'run', 6000);
    await p.evaluate(() => App._finish());
    await waitFor(async () => (await st(p)) === 'ending', 8000); await sleep(300);
    await nav(p, r < 2 ? `つぎへ（${r + 2}/3）` : 'ごうけいを みる', 700);
  }
  const tl = await txt(p, '#tot-line'), th = await txt(p, '#tot-head');
  ok(`連戦（おおい）：ぜんぶ 同じ数 →「${th}」・「${tl}」`, th === 'みんな なかよし！' && tl === 'あなた 1かい ／ コンピューター 1かい ／ おなじ 1かい' && (await logOf(p, 'Sfx.jingle')).some((l) => l[1] === 'peace'), { th, tl });
  await wordCheck(p, '連戦（おおい）ごうけい');
  await shot(p, '42series_total_peace_43');
  ok('エラーなし（連戦 おおい）', errors.length === 0, errors);
  await context.close();
}

/* ---------- 16. 通信の 連戦（ホストが {t:'series', ids, n} を 送り、つぎへ は ホストだけ。クライアントは「まってね」。ごうけいは 両方） ---------- */
async function netSeries() {
  const { startPeerServer } = require('./harness.js');
  const port = PEER_PORT + 2, srv = startPeerServer(port);
  const query = `?peerhost=127.0.0.1&peerport=${port}&peerpath=/myapp&peersecure=0`;
  const VPN = { width: 844, height: 390 };
  const H = await open(VPN, { query, mobile: true, touch: true }), G = await open(VPN, { query, mobile: true, touch: true });
  const h = H.page, g = G.page;
  try {
    await bootToTitle(h); await bootToTitle(g);
    await nav(h, 'はじめる'); await click(h, '.howcard[data-kind=race]'); await click(h, '[data-who=net]'); await click(h, '#c-host', 1500);
    const code = await h.evaluate(() => [...document.querySelectorAll('#codeshow b')].map((b) => b.textContent).join(''));
    await nav(g, 'はじめる'); await click(g, '.howcard[data-kind=race]'); await click(g, '[data-who=net]'); await click(g, '#c-join');
    for (const d of code) await click(g, `.key:not(.del):not(.nul) >> text="${d}"`, 120);
    await nav(g, 'つなぐ！', 500);
    ok('通信の連戦：つながる', await waitFor(async () => (await h.evaluate(() => document.getElementById('setting').dataset.sub)) === 'pick', 15000));
    await sleep(800);
    await click(h, '.mtab[data-tab=eigo]', 300);
    await click(h, '.rounds button[data-n="3"]', 300);
    await click(h, '.mrow.on .card', 1500);
    await clearLog(h); await clearLog(g);
    await nav(h, 'しゅっぱつ！', 300);
    const sm = (await logOf(h, 'net>series'))[0];
    ok('通信の連戦：ホストが {t:"series", ids, n:3} を 送る', !!sm && /"n":3/.test(sm[1]) && /"ids":\[/.test(sm[1]), sm);
    for (let r = 0; r < 3; r++) {
      ok(`通信の連戦：${r + 1}かいめ 両方 run`, await waitFor(async () => (await info(h)).phase === 'run' && (await info(g)).phase === 'run', 15000));
      const hs = (await info(h)).series, gs = (await info(g)).series;
      ok(`通信の連戦：${r + 1}かいめ 同じ 順番・同じ 回（${hs && hs.ids.join(',')}）・クライアントにも 上の帯の いみ`, hs && gs && hs.ids.join() === gs.ids.join() && hs.i === r && gs.i === r && (await txt(g, '#bd-m')).length > 0 && (await txt(g, '#bd-m')) === (await txt(h, '#bd-m')), { hs, gs });
      await h.evaluate(() => window.__emit('gemHit', 0, 0));
      ok(`通信の連戦：${r + 1}かいめ 両方 けっか`, await waitFor(async () => (await st(h)) === 'ending' && (await st(g)) === 'ending', 10000));
      await sleep(400);
      const hn = await h.evaluate(() => [...document.querySelectorAll('#nav .nbtn')].map((b) => b.dataset.nav).join(','));
      const gn = await g.evaluate(() => [...document.querySelectorAll('#nav .nbtn')].map((b) => b.dataset.nav).join(','));
      if (r < 2) {
        ok(`通信の連戦：ホストは「つぎへ（${r + 2}/3）」・クライアントは「まってね」`, hn === `つぎへ（${r + 2}/3）` && gn === 'まってね', [hn, gn]);
        if (r === 0) await shot(g, '43net_series_wait_195');
        await nav(g, 'まってね', 300);
        ok('通信の連戦：クライアントの「まってね」を 押しても すすまない', (await st(g)) === 'ending');
        await nav(h, `つぎへ（${r + 2}/3）`, 300);
      } else {
        ok('通信の連戦：さいごは 両方「ごうけいを みる」', hn === 'ごうけいを みる' && gn === 'ごうけいを みる', [hn, gn]);
        await nav(h, 'ごうけいを みる', 700); await nav(g, 'ごうけいを みる', 700);
      }
    }
    const ht = await txt(h, '#tot-line'), gt = await txt(g, '#tot-line');
    ok(`通信の連戦：ごうけいは 両方に（ホスト「${ht}」・クライアント「${gt}」）`, ht === 'あなた 3かい ／ ともだち 0かい' && gt === 'あなた 0かい ／ ともだち 3かい', [ht, gt]);
    const hc = await h.evaluate(() => JSON.parse(localStorage.getItem('pixy_clear_records') || '{}')), gc = await g.evaluate(() => JSON.parse(localStorage.getItem('pixy_clear_records') || '{}'));
    const sids = (await info(h)).series ? (await info(h)).series.ids : [];
    ok(`通信の連戦：クリア回数は ホストも クライアントも それぞれ 3つの 見本に +1（地図に 見本の id を そえて 送る）`, Object.values(hc).reduce((a, b) => a + b, 0) === 3 && JSON.stringify(hc) === JSON.stringify(gc), { hc, gc, sids });
    await wordCheck(g, '通信の連戦 ごうけい');
    await shot(g, '44net_series_total_guest_195');
    ok('エラーなし（通信の連戦）', H.errors.length === 0 && G.errors.length === 0, H.errors.concat(G.errors));
  } finally {
    await H.context.close(); await G.context.close();
    try { srv.close(); } catch (e) {}
  }
}

/* ---------- 17. そら視点の 地図が ボタンに かからない（World.setSafeArea。3つの 画面比） ----------
   UI が はかった 安全な四角を World.setSafeArea に わたしているか、そして そら視点の 3D の 絵で 地図（床と 壁）の
   いちばん外の 四角が、ソナー・すすむ・右の ボタンの列（ホーム・タイム・視点・ドリル）・上の帯に かからないかを、画面の 色で しらべる */
async function safeFlow() {
  for (const vp of VPS) {
    const tag = vtag(vp);
    for (const kind of ['solo', 'count']) {
      const { page: p, errors, context } = await open({ width: vp.width, height: vp.height }, { mobile: !!vp.mobile, touch: !!vp.mobile });
      await bootToTitle(p);
      await nav(p, 'はじめる'); await click(p, `.howcard[data-kind=${kind}]`);
      if (kind === 'count') { await click(p, '[data-who=cpu]'); await click(p, '.lvcard[data-level=easy]'); }
      await click(p, '.mtab[data-tab=kotowaza]', 300);
      await click(p, '.mrow.on .card[data-id]', 1600);
      await nav(p, 'しゅっぱつ！', 500);
      await waitFor(async () => (await info(p)).phase === 'run', 9000);
      const calls = await logOf(p, 'World.setSafeArea');
      const sa = (await info(p)).safe;
      ok(`そら ${tag}（${kind}）：プレイ開始で World.setSafeArea を よぶ（left ${sa && sa.left}・right ${sa && sa.right}・top ${sa && sa.top}・bottom ${sa && sa.bottom}）`, calls.length >= 1 && sa && sa.left > 0.1 && sa.right > 0.08 && sa.top > 0.08 && sa.bottom < 0.1, { calls, sa });
      for (let k = 0; k < 4; k++) { if ((await txt(p, '#cam-label')) === 'そら') break; await click(p, '#cam', 300); }
      await sleep(2200); // 視点の きりかえが おわるまで
      await p.evaluate(() => { document.getElementById('stage').style.visibility = 'hidden'; });
      await sleep(250);
      const png = (await p.screenshot()).toString('base64');
      await p.evaluate(() => { document.getElementById('stage').style.visibility = ''; });
      const res = await p.evaluate(async (b64) => {
        const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
        const W = img.width, Hh = img.height, cv = document.createElement('canvas'); cv.width = W; cv.height = Hh;
        const g = cv.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, W, Hh).data;
        // 地図の ふち・壁・床の あみめ は 色の 変わりめ（となりの 画素との 差が 大きい）。空は なめらかな グラデーションで 変わりめが ない
        const df = (i, j) => Math.abs(d[i] - d[j]) + Math.abs(d[i + 1] - d[j + 1]) + Math.abs(d[i + 2] - d[j + 2]);
        const isMap = (x, y) => { const i = (y * W + x) * 4; return (x + 1 < W && df(i, i + 4) > 24) || (y + 1 < Hh && df(i, i + W * 4) > 24); };
        const colN = new Array(W).fill(0), rowN = new Array(Hh).fill(0);
        for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) if (isMap(x, y)) { colN[x]++; rowN[y]++; }
        const th = 4, xs = colN.map((n, i) => n > th ? i : -1).filter((i) => i >= 0), ys = rowN.map((n, i) => n > th ? i : -1).filter((i) => i >= 0);
        const box = xs.length ? { l: xs[0], r: xs[xs.length - 1], t: ys[0], b: ys[ys.length - 1] } : null;
        const ids = { sonar: '#sonar', fwd: '#fwd', attack: '#b-attack', jd: '#b-jd', cam: '#cam', timer: '#timer', home: '#home', band: '#band', score: '#hud' };
        const hits = [], R = {};
        for (const k in ids) { const e = document.querySelector(ids[k]); if (!e || getComputedStyle(e).display === 'none') continue; const r = e.getBoundingClientRect(); if (!r.width) continue;
          R[k] = [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)];
          if (box && r.left < box.r - 1 && box.l + 1 < r.right && r.top < box.b - 1 && box.t + 1 < r.bottom) hits.push(k); }
        return { box, hits, R, W, H: Hh, area: box ? +((box.r - box.l) * (box.b - box.t) / (W * Hh)).toFixed(3) : 0 };
      }, png);
      ok(`そら ${tag}（${kind}）：地図の 四角（${res.box && [res.box.l, res.box.t, res.box.r, res.box.b].join(',')}px・画面の ${Math.round(res.area * 100)}%）が ボタン・ソナー・帯・タイムに かからない`, res.box && res.hits.length === 0 && res.area > 0.12, res);
      fs.writeFileSync(path.join(SH, `e2e7_45sora_${kind}_${vp.width}x${vp.height}.png`), Buffer.from(png, 'base64'));
      await shot(p, `46sora_ui_${kind}_${vp.width}x${vp.height}`);
      // 画面の 大きさが かわると はかり直す
      if (kind === 'solo' && vp.width === 1280) {
        await clearLog(p);
        await p.setViewportSize({ width: 1024, height: 768 }); await sleep(600);
        const c2 = await logOf(p, 'World.setSafeArea'), sb = (await info(p)).safe;
        ok(`そら：画面の 大きさが かわると setSafeArea を よびなおす（top ${sa.top} → ${sb.top}）`, c2.length >= 1 && sb.top > sa.top, { sa, sb });
      }
      ok(`エラーなし（そら ${tag} ${kind}）`, errors.length === 0, errors);
      await context.close();
    }
  }
}

/* ---------- 18. 第7期の あたらしい ところ（コレクションカード・クリア回数・もどる・学習の 文字・シーカーの 絵・げんそ） ---------- */
const TIER_N = [0, 1, 9, 10, 19, 20, 30, 40, 50, 60, 70, 80, 90, 99, 100, 150];
const TIER_OF = (n) => (n <= 0 ? 0 : Math.min(11, Math.floor(n / 10) + 1));
const lum = (c) => { const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(c); if (!m) return null; const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(+m[1]) + 0.7152 * f(+m[2]) + 0.0722 * f(+m[3]); };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
async function v12Flow() {
  for (const vp of VPS) {
    const tag = vtag(vp);
    const { page: p, errors, context } = await open({ width: vp.width, height: vp.height }, { mobile: !!vp.mobile, touch: !!vp.mobile });
    await bootToTitle(p);
    // シーカーの 絵（タイトル・せってい）：キャタピラ（y=77 の 帯）が 体（楕円）の あとに かかれている
    const order = await p.evaluate(() => [document.querySelector('#tp-body svg'), document.querySelector('.swatch svg')].map((sv) => { if (!sv) return null; const h = sv.innerHTML; return { track: h.indexOf('y="77"'), body: h.indexOf('<ellipse cx="44"'), hat: h.indexOf('clip-path') }; }));
    ok(`シーカーの 絵 ${tag}：タイトル・せっていの 色えらびで キャタピラを 体の あと（いちばん 手前）に かく`, order.every((o) => o && o.track > o.body && o.track > o.hat && o.body >= 0), order);
    // コレクションカード：回数を 入れて 段と 色を しらべる
    await p.evaluate((T) => { const ids = MapGen.presets.filter((q) => q.kind === 'yoji').slice(0, T.length).map((q) => q.id), o = {}; ids.forEach((id, i) => { o[id] = T[i]; }); o.bad = 'x'; localStorage.setItem('pixy_clear_records', JSON.stringify(o)); }, TIER_N);
    await nav(p, 'はじめる'); await click(p, '.howcard[data-kind=solo]', 600);
    const tiers = await p.evaluate((n) => [...document.querySelectorAll('.mrow[data-kind=yoji] .card')].slice(0, n).map((c) => { const cs = getComputedStyle(c), k = c.querySelector('.kan'); return { tier: +c.dataset.tier, cls: c.className, bg: cs.backgroundColor, img: cs.backgroundImage.slice(0, 30), anim: cs.animationName, fg: getComputedStyle(k).color, badge: (c.querySelector('.clr') || {}).textContent || '' }; }), TIER_N.length);
    ok(`コレクションカード ${tag}：回数で 段が きまる（0,1,9,10,19,20,…,99,100,150 → ${tiers.map((t) => t.tier).join(',')}）・角に「★回数」（0回は なし）`, tiers.length === TIER_N.length && tiers.every((t, i) => t.tier === TIER_OF(TIER_N[i]) && t.badge === (TIER_N[i] ? '★' + TIER_N[i] : '')), tiers.map((t) => t.tier + t.badge));
    const want = { 0: 'rgb(255, 255, 255)', 1: 'rgb(255, 250, 205)', 2: 'rgb(255, 165, 0)', 3: 'rgb(255, 69, 0)' };
    const byTier = {}; tiers.forEach((t) => { byTier[t.tier] = t; });
    ok(`コレクションカード ${tag}：0回 白・1回〜 #fffacd・10回〜 #ffa500・20回〜 #ff4500`, [0, 1, 2, 3].every((k) => byTier[k].bg === want[k]), [0, 1, 2, 3].map((k) => byTier[k].bg));
    const g = (k) => byTier[k] && /^rgb\((\d+), (\d+), (\d+)\)$/.exec(byTier[k].bg);
    const hue = (k) => { const m = g(k); if (!m) return null; const [r, gg, b] = [+m[1], +m[2], +m[3]]; return { r, g: gg, b }; };
    const h4 = hue(4), h5 = hue(5), h6 = hue(6), h7 = hue(7);
    ok(`コレクションカード ${tag}：30回〜 黄緑・40回〜 緑・50回〜 青・60回〜 紫`, h4 && h4.g > h4.b && h4.r > 100 && h4.g > h4.r && h5.g > h5.r && h5.g > h5.b && h5.r < 100 && h6.b > h6.r && h6.b > h6.g && h7.r > h7.g && h7.b > h7.g && h7.b > 150, { h4, h5, h6, h7 });
    ok(`コレクションカード ${tag}：70回〜 銅・80回〜 銀・90回〜 金・100回〜 ダイヤは 光沢の グラデーション`, [8, 9, 10, 11].every((k) => /gradient/.test(byTier[k].img)), [8, 9, 10, 11].map((k) => byTier[k].img));
    ok(`コレクションカード ${tag}：ダイヤだけ ゆっくり うごく（holo）・ほかは うごかない`, byTier[11].anim === 'holo' && [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].every((k) => byTier[k].anim === 'none'), tiers.map((t) => t.anim));
    const cons = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => +contrast(byTier[k].fg, byTier[k].bg).toFixed(2));
    ok(`コレクションカード ${tag}：こい 背景でも 文字が 読める（文字と 背景の コントラスト ${cons.join('・')} ≥ 3）`, cons.every((c) => c >= 3), cons);
    // ダイヤの うごき：点滅しない（不透明度を かえない）・ゆっくり（8秒 以上）
    const holo = await p.evaluate(() => { const out = {}; for (const sh of document.styleSheets) { let rules; try { rules = sh.cssRules; } catch (e) { continue; } for (const r of rules) if (r.type === 7 && /^holo/.test(r.name)) out[r.name] = [...r.cssRules].map((k) => k.style.opacity).filter(Boolean); }
      const c = document.querySelector('.card.t11'); return { out, dur: [getComputedStyle(c).animationDuration, getComputedStyle(c, '::before').animationDuration] }; });
    ok(`コレクションカード ${tag}：ダイヤの 光は 点滅しない（不透明度を かえない）・ゆっくり（${holo.dur.join('・')}）`, Object.values(holo.out).every((a) => a.length === 0) && holo.dur.every((d) => parseFloat(d) >= 8), holo);
    // 字が カードから はみ出さない（★の 札も）
    const outC = await p.evaluate(() => { const bad = []; document.querySelectorAll('.mrow[data-kind=yoji] .card.tier').forEach((c, i) => { if (i > 16) return; const cb = c.getBoundingClientRect(); c.querySelectorAll('.kan,.yomi,.clr').forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && (b.left < cb.left - 0.5 || b.right > cb.right + 0.5 || b.top < cb.top - 0.5 || b.bottom > cb.bottom + 0.5)) bad.push(c.dataset.id + ':' + e.className); }); }); return bad; });
    ok(`コレクションカード ${tag}：字と ★の 札が カードの 中`, outC.length === 0, outC);
    await fontCheck(p, `コレクションカード ${tag}`);
    await p.evaluate(() => { const r = document.querySelector('.mrow.on'); r.scrollLeft = r.querySelectorAll('.card')[8].offsetLeft; }); await sleep(400);
    await shot(p, '50cards_tiers_' + vp.width + 'x' + vp.height);
    // げんそ の タブ（1まい）
    await click(p, '.mtab[data-tab=genso]', 300);
    const gs = await p.evaluate(() => { const r = document.querySelector('.mrow.on'); return { k: r.dataset.kind, n: r.querySelectorAll('.card').length, id: (r.querySelector('.card') || {}).dataset && r.querySelector('.card').dataset.id, tab: document.querySelector('.mtab.on span').textContent }; });
    ok(`げんそ ${tag}：タブ「げんそ」に 周期表の カード 1まい（${gs.id}）`, gs.k === 'genso' && gs.n === 1 && gs.id === 'genso-shuki' && gs.tab === 'げんそ', gs);
    // 1かいで しゅっぱつ → ロード画面（学習の 文字）→ カウントダウン（学習の 文字）→ GO! で きえる
    await click(p, '.mtab[data-tab=kotowaza]', 300);
    await click(p, '.rounds button[data-n="1"]', 200);
    const pid = await p.evaluate(() => document.querySelector('.mrow.on .card').dataset.id);
    await click(p, '.mrow.on .card', 1500);
    const pr = await p.evaluate((id) => MapGen.presets.find((q) => q.id === id), pid);
    await click(p, '#nav [data-nav="しゅっぱつ！"]', 250);
    const ld = await p.evaluate(() => { const l = document.getElementById('load-learn'), st = document.getElementById('stage').getBoundingClientRect(), b = l.getBoundingClientRect(), cq = Math.min(st.width, st.height) / 100;
      return { on: getComputedStyle(document.getElementById('loadscr')).display === 'flex', t: l.querySelector('.lc-t').textContent, y: l.querySelector('.lc-y').textContent, m: l.querySelector('.lc-m').textContent,
        tfs: +(parseFloat(getComputedStyle(l.querySelector('.lc-t')).fontSize) / cq).toFixed(1), cx: +(((b.left + b.right) / 2 - st.left) / cq).toFixed(1), cy: +(((b.top + b.bottom) / 2 - st.top) / cq).toFixed(1), sw: +(st.width / cq).toFixed(1), state: document.body.dataset.state,
        over: [...l.querySelectorAll('.lc-t,.lc-y,.lc-m')].filter((e) => e.scrollWidth > e.clientWidth + 1).length }; });
    ok(`ロード画面 ${tag}：まん中に 文字「${ld.t}」（${ld.tfs}cqmin）・よみ・意味を 大きく`, ld.on && ld.t.replace(/\s/g, '') === pr.title.replace(/\s/g, '') && ld.y === pr.reading && ld.m.replace(/\s/g, '') === pr.meaning.replace(/\s/g, '') && ld.tfs >= 6 && Math.abs(ld.cx - ld.sw / 2) < 2 && Math.abs(ld.cy - 50) < 12 && ld.over === 0 && ld.state === 'setting', ld);
    await shot(p, '51loading_' + vp.width + 'x' + vp.height);
    await sleep(600);
    ok(`ロード画面 ${tag}：すぐには きえない（0.85秒 たっても まだ 出ている。点滅のように ぱっと きえない）`, await p.evaluate(() => document.body.classList.contains('loadingplay')));
    await waitFor(async () => (await st(p)) === 'play', 6000); await sleep(400);
    const cd = await p.evaluate(() => { const l = document.getElementById('play-learn'); return { pre: document.body.classList.contains('prestart'), vis: getComputedStyle(l).visibility, t: l.querySelector('.lc-t').textContent, counting: document.body.classList.contains('counting') }; });
    ok(`カウントダウン ${tag}：学習の 文字を まん中の 下に 大きく 出す`, cd.pre && cd.vis === 'visible' && cd.t.replace(/\s/g, '') === pr.title.replace(/\s/g, '') && cd.counting, cd);
    await shot(p, '52countdown_learn_' + vp.width + 'x' + vp.height);
    // 上の 学習の 欄
    const bd = await p.evaluate(() => ({ t: document.getElementById('bd-t').textContent, y: document.getElementById('bd-y').textContent, m: document.getElementById('bd-m').textContent, lines: document.querySelectorAll('#bd-m span').length }));
    ok(`上の 欄 ${tag}：左上「${bd.t}」・左下「${bd.y}」・右に 意味（${bd.lines}行）`, bd.t === pr.title && bd.y === pr.reading && bd.m.replace(/\s/g, '') === pr.meaning.replace(/\s/g, '') && bd.lines >= 1 && bd.lines <= 2, bd);
    await waitFor(async () => (await info(p)).phase === 'run', 8000); await sleep(800);
    ok(`カウントダウン ${tag}：GO! で 学習の カードは きえる`, await p.evaluate(() => !document.body.classList.contains('prestart') && getComputedStyle(document.getElementById('play-learn')).visibility === 'hidden'));
    // もどる（上 30%）・すすむ（下 70%）
    const geo = await p.evaluate(() => { const st = document.getElementById('stage').getBoundingClientRect(), cq = Math.min(st.width, st.height) / 100, R = (id) => document.getElementById(id).getBoundingClientRect(), f = R('fwd'), b = R('b-back'), w = R('b-fwd');
      return { outer: +(f.width / cq).toFixed(2), back: +(b.height / f.height).toFixed(3), fwd: +(w.height / f.height).toFixed(3), bTop: Math.abs(b.top - f.top) < 1, wBot: Math.abs(w.bottom - f.bottom) < 1, sep: parseFloat(getComputedStyle(document.getElementById('b-fwd')).borderTopWidth) / cq,
        txt: [document.querySelector('#b-back span').textContent, document.querySelector('#b-fwd span').textContent], fit: ['b-back', 'b-fwd'].every((id) => { const s = document.querySelector('#' + id + ' span'), r = s.getBoundingClientRect(), c = R('fwd'); const cx = (c.left + c.right) / 2, cy = (c.top + c.bottom) / 2, rad = c.width / 2; return [[r.left, r.top], [r.right, r.top], [r.left, r.bottom], [r.right, r.bottom]].every(([x, y]) => Math.hypot(x - cx, y - cy) <= rad + 1); }) }; });
    ok(`もどる／すすむ ${tag}：外形 ${geo.outer}cqmin（v11 と おなじ 32.4）・上 ${(geo.back * 100).toFixed(0)}%「もどる」・下 ${(geo.fwd * 100).toFixed(0)}%「すすむ」・区切り ${geo.sep.toFixed(2)}cqmin・字は 丸の 中`, Math.abs(geo.outer - 32.4) < 0.3 && Math.abs(geo.back - 0.3) < 0.01 && Math.abs(geo.fwd - 0.7) < 0.01 && geo.bTop && geo.wBot && geo.sep >= 0.5 && geo.txt.join() === 'もどる,すすむ' && geo.fit, geo);
    await clearLog(p);
    const bb = await (await p.$('#b-back')).boundingBox();
    await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height * 0.6); await p.mouse.down(); await sleep(400);
    const mid = await logOf(p, 'World.press');
    await p.mouse.up(); await sleep(200);
    const pb = await logOf(p, 'World.press');
    ok(`もどる ${tag}：上を 押している 間 World.press('back', true)・はなすと false`, mid.length === 1 && mid[0][1] === 'back' && mid[0][2] === true && pb.length === 2 && pb[1][1] === 'back' && pb[1][2] === false, pb);
    await clearLog(p);
    const fb = await (await p.$('#b-fwd')).boundingBox();
    await p.mouse.move(fb.x + fb.width / 2, fb.y + fb.height * 0.5); await p.mouse.down(); await sleep(300); await p.mouse.up(); await sleep(200);
    const pf = await logOf(p, 'World.press');
    ok(`すすむ ${tag}：下を 押すと World.press('fwd')（もどる では ない）`, pf.length === 2 && pf.every((l) => l[1] === 'fwd'), pf);
    await clearLog(p);
    await p.keyboard.down('ArrowDown'); await sleep(200); await p.keyboard.up('ArrowDown'); await sleep(150);
    const pk = await logOf(p, 'World.press');
    ok(`もどる ${tag}：キーボードの ↓ も もどる`, pk.length === 2 && pk[0][1] === 'back' && pk[0][2] === true && pk[1][2] === false, pk);
    // ふつうに おわる（ゲット → 結果）→ クリア回数 +1・結果に 学習の 文字
    const before = await p.evaluate((id) => (JSON.parse(localStorage.getItem('pixy_clear_records') || '{}')[id] || 0), pid);
    await p.evaluate(() => App._gemHit(0, 0));
    await waitFor(async () => (await st(p)) === 'ending', 8000); await sleep(700);
    const after = await p.evaluate((id) => (JSON.parse(localStorage.getItem('pixy_clear_records') || '{}')[id] || 0), pid);
    ok(`クリア回数 ${tag}：地図が さいごまで おわると pixy_clear_records の その 見本が +1（${before} → ${after}）`, after === before + 1, { before, after });
    const en = await p.evaluate(() => { const st = document.getElementById('stage').getBoundingClientRect(), cq = Math.min(st.width, st.height) / 100, l = document.getElementById('end-learn'), R = (e) => e.getBoundingClientRect(), hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const lb = R(l), others = { left: R(document.querySelector('.endleft')), home: R(document.getElementById('home')), pic: R(document.getElementById('end-pic')) };
      [...document.querySelectorAll('#nav .nbtn')].forEach((b, i) => { others['nav' + i] = R(b); });
      [...document.querySelectorAll('.endleft > *')].forEach((e, i) => { others['left' + i] = R(e); });
      return { on: getComputedStyle(l).display !== 'none', t: l.querySelector('.lc-t').textContent, m: l.querySelector('.lc-m').textContent, tfs: +(parseFloat(getComputedStyle(l.querySelector('.lc-t')).fontSize) / cq).toFixed(1), mfs: +(parseFloat(getComputedStyle(l.querySelector('.lc-m')).fontSize) / cq).toFixed(1),
        hits: Object.keys(others).filter((k) => others[k].width && hit(lb, others[k])), inStage: lb.left >= st.left && lb.right <= st.right && lb.top >= st.top && lb.bottom <= st.bottom, over: [...l.querySelectorAll('.lc-t,.lc-y,.lc-m')].filter((e) => e.scrollWidth > e.clientWidth + 1).length }; });
    ok(`結果 ${tag}：学習の 文字（${en.t}・${en.tfs}cqmin／意味 ${en.mfs}cqmin）を 大きく・けっかの 文字・ちずの 絵・ボタン・ホームに 重ならない`, en.on && en.t.replace(/\s/g, '') === pr.title.replace(/\s/g, '') && en.m.length > 0 && en.tfs >= 6 && en.mfs >= 3.4 && en.hits.length === 0 && en.inStage && en.over === 0, en);
    await endingCheck(p, `結果（学習の 文字） ${tag}`);
    await fontCheck(p, `結果（学習の 文字） ${tag}`); await wordCheck(p, `結果 ${tag}`);
    await shot(p, '53ending_learn_' + vp.width + 'x' + vp.height);
    // もういちど → カードに 回数が 出る
    await nav(p, 'もういちど', 600);
    const badge = await p.evaluate((id) => { const c = document.querySelector(`.card[data-id="${id}"]`); return c && (c.querySelector('.clr') || {}).textContent; }, pid);
    ok(`クリア回数 ${tag}：ちずえらびに もどると カードの 角に「★${after}」`, badge === '★' + after, badge);
    // とちゅうで ホーム → はい：数えない
    await click(p, `.mrow.on .card[data-id="${pid}"]`, 1500);
    await nav(p, 'しゅっぱつ！', 300);
    await waitFor(async () => (await info(p)).phase === 'run', 8000);
    await click(p, '#home'); await click(p, '#m-yes', 600);
    const after2 = await p.evaluate((id) => (JSON.parse(localStorage.getItem('pixy_clear_records') || '{}')[id] || 0), pid);
    ok(`クリア回数 ${tag}：とちゅうで ホームで やめたときは 数えない（${after} のまま）`, after2 === after, after2);
    // きろくを けす（確認つき）：pixy_clear_records も きえる
    await gear(p, 500);
    const hint0 = await txt(p, '#hint-record');
    await click(p, '#reset-rec', 300);
    const mt = await txt(p, '#m-title');
    await click(p, '#m-no', 300);
    const kept = await p.evaluate(() => !!localStorage.getItem('pixy_clear_records'));
    await click(p, '#reset-rec', 300); await click(p, '#m-yes', 400);
    const gone = await p.evaluate(() => localStorage.getItem('pixy_clear_records'));
    ok(`きろくを けす ${tag}：確認「${mt}」・やめると のこる・けすと pixy_clear_records も きえる（${hint0} → ${await txt(p, '#hint-record')}）`, /けしますか/.test(mt) && kept && gone === null && /★0/.test(await txt(p, '#hint-record')), { mt, kept, gone });
    ok(`エラーなし（第7期 ${tag}）`, errors.length === 0, errors);
    await context.close();
  }
  // よみこんだ え は 数えない（1280×720）
  {
    const { page: p, errors, context } = await open();
    await bootToTitle(p);
    await nav(p, 'はじめる'); await click(p, '.howcard[data-kind=solo]', 500);
    await click(p, '.rounds button[data-n="1"]', 200);
    const png = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#000'; g.fillRect(10, 10, 44, 12); g.fillRect(26, 10, 12, 44); return c.toDataURL('image/png').split(',')[1]; });
    await (await p.$('.card.file input[type=file]')).setInputFiles({ name: 't.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await waitFor(async () => p.evaluate(() => !!document.querySelector('#nav [data-nav="しゅっぱつ！"]')), 8000);
    await nav(p, 'しゅっぱつ！', 300);
    await waitFor(async () => (await info(p)).phase === 'run', 8000);
    const noBand = await p.evaluate(() => document.body.classList.contains('noband') && getComputedStyle(document.getElementById('band')).display === 'none');
    await p.evaluate(() => App._gemHit(0, 0));
    await waitFor(async () => (await st(p)) === 'ending', 8000); await sleep(500);
    const rec = await p.evaluate(() => localStorage.getItem('pixy_clear_records'));
    ok('よみこんだ え：上の 学習の 欄は 出さない・クリア回数は 数えない・結果は ちずの 絵と 名前（学習の カードなし）', noBand && (rec === null || rec === '{}') && await p.evaluate(() => !document.getElementById('ending').classList.contains('haslearn')), { noBand, rec });
    ok('エラーなし（よみこんだ え）', errors.length === 0, errors);
    await context.close();
  }
  // 動きを減らす 設定：ダイヤの カード・ゲットの 宝石が 止まる
  {
    const { page: p, context } = await open({ width: 1280, height: 720 });
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await p.evaluate(() => { const id = MapGen.presets[0].id; localStorage.setItem('pixy_clear_records', JSON.stringify({ [id]: 120 })); });
    await bootToTitle(p);
    await nav(p, 'はじめる'); await click(p, '.howcard[data-kind=solo]', 500);
    const a = await p.evaluate(() => { const c = document.querySelector('.card.t11'); return c ? [getComputedStyle(c).animationName, getComputedStyle(c, '::before').animationName, getComputedStyle(document.getElementById('ann-gem')).animationName] : null; });
    ok('動きを減らす 設定：ダイヤの カードと ゲットの 宝石の うごきを 止める', a && a.every((x) => x === 'none'), a);
    await context.close();
  }
  // ゲットの 宝石：くりかえす うごきに 点滅が ない（不透明度の 変化 0.5 未満・周期 2秒 以上）
  {
    const { page: p, context } = await open();
    const fl = await p.evaluate(() => { const bad = []; for (const sh of document.styleSheets) { let rules; try { rules = sh.cssRules; } catch (e) { continue; } for (const r of rules) if (r.type === 7 && /^annGem(Sway|Glow)$/.test(r.name)) { const ops = [...r.cssRules].map((k) => k.style.opacity).filter((o) => o !== '').map(Number); if (ops.length && Math.max(...ops) - Math.min(...ops) >= 0.5) bad.push(r.name); } }
      const cs = getComputedStyle(document.getElementById('ann-gem')); return { bad, dur: cs.animationDuration, names: cs.animationName }; });
    ok(`ゲットの 宝石：ぽんと 出て ゆっくり ゆれる・光る（${fl.names}・${fl.dur}）、点滅なし`, fl.bad.length === 0 && /annGemPop/.test(fl.names) && /annGemSway/.test(fl.names) && fl.dur.split(',').slice(1).every((d) => parseFloat(d) >= 2), fl);
    await context.close();
  }
  // 意味の 2行わけ：文の 区切り（。）・読点・空白で 自然に
  {
    const { page: p, context } = await open();
    await bootToTitle(p);
    const ml = await p.evaluate(() => MapGen.presets.map((q) => ({ id: q.id, m: q.meaning, l: App._learnLines(q.meaning || '') })));
    const bad = ml.filter((x) => x.l.length > 2 || x.l.some((s) => !s) || x.l.join('').replace(/\s/g, '') !== String(x.m || '').replace(/\s/g, ''));
    const mid = ml.filter((x) => { if (x.l.length !== 2 || !/[\s。、！？]/.test(String(x.m).trim().slice(1, -1))) return false; const raw = String(x.m).trim(), at = raw.lastIndexOf(x.l[1]); return !(/[。、！？!?，,]$/.test(x.l[0]) || /\s/.test(raw.charAt(at - 1))); });
    ok(`意味の 2行わけ：${ml.length}この 見本 すべて 2行まで・文字が かけない`, bad.length === 0, bad.slice(0, 3));
    ok(`意味の 2行わけ：区切り（。・、・空白）の ある 意味は ことばの 途中で わけない`, mid.length === 0, mid.slice(0, 3));
    await context.close();
  }
}

(async () => {
  try {
    if (!ONLY || ONLY === 'static') staticChecks();
    if (!ONLY || ONLY === 'solo') await soloFlow();
    if (!ONLY || ONLY === 'cpu') await cpuRace();
    if (!ONLY || ONLY === 'count') await cpuCount();
    if (!ONLY || ONLY === 'modal') await modalBoot();
    if (!ONLY || ONLY === 'overlap') await overlap();
    if (!ONLY || ONLY === 'net') await netFlow();
    if (!ONLY || ONLY === 'net' || ONLY === 'leave') await netLeave();
    if (!ONLY || ONLY === 'settings') await settingsFlow();
    if (!ONLY || ONLY === 'title') await titleFlow();
    if (!ONLY || ONLY === 'pick') await pickFlow();
    if (!ONLY || ONLY === 'cam' || ONLY === 'overgem') await overGemFlow();
    if (!ONLY || ONLY === 'swipe') await swipeFlow();
    if (!ONLY || ONLY === 'series') await seriesFlow();
    if (!ONLY || ONLY === 'netseries' || ONLY === 'net') await netSeries();
    if (!ONLY || ONLY === 'safe') await safeFlow();
    if (!ONLY || ONLY === 'v12') await v12Flow();
  } catch (e) { ok('例外なく終わる', false, e.stack); }
  if (browser) await browser.close();
  if (server) server.close();
  console.log(results.join('\n'));
  const ng = results.filter((r) => r.startsWith('NG')).length;
  console.log(`\n${results.length - ng} / ${results.length} OK`);
  process.exit(ng ? 1 : 0);
})();
