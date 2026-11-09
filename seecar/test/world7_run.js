// 第7期 world.js の確認: cd seecar/test && node world7_run.js
// 1. 高さ10の段に跳んで上れる・11には上れない（ジャンプドリルの短押し・ジャンプ、床0から・段2から）／空中の時間（1.3倍以内）／前へ約2マス
// 2. もどる：press('back') で後ろへ進む。向きは変わらない。おいかけのカメラは真うしろのまま
// 3. load の cam オプション（既定 1＝みわたし、0・2、へんな値は 1）／cycleCamera・'cam' イベント
// 4. map.theme === 'cyber'：読み込める・空が暗い紺〜黒・ふつうの地図に戻すと明るい空
// 5. CPU：高さ10の壁を壊さずに跳んで越える
// 6. ページのエラーなし
// world7_test.html は mapgen.js を読まない（地図は合成）。スクリーンショットは test/shots/p7_world_*.png
const { openPage, stopStatic } = require('C:/Users/s9h0u/.claude/my-first-repo/seecar/test/harness.js');
const SHOT = 'C:/Users/s9h0u/.claude/my-first-repo/seecar/test/shots/p7_world_';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (name, cond, info = '') => { if (!cond) fails++; console.log((cond ? 'OK  ' : 'NG  ') + name + (info ? '  ' + info : '')); };

