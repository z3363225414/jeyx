// EP03 饥饿游戏 · 场景。整期是同一局饥饿游戏的第一人称实况；动作全部来自 motion.js 的逐 tick 模拟（不摆镜头关键帧）。
// 现在是第一步：20 多秒的“动作样片”（scene id = demo），用来给用户确认流畅度；确认后再按 script.json 写整期。
import * as THREE from 'three';
import { TL, clamp, lerp, E, prog, hash2, rng } from './util.js';
import { Stage, tree, Voxels, buildVoxelMesh, scatterDeco, decoMesh } from './world.js';
import { makePlayer, makeChest, Bursts, Motes } from './entities.js';
import { blockMesh, itemMesh } from './voxel.js';
import * as HUD from './hud.js';
import { once, at } from './kit.js';
import { Sim, sample, placeCamera, swingAt, heldAt, limbs, yawTo } from './motion.js';

export const SCENES = {};

// ---------------------------------------------------------------- 地图：中间丰饶角，24 个出生台围一圈，外面是起伏的草地和树林
const PEDESTALS = 24, PED_R = 11;
// 平滑的数值噪声（双线性插值 + smoothstep），返回 0..1
function vnoise(x, z, cell, seed) {
  const gx = Math.floor(x / cell), gz = Math.floor(z / cell), fx = x / cell - gx, fz = z / cell - gz;
  const s = u => u * u * (3 - 2 * u), a = hash2(gx + seed, gz), b = hash2(gx + 1 + seed, gz), c = hash2(gx + seed, gz + 1), d = hash2(gx + 1 + seed, gz + 1);
  return lerp(lerp(a, b, s(fx)), lerp(c, d, s(fx)), s(fz));
}
// 地面高度（整数）：中间一圈是平的（出生台和丰饶角），往外慢慢起伏；北边有一道 2 格宽的峡谷
const RAVINE = { z0: -27, z1: -26, x0: -16, x1: 16 };
function heightAt(x, z) {
  const r = Math.hypot(x, z);
  if (z >= RAVINE.z0 && z <= RAVINE.z1 && Math.abs(x) <= RAVINE.x1) return -5;
  if (r < 15) return 0;
  const hills = (vnoise(x, z, 14, 31) - 0.4) * 5 + (vnoise(x, z, 6, 77) - 0.5) * 1.6;
  return Math.round(hills * clamp((r - 15) / 10));
}
function segDist(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
  const u = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / L2);
  return Math.hypot(x - (a[0] + dx * u), z - (a[1] + dz * u));
}
// 样片里我要走的路线（种树时避开）
// （开完箱绕到丰饶角西边再往北，不穿过箱子）
const DEMO_PATH = [[0.5, 11.5], [0.5, 4.8], [-2.2, 5.4], [-4.9, 2.5], [-5.2, -3], [-5, -9], [-3.5, -16], [-1.5, -21], [-0.5, -24.6], [-0.5, -31.5]];
const RUNNER_PATH = [[-12.5, -35.5], [-6, -35], [1, -34.5], [9, -32.5], [14, -30]];
const onPath = (x, z, d) => [DEMO_PATH, RUNNER_PATH].some(P => P.some((p, i) => i > 0 && segDist(x + 0.5, z + 0.5, P[i - 1], p) < d)) || Math.hypot(x + 0.5, z + 31.5) < 7;
function hgWorld() {
  return once('hg', () => {
    const st = new Stage({ preset: 'cine_day', focus: [0, 0, 0], shadowSpan: 40, clouds: true });
    st.scene.add(st.camera);
    const v = new Voxels(), N = 46;
    for (let x = -N; x <= N; x++) for (let z = -N; z <= N; z++) {
      if (Math.hypot(x, z) > N) continue;
      const h = heightAt(x, z);
      for (let y = h; y >= Math.min(h, -2) - 3; y--) v.set(x, y, z, y === h ? (h === -5 ? 'stone' : 'grass') : y > h - 3 ? 'dirt' : 'stone');
    }
    // 丰饶角：中间一块 5×5 的台子
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) v.set(x, 0, z, Math.abs(x) === 2 || Math.abs(z) === 2 ? 'stone_dark' : 'sandstone');
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) v.set(x, 1, z, 'sandstone');
    // 出生台：每个一格深色石头
    const peds = [];
    for (let i = 0; i < PEDESTALS; i++) {
      const a = i / PEDESTALS * Math.PI * 2 + Math.PI / 2;
      const x = Math.round(Math.cos(a) * PED_R), z = Math.round(Math.sin(a) * PED_R);
      v.set(x, 1, z, 'stone_dark'); peds.push([x, z, a]);
    }
    // 树：避开中间、峡谷和样片路线
    const R = rng(4242), trees = [];
    for (let k = 0; k < 200; k++) {
      const a = R() * Math.PI * 2, r = 16 + R() * 28, x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r);
      if (z >= RAVINE.z0 - 3 && z <= RAVINE.z1 + 3) continue;
      if (onPath(x, z, 3.2) || trees.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 4)) continue;
      trees.push([x, z]); tree(v, x, heightAt(x, z) + 1, z, 900 + k, 4 + (k % 3 === 0 ? 1 : 0));
    }
    st.add(buildVoxelMesh(v));
    const deco = scatterDeco(v, 0, 0, 40, 11, 0.12, (x, z) => Math.hypot(x, z) < 13 || onPath(x, z, 1.2));
    if (deco && deco.length) st.add(decoMesh(deco));
    // 箱子：丰饶角一圈 8 只
    const chests = [];
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2 + Math.PI / 2, x = Math.round(Math.cos(a) * 3), z = Math.round(Math.sin(a) * 3);
      const c = makeChest(); at(c, x + 0.5, 1, z + 0.5, Math.atan2(x, z)); st.add(c); chests.push({ c, x, z });
    }
    const fx = new Bursts(600); st.add(fx.mesh);
    const motes = new Motes(200, [[-30, 0, -30], [30, 12, 30]], { color: '#fff6e0', size: 0.04, opacity: 0.3, seed: 9 }); st.add(motes);
    return { st, v, peds, chests, placed: new Map(), fx, motes };
  });
}

