// Sfx（第6期）の自動検査。node sfx6_test.js [書き出し先フォルダ]
// ・新しい3曲（wakuwaku/kakkoii/shissou）と PLAY_TRACKS（7曲の順）。テンポの範囲
// ・7曲と title・古い名前 play1〜3 がそれぞれ鳴る／すばやい切り替え（クロスフェード）／同じ名前なら続ける
// ・各曲を OfflineAudioContext で1周書き出し、sfx5_test と同じ測り方（RMS・K特性）で大きさをそろえる
// ・NaN なし・音割れなし・5kHz より上の割合（耳に痛い音の目安）・ベース帯（150〜700Hz）の目安
const path = require('path');
const fs = require('fs');
const HARNESS = 'C:/Users/s9h0u/.claude/my-first-repo/seecar/test/harness.js';
const { openPage, stopStatic } = require(HARNESS);
const { chromium } = require('module').createRequire(HARNESS)('playwright');

const OUT = process.argv[2] || path.join(__dirname, 'shots', 'audio6');
const results = [];
function check(name, ok, info) { results.push({ name, ok: !!ok, info }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (info !== undefined ? '  ' + JSON.stringify(info) : '')); }

const SEVEN = ['wakuwaku', 'genki', 'kakkoii', 'shissou', 'yukai', 'nonbiri', 'iyashi'];
const OLD4 = ['genki', 'yukai', 'nonbiri', 'iyashi'];