(async () => {
  const { browser, page, errors } = await openPage('C:/Users/s9h0u/.claude/my-first-repo/seecar/test/world7_test.html', { viewport: { width: 1024, height: 576 } });
  page.on('console', (m) => { if (m.type() === 'warning' && /World (loop|handler) error|SeekerModel\.(update|create) failed/.test(m.text())) errors.push('warn: ' + m.text()); });
  const ev = (fn, arg) => page.evaluate(fn, arg);
  await wait(1200);
  await ev(() => {
    World._manual(true);
    window.camLog = [];
    World.on('cam', (top, mode) => camLog.push([top, mode]));
    // 開始演出を飛ばして視点 cam にする
    window.loadMap7 = function (m, opts) {
      opts = opts || {};
      resetEvents();
      World.load(m, Object.assign({ myIndex: 0, players: [{ palette: 0 }, { palette: 1 }], net: false, mode: 'solo', search: 'light', speed: 'normal' }, opts));
      const want = opts.cam == null ? 0 : opts.cam;
      World.setCamera((want + 1) % 3); World.setCamera(want);
      World._step(30);
      if (!opts.stayFrozen) World.go();
    };
    window.yawDiff = function () {
      const o = World._orient(); let d = Math.atan2(o.cam[0], o.cam[1]) - Math.atan2(o.heading[0], o.heading[1]);
      while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d * 180 / Math.PI);
    };
  });

  // ---------- 1. 高さ10に上れる／11は無理 ----------
  {
    const r = await ev(() => {
      // 床の高さ base の地図に、x=12〜14 の高さ base+up のブロック。x=9.5 から東へ走って x=11.0 で跳ぶ
      const climb = (base, up, kind) => {
        const m = flatMap(40, 20, []); if (base) m.box(0, 0, 40, 20, base); m.box(12, 0, 3, 20, base + up);
        loadMap7(m); World._setPose(9.5, 10.5, -Math.PI / 2); World._step(3);
        events.terrain = []; World.press('fwd', true);
        let tapped = false, maxX = 0;
        for (let k = 0; k < 100; k++) {
          World._step(1, 1 / 60); const d = World._debug().me;
          if (!tapped && d.x >= 11.0) { World.press(kind, true); World.press(kind, false); tapped = true; }
          maxX = Math.max(maxX, d.x);
        }
        World.press('fwd', false); World._step(30);
        const d = World._debug().me;
        return { lv: d.lv, cx: d.cx, maxX: +maxX.toFixed(2), terrain: events.terrain.length, act: d.act };
      };
      // その場で跳んだときの 空中の時間・頂点
      const air = (base, kind, fwd) => {
        const m = flatMap(60, 20, []); if (base) m.box(0, 0, 60, 20, base);
        loadMap7(m); World._setPose(10.5, 10.5, -Math.PI / 2); World._step(3);
        if (fwd) { World.press('fwd', true); World._step(1); }
        const xs = World._debug().me.x, y0 = World._debug().me.y;
        World.press(kind, true); World.press(kind, false);
        let t = 0, up = -1, apex = 0, landX = null, wasAir = false;
        for (let k = 0; k < 600; k++) {
          World._step(1, 1 / 240); t += 1 / 240; const d = World._debug().me;
          apex = Math.max(apex, d.y - y0);
          if (d.air) { if (!wasAir) up = t; wasAir = true; } else if (wasAir) { landX = d.x; break; }
        }
        if (fwd) World.press('fwd', false);
        World._step(20);
        return { airT: +(t - up).toFixed(3), apex: +apex.toFixed(3), dist: landX == null ? null : +(landX - xs).toFixed(2) };
      };
      return {
        jd0_10: climb(0, 10, 'jumpDrill'), jd0_11: climb(0, 11, 'jumpDrill'),
        jd2_10: climb(2, 10, 'jumpDrill'), jd2_11: climb(2, 11, 'jumpDrill'),
        jp0_10: climb(0, 10, 'jump'), jp0_11: climb(0, 11, 'jump'),
        air0: air(0, 'jumpDrill', false), air2: air(2, 'jumpDrill', false),
        jair0: air(0, 'jump', false), fwd0: air(0, 'jumpDrill', true), fwd2: air(2, 'jumpDrill', true), jfwd0: air(0, 'jump', true)
      };
    });
    ok('ジャンプドリル短押し：床(0)から高さ10の壁に上れる（掘らない）', r.jd0_10.lv === 10 && r.jd0_10.terrain === 0 && r.jd0_10.act === null, JSON.stringify(r.jd0_10));
    ok('ジャンプドリル短押し：床(0)から高さ11には上れない（壁の中へ入らない）', r.jd0_11.lv === 0 && r.jd0_11.maxX <= 12 - 0.3 + 1e-6, JSON.stringify(r.jd0_11));
    ok('ジャンプドリル短押し：段(2)から 2+10=12 に上れる', r.jd2_10.lv === 12 && r.jd2_10.terrain === 0, JSON.stringify(r.jd2_10));
    ok('ジャンプドリル短押し：段(2)から 2+11=13 には上れない', r.jd2_11.lv === 2 && r.jd2_11.maxX <= 12 - 0.3 + 1e-6, JSON.stringify(r.jd2_11));
    ok("press('jump') も同じ（10 上れる・11 無理）", r.jp0_10.lv === 10 && r.jp0_11.lv === 0, JSON.stringify([r.jp0_10, r.jp0_11]));
    // 第6期（JUMP_UP=5, GRAV=22）の 跳んでから着地まで：床(0)から 0.566 秒、段(1以上)から 0.627 秒
    ok('空中の時間は第6期の 1.3 倍以内（床0：0.566×1.3=0.736 秒以内、段2：0.627×1.3=0.815 秒以内）', r.air0.airT <= 0.736 && r.air2.airT <= 0.815 && r.jair0.airT <= 0.736 + 0.14,
      `床0 ${r.air0.airT}s(×${(r.air0.airT / 0.566).toFixed(2)}) 段2 ${r.air2.airT}s(×${(r.air2.airT / 0.627).toFixed(2)}) jump(しゃがみ込み) ${r.jair0.airT}s`);
    ok('頂点：床0 で +1.88、段2 で +2.08（足元+10段の上 +0.08）', Math.abs(r.air0.apex - 1.88) < 0.03 && Math.abs(r.air2.apex - 2.08) < 0.03, `${r.air0.apex} ${r.air2.apex}`);
    ok('すすむ＋短押し：前へ約2マス（ふつう 1.8〜2.6）', [r.fwd0, r.fwd2, r.jfwd0].every((q) => q.dist >= 1.8 && q.dist <= 2.6), `床0 ${r.fwd0.dist} 段2 ${r.fwd2.dist} jump ${r.jfwd0.dist}`);
  }

  // ---------- 2. もどる ----------
  {
    const r = await ev(() => {
      const res = {};
      for (const [label, cam, h0] of [['おいかけ・東向き', 0, -Math.PI / 2], ['おいかけ・ななめ', 0, -Math.PI / 2 + 0.6], ['みわたし', 1, 0]]) {
        const m = flatMap(40, 30, []); loadMap7(m, { cam }); World._setPose(20.5, 15.5, h0); World._step(10);
        const d0 = World._debug().me, o0 = World._orient();
        let worst = 0, behind = 1, k;
        World.press('back', true);
        for (k = 0; k < 60; k++) {
          World._step(1, 1 / 60);
          if (cam === 0) {
            worst = Math.max(worst, yawDiff());
            const o = World._orient(), vx = o.camPos[0] - o.x, vz = o.camPos[2] - o.z;
            behind = Math.min(behind, -(vx * o.heading[0] + vz * o.heading[1]) / Math.hypot(vx, vz)); // 1＝真うしろ
          }
        }
        const d1 = World._debug().me, o1 = World._orient();
        World.press('back', false); World._step(30);
        const d2 = World._debug().me;
        const along = (d1.x - d0.x) * o0.heading[0] + (d1.z - d0.z) * o0.heading[1];
        const side = Math.abs((d1.x - d0.x) * -o0.heading[1] + (d1.z - d0.z) * o0.heading[0]);
        res[label] = { along: +along.toFixed(2), side: +side.toFixed(3), dHeading: +Math.abs(d1.heading - d0.heading).toFixed(4), yaw: +worst.toFixed(2), behind: +behind.toFixed(3), stopDrift: +Math.hypot(d2.x - d1.x, d2.z - d1.z).toFixed(3), cam: World.camera };
      }
      return res;
    });
    ok("press('back')：1 秒で 後ろへ 1 マス以上（ななめでも まっすぐ後ろ）", Object.values(r).every((q) => q.along <= -1 && q.side < 0.02), JSON.stringify(r));
    ok('もどる の間 向きは変わらない', Object.values(r).every((q) => q.dHeading < 1e-6));
    ok('おいかけ：もどる の間も カメラは真うしろ（向きの差 2°以内・カメラはシーカーの後ろ側）', ['おいかけ・東向き', 'おいかけ・ななめ'].every((k) => r[k].yaw <= 2 && r[k].behind > 0.99), JSON.stringify(['おいかけ・東向き', 'おいかけ・ななめ'].map((k) => [r[k].yaw, r[k].behind])));
    ok('離したら止まる', Object.values(r).every((q) => q.stopDrift < 0.05), Object.values(r).map((q) => q.stopDrift).join(' '));
  }

  // ---------- 3. cam オプション ----------
  {
    const r = await ev(() => {
      const out = {};
      const one = (opts) => {
        camLog.length = 0;
        World.load(flatMap(30, 20, []), Object.assign({ myIndex: 0, players: [{ palette: 0 }, { palette: 1 }], mode: 'solo', search: 'light' }, opts));
        World._step(2); const during = World.camera, introTop = World._debug().intro >= 0;
        World._step(30 * 4.5);
        return { during, introTop, after: World.camera, introDone: World._debug().intro === -1, log: JSON.stringify(camLog) };
      };
      out.def = one({}); out.c0 = one({ cam: 0 }); out.c1 = one({ cam: 1 }); out.c2 = one({ cam: 2 }); out.bad = one({ cam: 'x' }); out.big = one({ cam: 7 });
      World.go(); out.cycle = [World.camera, World.cycleCamera(), World.cycleCamera(), World.cycleCamera()].join();
      return out;
    });
    ok('cam を渡さない → 開始演出のあと みわたし(1)', r.def.after === 1 && r.def.introDone, JSON.stringify(r.def));
    ok('cam:0 → おいかけ、cam:1 → みわたし、cam:2 → そら', r.c0.after === 0 && r.c1.after === 1 && r.c2.after === 2, [r.c0.after, r.c1.after, r.c2.after].join());
    ok('へんな値（"x"）は 1、大きい値（7）は 2 にまるめる', r.bad.after === 1 && r.big.after === 2, `${r.bad.after} ${r.big.after}`);
    ok("'cam'：開始演出の真上で (true, n) → 演出のあと (false, n)。そら(2) は true のまま", r.def.log === '[[true,1],[false,1]]' && r.c0.log === '[[true,0],[false,0]]' && r.c2.log === '[[true,2]]', [r.def.log, r.c0.log, r.c2.log].join(' '));
    ok('cycleCamera は今までどおり（2→0→1→2）', r.cycle === '2,0,1,2', r.cycle);
  }

  // ---------- 4. サイバーのテーマ ----------
  {
    const pix = async (pts) => {
      const b64 = (await page.screenshot()).toString('base64');
      return ev(async ([b64, pts]) => {
        const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
        const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
        return pts.map(([x, y]) => Array.from(g.getImageData(x, y, 1, 1).data.slice(0, 3)));
      }, [b64, pts]);
    };
    const r = await ev(() => {
      // 周期表ふうの合成地図：暗い紺の床、少し明るい紺〜青緑のタイル、シアン・緑の文字、壁（高さ10）
      const m = flatMap(54, 28, [{ x: 4, z: 4, gem: 0 }, { x: 40, z: 20, gem: 3 }]);
      for (let i = 0; i < m.colors.length; i += 3) { m.colors[i] = 10; m.colors[i + 1] = 20; m.colors[i + 2] = 42; }
      for (let tz = 0; tz < 4; tz++) for (let tx = 0; tx < 18; tx++) if (tx < 2 || tx > 11) m.box(tx * 3, tz * 3 + 2, 2, 2, 2, [20, 60, 90]);
      m.box(20, 10, 14, 1, 10); m.box(8, 3, 1, 2, 4, [64, 230, 255]); m.box(10, 3, 1, 2, 4, [80, 255, 160]);
      m.theme = 'cyber'; m.starts = [{ x: 26, z: 20, dir: 0 }, { x: 28, z: 20, dir: 0 }];
      loadMap7(m, { cam: 0 }); World._setPose(27.5, 20.5, 0); World._step(40);
      return { theme: World._debug().theme, cam: World.camera };
    });
    const skyC = await pix([[512, 6], [100, 6], [900, 6]]);
    await page.screenshot({ path: SHOT + 'cyber_chase.png' });
    await ev(() => { World.setCamera(1); World._step(40); });
    await page.screenshot({ path: SHOT + 'cyber_wide.png' });
    await ev(() => { World.setCamera(2); World._step(40); });
    await page.screenshot({ path: SHOT + 'cyber_sora.png' });
    // ふつうの地図に戻す
    const r2 = await ev(() => { const m = flatMap(40, 20, []); loadMap7(m, { cam: 0 }); World._setPose(20.5, 15.5, 0); World._step(10); return { theme: World._debug().theme }; });
    const skyN = await pix([[512, 6], [100, 6], [900, 6]]);
    await page.screenshot({ path: SHOT + 'normal_chase.png' });
    const lum = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
    ok("map.theme='cyber' を読み込める（theme=cyber）", r.theme === 'cyber', JSON.stringify(r));
    ok('サイバーの空は暗い紺〜黒（上のはしの明るさ 60 未満・青が赤より強い）', skyC.every((c) => lum(c) < 60 && c[2] > c[0]), JSON.stringify(skyC));
    ok('ふつうの地図に戻すと 明るい空（theme=normal、明るさ 170 以上）', r2.theme === 'normal' && skyN.every((c) => lum(c) > 170), JSON.stringify([r2, skyN]));
  }

  // ---------- 5. CPU：高さ10の壁を跳んで越える（壊さない） ----------
  {
    const r = await ev(() => {
      window.autoAward = false;
      const m = flatMap(24, 14, [{ x: 18, z: 7, gem: 1 }]);
      m.box(10, 0, 1, 14, 10); // 東西を分ける 高さ10の壁（すき間なし）
      m.box(18, 7, 1, 1, 3, [30, 136, 229]);
      m.starts = [{ x: 2, z: 12, dir: 1 }, { x: 4, z: 7, dir: 1 }];
      loadMap7(m, { cpu: { level: 'hard' }, mode: 'race', search: 'light' });
      const wallCells = new Set(); for (let z = 0; z < 14; z++) wallCells.add(z * 24 + 10);
      let wallBroken = 0, t = -1, onWall = 0;
      for (let k = 0; k < 30 * 40; k++) {
        World._step(1, 1 / 30);
        const d = World._debug();
        if (d.cpu.cx === 10 && !d.cpu.air && d.cpu.lv === 10) onWall++;
        if (events.gemHit.length) { t = World._cpu().time; break; }
      }
      for (let z = 0; z < 14; z++) if (World._debug(10, z).h < 10) wallBroken++;
      const c = World._cpu();
      window.autoAward = true;
      return { t: t < 0 ? 'none' : +t.toFixed(1), jumps: c.jumps, wallBroken, onWall };
    });
    ok('CPU：高さ10の壁に跳び乗って越え、宝石を掘る（壁は壊さない）', typeof r.t === 'number' && r.jumps >= 1 && r.wallBroken === 0 && r.onWall > 0, JSON.stringify(r));
  }

  ok('エラーなし', errors.length === 0, errors.join(' | '));
  console.log(fails ? `\n${fails} NG` : '\nALL OK');
  await browser.close(); stopStatic();
  process.exit(fails ? 1 : 0);
})();