// ---------------------------------------------------------------- 第一人称的手（照原版 ItemInHandRenderer 的变换）
function makeHand() {
  const PX = 0.9 / 16;
  const pl = makePlayer({ skin: { shirt: '#3a7bd5', seed: 2 } });
  const arm = new THREE.Mesh(pl.armR.children[0].geometry, pl.armR.children[0].material);
  const root = new THREE.Group(), sway = new THREE.Group(), equip = new THREE.Group(), swing = new THREE.Group(), grip = new THREE.Group();
  root.add(sway); sway.add(equip); equip.add(swing); swing.add(grip);
  grip.add(arm); arm.position.set(0, -6 * PX, 0);
  const hand = new THREE.Group(); hand.position.set(0, -11 * PX, -1 * PX); grip.add(hand);
  const items = { planks: blockMesh('planks', 0.3), sword: itemMesh('sword', 'sword_iron', 0.62) };
  let cur = null;
  return {
    group: root,
    // s：模拟状态；sw：挥动进度 0..1 或 null；held：{ item, equip }；bv：视角晃动
    update(s, sw, held, bv) {
      if (held.item !== cur) {
        if (cur && items[cur]) hand.remove(items[cur]);
        cur = held.item;
        const m = cur && items[cur];
        if (m) {
          if (cur === 'planks') { m.position.set(-0.02, -0.06, -0.02); m.rotation.set(0.45, 0.8, 0.15); }
          else { m.position.set(0, -0.08, -0.06); m.rotation.set(-Math.PI / 2 - 0.4, Math.PI / 2 - 0.2, 0.15); }
          hand.add(m);
        }
      }
      // 手比视角慢半拍（原版 renderArmYaw / Pitch）+ 跟着视角晃动一起晃
      sway.rotation.set((s.pitch - s.armPitch) * 0.16, -(s.yaw - s.armYaw) * 0.16, 0);
      sway.position.set(bv.x * 0.6, bv.y * 0.6, 0);
      // 基本位置；换东西时手往下收（原版 equipProgress × −0.6）
      equip.position.set(0.5, -0.56 - 0.6 * (1 - held.equip), -0.62);
      // 挥动：原版的弧线（√p 的正弦，前半快后半慢）
      const p = sw ?? 0, a = Math.sin(Math.sqrt(p) * Math.PI), b = Math.sin(p * p * Math.PI);
      swing.position.set(-0.22 * a, 0.11 * Math.sin(Math.sqrt(p) * Math.PI * 2), -0.11 * Math.sin(p * Math.PI));
      swing.rotation.set(-a * 0.77, -b * 0.35, -a * 0.35);
      grip.rotation.set(1.95, 0.42, 0.05);
    },
  };
}