(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome', headless: false,
    args: ['--headless=new', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
  const { page, errors } = await openPage('C:/Users/s9h0u/.claude/my-first-repo/seecar/test/sfx6_test.html', { browser });
  const ev = (fn, arg) => page.evaluate(fn, arg);

  // 0) 公開の形
  const api = await ev(() => ({
    pt: Sfx.PLAY_TRACKS,
    tracks: Sfx.TRACKS.map((t) => ({ n: t.name, loop: t.loop, bars: Math.max(...t.parts.map((p) => (Array.isArray(p.notes) ? p.notes.length : 1))), tempo: t.tempo, per: (t.beatsPerBar || 4) * (t.stepsPerBeat || 2) }))
  }));
  const wantPT = [{ name: 'wakuwaku', label: 'わくわく' }, { name: 'genki', label: 'げんき' }, { name: 'kakkoii', label: 'かっこいい' }, { name: 'shissou', label: 'しっそう' },
    { name: 'yukai', label: 'ゆかい' }, { name: 'nonbiri', label: 'のんびり' }, { name: 'iyashi', label: 'いやし' }];
  check('PLAY_TRACKS は7曲でこの順（先頭 wakuwaku が既定）', JSON.stringify(api.pt) === JSON.stringify(wantPT), api.pt);
  const byName = Object.fromEntries(api.tracks.map((t) => [t.n, t]));
  check('7曲と title・play1〜3 が TRACKS にあり、ループで16小節以上', SEVEN.concat(['title', 'play1', 'play2', 'play3']).every((n) => byName[n] && byName[n].loop && byName[n].bars >= 16),
    ['wakuwaku', 'kakkoii', 'shissou'].map((n) => byName[n]));
  check('テンポ：wakuwaku 120〜132 / kakkoii 124〜128 / shissou 150〜170',
    byName.wakuwaku.tempo >= 120 && byName.wakuwaku.tempo <= 132 && byName.kakkoii.tempo >= 124 && byName.kakkoii.tempo <= 128 && byName.shissou.tempo >= 150 && byName.shissou.tempo <= 170,
    [byName.wakuwaku.tempo, byName.kakkoii.tempo, byName.shissou.tempo]);

  // 譜面の小節のマス数と、読めない音名・打楽器名がないこと
  const bars = await ev(() => {
    const bad = [];
    const drumOk = /^(k|s|h|t|r|K|c|o|z)$/, noteOk = /^[A-G][#b]?-?\d$/;
    Sfx.TRACKS.forEach((t) => {
      const per = (t.beatsPerBar || 4) * (t.stepsPerBeat || 2);
      t.parts.forEach((p, pi) => (Array.isArray(p.notes) ? p.notes : [p.notes]).forEach((b, bi) => {
        if (typeof b !== 'string') { bad.push(t.name + ' part' + pi + ' bar' + (bi + 1) + ': not string'); return; }
        const toks = b.trim().split(/\s+/);
        const last = bi === p.notes.length - 1;
        if (toks.length !== per && !(t.loop === false && last && toks.length < per)) bad.push(t.name + ' part' + pi + ' bar' + (bi + 1) + ': ' + toks.length);
        toks.forEach((tk) => {
          if (tk === '.' || tk === '-') return;
          tk.split(':')[0].split('+').forEach((x) => { if (!(p.inst === 'drum' ? drumOk : noteOk).test(x)) bad.push(t.name + ' part' + pi + ' bar' + (bi + 1) + ': ' + x); });
        });
      }));
    });
    return bad;
  });
  check('譜面の小節のマス数・音名', bars.length === 0, bars);

  await ev(() => { Sfx.unlock(); });
  await page.waitForTimeout(300);

  // 1) 7曲と title・古い名前がそれぞれ鳴る
  const each = await ev(async () => {
    const sl = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    for (const n of ['wakuwaku', 'genki', 'kakkoii', 'shissou', 'yukai', 'nonbiri', 'iyashi', 'title', 'play1', 'play2', 'play3']) {
      Sfx.bgm(n); await sl(2200);
      const d = Sfx._debug(); out[n] = { song: d.song, owners: d.owners, sources: d.sources };
    }
    return out;
  });
  check('7曲と title・play1〜3 がそれぞれ鳴る（前の曲は消えて持ち主は1つ）', Object.keys(each).every((n) => each[n].song === n && each[n].sources > 0 && each[n].owners === 1), each);

  // 2) 同じ名前なら続ける（新しく始め直さない）
  const same = await ev(async () => {
    const sl = (ms) => new Promise((r) => setTimeout(r, ms));
    Sfx.bgm('kakkoii'); await sl(1500);
    Sfx.bgm('kakkoii'); await sl(50);
    return Sfx._debug();
  });
  check('同じ曲を頼んでも続ける（消えかけの曲ができない）', same.song === 'kakkoii' && same.fading === 0 && same.owners === 1, same);

  // 3) すばやい切り替え（新しい3曲を含めて）
  const fast = await ev(async () => {
    const sl = (ms) => new Promise((r) => setTimeout(r, ms));
    const seq = ['wakuwaku', 'kakkoii', 'shissou', 'genki', 'shissou', 'wakuwaku', 'iyashi', 'kakkoii', 'title', 'shissou'];
    let maxOwners = 0, maxFading = 0;
    for (const n of seq) {
      Sfx.bgm(n); await sl(120);
      const d = Sfx._debug(); maxOwners = Math.max(maxOwners, d.owners); maxFading = Math.max(maxFading, d.fading);
    }
    const cross = Sfx._debug();
    await sl(700);
    return { maxOwners, maxFading, cross, settled: Sfx._debug() };
  });
  check('切り替えはクロスフェード（直後は前の曲が消えかけで残る）', fast.cross.fading === 1, fast.cross);
  check('すばやい切り替え中も、消えかけの曲は1つまで（持ち主は3つまで）', fast.maxOwners <= 3 && fast.maxFading <= 1, fast);
  check('切り替えのあと0.7秒で最後の曲だけ', fast.settled.song === 'shissou' && fast.settled.owners === 1 && fast.settled.fading === 0, fast.settled);

  // 4) bgm(null) で止まる
  const nul = await ev(async () => {
    const sl = (ms) => new Promise((r) => setTimeout(r, ms));
    Sfx.bgm(null); await sl(1300);
    return { active: __cnt.active, dbg: Sfx._debug() };
  });
  check('bgm(null) で全部消える', nul.active === 0 && nul.dbg.owners === 0 && !nul.dbg.song, nul);

  // 5) preview（新しい曲でも前の曲に戻る）
  const pv = await ev(async () => {
    const sl = (ms) => new Promise((r) => setTimeout(r, ms));
    Sfx.bgm('wakuwaku'); await sl(500);
    Sfx.preview('shissou', 1.0); await sl(300); const during = Sfx._debug().song;
    await sl(1200); const back = Sfx._debug();
    Sfx.stopAll(); await sl(300);
    return { during, back };
  });
  check('preview(shissou) → wakuwaku に戻る', pv.during === 'shissou' && pv.back.song === 'wakuwaku', pv);

  check('ページのエラーなし（ここまで）', errors.length === 0, errors);

  // 6) 書き出し：1周ぶんの大きさ（sfx5_test と同じ __levels / __kweight）
  fs.mkdirSync(OUT, { recursive: true });
  const jobs = [
    ['wakuwaku', 24 * 4 * 60 / 128], ['genki', 24 * 4 * 60 / 138], ['kakkoii', 16 * 4 * 60 / 126], ['shissou', 16 * 4 * 60 / 160],
    ['yukai', 24 * 4 * 60 / 120], ['nonbiri', 16 * 4 * 60 / 82], ['iyashi', 16 * 4 * 60 / 72], ['title', 16 * 3 * 60 / 100]
  ];
  const table = [];
  for (const [name, secs] of jobs) {
    const r = await ev(async ([n, sec]) => {
      const buf = await Sfx._render('bgm', n, sec + 0.1);
      let nan = 0;
      for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) if (!isFinite(d[i])) nan++; }
      // ベース帯（150〜700Hz）の割合：小さなスピーカーで聞こえる低音の目安
      const oc = new OfflineAudioContext(buf.numberOfChannels, buf.length, buf.sampleRate), src = oc.createBufferSource(); src.buffer = buf;
      const hp = oc.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 150;
      const lp = oc.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
      src.connect(hp); hp.connect(lp); lp.connect(oc.destination); src.start(0);
      const fb = await oc.startRendering();
      const ms = (b) => { let s = 0; for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); let x = 0; for (let i = 0; i < d.length; i++) x += d[i] * d[i]; s += x / d.length; } return s; };
      const midBassDb = Math.round(10 * Math.log10(ms(fb) / ms(buf)) * 10) / 10;
      return { nan, lv: __levels(buf), kw: await __kweight(buf), midBassDb, wav: __wav(buf) };
    }, [name, secs]);
    fs.writeFileSync(path.join(OUT, 'bgm_' + name + '.wav'), Buffer.from(r.wav, 'base64'));
    table.push({ name, secs: Math.round(secs * 10) / 10, nan: r.nan, ...r.lv, ...r.kw, midBassDb: r.midBassDb });
  }
  console.table(table);
  const T = Object.fromEntries(table.map((t) => [t.name, t]));
  const seven = SEVEN.map((n) => T[n]);
  const oldR = OLD4.reduce((a, n) => a + T[n].rmsDb, 0) / 4;
  const spreadR = Math.max(...seven.map((t) => t.rmsDb)) - Math.min(...seven.map((t) => t.rmsDb));
  const spreadK = Math.max(...seven.map((t) => t.lufsish)) - Math.min(...seven.map((t) => t.lufsish));
  check('NaN なし', table.every((t) => t.nan === 0), table.map((t) => [t.name, t.nan]));
  check('7曲とも、いまの4曲の平均 RMS から ±1.5dB 以内', seven.every((t) => Math.abs(t.rmsDb - oldR) <= 1.5),
    { oldMean: Math.round(oldR * 10) / 10, rms: seven.map((t) => [t.name, t.rmsDb]) });
  check('7曲の RMS の差（最大−最小）が 3dB 以内', spreadR <= 3, Math.round(spreadR * 10) / 10);
  check('7曲の K 特性の大きさの差が 3dB 以内', spreadK <= 3, { spreadK: Math.round(spreadK * 10) / 10, k: seven.map((t) => [t.name, t.lufsish]) });
  check('書き出しで音割れなし（ピーク -0.3dB 未満）', table.every((t) => t.peakDb < -0.3), table.map((t) => [t.name, t.peakDb]));
  const old5k = Math.max(...OLD4.map((n) => T[n].above5kDb));
  check('新しい3曲の 5kHz より上の割合が -20dB 未満（耳に痛い高音が少ない）', ['wakuwaku', 'kakkoii', 'shissou'].every((n) => T[n].above5kDb < -20),
    { new: ['wakuwaku', 'kakkoii', 'shissou'].map((n) => [n, T[n].above5kDb]), oldMax: old5k });

  check('ページのエラーなし', errors.length === 0, errors);
  await browser.close(); stopStatic();
  const fails = results.filter((r) => !r.ok).length;
  console.log(fails ? fails + ' 件 失敗' : 'すべて合格');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
