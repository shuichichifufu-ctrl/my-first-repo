// v11 UI の画面写真（deviceScaleFactor 1）：タイトル・せってい・ちずえらび（れきし・5かい）・プレイ（おいかけ・そら）・連戦の けっか・ごうけい
// を 16:9（1280×720）・4:3（1024×768）・19.5:9 の スマホ横（844×390）で。
// 使い方: node ui6_shots.js [file.html]   → test/shots/v11/
const path = require('path');
const fs = require('fs');
const { openPage } = require('./harness.js');
const FILE = process.argv[2] || path.join(__dirname, '..', 'dist', 'seecar_v11.html');
const SH = path.join(__dirname, 'shots', 'v11');
fs.mkdirSync(SH, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const VPS = [{ width: 1280, height: 720, tag: '169' }, { width: 1024, height: 768, tag: '43' }, { width: 844, height: 390, tag: '195', mobile: true }];
async function waitFor(fn, ms = 10000) { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(100); } return false; }
(async () => {
  let browser = null;
  for (const vp of VPS) {
    const o = await openPage(FILE, { viewport: { width: vp.width, height: vp.height }, browser, touch: !!vp.mobile, mobile: !!vp.mobile });
    browser = o.browser; const p = o.page;
    const info = () => p.evaluate(() => App._info());
    const st = () => p.evaluate(() => document.body.dataset.state);
    const nav = async (label, ms = 400) => { await p.click(`#nav [data-nav="${label}"]`, { force: true }); await sleep(ms); };
    await p.waitForFunction(() => !document.getElementById('bootbtn').disabled, null, { timeout: 10000 });
    await p.click('#bootbtn', { force: true }); await sleep(1800); // ロゴが ぽよんと 出おわるまで
    await p.screenshot({ path: path.join(SH, `title_${vp.tag}.png`) });
    await p.click('#gear', { force: true }); await sleep(600);
    await p.screenshot({ path: path.join(SH, `settings_${vp.tag}.png`) });
    await p.click('#back', { force: true }); await sleep(400);
    // ひとりで れんしゅう：れきしの タブ・5かい
    await nav('はじめる');
    await p.click('.howcard[data-kind=solo]', { force: true }); await sleep(600);
    const rk = await p.$('.mtab[data-tab=rekishi]'); if (rk) { await rk.click({ force: true }); await sleep(400); }
    await p.click('.rounds button[data-n="5"]', { force: true }); await sleep(300);
    await p.click('.mrow.on .card', { force: true }); await sleep(1800);
    await p.screenshot({ path: path.join(SH, `pick_rekishi5_${vp.tag}.png`) });
    // 3かいに して しゅっぱつ（ごうけいまで）
    await p.click('.rounds button[data-n="3"]', { force: true }); await sleep(300);
    await nav('しゅっぱつ！', 600);
    await waitFor(async () => (await info()).phase === 'run', 9000); await sleep(900);
    await p.screenshot({ path: path.join(SH, `play_chase_${vp.tag}.png`) });
    // そら（視点ボタンを そらに なるまで）
    for (let k = 0; k < 4; k++) { const t = await p.evaluate(() => document.getElementById('cam-label').textContent); if (t === 'そら') break; await p.click('#cam', { force: true }); await sleep(700); }
    await sleep(1200);
    await p.screenshot({ path: path.join(SH, `play_sora_${vp.tag}.png`) });
    for (let r = 0; r < 3; r++) {
      if (r > 0) { await waitFor(async () => (await info()).phase === 'run', 9000); await sleep(300); }
      await p.evaluate(() => App._gemHit(0, 0));
      await waitFor(async () => (await st()) === 'ending', 9000); await sleep(900);
      if (r === 0) await p.screenshot({ path: path.join(SH, `ending_series_${vp.tag}.png`) });
      if (r < 2) await nav(`つぎへ（${r + 2}/3）`, 600);
    }
    await nav('ごうけいを みる', 1200);
    await p.screenshot({ path: path.join(SH, `total_solo_${vp.tag}.png`) });
    console.log(vp.tag, o.errors);
    await o.context.close();
  }
  // コンピューターと どっちが おおい？ 5かい：ごうけい（16:9 と スマホ）
  for (const vp of [VPS[0], VPS[2]]) {
    const o = await openPage(FILE, { viewport: { width: vp.width, height: vp.height }, browser, touch: !!vp.mobile, mobile: !!vp.mobile });
    const p = o.page;
    const info = () => p.evaluate(() => App._info());
    const st = () => p.evaluate(() => document.body.dataset.state);
    const nav = async (label, ms = 400) => { await p.click(`#nav [data-nav="${label}"]`, { force: true }); await sleep(ms); };
    await p.waitForFunction(() => !document.getElementById('bootbtn').disabled, null, { timeout: 10000 });
    await p.click('#bootbtn', { force: true }); await sleep(600);
    await nav('はじめる');
    await p.click('.howcard[data-kind=count]', { force: true }); await sleep(300);
    await p.click('[data-who=cpu]', { force: true }); await sleep(300);
    await p.click('.lvcard[data-level=normal]', { force: true }); await sleep(500);
    await p.click('.rounds button[data-n="5"]', { force: true }); await sleep(300);
    await p.click('#m-random', { force: true }); await sleep(2200);
    await nav('しゅっぱつ！', 600);
    for (let r = 0; r < 5; r++) {
      await waitFor(async () => (await info()).phase === 'run', 9000); await sleep(300);
      if (r === 0) await p.screenshot({ path: path.join(SH, `play_count_${vp.tag}.png`) });
      await p.evaluate((r) => { App._gemHit(r % 2 === 0 ? 0 : 1, 0); }, r);
      await sleep(4200);
      await p.evaluate(() => App._finish());
      await waitFor(async () => (await st()) === 'ending', 9000); await sleep(700);
      if (r < 4) await nav(`つぎへ（${r + 2}/5）`, 600);
    }
    await nav('ごうけいを みる', 1200);
    await p.screenshot({ path: path.join(SH, `total_count_${vp.tag}.png`) });
    console.log('count', vp.tag, o.errors);
    await o.context.close();
  }
  await browser.close();
  process.exit(0);
})();
