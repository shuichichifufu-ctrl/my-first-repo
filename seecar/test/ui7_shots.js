// v12 UI の画面写真（第7期）：タイトル・せってい（はやい を えらんだ）・ちずえらび（コレクションカード 0/1/10/…/100 回の 段）・連戦の 枠・
// ロード画面・プレイ（カウントダウンの 学習の 文字・上の 欄・もどる／すすむ）・宝石の ゲット・結果
// を 16:9（1280×720）・4:3（1024×768）・19.5:9 の スマホ横（844×390）で。
// 使い方: node ui7_shots.js [file.html]   → test/shots/v12/
const path = require('path');
const fs = require('fs');
const { openPage } = require('./harness.js');
const FILE = process.argv[2] || path.join(__dirname, '..', 'dist', 'seecar_v12.html');
const SH = path.join(__dirname, 'shots', 'v12');
fs.mkdirSync(SH, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const VPS = [{ width: 1280, height: 720, tag: '169' }, { width: 1024, height: 768, tag: '43' }, { width: 844, height: 390, tag: '195', mobile: true }];
const ONLYVP = process.env.VP || '';
const TIER_N = [0, 1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
async function waitFor(fn, ms = 10000) { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(100); } return false; }
(async () => {
  let browser = null;
  for (const vp of VPS) {
    if (ONLYVP && vp.tag !== ONLYVP) continue;
    const o = await openPage(FILE, { viewport: { width: vp.width, height: vp.height }, browser, touch: !!vp.mobile, mobile: !!vp.mobile });
    browser = o.browser; const p = o.page;
    const S = (n) => p.screenshot({ path: path.join(SH, `${n}_${vp.tag}.png`) });
    const info = () => p.evaluate(() => App._info());
    const st = () => p.evaluate(() => document.body.dataset.state);
    const nav = async (label, ms = 400) => { await p.click(`#nav [data-nav="${label}"]`, { force: true }); await sleep(ms); };
    await p.waitForFunction(() => !document.getElementById('bootbtn').disabled, null, { timeout: 10000 });
    await p.click('#bootbtn', { force: true }); await sleep(1800);
    await S('title');
    await p.click('#gear', { force: true }); await sleep(600);
    await p.click('.seg button[data-set=speed][data-val=fast]', { force: true }); await sleep(400);
    await S('settings_fast');
    await p.click('#back', { force: true }); await sleep(400);
    // クリア回数を 入れる（よじじゅくご の はじめの 12まいに 0,1,10,…,100）
    await p.evaluate((T) => {
      const ids = MapGen.presets.filter((q) => q.kind === 'yoji').slice(0, T.length).map((q) => q.id), o = {};
      ids.forEach((id, i) => { if (T[i]) o[id] = T[i]; });
      localStorage.setItem('pixy_clear_records', JSON.stringify(o));
    }, TIER_N);
    await nav('はじめる');
    await p.click('.howcard[data-kind=solo]', { force: true }); await sleep(700);
    await p.click('.rounds button[data-n="1"]', { force: true }); await sleep(300);
    for (let k = 0; k < 4; k++) {
      await p.evaluate((k) => { const r = document.querySelector('.mrow.on'); const c = r.querySelectorAll('.card')[k * 3]; r.scrollLeft = c ? c.offsetLeft - 8 : 0; }, k);
      await sleep(500);
      await S(`pick_tiers${k}`);
    }
    // カードの 段の 一覧（12まいを 並べた 写真。列を 折り返して 全部 見せる：写真用）
    await p.evaluate(() => { const r = document.querySelector('.mrow.on'); r.style.flexWrap = 'wrap'; r.style.overflow = 'visible'; r.style.height = 'auto'; r.style.inset = 'auto'; r.style.position = 'relative'; r.querySelectorAll('.card').forEach((c, i) => { c.style.height = '26cqmin'; if (i >= 12) c.style.display = 'none'; }); document.querySelector('.mrows').style.overflow = 'visible'; document.querySelector('.mrows').style.zIndex = 60; document.querySelector('.mrows').style.background = '#cfeefb'; });
    await sleep(300);
    const g = await p.$('.mrows'); if (g) await g.screenshot({ path: path.join(SH, `cards_all_${vp.tag}.png`) });
    await p.reload(); await p.waitForFunction(() => !document.getElementById('bootbtn').disabled, null, { timeout: 10000 });
    await p.click('#bootbtn', { force: true }); await sleep(600);
    await nav('はじめる');
    await p.click('.howcard[data-kind=solo]', { force: true }); await sleep(700);
    // げんそ タブ
    const gt = await p.$('.mtab[data-tab=genso]'); if (gt) { await gt.click({ force: true }); await sleep(400); await S('pick_genso'); }
    await p.click('.mtab[data-tab=kotowaza]', { force: true }); await sleep(300);
    // 連戦の 枠：5かい（2つ えらぶ）・10かい
    await p.click('.rounds button[data-n="5"]', { force: true }); await sleep(300);
    const cs = await p.$$('.mrow.on .card');
    await cs[0].click({ force: true }); await sleep(300); await cs[2].click({ force: true }); await sleep(300);
    await S('series_slots5');
    await p.click('.rounds button[data-n="10"]', { force: true }); await sleep(300);
    await S('series_slots10');
    await p.click('.rounds button[data-n="3"]', { force: true }); await sleep(300);
    await nav('しゅっぱつ！', 300);
    await S('loading');
    await waitFor(async () => (await st()) === 'play', 6000); await sleep(1300);
    await S('play_countdown');
    await waitFor(async () => (await info()).phase === 'run', 9000); await sleep(1500);
    await S('play_hud');
    await p.evaluate(() => App._gemHit(0, 0)); await sleep(1100);
    await S('ann_gem');
    await waitFor(async () => (await st()) === 'ending', 9000); await sleep(1000);
    await S('result');
    console.log(vp.tag, o.errors);
    await o.context.close();
  }
  // どっちが おおい？（宝石の ゲット・結果）16:9
  {
    const vp = VPS[0];
    if (!ONLYVP || ONLYVP === vp.tag) {
      const o = await openPage(FILE, { viewport: { width: vp.width, height: vp.height }, browser });
      browser = o.browser; const p = o.page;
      const info = () => p.evaluate(() => App._info());
      const nav = async (label, ms = 400) => { await p.click(`#nav [data-nav="${label}"]`, { force: true }); await sleep(ms); };
      await p.waitForFunction(() => !document.getElementById('bootbtn').disabled, null, { timeout: 10000 });
      await p.click('#bootbtn', { force: true }); await sleep(600);
      await nav('はじめる');
      await p.click('.howcard[data-kind=count]', { force: true }); await sleep(300);
      await p.click('[data-who=cpu]', { force: true }); await sleep(300);
      await p.click('.lvcard[data-level=normal]', { force: true }); await sleep(500);
      await p.click('.rounds button[data-n="1"]', { force: true }); await sleep(300);
      await p.click('.mtab[data-tab=rekishi]', { force: true }); await sleep(300);
      await p.click('.mrow.on .card', { force: true }); await sleep(1500);
      await nav('しゅっぱつ！', 300);
      await waitFor(async () => (await info()).phase === 'run', 12000); await sleep(800);
      await p.screenshot({ path: path.join(SH, `play_count_169.png`) });
      await p.evaluate(() => App._gemHit(1, 3)); await sleep(1000);
      await p.screenshot({ path: path.join(SH, `ann_gem_count_169.png`) });
      await sleep(3200);
      await p.evaluate(() => App._finish()); await sleep(2200);
      await p.screenshot({ path: path.join(SH, `result_count_169.png`) });
      console.log('count', o.errors);
      await o.context.close();
    }
  }
  await browser.close();
  process.exit(0);
})();