// ---------------------------------------------------------------- 别的玩家：模型 + 从模拟里取姿势
const SKINS = ['steve', 'alex', 'steve_hoodie', 'alex_blue', 'steve_red', 'steve_white', 'steve_suit'];
function posePlayer(P, s, sw) {
  const l = limbs(s);
  at(P, s.x, s.y, s.z, Math.PI - s.body);
  P.legR.rotation.set(l.legR, 0, 0); P.legL.rotation.set(l.legL, 0, 0);
  P.armR.rotation.set(l.armR, 0, 0.05); P.armL.rotation.set(l.armL, 0, -0.05);
  if (sw !== null) { const a = Math.sin(Math.sqrt(sw) * Math.PI); P.armR.rotation.x = -1.6 * a - 0.2; P.armR.rotation.y = -0.4 * a; }
  let d = s.yaw - s.body; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
  P.head.rotation.set(-s.pitch, -d, 0);
  P.body.rotation.x = 0; P.body.position.y = 0;
}

// ---------------------------------------------------------------- 动作样片
// 我：出生台（正南）→ 疾跑去丰饶角开箱 → 跑进北边的树林 → 峡谷边转身蹲着往后搭路 → 过去以后原地垫高 3 格 → 看下面跑过去的人
function demoSim() {
  return once('demoSim', () => {
    const S = hgWorld();
    const chestCells = new Set(S.chests.map(c => `${c.x},1,${c.z}`));
    const sim = new Sim({ solid: (x, y, z) => { const b = S.v.get(x, y, z); return (!!b && b !== 'leaves') || chestCells.has(`${x},${y},${z}`); } }, TL.duration + 0.5);
    const me = sim.add({ name: 'me', pos: [0.5, 2, 11.5], yaw: 0, pitch: -0.08 });
    // 0–2.4 秒：站在出生台上左右看看（正北是丰饶角）
    me.look(0.2, { yaw: -0.6, pitch: -0.04, w: 4 }).look(1.15, { yaw: 0.55, pitch: -0.03, w: 4 }).look(1.95, { at: [0.5, 1.2, 3.5], w: 5 });
    // 疾跑去正南那只箱子，低头开箱
    me.goto(2.4, [[0.5, 4.9]], 'sprint', { look: { path: -0.25, w: 6 } });
    me.look(3.55, { at: [0.5, 1.3, 3.5], w: 7 });
    me.swing(4.25, 'use');
    me.hold(5.2, 'planks');
    // 拿完往北跑进树林
    me.goto(5.5, DEMO_PATH.slice(2, 9), 'sprint', { look: { path: -0.06, w: 5 } });
    // 峡谷边：转身、低头，蹲着往后退着搭两格（任务开始时自动转身）
    me.bridge(9.0, [0, -1], 2, { block: 'planks' });
    // 过了峡谷：转回来走几步，原地垫高 3 格，再抬头看下面
    me.goto(9.0, [[-0.5, -31.5]], 'walk', { look: { path: -0.1, w: 5 } });
    me.pillar(9.0, 3, { block: 'planks' });
    // 别人：几个疾跑去中间，几个往外跑
    const others = [];
    [[3, 'center'], [5, 'out'], [7, 'center'], [9, 'out'], [15, 'center'], [17, 'out'], [19, 'center'], [21, 'out'], [1, 'out'], [11, 'center'], [13, 'out'], [23, 'center']].forEach(([i, plan], k) => {
      const [x, z, a] = S.peds[i];
      const o = sim.add({ name: 'p' + i, pos: [x + 0.5, 2, z + 0.5], yaw: yawTo(x, z, 0, 0) });
      o.look(0, { at: [0.5, 1.6, 0.5], w: 6 });
      const go = 2.4 + 0.12 * (k % 4);
      if (plan === 'center') {
        const cx = Math.cos(a) * 4.6, cz = Math.sin(a) * 4.6;
        o.goto(go, [[cx + 0.5, cz + 0.5]], 'sprint').look(go, { path: -0.1 });
        o.look(go + 2.3, { at: [0.5, 1.2, 0.5], w: 6 }).swing(go + 2.7, 'use');
        o.goto(go + 4.0, [[Math.cos(a + 0.5) * 9, Math.sin(a + 0.5) * 9], [Math.cos(a + 0.7) * 26, Math.sin(a + 0.7) * 26]], 'sprint').look(go + 3.9, { path: -0.05 });
      } else {
        o.goto(go, [[Math.cos(a) * 30, Math.sin(a) * 30]], 'sprint').look(go, { path: -0.02 });
      }
      others.push(o);
    });
    // 垫高以后脚下跑过去的一个人
    const runner = sim.add({ name: 'runner', pos: [-12.5, 2, -35.5], yaw: Math.PI / 2 });
    runner.y = (Math.max(...[-13, -12].map(x => heightAt(x, -36)))) + 1;
    runner.goto(18.0, RUNNER_PATH.slice(1), 'sprint').look(18.0, { path: -0.05 });
    me.look(18.75, { at: runner, w: 3.5 });
    others.push(runner);
    sim.run();
    return { sim, me, others };
  });
}

