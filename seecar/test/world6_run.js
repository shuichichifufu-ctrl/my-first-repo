// 第6期 world.js の確認: cd seecar/test && node world6_run.js
// 視点3つ（おいかけ・みわたし・そら）／おいかけは真うしろ（ドリルアタック・ジャンプドリル中も）／回りこみから 0.25 秒で戻る
// ジャンプドリル＝ジャンプの役も（短く押す→2マス前・掘らない、長く押す→着地後に掘る、溝越え・5段に乗る）／CPU も短押しで跳ぶ
// setSafeArea：そら（と開始演出の真上）で地図全体が安全な四角に入る（19.5:9・16:9・4:3）
// スクリーンショットは test/shots/p6_world_*.png
const { openPage, stopStatic } = require('C:/Users/s9h0u/.claude/my-first-repo/seecar/test/harness.js');
const SHOT = 'C:/Users/s9h0u/.claude/my-first-repo/seecar/test/shots/p6_world_';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (name, cond, info = '') => { if (!cond) fails++; console.log((cond ? 'OK  ' : 'NG  ') + name + (info ? '  ' + info : '')); };
const E = Math.PI / 2; // heading：0=北(-z)、-E=東(+x)
const near = (a, b, t) => Math.abs(a - b) < t;

(async () => {
  const { browser, page, errors } = await openPage('C:/Users/s9h0u/.claude/my-first-repo/seecar/test/world4_test.html', { viewport: { width: 1024, height: 576 } });
  page.on('console', (m) => { if (m.type() === 'warning' && /World (loop|handler) error|SeekerModel\.(update|create) failed/.test(m.text())) errors.push('warn: ' + m.text()); });
  const ev = (fn, arg) => page.evaluate(fn, arg);
  await wait(1200);
  await ev(() => {
    World._manual(true);
    window.camLog = [];
    World.on('cam', (top, mode) => camLog.push([top, mode]));
    // 第6期：視点の番号が変わった（おいかけ＝0）。開始演出を飛ばして おいかけ にする loadMap
    window.loadMap6 = function (m, opts) {
      resetEvents();
      World.load(m, Object.assign({ myIndex: 0, players: [{ palette: 0 }, { palette: 1 }], net: false, mode: 'solo', search: 'light', speed: 'normal' }, opts || {}));
      World.setCamera(1); World.setCamera(0);
      World._step(30);
      if (!(opts && opts.stayFrozen)) World.go();
    };
    // 水平の向きの差（度）
    window.yawDiff = function () {
      const o = World._orient(); let d = Math.atan2(o.cam[0], o.cam[1]) - Math.atan2(o.heading[0], o.heading[1]);
      while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d * 180 / Math.PI);
    };
  });

  // ---------- 1. 視点3つ ----------
  {
    const r = await ev(() => {
      const out = {};
      out.names = World.CAMERAS.join();
      camLog.length = 0;
      const m = flatMap(30, 20, []);
      World.load(m, { myIndex: 0, players: [{ palette: 0 }, { palette: 1 }], mode: 'solo', search: 'light' });
      World._step(2); out.introCam = World.camera; out.logIntro = camLog.slice();
      World._step(30 * 4.5); // 開始演出（2.0 + 1.8 秒）が終わる
      out.afterIntro = World.camera; out.introDone = World._debug().intro; out.logAfter = camLog.slice();
      World.go();
      const seq = [World.camera]; for (let k = 0; k < 4; k++) seq.push(World.cycleCamera()); out.seq = seq.join();
      camLog.length = 0;
      World.setCamera(2); World._step(40); World.setCamera(1); World._step(40); World.setCamera(0); World._step(40);
      World.setCamera(5); out.set5 = World.camera; World.setCamera(-1); out.setM1 = World.camera;
      out.log = camLog.slice();
      return out;
    });
    ok('World.CAMERAS = おいかけ・みわたし・そら', r.names === 'おいかけ,みわたし,そら', r.names);
    ok('開始演出のあとは みわたし(1)（第7期 6c：cam を渡さないときの既定）', r.introCam === 1 && r.afterIntro === 1 && r.introDone === -1, JSON.stringify([r.introCam, r.afterIntro, r.introDone]));
    ok("'cam'：開始演出の真上で top=true → 演出のあと (false, 1)", r.logIntro.length && r.logIntro[0][0] === true && r.logAfter[r.logAfter.length - 1][0] === false && r.logAfter[r.logAfter.length - 1][1] === 1, JSON.stringify(r.logAfter));
    ok('cycleCamera：1→2→0→1→2（第7期：みわたしから始まる）', r.seq === '1,2,0,1,2', r.seq);
    ok("'cam'(top) は そら(2) でだけ true", JSON.stringify(r.log) === '[[true,2],[false,1]]', JSON.stringify(r.log));
    ok('setCamera(n) は 0〜2 にまるめる（5→2、-1→2）', r.set5 === 2 && r.setM1 === 2, `${r.set5} ${r.setM1}`);
  }

  // ---------- 2. おいかけ：ドリルアタックで 3 マス掘り進む間、カメラの向き＝heading（2°以内） ----------
  {
    const r = await ev(() => {
      const res = {};
      for (const [label, h0] of [['斜め0.35rad', -Math.PI / 2 + 0.35], ['斜め-0.6rad', -Math.PI / 2 - 0.6], ['まっすぐ', -Math.PI / 2]]) {
        const m = flatMap(40, 20, []); m.box(12, 9, 3, 3, 4); // 前に 3 マスの高いブロック（高さ4）
        loadMap6(m); World._setPose(10.5, 10.5, h0); World._step(5);
        events.terrain = [];
        let worst = 0, frames = 0, worstModel = 0;
        World.press('drillAttack', true);
        for (let k = 0; k < 30 * 6 && events.terrain.length < 3; k++) {
          World._step(1, 1 / 30); frames++;
          worst = Math.max(worst, yawDiff());
          const o = World._orient(); let d = Math.atan2(o.cam[0], o.cam[1]) - Math.atan2(o.model[0], o.model[1]); while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
          worstModel = Math.max(worstModel, Math.abs(d * 180 / Math.PI));
        }
        World._step(10); worst = Math.max(worst, yawDiff());
        World.press('drillAttack', false); World._step(20);
        res[label] = { cells: events.terrain.length, sec: +(frames / 30).toFixed(2), worst: +worst.toFixed(3), worstModel: +worstModel.toFixed(2), x: +World._debug().me.x.toFixed(2) };
      }
      return res;
    });
    ok('ドリルアタックで 3 マス掘る間、カメラの向きと heading の差が常に 2° 以内', Object.values(r).every((q) => q.cells >= 3 && q.worst <= 2), JSON.stringify(r));
    ok('（参考）カメラとモデルの前の差も 2° 以内', Object.values(r).every((q) => q.worstModel <= 2), Object.values(r).map((q) => q.worstModel).join(' / '));
  }

  // ---------- 3. 回りこみ（止まって放置）からの戻り：押した瞬間から 0.25 秒以内 ----------
  {
    const r = await ev(() => {
      const res = {};
      for (const act of ['fwd', 'drillAttack', 'jumpDrill', 'swipe']) {
        const m = flatMap(60, 30, []);
        loadMap6(m); World._setPose(20.5, 15.5, -Math.PI / 2);
        World.press('fwd', true); World._step(20); World.press('fwd', false); // 一度動いてから
        World._step(30 * 5); // 止まって 5 秒 → 回りこむ
        const before = World._cam().orbit, yd0 = yawDiff();
        if (act === 'swipe') World.swipeTurn(0.02); else World.press(act, true);
        let t = 0, back = -1, worst8 = 0;
        for (let k = 0; k < 30; k++) { World._step(1, 1 / 60); t += 1 / 60; if (back < 0 && World._cam().orbit === 0) back = t; if (t >= 0.25 - 1e-9) worst8 = Math.max(worst8, yawDiff()); }
        if (act !== 'swipe') World.press(act, false);
        World._step(60);
        res[act] = { orbitBefore: +before.toFixed(2), yawBefore: +yd0.toFixed(1), backSec: +back.toFixed(3), yawAfter025: +worst8.toFixed(2) };
      }
      return res;
    });
    ok('止まって回りこんだ（orbitK≈1）あと、すすむ・ドリルアタック・ジャンプドリル・スワイプで 0.25 秒以内に真うしろへ戻る', Object.values(r).every((q) => q.orbitBefore > 0.9 && q.backSec > 0 && q.backSec <= 0.25 && q.yawAfter025 <= 2), JSON.stringify(r));
  }

  // ---------- 4. ジャンプドリル＝ジャンプ ----------
  // 4a. 短く押す（押してすぐ離す）：その場なら真上、すすむを押していれば 前へ約2マス。掘らない。ジャンプと同じ高さ・距離
  {
    const r = await ev(() => {
      const res = {};
      for (const sp of ['slow', 'normal', 'fast']) {
        const one = (kind, fwd) => {
          const m = flatMap(60, 20, []); loadMap6(m, { speed: sp }); World._setPose(10.5, 10.5, -Math.PI / 2); World._step(3);
          events.terrain = []; const x0 = World._debug().me.x;
          if (fwd) World.press('fwd', true);
          if (fwd) { World._step(1); }
          const xs = World._debug().me.x;
          World.press(kind, true); World.press(kind, false);
          let maxLow = 0, wasAir = false, t = 0, flipMax = 0, landX = null, acts = new Set();
          for (let k = 0; k < 90; k++) {
            World._step(1, 1 / 60); t += 1 / 60; const d = World._debug().me; const lo = World._meLow();
            maxLow = Math.max(maxLow, d.y - d.tip * d.flip); flipMax = Math.max(flipMax, d.flip); if (d.act) acts.add(d.act);
            if (d.air) wasAir = true; else if (wasAir) { landX = d.x; break; }
          }
          if (fwd) World.press('fwd', false);
          World._step(20);
          const d = World._debug().me;
          return { dist: +(landX - xs).toFixed(2), apex: +maxLow.toFixed(3), flipMax: +flipMax.toFixed(2), terrain: events.terrain.length, act: d.act, lv: d.lv, airT: +t.toFixed(2), acts: [...acts].join(' ') };
        };
        res[sp] = { jumpFwd: one('jump', true), jdFwd: one('jumpDrill', true), jumpUp: one('jump', false), jdUp: one('jumpDrill', false) };
      }
      return res;
    });
    const all = Object.values(r);
    ok('短押し（すすむ あり）：前へ約2マス（1.55〜2.7。ゆっくり〜はやい）・ジャンプとの差 0.35 マス以内・掘らない・逆さにならない', all.every((q) => q.jdFwd.dist >= 1.55 && q.jdFwd.dist <= 2.7 && Math.abs(q.jdFwd.dist - q.jumpFwd.dist) <= 0.35 && q.jdFwd.terrain === 0 && q.jdFwd.flipMax === 0 && q.jdFwd.act === null),
      Object.entries(r).map(([k, q]) => `${k}: JD ${q.jdFwd.dist} / jump ${q.jumpFwd.dist}`).join('  '));
    ok('短押し（その場）：真上に跳ぶ（横に動かない）・掘らない', all.every((q) => Math.abs(q.jdUp.dist) < 0.02 && q.jdUp.terrain === 0 && q.jdUp.act === null), JSON.stringify(all.map((q) => q.jdUp)));
    ok('跳ぶ高さはジャンプと同じ（第7期：足元+10段の上 1.88 まで。差 0.03 以内）', all.every((q) => near(q.jdUp.apex, q.jumpUp.apex, 0.03) && q.jdUp.apex >= 1.87 && near(q.jdFwd.apex, q.jumpFwd.apex, 0.03)), all.map((q) => `${q.jdUp.apex}/${q.jumpUp.apex}`).join(' '));
  }
  // 4b. 長く押す：着地したマスで足元を掘る（その場・前へ）。着地までに離すと掘らない
  {
    const r = await ev(() => {
      const out = {};
      // その場：高さ5の台の上で押し続ける
      let m = flatMap(40, 20, []); m.box(10, 5, 3, 3, 5); loadMap6(m); World._setPose(11.5, 6.5, 0); World._step(3);
      events.terrain = []; World.press('jumpDrill', true);
      let maxLow = 0, firstDigT = -1, t = 0;
      for (let k = 0; k < 120; k++) { World._step(1, 1 / 60); t += 1 / 60; const d = World._debug().me; maxLow = Math.max(maxLow, d.y - d.tip * d.flip); if (firstDigT < 0 && events.terrain.length) firstDigT = t; }
      World.press('jumpDrill', false); World._step(60);
      let d = World._debug().me;
      out.still = { apexAbove: +(maxLow - 0.8).toFixed(2), firstDigT: +firstDigT.toFixed(2), digs: events.terrain.length, cell: [d.cx, d.cz], lv: d.lv, act: d.act, h: World._debug(11, 6).h };
      // 前へ：地面から、すすむ を押しながら長押し → 2マス先の 高さ4 のブロック（3×3）に乗って、そこを掘る
      m = flatMap(40, 20, []); m.box(12, 9, 3, 3, 4); loadMap6(m); World._setPose(10.5, 10.5, -Math.PI / 2); World._step(3);
      events.terrain = []; World.press('fwd', true); World._step(1); World.press('jumpDrill', true);
      let landed = null, wasAir = false;
      for (let k = 0; k < 120; k++) {
        World._step(1, 1 / 60); const dd = World._debug().me;
        if (!landed && events.terrain.length) { landed = { cx: dd.cx, cz: dd.cz, cells: events.terrain[0].map((c) => c.join(':')).join(' ') }; World.press('fwd', false); }
      }
      World.press('fwd', false); World.press('jumpDrill', false); World._step(60);
      d = World._debug().me;
      out.fwd = { firstDig: landed, digs: events.terrain.length, end: [d.cx, d.cz, d.lv], act: d.act };
      // 押して、着地の前に離す → 掘らずに着地
      m = flatMap(40, 20, []); m.box(10, 5, 3, 3, 5); loadMap6(m); World._setPose(11.5, 6.5, 0); World._step(3);
      events.terrain = []; World.press('jumpDrill', true);
      let flipped = 0; for (let k = 0; k < 15; k++) { World._step(1, 1 / 60); flipped = Math.max(flipped, World._debug().me.flip); }
      World.press('jumpDrill', false);
      let landFlip = null; wasAir = true;
      for (let k = 0; k < 90; k++) { World._step(1, 1 / 60); const dd = World._debug().me; if (!dd.act && landFlip == null) landFlip = dd.flip; }
      d = World._debug().me; const lo = World._meLow();
      out.release = { flipBefore: +flipped.toFixed(2), terrain: events.terrain.length, lv: d.lv, act: d.act, flip: d.flip, landFlip, lowVsTop: +(lo.low - lo.top).toFixed(3) };
      // 'action' イベント
      out.actions = events.action.slice(-2).join(',');
      return out;
    });
    ok('長押し（その場）：ジャンプと同じ高さまで跳んでから、着地したマスを1段ずつ掘る', r.still.apexAbove >= 0.85 && r.still.digs >= 2 && r.still.lv <= 3 && r.still.act === null && r.still.cell.join() === '11,6', JSON.stringify(r.still));
    ok('長押し（すすむ あり）：2マス先の高さ4のブロックへ跳び乗り、そこを掘る', r.fwd.firstDig && r.fwd.firstDig.cx === 12 && r.fwd.firstDig.cells === '12:10:3' && r.fwd.digs >= 2, JSON.stringify(r.fwd));
    ok('長押しでも着地の前に離せば掘らずに着地（逆さが戻ってから。地面にもぐらない）', r.release.flipBefore > 0.5 && r.release.terrain === 0 && r.release.lv === 5 && r.release.act === null && r.release.flip < 0.05 && r.release.lowVsTop > -0.03, JSON.stringify(r.release));
    ok("'action'：jumpDrill → jumpDrillEnd", r.actions === 'jumpDrill,jumpDrillEnd', r.actions);
  }
  // 4c. 溝・崖を越える／10段に乗る／11段には乗れない（壁で止まって落ちる）（第7期：JUMP_UP 5→10）
  {
    const r = await ev(() => {
      const out = {};
      const run = (setup, x0, tapAt, frames) => {
        const m = flatMap(40, 20, []); setup(m); loadMap6(m); World._setPose(x0, 10.5, -Math.PI / 2); World._step(3);
        events.terrain = []; World.press('fwd', true);
        let tapped = false, minLv = 99, maxX = 0, path = [];
        for (let k = 0; k < frames; k++) {
          World._step(1, 1 / 60); const d = World._debug().me;
          if (!tapped && d.x >= tapAt) { World.press('jumpDrill', true); World.press('jumpDrill', false); tapped = true; }
          if (!d.air) minLv = Math.min(minLv, d.lv); maxX = Math.max(maxX, d.x);
          if (tapped && !d.air && path.length < 1) path.push(+d.x.toFixed(2));
        }
        World.press('fwd', false); World._step(30);
        const d = World._debug().me;
        return { cx: d.cx, lv: d.lv, minLv, maxX: +maxX.toFixed(2), terrain: events.terrain.length };
      };
      // 高さ3の床に 幅1 の溝（x=10）。走りながら x=9.4 で短押し
      out.ditch = run((m) => { m.box(0, 0, 40, 20, 3); m.box(10, 0, 1, 20, 0); }, 5.5, 9.4, 150);
      // 幅2の崖（x=10,11）も越える（ジャンプと同じ）
      out.gap2 = run((m) => { m.box(0, 0, 40, 20, 3); m.box(10, 0, 2, 20, 0); }, 5.5, 9.55, 150);
      out.jumpGap2 = (() => { const m = flatMap(40, 20, []); m.box(0, 0, 40, 20, 3); m.box(10, 0, 2, 20, 0); loadMap6(m); World._setPose(5.5, 10.5, -Math.PI / 2); World._step(3); World.press('fwd', true); let t = false, minLv = 99; for (let k = 0; k < 150; k++) { World._step(1, 1 / 60); const d = World._debug().me; if (!t && d.x >= 9.55) { World.press('jump', true); World.press('jump', false); t = true; } if (!d.air) minLv = Math.min(minLv, d.lv); } World.press('fwd', false); World._step(30); return { minLv, cx: World._debug().me.cx }; })();
      // 高さ10のブロック（壁）へ（となりのマスから）
      out.up5 = run((m) => { m.box(12, 0, 3, 20, 10); }, 9.5, 11.0, 80);
      // 高さ11のブロックには乗れない（壁で止まって落ちる）
      out.up6 = run((m) => { m.box(12, 0, 3, 20, 11); }, 9.5, 11.0, 80);
      return out;
    });
    ok('短押し：幅1の溝を越える（落ちない）', r.ditch.minLv === 3 && r.ditch.cx >= 11 && r.ditch.terrain === 0, JSON.stringify(r.ditch));
    ok('短押し：幅2の崖も越える（ふつうのジャンプも同じ）', r.gap2.minLv === 3 && r.gap2.cx >= 12 && r.jumpGap2.minLv === 3, JSON.stringify([r.gap2, r.jumpGap2]));
    ok('短押し：高さ10（JUMP_UP）のブロックに乗れる', r.up5.lv === 10 && r.up5.terrain === 0, JSON.stringify(r.up5));
    ok('短押し：高さ11には乗れない（壁で止まって落ちる。壁の中へ入らない）', r.up6.lv === 0 && r.up6.maxX <= 12 - 0.3 + 1e-6, JSON.stringify(r.up6));
  }
  // 4d. ジャンプドリル中もカメラは真うしろ
  {
    const r = await ev(() => {
      const m = flatMap(40, 20, []); m.box(12, 9, 3, 3, 4); loadMap6(m); World._setPose(10.5, 10.5, -Math.PI / 2 + 0.2); World._step(3);
      let worst = 0; World.press('fwd', true); World.press('jumpDrill', true);
      for (let k = 0; k < 90; k++) { World._step(1, 1 / 30); worst = Math.max(worst, yawDiff()); if (k === 20) World.press('fwd', false); }
      World.press('jumpDrill', false); World._step(40);
      return +worst.toFixed(3);
    });
    ok('ジャンプドリル（跳ぶ・掘る）の間も、カメラの向き＝heading（2°以内）', r <= 2, r + '°');
  }

  // ---------- 5. CPU：ジャンプは ジャンプドリルの短押しで ----------
  {
    const res = {};
    for (const s of ['slow', 'normal', 'fast']) {
      await ev((s) => {
        window.autoAward = false;
        const m = flatMap(14, 14, [{ x: 6, z: 2, gem: 4 }]);
        m.box(0, 0, 14, 14, 10, [18, 18, 22]);
        m.set(5, 10, 0); m.set(7, 10, 0); m.set(12, 12, 0);
        for (let z = 3; z <= 10; z++) m.set(6, z, 4, [229, 57, 53]);
        m.set(6, 2, 6, [30, 136, 229]);
        m.starts = [{ x: 12, z: 12, dir: 0 }, { x: 5, z: 10, dir: 1 }];
        loadMap6(m, { cpu: { level: 'hard' }, mode: 'race', search: 'light', speed: s });
        window.cpuActs = new Set();
      }, s);
      let t = -1, fell = 0, lastCx = -1;
      for (let q = 0; q < 240; q++) {
        const d = await ev(() => { World._step(5); const d = World._debug(); if (d.cpu.act) cpuActs.add(d.cpu.act); return d; });
        if (d.cpu.cx === 7 && d.cpu.cz === 10 && lastCx !== 7) fell++; lastCx = d.cpu.cx;
        if (await ev(() => events.gemHit.length)) { t = await ev(() => World._cpu().time); break; }
      }
      const info = await ev(() => Object.assign(World._cpu(), { acts: [...cpuActs].join(' ') }));
      res[s] = { t: t < 0 ? 'none(40s)' : +t.toFixed(1), fellEast: fell, jumps: info.jumps, digs: info.digs, acts: info.acts };
    }
    ok('CPU：1マスの段へ ジャンプドリルの短押しで乗って宝石へ（はやいでも落ちない）', Object.values(res).every((r) => typeof r.t === 'number' && r.fellEast === 0 && r.jumps >= 1), JSON.stringify(res));
    ok("CPU は 'jump'（ジャンプボタン）を使わない", Object.values(res).every((r) => !/(^| )jump:/.test(r.acts) && /jumpDrill:leap/.test(r.acts)), Object.values(res).map((r) => r.acts).join(' | '));
    await ev(() => { window.autoAward = true; });
  }

  // ---------- 6. setSafeArea：そら（と開始演出）で地図全体が安全な四角に入る ----------
  {
    const SAFE = { left: 0.14, right: 0.22, top: 0.12, bottom: 0.06 };
    const res = [];
    for (const vp of [[844, 390], [1024, 576], [1024, 768], [768, 1024]]) {
      await page.setViewportSize({ width: vp[0], height: vp[1] }); await wait(300);
      for (const mp of ['ie', 'wide', 'tall']) {
        for (const safe of [SAFE, null]) {
          const r = await ev(([mp, safe]) => {
            const m = mp === 'ie' ? MapGen.fromPreset('ie', { treasureCount: 1 }) : flatMap(mp === 'wide' ? 120 : 40, mp === 'wide' ? 40 : 90, []);
            if (mp !== 'ie') { m.box(0, 0, m.w, 1, 10); m.box(0, m.h - 1, m.w, 1, 10); m.box(0, 0, 1, m.h, 10); m.box(m.w - 1, 0, 1, m.h, 10); }
            const ret = World.setSafeArea(safe || {});
            const S = World._safe();
            const pts = []; const M = 0.5;
            for (const y of [0, 1.8]) for (const x of [-M, m.w + M]) for (const z of [-M, m.h + M]) pts.push([x, y, z]);
            // 開始演出の真上
            World.load(m, { myIndex: 0, players: [{ palette: 0 }, { palette: 1 }], mode: 'solo', search: 'light' });
            World._step(10);
            const intro = World._project(pts);
            World.setCamera(2); World._step(60);
            const top = World._project(pts);
            const box = (P) => { const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]); return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]; };
            World.setSafeArea({});
            return { mp, w: m.w, h: m.h, safe: S, ret, intro: box(intro), top: box(top) };
          }, [mp, safe]);
          const s = r.safe, xl = -1 + 2 * s.left, xr = 1 - 2 * s.right, yb = -1 + 2 * s.bottom, yt = 1 - 2 * s.top, eps = 0.003;
          const inside = (b) => b[0] >= xl - eps && b[1] <= xr + eps && b[2] >= yb - eps && b[3] <= yt + eps;
          const fill = (b) => Math.max((b[1] - b[0]) / (xr - xl), (b[3] - b[2]) / (yt - yb)); // どちらかの辺が安全な四角いっぱい近く
          res.push({ vp: vp.join('x'), mp: r.mp, safe: !!safe, inTop: inside(r.top), inIntro: inside(r.intro), fill: +fill(r.top).toFixed(2), top: r.top.map((v) => +v.toFixed(3)) });
        }
      }
    }
    await page.setViewportSize({ width: 1024, height: 576 }); await wait(300);
    const bad = res.filter((q) => !q.inTop || !q.inIntro);
    ok('そら：地図の四隅（床と積み木の上面）が setSafeArea の四角の中（844×390・16:9・4:3・縦長、3つの地図、安全な四角あり／なし）', bad.length === 0, JSON.stringify(bad.length ? bad : res.slice(0, 2)));
    ok('そら：地図が安全な四角をむだにしない（縦か横が 85% 以上）', res.every((q) => q.fill >= 0.85), res.map((q) => `${q.vp}/${q.mp}/${q.safe ? 'S' : '0'}:${q.fill}`).join(' '));
    const def = await ev(() => { World.setSafeArea(); return World._safe(); });
    ok('setSafeArea の既定は {0,0,0,0}・へんな値は 0〜0.45 にまるめる', JSON.stringify(def) === '{"left":0,"right":0,"top":0,"bottom":0}' && JSON.stringify(await ev(() => { const r = World.setSafeArea({ left: -1, right: 0.9, top: 'x', bottom: 0.1 }); World.setSafeArea({}); return r; })) === '{"left":0,"right":0.45,"top":0,"bottom":0.1}');
    // スクリーンショット（844×390、右 22%・左 14% が隠れる想定）
    await page.setViewportSize({ width: 844, height: 390 }); await wait(300);
    await ev((SAFE) => { World.setSafeArea(SAFE); loadMap6(MapGen.fromPreset('ie', { treasureCount: 1 })); World.setCamera(2); World._step(60); }, SAFE);
    await page.addStyleTag({ content: '#safeShow{position:fixed;pointer-events:none;outline:2px dashed #f0f;left:14%;right:22%;top:12%;bottom:6%;z-index:9}' });
    await ev(() => { const d = document.createElement('div'); d.id = 'safeShow'; document.body.appendChild(d); });
    await wait(1200); await page.screenshot({ path: SHOT + 'sora_safe_844.png' });
    await ev(() => { document.getElementById('safeShow').remove(); World.setSafeArea({}); World.setCamera(0); });
    await page.setViewportSize({ width: 1024, height: 576 }); await wait(300);
  }

  // ---------- 7. そのほか（今までどおり） ----------
  {
    const r = await ev(() => {
      const out = {};
      // スピード
      const m = flatMap(80, 30, []); loadMap6(m); World._setPose(2.5, 10.5, -Math.PI / 2); World.press('fwd', true); World._step(30); out.v = World._debug().me.x - 2.5; World.press('fwd', false);
      // ジャンプドリルの長押しで宝石のブロックを掘る → gemHit → award → collect
      const m2 = flatMap(30, 20, [{ x: 12, z: 10, gem: 3 }]); m2.box(12, 10, 1, 1, 2); loadMap6(m2, { mode: 'solo' });
      World._setPose(10.5, 10.5, -Math.PI / 2); out.sonar = World.sonar(10).items.length;
      // 宝石のブロック（高さ2）の上で長押し
      World._setPose(12.5, 10.5, -Math.PI / 2); World._step(3);
      out.onGem = [World._debug().me.cx, World._debug().me.lv];
      World.press('jumpDrill', true);
      for (let k = 0; k < 90 && !events.gemHit.length; k++) World._step(1);
      World.press('jumpDrill', false); World._step(150);
      out.gemHit = events.gemHit.map((g) => g[0] + ':' + g[1]).join(); out.collect = events.collect.length; out.found = events.found.length;
      // 通信の相手
      World.applyRemoteState(1, { x: 5, z: 5, y: 0, heading: 0, anim: 'jumpDrill', flip: 1, palette: 2 }); World._step(10);
      out.remote = World._debug().remotes.map((q) => [q.i, Math.round(q.flip * 100) / 100]);
      return out;
    });
    ok('すすむの速さ（normal：1秒で 3.6 マス）は変わらない', near(r.v, 3.6, 0.06), r.v.toFixed(3));
    ok('ジャンプドリル（宝石のブロックの上で長押し）で掘る → gemHit → award → collect・found', r.gemHit === '0:0' && r.collect === 1 && r.found === 1 && r.sonar === 1, JSON.stringify(r));
    ok('applyRemoteState：相手の逆さの姿勢を再現', r.remote.length === 1 && r.remote[0][1] > 0.5, JSON.stringify(r.remote));
  }

  // スクリーンショット：おいかけでドリルアタック中（真うしろ）
  await ev(() => { const m = MapGen.fromPreset('ie', { treasureCount: 1 }); loadMap6(m, { search: 'sonar' }); World.press('fwd', true); World._step(20); World.press('fwd', false); World.press('drillAttack', true); World._step(25); });
  await wait(1200); await page.screenshot({ path: SHOT + 'chase_drill.png' });
  await ev(() => World.press('drillAttack', false));

  const errs = errors.filter((e) => !/404 \(Not Found\)/.test(e));
  ok('エラーなし', errs.length === 0, errs.slice(0, 5).join(' | '));
  console.log(fails ? `\n${fails} NG` : '\nALL OK');
  await browser.close(); stopStatic();
})();