function demoFrame(t) {
  const S = hgWorld(), D = demoSim(), st = S.st;
  S.motes.update(t);
  // 放下的方块：在挥手的那一帧出现（原版没有缩放动画）
  for (const e of D.sim.events) {
    if (e.kind !== 'place') continue;
    const key = `${e.x},${e.y},${e.z}`;
    let m = S.placed.get(key);
    if (!m) { m = blockMesh(e.block, 1); m.position.set(e.x + 0.5, e.y + 0.5, e.z + 0.5); m.castShadow = m.receiveShadow = true; st.add(m); S.placed.set(key, m); }
    m.visible = t >= e.t;
  }
  // 开箱：正南那只
  const ch = S.chests.find(c => c.x === 0 && c.z === 3);
  if (ch) ch.c.setOpen(E.outCubic(prog(t, 4.3, 0.25)) * (1 - prog(t, 5.6, 0.25)));
  if (!S.models) S.models = D.others.map((o, k) => { const P = makePlayer({ classic: SKINS[k % SKINS.length] }); st.add(P); return P; });
  D.others.forEach((o, k) => posePlayer(S.models[k], sample(o, t), swingAt(o, t)));
  // 我：相机 = 眼睛
  const s = sample(D.me, t);
  const hs = Math.hypot(s.vx, s.vz), sprintK = clamp((hs - 4.4) / 1.0);
  const fov = 70 * (1 + 0.09 * sprintK);   // 疾跑时视野变宽（原版 ×1.15，这里收一点）
  if (Math.abs(st.camera.fov - fov) > 1e-3) { st.camera.fov = fov; st.camera.updateProjectionMatrix(); }
  const bv = placeCamera(st.camera, s);
  st.focus.set(s.x, s.y, s.z); st.placeSun();
  if (!S.hand) { S.hand = makeHand(); st.camera.add(S.hand.group); }
  S.hand.update(s, swingAt(D.me, t), heldAt(D.me, t), bv);
  return st;
}
function demoOverlay(g, t) {
  const D = demoSim();
  const placed = D.sim.events.filter(e => e.kind === 'place' && e.t <= t && e.who === 'me').length;
  HUD.crosshair(g, 0.9);
  HUD.hotbar(g, [t >= 4.6 ? { icon: 'tile:planks', n: 24 - placed } : null, t >= 4.8 ? { icon: 'sprite:sword:sword_iron', n: 1 } : null], t >= 5.2 ? 0 : 3, { xp: 0.1 });
  g.save(); g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(24, 24, 700, 64);
  const lab = t < 2.4 ? '出生台上看看四周' : t < 5.4 ? '疾跑去丰饶角开箱' : t < 9.6 ? '疾跑进树林' : t < 15.0 ? '峡谷边：转身，蹲着往后退着搭路' : t < 17.2 ? '走两步' : t < 18.75 ? '原地跳起来垫高 3 格' : '看下面跑过去的人';
  HUD.mcText(g, '动作样片 · ' + lab, 44, 66, { size: 28, color: '#ffffff' });
  g.restore();
}
SCENES.demo = { frame: demoFrame, overlay: demoOverlay, bars: () => 0, tone: false, glow: 0.12, satGuard: false, cues: () => [] };
// 量镜头（tools/render.mjs probe）：眼睛的位置和朝向
window.__camProbe = t => { const s = sample(demoSim().me, t); return [s.x, s.y + s.eye, s.z, s.yaw, s.pitch]; };
window.__simEvents = () => demoSim().sim.events.map(e => [e.t.toFixed(2), e.kind, e.x, e.y, e.z, e.who]);
