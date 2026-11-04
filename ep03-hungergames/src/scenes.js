// EP02 空岛战争 · 场景（第七轮起：边打边讲，一局空岛战争的第一人称实况）。每个场景：frame(t) 摆好 3D 舞台并返回它；overlay(g, t) 画 2D 叠加层；cues() 列出音效 / 配乐提示点。
// 所有动作都锚定在旁白上：L('C02').start、wordTime('C02', '开箱子') 等，换了配音、时长变了，画面会自动跟着走。
// 画面是 2.39:1 宽银幕（上下各 138px 黑边由 main.js 画），构图只用中间那一条（y 138–942）。
import * as THREE from 'three';
import { W, H, L, SCENE, wordTime, prog, clamp, lerp, E, env, hash, rng, track } from './util.js';
import { Stage, mixPreset, island, tree, topY, decoMesh, scatterDeco, Voxels, buildVoxelMesh, mistLayer } from './world.js';
import { makePlayer, makeBed, Bursts, makeGlow, makeCrowd, Motes, makeChest, makeCage, makeFPV } from './entities.js';
import { blockMesh, itemMesh, voxelMaterials } from './voxel.js';
import * as O from './overlay.js';
import * as HUD from './hud.js';
import { once, project, at, shake, dateline, pin, quoteCard } from './kit.js';

export const SCENES = {};

// ---------------------------------------------------------------- 共用的小道具
// 挂在柱子上的灯笼：点光源 + 光晕 + 亮 / 灭两种模型，set(k) 调亮度（0 = 熄灭）
function lantern(st, x, y, z, o = {}) {
  const color = o.color || '#ffae5e', base = o.i ?? 9;
  const lit = blockMesh('lantern', o.size || 0.5); lit.position.set(x, y, z); st.add(lit);
  const unlit = new THREE.Mesh(lit.geometry, voxelMaterials().opaque); unlit.scale.copy(lit.scale); unlit.position.copy(lit.position); unlit.visible = false; st.add(unlit);
  const light = new THREE.PointLight(color, base, o.d || 12, 1.5); light.position.set(x, y + 0.1, z); st.add(light);
  const glow = makeGlow(color, o.glow || 2.4, 0.7); glow.position.set(x, y, z); st.add(glow);
  return {
    set(k) { light.intensity = base * k; glow.material.opacity = 0.7 * Math.min(1, k); lit.visible = k > 0.06; unlit.visible = !lit.visible; },
  };
}
const candle = (t, i) => 0.9 + 0.1 * Math.sin(t * 13 + i * 2.1) * Math.sin(t * 7.3 + i);
const POST_MAT = new THREE.MeshLambertMaterial({ color: '#3a2b1e' });
function lampPost(st, x, z, h = 2.6, y0 = 1) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, h, 0.2), POST_MAT);
  m.position.set(x, y0 + h / 2, z); m.castShadow = m.receiveShadow = true; st.add(m);
  return y0 + h;
}
const mists = (st, top = '#ffffff', deep = '#7fb0ea', a = 0.2, b = 0.6) => {
  const list = [mistLayer({ y: -9, color: top, opacity: a }), mistLayer({ y: -16, color: deep, opacity: b, repeat: 3, speed: 0.002 })];
  list.forEach(m => st.add(m));
  return list;
};

// 原版 Skyblock 那种 L 形小岛：长边 6 格、短边 3 格、宽 3 格，三层厚（草、土、土）。
// (ox, oz) 是 6×6 外框的最小角，rot 每加 1 绕外框中心转 90°；返回树、箱子所在的格子和外框中心
const L_CELLS = (() => { const c = []; for (let x = 0; x < 6; x++) for (let z = 0; z < 3; z++) c.push([x, z]); for (let x = 0; x < 3; x++) for (let z = 3; z < 6; z++) c.push([x, z]); return c; })();
function lIsland(v, ox, oy, oz, rot = 0, o = {}) {
  const cell = ([x, z]) => { let dx = x + 0.5 - 3, dz = z + 0.5 - 3; for (let i = 0; i < rot; i++) [dx, dz] = [-dz, dx]; return [ox + Math.floor(dx + 3), oz + Math.floor(dz + 3)]; };
  for (const c of L_CELLS) { const [x, z] = cell(c); v.set(x, oy, z, o.top || 'grass'); v.set(x, oy - 1, z, 'dirt'); v.set(x, oy - 2, z, o.base || 'dirt'); }
  return { tree: cell([1, 4]), chest: cell([5, 1]), corner: cell([1, 1]), center: [ox + 3, oz + 3] };
}

// 一张如今常见的空岛战争地图：中岛 + 一圈玩家岛；返回每座玩家岛的格子坐标和方位角（第 0 座在正南，面朝中岛）
function skywarsMap(v, o = {}) {
  const n = o.n || 8, R = o.r || 17, seed = o.seed || 900;
  island(v, 0.5, 0, 0.5, o.mid || 6.2, seed, { depth: 8 });
  tree(v, -4, 1, 3, seed + 50, 4);
  const spots = [];
  for (let i = 0; i < n; i++) {
    const a = (o.a0 ?? Math.PI / 2) + i * Math.PI * 2 / n, x = Math.round(Math.cos(a) * R), z = Math.round(Math.sin(a) * R);
    island(v, x + 0.5, 0, z + 0.5, o.ir || 3.3, seed + 1 + i, { depth: 5 });
    if (i % 2 === 1) tree(v, x + Math.round(Math.cos(a + 1.6) * 2), 1, z + Math.round(Math.sin(a + 1.6) * 2), seed + 20 + i, 4);
    spots.push({ x, z, a });
  }
  return spots;
}
// 中岛的三个箱子（北半边，打斗在东边，搭路从南边上来）
const MID_CHESTS = [[-3, -1, 0.9], [-1, -4, 0.2], [2, -4, -0.4]];

// 时间线：一条细线 + 年份刻度，高亮某一年，上面一句说明
function timeline(g, t, t0, t1, year, caption, span = [2011, 2020]) {
  const a = env(t, t0, t1, 0.6, 0.4);
  if (a <= 0) return;
  const x0 = 360, x1 = W - 360, y = 760, k = E.inOutCubic(prog(t, t0, 1.0));
  const X = yr => lerp(x0, x1, (yr - span[0]) / (span[1] - span[0]));
  g.save(); g.globalAlpha = a;
  g.fillStyle = 'rgba(239,234,224,0.45)'; g.fillRect(x0, y, (x1 - x0) * k, 1.5);
  for (let yr = span[0]; yr <= span[1]; yr++) {
    const x = X(yr), on = yr === year, kk = prog(t, t0 + 0.06 * (yr - span[0]), 0.4);
    if (kk <= 0) continue;
    g.globalAlpha = a * kk;
    g.fillStyle = on ? O.COL.brass : 'rgba(239,234,224,0.55)'; g.fillRect(x - 0.75, y - (on ? 14 : 7), 1.5, on ? 28 : 14);
    O.txt(g, String(yr), x, y + 40, { size: on ? 30 : 20, family: O.FONT.serif, weight: 600, align: 'center', color: on ? O.COL.brass : 'rgba(239,234,224,0.55)', shadow: false });
  }
  g.globalAlpha = a;
  const xm = X(year);
  g.fillStyle = O.COL.brass; g.beginPath(); g.arc(xm, y, 6, 0, Math.PI * 2); g.fill();
  O.filmText(g, t, t0 + 0.6, t1, caption, xm, y - 40, { size: 34, weight: 600, spacing: 3, spread: 6, fin: 0.6, blurIn: 5 });
  g.restore();
}
// 一块大字（可带上方小字），从模糊收拢到清晰
function bigWord(g, t, t0, t1, word, x, y, o = {}) {
  O.filmText(g, t, t0, t1, word, x, y, { size: o.size || 120, weight: 900, spacing: o.spacing ?? 8, spread: 20, fout: 0.35, color: o.color, glow: o.glow, glowBlur: o.glowBlur });
  if (o.kicker) O.kicker(g, o.kicker, x, y + (o.size || 120) * 0.5, env(t, t0 + 0.35, t1, 0.5, 0.3), { size: 24, spacing: 8, color: o.kickerColor || O.COL.brass });
}


// 简笔的设备图标（线条）：显示器、手机、手柄
function deviceIcon(g, kind, x, y, a, s = 1) {
  if (a <= 0) return;
  g.save(); g.globalAlpha *= a; g.translate(x, y); g.scale(s, s);
  g.strokeStyle = O.COL.bone; g.lineWidth = 3; g.lineJoin = 'round';
  if (kind === 'pc') { O.rrect(g, -46, -34, 92, 60, 5); g.stroke(); g.beginPath(); g.moveTo(-14, 40); g.lineTo(14, 40); g.moveTo(0, 26); g.lineTo(0, 40); g.stroke(); }
  if (kind === 'phone') { O.rrect(g, -22, -40, 44, 80, 7); g.stroke(); g.beginPath(); g.moveTo(-6, 31); g.lineTo(6, 31); g.stroke(); }
  if (kind === 'pad') {
    g.beginPath(); g.moveTo(-40, -14); g.quadraticCurveTo(-50, 30, -32, 30); g.quadraticCurveTo(-20, 30, -14, 14); g.lineTo(14, 14); g.quadraticCurveTo(20, 30, 32, 30); g.quadraticCurveTo(50, 30, 40, -14); g.quadraticCurveTo(36, -24, 24, -24); g.lineTo(-24, -24); g.quadraticCurveTo(-36, -24, -40, -14); g.closePath(); g.stroke();
    g.beginPath(); g.moveTo(-30, -4); g.lineTo(-18, -4); g.moveTo(-24, -10); g.lineTo(-24, 2); g.stroke();
    g.beginPath(); g.arc(22, -8, 3, 0, Math.PI * 2); g.arc(30, 0, 3, 0, Math.PI * 2); g.stroke();
  }
  g.restore();
}
// 一个圆，三个节点，沿圆周依次连起来；k[i] 是第 i 段弧画到多少
const LOOP = [['空岛生存', 'SKYBLOCK · 2011', -Math.PI / 2], ['空岛战争', 'SKYWARS · 2013', Math.PI / 6], ['空岛生存', 'HYPIXEL SKYBLOCK · 2019', Math.PI * 5 / 6]];
function loopDiagram(g, t, T, s) {
  const a = env(t, T.tL05 - 0.2, s.end + 0.3, 0.6, 0.3);
  if (a <= 0) return;
  const cx = 600, cy = 545, R = 180;
  g.save(); g.globalAlpha = a;
  const gr = g.createLinearGradient(0, 0, 1000, 0);
  gr.addColorStop(0, 'rgba(4,8,16,0.6)'); gr.addColorStop(0.6, 'rgba(4,8,16,0.3)'); gr.addColorStop(1, 'rgba(4,8,16,0)');
  g.fillStyle = gr; g.fillRect(0, 138, 1000, H - 276);
  g.strokeStyle = 'rgba(239,234,224,0.16)'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
  const seg = [[T.tL05, 0.6], [T.tL05 + 0.5, 0.6], [T.tBack, 1.4]];
  seg.forEach(([t0, d], i) => {
    const k = E.inOutCubic(prog(t, t0, d)); if (k <= 0) return;
    const a0 = LOOP[i][2], a1 = (i === 2 ? LOOP[0][2] + Math.PI * 2 : LOOP[i + 1][2]), am = lerp(a0, a1, k);
    g.strokeStyle = i === 2 ? O.COL.brass : O.COL.bone; g.lineWidth = i === 2 ? 4 : 3;
    g.beginPath(); g.arc(cx, cy, R, a0 + 0.12, Math.max(a0 + 0.12, am - 0.12)); g.stroke();
    if (k > 0.15) { const x = cx + Math.cos(am - 0.12) * R, y = cy + Math.sin(am - 0.12) * R, d2 = am + Math.PI / 2 - 0.12;
      g.fillStyle = g.strokeStyle; g.beginPath(); g.moveTo(x + Math.cos(d2) * 12, y + Math.sin(d2) * 12); g.lineTo(x + Math.cos(d2 + 2.5) * 12, y + Math.sin(d2 + 2.5) * 12); g.lineTo(x + Math.cos(d2 - 2.5) * 12, y + Math.sin(d2 - 2.5) * 12); g.closePath(); g.fill(); }
  });
  const home = E.outCubic(prog(t, T.tHome, 0.6));
  LOOP.forEach(([w, sub, ang], i) => {
    const t0 = [T.tL05 - 0.1, T.tL05 + 0.4, T.tL05 + 0.9][i], k = E.outBack(prog(t, t0, 0.45));
    if (k <= 0) return;
    const x = cx + Math.cos(ang) * R, y = cy + Math.sin(ang) * R, hot = i === 0 && home > 0;
    g.fillStyle = hot ? O.COL.brass : '#0c1220'; g.strokeStyle = hot ? O.COL.brass : O.COL.bone; g.lineWidth = 2;
    g.beginPath(); g.arc(x, y, 9 * k + (hot ? 5 * home : 0), 0, Math.PI * 2); g.fill(); g.stroke();
    const lx = i === 0 ? x : i === 1 ? x + 26 : x - 26, al = i === 0 ? 'center' : i === 1 ? 'left' : 'right', ly = i === 0 ? y - 48 : y + 14;
    O.txt(g, w, lx, ly, { size: 40, family: O.FONT.serif, weight: 900, align: al, color: hot ? O.COL.brass : O.COL.bone, alpha: Math.min(1, k) });
    O.kicker(g, sub, lx, ly + 34, Math.min(1, k), { align: al, size: 18, spacing: 4, color: O.COL.bone });
  });
  O.filmText(g, t, T.tHome, s.end + 0.3, '回到起点', cx, cy + 14, { size: 44, weight: 900, spacing: 8, spread: 10, fin: 0.6, blurIn: 5, color: O.COL.brass });
  g.restore();
}
// =================================================================== 边打边讲：一局空岛战争的第一人称实况
// 整期是同一局：笼子里倒数 → 开自家岛上的箱子 → 搭路去中岛 → 在中岛打架 → 开中岛的箱子 → 打到天黑 → 被最后一个对手打下虚空。
// 每到一步，右上角弹出原版样式的“进度达成”，旁白讲对应的那段历史。
// 画面是 16:9 满屏的游戏画面（不加宽银幕黑边），下面是物品栏、血量，右边是记分板，字幕压在物品栏上面。
// 镜头就是玩家的眼睛：pos = 眼睛的位置，yaw = 左右（0 朝北，也就是朝中岛），pitch = 上下（负数往下看）。
const RING = Array.from({ length: 8 }, (_, i) => { const a = Math.PI / 2 + i * Math.PI / 4; return { x: Math.round(Math.cos(a) * 17), z: Math.round(Math.sin(a) * 17), a }; });
const RING_SKINS = ['steve', 'alex', 'steve_hoodie', 'alex_blue', 'steve_red', 'steve_white', 'alex', 'steve_suit'];
const EYE = 1.62;
const HOME = { x: -0.5, z: 18.5 };
const HOME_TREE = [2, 19];              // 自家岛（正南那座）上站的格子
const HOME_CHEST = [-3, 18];                     // 自家岛的箱子
const BRIDGE_X = -1;                             // 搭向中岛的那条路在 x = -1 这一列
const DUEL = { me: [-3.2, 0.9], foe: [-5.3, 0.6] };   // “就像这样！”：中岛西边沿上
const FINAL = { me: [2.6, 4.3], foe: [2.3, 1.2] };     // 最后一个对手：从北边过来，把我往南边打下去
const dirOf = (yaw, pitch) => [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
function eye(st, pos, yaw, pitch, fov = 70) {
  const d = dirOf(yaw, pitch);
  st.look(pos, [pos[0] + d[0], pos[1] + d[1], pos[2] + d[2]], fov);
}
// 从 (x, z) 看向 (tx, tz) 的 yaw
const yawTo = (x, z, tx, tz) => Math.atan2(tx - x, -(tz - z));
// 角度插值（走最短的那一圈）
function lerpAng(a, b, k) { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * k; }
// 一串关键帧：[[t, x, y, z, yaw, pitch], ...]。用单调三次插值（PCHIP）连成一条平滑的路径：
// 经过关键帧时速度是连续的，不会每到一个点就停一下再出发（之前“一走一停”的机械感就是这个）；单调，所以也不会冲过头。
// 两个相同的关键帧之间就是停住不动。yaw 先展开成连续的角度再插值。
function pchip(ts, vs, t) {
  const n = ts.length;
  if (t <= ts[0]) return vs[0];
  if (t >= ts[n - 1]) return vs[n - 1];
  let i = 0; while (t > ts[i + 1]) i++;
  const h = [], d = [];
  for (let k = 0; k < n - 1; k++) { h.push(Math.max(1e-6, ts[k + 1] - ts[k])); d.push((vs[k + 1] - vs[k]) / h[k]); }
  const m = k => {
    if (k === 0) return d[0];
    if (k === n - 1) return d[n - 2];
    if (d[k - 1] * d[k] <= 0) return 0;
    const w1 = 2 * h[k] + h[k - 1], w2 = h[k] + 2 * h[k - 1];
    return (w1 + w2) / (w1 / d[k - 1] + w2 / d[k]);
  };
  const u = (t - ts[i]) / h[i], u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * vs[i] + (u3 - 2 * u2 + u) * h[i] * m(i) + (-2 * u3 + 3 * u2) * vs[i + 1] + (u3 - u2) * h[i] * m(i + 1);
}
function path(t, keys) {
  const ts = keys.map(k => k[0]);
  const yaws = [keys[0][4]];
  for (let i = 1; i < keys.length; i++) { let d = keys[i][4] - yaws[i - 1]; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; yaws.push(yaws[i - 1] + d); }
  return [1, 2, 3].map(c => pchip(ts, keys.map(k => k[c]), t)).concat([pchip(ts, yaws, t), pchip(ts, keys.map(k => k[5]), t)]);
}
function matchWorld() {
  return once('match', () => {
    const st = new Stage({ preset: 'cine_morning', focus: [0, 0, 6], shadowSpan: 34, clouds: false });
    st.scene.add(st.camera);
    const v = new Voxels();
    // 自家岛的树种在长边东头（身后右侧），搭路往北看时不挡镜头
    const isles = RING.map((p, i) => { const I = lIsland(v, p.x - 3, 0, p.z - 3, 2); if (i === 0) I.tree = HOME_TREE; tree(v, I.tree[0], 1, I.tree[1], 760 + i, 4); return I; });
    island(v, 0.5, 0, 0.5, 6.2, 900, { depth: 8 });   // 中岛不种树：打架、开箱都在中岛上，树冠会挡住大半个画面
    st.add(buildVoxelMesh(v));
    // 箱子：每座岛一只，中岛三只
    const chests = isles.map((I, i) => { const c = makeChest(); at(c, I.chest[0] + 0.5, 1, I.chest[1] + 0.5, i === 0 ? Math.PI / 2 : Math.atan2(-RING[i].x, -RING[i].z)); st.add(c); return c; });
    const mids = MID_CHESTS.map(([x, z, ry]) => { const c = makeChest(); at(c, x + 0.5, 1, z + 0.5, ry); st.add(c); return c; });
    // 玻璃笼：每座岛一只，罩在站的那一格上方（笼底 y = 5）
    // 站的格子在 L 形长边的正中（和自家岛的 HOME 一样）：(p.x - 0.5, p.z + 1.5)
    const cages = RING.map(p => { const c = makeCage(Voxels, buildVoxelMesh, p.x - 1, 5, p.z + 1); st.add(c); return { mesh: c, x: p.x - 0.5, z: p.z + 1.5 }; });
    // 我搭的路：x = -1 这一列，从自家岛北沿一直到中岛
    const myBridge = [];
    for (let z = 16; z >= 6; z--) if (!v.get(BRIDGE_X, 0, z)) { const m = blockMesh('planks', 1); m.position.set(BRIDGE_X + 0.5, 0.5, z + 0.5); m.visible = false; st.add(m); myBridge.push(m); }
    // 别人搭的路：西边（第 2 座岛，羊毛是黄色）和东边、北边
    const otherBridge = (from, team) => {
      const p = RING[from], cells = [], ux = -Math.sign(p.x), uz = -Math.sign(p.z);
      let x = Math.round(p.x * 0.75), z = Math.round(p.z * 0.75);
      for (let k = 0; k < 16 && !v.get(x, 0, z); k++) { cells.push([x, z]); x += ux; z += uz; }
      return cells.map(([x, z]) => { const m = blockMesh('wool_' + team, 1); m.position.set(x + 0.5, 0.5, z + 0.5); m.visible = false; st.add(m); return m; });
    };
    const bridges = { west: otherBridge(2, 'yellow'), east: otherBridge(6, 'blue'), north: otherBridge(4, 'red') };
    // 对手
    const foes = RING.map((p, i) => { const pl = makePlayer({ classic: RING_SKINS[i], armor: i === 4 ? '#c9ccd1' : null }); if (i === 4) pl.hold(itemMesh('sword', 'sword_iron', 0.62)); st.add(pl); return pl; });
    // 超级模式：外圈 12 座岛，从云海下面升上来
    const mega = Array.from({ length: 12 }, (_, i) => {
      const a = i / 12 * Math.PI * 2 + 0.26, vv = new Voxels(); island(vv, 0.5, 0, 0.5, 3.0, 620 + i, { depth: 5 });
      if (i % 3 === 0) tree(vv, 1, 1, -1, 640 + i, 4);
      const grp = new THREE.Group(); grp.add(buildVoxelMesh(vv)); grp.position.set(Math.round(Math.cos(a) * 33), 0, Math.round(Math.sin(a) * 33)); st.add(grp);
      return grp;
    });
    // 中岛上后来的人群（Hypixel 那段）
    const R = rng(660), spots = [];
    RING.forEach((p, i) => { if (i) for (let k = 0; k < 2; k++) spots.push([p.x * 0.85 + (R() - 0.5) * 3, 1, p.z * 0.85 + (R() - 0.5) * 3, Math.atan2(-p.x, -p.z), RING_SKINS[(i + k) % 8]]); });
    const crowd = makeCrowd(spots, 41); st.add(crowd);
    // 第一人称的手
    const fpv = makeFPV({ skin: { shirt: '#00a3a3', seed: 2 } });
    st.camera.add(fpv.group);
    const held = { planks: blockMesh('planks', 0.3), sword: itemMesh('sword', 'sword_iron', 0.62) };
    const fx = new Bursts(900); st.add(fx.mesh);
    const motes = new Motes(240, [[-30, -4, -30], [30, 10, 30]], { color: '#fff1d8', size: 0.05, opacity: 0.35, seed: 29 }); st.add(motes);
    const ms = mists(st, '#ffffff', '#86a8d6', 0.24, 0.62);
    return { st, chests, mids, cages, myBridge, bridges, foes, mega, crowd, fpv, held, fx, motes, mists: ms };
  });
}
// 时间点（全部锚在旁白上）
function mt() {
  const tBreak = wordTime('G02', '开') - 0.05;
  return {
    tCount: [wordTime('G02', '三'), wordTime('G02', '二'), wordTime('G02', '一')], tBreak,
    tTurnChest: L('G03').start - 0.1, tOpen: wordTime('G03', '开箱') - 0.3, tClose: L('G04').start - 0.05,
    // 开箱以后，鼠标把四样东西一件件拿进物品栏（每件飞 0.3 秒）
    tPick: [0, 1, 2, 3].map(k => wordTime('G03', '开箱') + 0.35 + 0.34 * k),
    // 换到木板（准备搭路）、换到剑（准备打架）
    tSelBlock: L('G07').start - 0.3, tSelSword: L('G10').start + 0.6,
    tTree: wordTime('G04', '一个箱子') + 0.15, tVoid: wordTime('G04', '脚下') - 0.2, tSky: L('G05').start - 0.1, tRing: L('G06').start - 0.1,
    tBuild: L('G07').start + 0.2, tBuildEnd: L('G08').end - 0.4,
    tWar: L('G09').start - 0.1, tRules: L('G10').start - 0.1, tHit: wordTime('G11', '这样') - 0.05, tPvp: L('G12').start - 0.1, tPost: L('G13').start - 0.1,
    tAsk: L('G14').start - 0.1, tMidOpen: wordTime('G15', '开源插件') - 0.2, tHover: L('G16').start + 0.1, tShort: L('G17').start - 0.1,
    tHyp: L('G18').start - 0.1, tMega: L('G19').start - 0.1, tCount2: L('G20').start - 0.1, tRule: L('G21').start - 0.1,
    tCn: L('G22').start - 0.1, tMedia: L('G23').start - 0.1, tNames: L('G24').start - 0.1, tStop: L('G25').start - 0.1,
    tOut: L('G26').start - 0.1, tHive: L('G27').start - 0.1, tSB: L('G28').start - 0.1, tLoop: L('G29').start - 0.1,
    tLast: L('G30').start - 0.1, tMuse: L('G31').start - 0.1, tKnock: L('G32').start + 0.15, tDead: L('G33').start - 0.2, tAskEnd: L('G34').start - 0.1, tBlack: L('G34').end + 0.9,
  };
}
// 天色：一局从早上打到黄昏
const SKY = [['cine_morning', 'cage'], ['cine_day', 'bridge'], ['cine_gold', 'hypixel'], ['cine_dusk', 'final']];
function skyAt(t) {
  const marks = SKY.map(([p, id]) => [p, SCENE[id].start]);
  marks[marks.length - 1][1] = L('G31').start;
  for (let i = 0; i < marks.length - 1; i++) {
    const [a, ta] = marks[i], [b, tb] = marks[i + 1];
    if (t < tb) return mixPreset(a, b, E.inOutSine(prog(t, ta, tb - ta)));
  }
  return marks[marks.length - 1][0];
}
// 物品栏：开箱以后拿到木板和铁剑
// 物品栏：开箱时一件件放进来；搭路时木板一块块变少
const PICK_FLY = 0.3;
function slotsAt(t, T) {
  const landed = k => t >= T.tPick[k] + PICK_FLY;
  const S = matchWorld(), nB = S.myBridge.length, dtB = (T.tBuildEnd - T.tBuild) / nB;
  const used = t < T.tBuild ? 0 : Math.min(nB, Math.floor((t - T.tBuild) / dtB) + 1);
  return [landed(0) ? { icon: 'tile:planks', n: 32 - used } : null, landed(1) ? { icon: 'sprite:sword:sword_iron', n: 1 } : null, landed(2) ? { icon: 'sprite:pickaxe:pickaxe_iron', n: 1 } : null];
}
// 选中的格子：开局选在空着的第 4 格（手里什么都没有），搭路前换到木板，打架前换到剑
function selAt(t, T) { return t >= T.tSelSword ? 1 : t >= T.tSelBlock ? 0 : 3; }
// 记分板：剩余玩家、击杀
function boardAt(t, T) {
  const left = t < T.tHit ? 8 : t < T.tMega ? 7 : t < T.tCn ? 6 : t < T.tOut ? 4 : t < T.tLast ? 3 : 2;
  const kills = t < T.tHit ? 0 : t < T.tCn ? 1 : t < T.tLast ? 2 : 3;
  return [['剩余玩家：', left], ['击杀：', kills], ['模式：', t >= T.tMega ? '超级' : '单挑']];
}
// 每一段的镜头
function camAt(t, T, S) {
  const y0 = 1 + EYE, yc = 6 + EYE;
  const c = [];
  // 笼子里：环顾四周（看别的笼子），笼子碎了落到岛上
  c.push([L('G01').start - 1.0, HOME.x, yc, HOME.z, -0.7, -0.05], [L('G01').start + 2.5, HOME.x, yc, HOME.z, 0.5, -0.02], [T.tCount[0] - 0.4, HOME.x, yc, HOME.z, 0.05, -0.12]);
  c.push([T.tBreak, HOME.x, yc, HOME.z, 0, -0.12], [T.tBreak + 0.55, HOME.x, y0, HOME.z, 0, -0.18]);
  // 转身开箱 → 看树 → 看脚下的虚空 → 看远处一圈岛
  const chestYaw = yawTo(HOME.x, HOME.z, HOME_CHEST[0] + 0.5, HOME_CHEST[1] + 0.5);
  c.push([T.tTurnChest, HOME.x, y0, HOME.z, 0, -0.18], [T.tOpen - 0.15, HOME.x, y0, HOME.z, chestYaw, -0.62], [T.tClose, HOME.x, y0, HOME.z, chestYaw, -0.62]);
  c.push([T.tTree, HOME.x, y0, HOME.z, yawTo(HOME.x, HOME.z, HOME_TREE[0] + 0.5, HOME_TREE[1] - 1.2), -0.02]);
  c.push([T.tVoid + 0.6, HOME.x, y0, HOME.z + 1.35, Math.PI, -1.32], [T.tSky, HOME.x, y0, HOME.z + 1.35, Math.PI + 0.15, -1.25]);
  c.push([T.tSky + 1.6, HOME.x, y0, HOME.z, -2.2, -0.04], [T.tRing - 0.1, HOME.x, y0, HOME.z, -0.9, -0.04], [L('G06').end + 0.4, HOME.x, y0, HOME.z - 0.6, 0, -0.12]);
  // 搭路：边低头放木板边往前走
  const zEnd = 6.8, nB = S.myBridge.length;
  // （往前、略低头看：脚下的路一块块往中岛方向长；镜头一直在路的最前端后面约 3 格，中岛在画面上方）
  const zEdge = k => 16.5 - k;   // 放了 k 块以后，路的最前端
  c.push([T.tBuild - 0.2, HOME.x, y0, zEdge(0) + 2.6, 0, -0.42]);
  for (let k = 1; k <= 4; k++) c.push([T.tBuild + k / 4 * (T.tBuildEnd - T.tBuild), HOME.x, y0, zEdge(nB * k / 4) + 2.6, 0.03 * Math.sin(k * 2), -0.4 + 0.02 * (k % 2)]);
  // 上了中岛：抬头看中岛和别人的路 → 走到西边沿 → 打人
  c.push([T.tWar + 0.6, HOME.x, y0, zEnd, -0.15, -0.08], [T.tRules + 1.0, HOME.x, y0, zEnd - 0.5, -0.6, -0.1], [T.tRules + 3.5, -2.0, y0, 2.5, -1.2, -0.08]);
  c.push([T.tHit - 0.5, DUEL.me[0], y0, DUEL.me[1], yawTo(...DUEL.me, ...DUEL.foe), -0.1], [T.tHit + 1.0, DUEL.me[0], y0, DUEL.me[1], yawTo(...DUEL.me, ...DUEL.foe) + 0.05, -0.32]);
  c.push([T.tPvp + 0.5, DUEL.me[0], y0, DUEL.me[1], -1.9, -0.06], [T.tPost + 0.5, DUEL.me[0], y0, DUEL.me[1], -2.6, -0.05], [L('G13').end, -2.6, y0, 0.3, -2.9, -0.08]);
  // 开中岛的箱子
  const mc = MID_CHESTS[0], mcYaw = yawTo(-2.6, 0.6, mc[0] + 0.5, mc[1] + 0.5);
  c.push([T.tMidOpen - 0.4, -2.6, y0, 0.6, mcYaw, -0.75], [T.tShort + 0.3, -2.6, y0, 0.6, mcYaw, -0.75]);
  // Hypixel、中国版、后来：站在中岛中间，慢慢转着看一圈
  // （太阳在东北方向，这一段镜头一直朝南、西南、西，顺光）
  c.push([T.tHyp + 1.0, 1.5, y0, -1.5, 2.7, 0.0], [T.tMega + 0.2, 1.8, y0, -1.8, 3.1, 0.03], [T.tCount2, 1.8, y0, -1.8, 3.5, 0.0], [T.tRule, 2.2, y0, -2.2, 3.0, -0.08]);
  c.push([T.tCn + 0.5, 2.2, y0, -2.2, 3.4, 0.02], [T.tNames, 2.5, y0, -1.5, 3.9, 0.04], [T.tStop, 2.5, y0, -1.5, 4.2, 0.02], [T.tOut, 2.6, y0, 0.2, 3.7, 0.02]);
  c.push([T.tHive, 2.6, y0, 0.2, 3.2, 0.03], [T.tSB, 2.8, y0, 1.6, 2.8, 0.02], [T.tLoop, 2.8, y0, 3.0, 3.3, 0.04], [T.tLast, FINAL.me[0], y0, FINAL.me[1], 2 * Math.PI, -0.05]);
  // 最后一个对手从北边过来；我看着他、又走神看远处
  c.push([T.tMuse + 0.3, FINAL.me[0], y0, FINAL.me[1], 2 * Math.PI + 0.02, -0.04], [T.tKnock - 0.3, FINAL.me[0], y0, FINAL.me[1], 2 * Math.PI + 0.75, 0.06]);
  return c.sort((a, b) => a[0] - b[0]);
}
// 被打下去以后：往后飞、往下掉，抬头看着一圈岛越来越远
function fallCam(t, T) {
  const u = t - T.tKnock;
  const x = FINAL.me[0] + 1.2 * u, z = FINAL.me[1] + 4.2 * u - 0.6 * u * u, y = 1 + EYE + 2.4 * u - 6 * u * u;
  return [x, y, z, 2 * Math.PI + 0.75 - 0.6 * Math.min(1, u), Math.min(1.25, 0.06 + 1.4 * u)];
}
// 场景之间共用的“画一帧”
function matchFrame(t, s) {
  const T = mt(), S = matchWorld(), st = S.st;
  st.setPreset(skyAt(t));
  S.motes.update(t); S.mists.forEach(m => m.update(t));
  // 笼子
  if (!S.burst) {
    S.cages.forEach((c, i) => S.fx.add(T.tBreak + 0.04 * i, [c.x, 7.2, c.z], { n: i ? 50 : 130, speed: 4, gravity: 9, size: 0.08, up: 0.3, upVar: 0.9, colors: ['#e8f6ff', '#bfe3ff', '#ffffff'], seed: 70 + i, life: 1.4 }));
    S.fx.add(T.tHit, [DUEL.foe[0], 2.1, DUEL.foe[1]], { n: 30, speed: 2.2, gravity: 10, size: 0.06, colors: ['#ffffff', '#dddddd'], seed: 81, life: 0.6 });
    S.fx.add(T.tKnock, [FINAL.me[0], 2.2, FINAL.me[1] - 0.6], { n: 30, speed: 2.2, gravity: 10, size: 0.06, colors: ['#ffffff', '#dddddd'], seed: 82, life: 0.6 });
    S.burst = true;
  }
  S.fx.update(t);
  S.cages.forEach((c, i) => { c.mesh.visible = t < T.tBreak + 0.04 * i; });
  // 箱子
  S.chests[0].setOpen(E.outCubic(prog(t, T.tOpen, 0.3)) * (1 - prog(t, T.tClose, 0.3)));
  S.mids[0].setOpen(E.outCubic(prog(t, T.tMidOpen, 0.3)) * (1 - prog(t, T.tShort + 0.2, 0.3)));
  S.mids[1].setOpen(t > T.tRule ? 1 : 0);
  // 我的路：一块一块出现；别人的路：西边那条在 G09–G10 搭，东边、北边在 G10 以后
  const nB = S.myBridge.length, dtB = (T.tBuildEnd - T.tBuild) / nB;
  S.myBridge.forEach((m, k) => { const kk = prog(t, T.tBuild + k * dtB, 0.08); m.visible = kk > 0; m.scale.setScalar(0.7 + 0.3 * E.outBack(kk)); });
  const lay = (list, t0, dur) => list.forEach((m, k) => { const kk = prog(t, t0 + k * dur / list.length, 0.08); m.visible = kk > 0; m.scale.setScalar(0.7 + 0.3 * E.outBack(kk)); });
  lay(S.bridges.west, T.tWar - 1.5, 3.0); lay(S.bridges.east, T.tRules, 3.2); lay(S.bridges.north, T.tRules + 0.8, 3.0);
  // 对手：笼子里站着 → 落到岛上；黄队那个（第 2 座）沿西边的路走上中岛，被我打下去；红队那个（第 4 座）是最后一个对手
  S.foes.forEach((P, i) => {
    P.group.rotation.set(0, 0, 0);
    if (i === 0) { P.group.visible = false; return; }
    const c = S.cages[i], face = Math.atan2(-c.x, -c.z);
    P.group.visible = true;
    if (t < T.tBreak + 0.6) { const kf = clamp((t - T.tBreak - 0.04 * i) / 0.5); at(P, c.x, t < T.tBreak ? 6 : 6 - 5 * kf * kf, c.z, face); P.pose({ look: [0.3 * Math.sin(t + i), 0] }); return; }
    if (i === 2) {
      // 走上中岛的西边沿，被打下去
      if (t < T.tHit) {
        const k = E.inOutSine(prog(t, T.tWar - 1.0, T.tHit - T.tWar + 0.6));
        at(P, lerp(c.x, DUEL.foe[0], k), 1, lerp(c.z, DUEL.foe[1], k), Math.atan2(DUEL.me[0] - DUEL.foe[0], DUEL.me[1] - DUEL.foe[1]));
        P.pose({ walk: t * 9, walkAmt: k < 1 ? 0.6 : 0 });
      } else {
        const u = t - T.tHit;
        at(P, DUEL.foe[0] - 3.4 * u, 1 + 2.6 * u - 9 * u * u, DUEL.foe[1] - 0.3 * u, Math.atan2(DUEL.me[0] - DUEL.foe[0], DUEL.me[1] - DUEL.foe[1]));
        P.group.rotation.x = -Math.min(1.4, u * 1.6); P.group.visible = P.group.position.y > -40;
        P.pose({ cheer: 0.5 });
      }
      return;
    }
    if (i === 4 && t >= T.tLast - 2) {
      // 最后一个对手：沿北边的路过来，站到我面前，一剑打过来
      const k = E.inOutSine(prog(t, T.tLast - 2, T.tKnock - 0.3 - (T.tLast - 2)));
      const fx = lerp(c.x * 0.6, FINAL.foe[0], k), fz = lerp(-9, FINAL.foe[1], k);
      at(P, fx, 1, fz, Math.atan2(FINAL.me[0] - fx, FINAL.me[1] - fz));
      const sw = t > T.tKnock - 0.25 && t < T.tKnock + 0.25 ? (t - T.tKnock + 0.25) / 0.5 : null;
      P.pose({ walk: t * 9, walkAmt: k < 1 ? 0.6 : 0, swing: sw });
      return;
    }
    // 其余的人：在自己岛上，后来陆续死掉（隐藏）
    const gone = (i === 6 && t > T.tCn) || (i === 1 && t > T.tOut) || (i === 7 && t > T.tLast) || (i === 3 && t > T.tLast) || (i === 5 && t > T.tLast);
    P.group.visible = !gone;
    at(P, c.x, 1, c.z, face); P.pose({ look: [0.35 * Math.sin(t * 0.6 + i), 0] });
  });
  S.crowd.visible = t >= T.tHyp && t < T.tLast; S.crowd.update(t, () => 1, 0.04);
  S.mega.forEach((g, i) => { const k = E.outCubic(prog(t, T.tMega + 0.3 + 0.1 * i, 1.4)); g.visible = k > 0.01; g.position.y = (1 - k) * -26; });
  // 镜头
  let pos;
  if (t >= T.tKnock) pos = fallCam(t, T);
  else pos = path(t, camAt(t, T, S));
  // 走路的上下晃动：按镜头实际移动的速度来（走得快晃得多，停下就不晃）
  let speed = 0;
  if (t < T.tKnock) { const p0 = path(t - 0.05, camAt(t, T, S)); speed = Math.hypot(pos[0] - p0[0], pos[2] - p0[2]) / 0.05; }
  const walkAmt = clamp(speed / 3.5);
  const bob = Math.sin(t * 9) * 0.035 * walkAmt;
  // 真人拿鼠标总有一点点漂：很小、很慢的晃动
  const drift = t < T.tKnock ? [0.004 * Math.sin(t * 1.3) + 0.003 * Math.sin(t * 2.7 + 1), 0.003 * Math.sin(t * 1.9 + 2)] : [0, 0];
  eye(st, [pos[0], pos[1] + bob, pos[2]], pos[3] + drift[0], pos[4] + drift[1], 70);
  const walking = walkAmt > 0.2;
  if (t >= T.tKnock - 0.05 && t < T.tKnock + 0.35) shake(st, t, T.tKnock, 0.12, 0.35);
  if (t >= T.tHit - 0.05 && t < T.tHit + 0.3) shake(st, t, T.tHit, 0.05, 0.25);
  // 手：开局空手；搭路前换到木板，打架前换到剑（原版换物品时手先放下再抬起来）
  const tool = t >= T.tSelSword ? 'sword' : t >= T.tSelBlock ? 'planks' : 'none';
  if (S.tool !== tool) { S.fpv.hold(tool === 'none' ? null : S.held[tool], tool === 'sword' ? 'sword' : 'block'); S.tool = tool; }
  const tSw = t >= T.tSelSword ? T.tSelSword : t >= T.tSelBlock ? T.tSelBlock : -1;
  const lowerSwitch = tSw > 0 ? 1 - E.outCubic(prog(t, tSw, 0.3)) : 0;
  let swing = null;
  if (t > T.tBuild && t < T.tBuildEnd) swing = ((t - T.tBuild) % 0.32) / 0.32 < 0.5 ? ((t - T.tBuild) % 0.32) / 0.16 : null;
  if (t > T.tHit - 0.15 && t < T.tHit + 0.2) swing = (t - T.tHit + 0.15) / 0.35;
  if (t > T.tOpen - 0.15 && t < T.tOpen + 0.15) swing = (t - T.tOpen + 0.15) / 0.3;
  if (t > T.tMidOpen - 0.15 && t < T.tMidOpen + 0.15) swing = (t - T.tMidOpen + 0.15) / 0.3;
  S.fpv.group.visible = t >= T.tBreak && t < T.tKnock;
  S.fpv.update({ swing, bob: t * 9, bobAmt: walkAmt, lower: Math.max(t < T.tBreak + 0.4 ? 1 - prog(t, T.tBreak, 0.4) : 0, lowerSwitch) });
  return st;
}
// ---------------------------------------------------------------- 2D：进度达成、卡片
// 原版样式的进度提示：右上角深色框，黄色小标题 + 白字，左边一个图标；从右边滑进来，停一会儿再滑出去
function toast(g, t, t0, title, line, icon, o = {}) {
  const dur = o.dur ?? 4.2, k = E.outCubic(prog(t, t0, 0.35)) * (1 - E.inOutSine(prog(t, t0 + dur - 0.4, 0.4)));
  if (k <= 0) return;
  const w = 520, h = 104, x = W - 24 - w * k, y = 26;
  g.save();
  g.fillStyle = 'rgba(33,33,33,0.96)'; g.fillRect(x, y, w, h);
  g.fillStyle = '#555555'; g.fillRect(x, y, w, 4); g.fillRect(x, y + h - 4, w, 4); g.fillRect(x, y, 4, h); g.fillRect(x + w - 4, y, 4, h);
  O.pixelIcon(g, icon, x + 56, y + h / 2, 56);
  HUD.mcText(g, title, x + 104, y + 42, { size: 28, color: o.color || '#ffff55' });
  HUD.mcText(g, line, x + 104, y + 82, { size: 28, color: '#ffffff' });
  g.restore();
}
// 左上角的小卡片：一行小字（来源）+ 一行大字
function card(g, t, t0, t1, kicker, text, o = {}) {
  const a = env(t, t0, t1, 0.35, 0.35);
  if (a <= 0) return;
  const x = 40, y = o.y ?? 40;
  O.setFont(g, o.size || 34, O.FONT.serif, 600);
  const w = Math.max(g.measureText(text).width, O.measure(g, kicker, 20, O.FONT.sans, 700) * 1.25) + 64;
  g.save(); g.globalAlpha = a;
  g.fillStyle = 'rgba(8,10,16,0.72)'; g.fillRect(x, y, w, 112);
  g.fillStyle = O.COL.brass; g.fillRect(x, y, 4, 112);
  O.kicker(g, kicker, x + 28, y + 38, 1, { align: 'left', size: 20, spacing: 4, color: O.COL.brass });
  O.txt(g, text, x + 28, y + 86, { size: o.size || 34, family: O.FONT.serif, weight: 600, color: O.COL.bone, shadow: false });
  g.restore();
}
const MATCH_TOASTS = T => [
  [T.tSky + 0.2, '进度达成！', '空岛生存 · 2011', 'tile:grass_side'],
  [T.tWar + 0.1, '进度达成！', 'Skyblock Warriors · 2013', 'tile:wool_red'],
  [T.tMidOpen + 0.3, '进度达成！', 'SkyWars 插件 · 2013', 'sprite:scroll:scroll'],
  [T.tHyp + 0.1, '进度达成！', 'Hypixel · 2015', 'sprite:sword:sword_iron'],
  [T.tCn + 0.1, '进度达成！', '来到国内 · 2017', 'tile:lantern'],
  [T.tHive + 0.1, '进度达成！', 'The Hive · 2020', 'sprite:gem:gem_emerald'],
  [T.tSB + 0.1, '挑战完成！', '绕回空岛生存 · 2019', 'tile:grass_side', '#ff55ff'],
];
function matchOverlay(g, t, s, stage) {
  const T = mt(), dead = t >= T.tDead;
  // 原版的 /title：倒数、片名
  if (t < T.tBreak + 0.3) T.tCount.forEach((t0, i) => { if (t < (T.tCount[i + 1] ?? T.tBreak)) HUD.title(g, t, t0, (T.tCount[i + 1] ?? T.tBreak) + 0.2, String(3 - i), null, { size: 200, color: ['#55ff55', '#ffff55', '#ff5555'][i] }); });
  if (t >= T.tBreak && t < T.tBreak + 3.6) HUD.title(g, t, T.tBreak + 0.1, T.tBreak + 3.6, '空岛战争', '我的世界小游戏起源 · 第二期', { size: 120, color: '#ffffff', subColor: '#ffff55' });
  // HUD：准星、物品栏、记分板、聊天
  if (!dead && t >= T.tBreak) {
    if (!(t >= T.tOpen && t < T.tClose) && !(t >= T.tMidOpen && t < T.tShort + 0.2)) HUD.crosshair(g, 0.9);
    if (!(t >= T.tOpen + 0.15 && t < T.tClose)) HUD.hotbar(g, slotsAt(t, T), selAt(t, T), hudOpts(t, T));
  }
  if (!dead) HUD.scoreboard(g, '空岛战争', [], boardAt(t, T), { alpha: 0.95 });
  // 聊天栏：开局、击杀、国内那段玩家的聊天
  const chat = [
    { t: T.tBreak + 0.2, parts: [['[空岛战争] ', '#ffff55'], ['笼子打开了！祝你好运。', '#ffffff']] },
    { t: T.tHit + 0.3, parts: [['Alex', '#ffff55'], [' 被 ', '#aaaaaa'], ['你', '#55ff55'], [' 打下了虚空', '#aaaaaa']] },
    { t: T.tCn + 0.8, parts: [['<小明> ', '#55ffff'], ['中岛的箱子谁开了？', '#ffffff']] },
    { t: T.tCn + 2.4, parts: [['<阿杰> ', '#ff55ff'], ['刚开，有附魔书', '#ffffff']] },
    { t: T.tMedia + 1.0, parts: [['<路人甲> ', '#ffaa00'], ['再来一局', '#ffffff']] },
    { t: T.tLast + 0.2, parts: [['[空岛战争] ', '#ffff55'], ['只剩两个人了！', '#ffffff']] },
  ];
  if (!dead) HUD.chat(g, t, chat, { x: 24, bottom: HUD.HUD_TOP - 150, size: 26, width: 640 });
  // 进度达成
  MATCH_TOASTS(T).forEach(([t0, a, b, icon, col]) => toast(g, t, t0, a, b, icon, { color: col }));
  // 卡片
  card(g, t, T.tSky + 0.6, T.tRing + 0.2, 'MINECRAFT FORUM · 2011.09', 'Noobcrew 发布生存地图 Skyblock');
  card(g, t, T.tBuild - 0.2, L('G08').start + 0.1, 'PLANET MINECRAFT · 2012 · 冷知识', '已经有一张地图叫 Sky Wars');
  card(g, t, L('G08').start + 0.1, T.tBuildEnd + 0.4, '作者自己的说法 · 大意', '“它本质上是一张起床战争地图。”');
  card(g, t, T.tWar + 0.3, T.tHit - 0.3, 'PLANET MINECRAFT · SWIPESHOT · 2013.03', 'Skyblock Warriors · 4 座空岛，4 支队伍，1 个赢家');
  card(g, t, T.tPvp, T.tPost, '说白了', '空岛生存 + PvP', { size: 44 });
  card(g, t, T.tPost, T.tAsk, 'SWIPESHOT · 2013.04 · BUKKIT 论坛 · 大意', '“这张图上了 Reddit 我的世界版块的首页，几位 YouTube 作者也拍了视频。”', { size: 28 });
  card(g, t, T.tAsk, T.tMidOpen - 0.2, '同一个帖子 · 大意', '“有没有人，能把它做成服务器插件？”');
  card(g, t, T.tHyp + 0.3, T.tMega, 'HYPIXEL · 2015.06', '上线空岛战争 · 据说只用了一个多星期');
  card(g, t, T.tMega + 0.2, T.tCount2, 'HYPIXEL · 2015.07', '超级模式：岛更多、地图更大');
  card(g, t, T.tCount2, T.tRule, 'HYPIXEL · 2015.09 · 每月玩家', '约 1,900,000', { size: 52 });
  card(g, t, T.tCn + 0.3, T.tNames, '我的世界中国版 · 2017.07', 'Hypixel 入驻，首批就有空岛战争');
  card(g, t, T.tStop, T.tOut, 'HYPIXEL 中国版 · 2020.06', '合作到期，停止运营');
  card(g, t, T.tOut + 0.3, T.tHive, 'BEDROCK · 2017', '手机、主机上的官方推荐服务器');
  card(g, t, T.tHive + 0.3, T.tSB, 'THE HIVE · 2020.05', '基岩版的大服务器上线空岛战争');
  // 中文名
  if (t >= T.tNames && t < T.tStop) {
    const fade = E.inOutCubic(prog(t, wordTime('G24', '最后叫开'), 0.6));
    O.filmText(g, t, wordTime('G24', '天空战争') - 0.05, T.tStop, '天空战争', W / 2 - 300, 380, { size: 64, weight: 900, spacing: 6, spread: 10, alpha: 1 - 0.75 * fade, fout: 0.3 });
    O.filmText(g, t, wordTime('G24', '岛屿战争') - 0.05, T.tStop, '岛屿战争', W / 2 + 300, 380, { size: 64, weight: 900, spacing: 6, spread: 10, alpha: 1 - 0.75 * fade, fout: 0.3 });
    O.filmText(g, t, wordTime('G24', '是空岛战争') + 0.05, T.tStop, '空岛战争', W / 2 - 220, 520, { size: 96, weight: 900, spacing: 10, spread: 18, fout: 0.3, color: O.COL.bone, glow: 'rgba(255,190,120,0.35)', glowBlur: 40 });
    O.filmText(g, t, wordTime('G24', '空岛生存') - 0.05, T.tStop, '空岛生存', W / 2 + 260, 520, { size: 96, weight: 900, spacing: 10, spread: 18, fout: 0.3, color: O.COL.brass });
  }
  // 后来：手机、手柄
  if (t >= T.tOut && t < T.tHive) {
    const a = env(t, T.tOut + 0.6, T.tHive, 0.4, 0.3);
    deviceIcon(g, 'phone', W / 2 - 90, 330, a, 1.6); deviceIcon(g, 'pad', W / 2 + 90, 336, a, 1.6);
  }
  if (t >= T.tLoop - 0.2 && t < T.tLast) loopDiagram(g, t, { tL05: T.tLoop - 0.2, tBack: T.tLoop + 0.6, tHome: wordTime('G29', '起点') - 0.1 }, { end: T.tLast });
  // 箱子界面
  if (t >= T.tOpen + 0.15 && t < T.tClose) {
    // 箱子界面里拿东西：鼠标移到一件上 → 这件飞进下面的物品栏（铁甲飞到护甲栏，穿上）
    const left = HOME_ITEMS.filter((it, k) => t < T.tPick[k]);
    chestGui(g, t, { title: '箱子', items: left });
    HUD.hotbar(g, slotsAt(t, T), selAt(t, T), hudOpts(t, T));
    HOME_ITEMS.forEach(([c, r, icon], k) => {
      const k1 = prog(t, T.tPick[k], PICK_FLY);
      if (k1 <= 0 || k1 >= 1) return;
      const [sx, sy] = slotXY(c, r), [tx, ty] = PICK_TO[k]();
      const u = E.inOutCubic(k1), x = lerp(sx + 45, tx, u), y = lerp(sy + 45, ty, u) - 60 * Math.sin(Math.PI * u);
      O.pixelIcon(g, icon, x, y, lerp(80, 48, u));
    });
    // 鼠标：依次停在下一件要拿的东西上
    const nxt = HOME_ITEMS.findIndex((it, k) => t < T.tPick[k]);
    if (nxt >= 0) {
      const [cx, cy] = slotXY(HOME_ITEMS[nxt][0], HOME_ITEMS[nxt][1]), k0 = nxt ? T.tPick[nxt - 1] : T.tOpen + 0.15;
      const [px, py] = nxt ? slotXY(HOME_ITEMS[nxt - 1][0], HOME_ITEMS[nxt - 1][1]) : [W / 2, H / 2];
      const u = E.inOutCubic(prog(t, k0, Math.max(0.1, T.tPick[nxt] - k0 - 0.05)));
      cursor(g, lerp(px + 45, cx + 45, u), lerp(py + 45, cy + 45, u));
    }
  }
  if (t >= T.tMidOpen + 0.2 && t < T.tShort + 0.2) chestGui(g, t, { title: '中岛的箱子', items: MID_ITEMS, hover: [4, 1], tHover: T.tHover, tip: README_TIP });
  // 缩写：Sky(block) War(rior)s
  if (t >= T.tShort && t < T.tHyp) {
    const a = env(t, T.tShort + 0.2, T.tHyp, 0.4, 0.4), k = E.inOutCubic(prog(t, T.tShort + 0.8, 0.9));
    const parts = [['Sky', 1], ['block ', 0], ['War', 1], ['rior', 0], ['s', 1]], size = 120, y = 440;
    O.scrim(g, W / 2, y - 30, 760, 180, a);
    O.setFont(g, size, O.FONT.serif, 900);
    const ws = parts.map(([p, keep]) => g.measureText(p).width * (keep ? 1 : 1 - k));
    let x = W / 2 - ws.reduce((m, v) => m + v, 0) / 2;
    g.save(); g.globalAlpha = a;
    parts.forEach(([p, keep], i) => { if (keep || k < 0.98) O.txt(g, p, x, y, { size, family: O.FONT.serif, weight: 900, color: keep ? O.COL.bone : O.COL.brass, alpha: keep ? 1 : 1 - k, shadowBlur: 24 }); x += ws[i]; });
    g.restore();
    O.kicker(g, 'Skyblock Warriors 的缩写', W / 2, y + 80, env(t, T.tShort + 1.4, T.tHyp, 0.5, 0.4), { size: 26, spacing: 8, color: O.COL.brass });
  }
  // 被打中：屏幕一红；掉下去以后是死亡界面，最后黑场
  if (t >= T.tKnock && t < T.tKnock + 0.4) { g.fillStyle = `rgba(255,0,0,${0.35 * (1 - prog(t, T.tKnock, 0.4))})`; g.fillRect(0, 0, W, H); }
  if (dead && t < T.tBlack) HUD.death(g, t, T.tDead, { hot: t > T.tAskEnd + 1.0 });
  if (t >= T.tBlack) {
    g.fillStyle = `rgba(0,0,0,${prog(t, T.tBlack, 0.6)})`; g.fillRect(0, 0, W, H);
    O.kicker(g, '我的世界小游戏起源 · 第二期 · 空岛战争', W / 2, H / 2 - 10, env(t, T.tBlack + 0.5, s.end + 1, 0.6, 0.3), { size: 30, spacing: 12, color: O.COL.brass, family: O.FONT.serif, weight: 600 });
    O.kicker(g, '下期见', W / 2, H / 2 + 50, env(t, T.tBlack + 0.9, s.end + 1, 0.6, 0.3), { size: 24, spacing: 14, color: O.COL.bone, family: O.FONT.serif, weight: 600 });
  }
}
// 自家岛的箱子：[列, 行, 图标, 数量]，按这个顺序拿：木板 → 物品栏第 1 格，剑 → 第 2 格，镐 → 第 3 格，铁甲 → 穿上
const HOME_ITEMS = [[1, 0, 'tile:planks', 32], [3, 1, 'sprite:sword:sword_iron', 1], [7, 2, 'sprite:pickaxe:pickaxe_iron', 1], [5, 0, 'sprite:chest:chest_iron', 1]];
// 物品栏第 i 格的屏幕中心（和 HUD.hotbar 的布局一致：界面 1 像素 = 3 屏幕像素）
const hotbarXY = i => [Math.round((W - 546) / 2) + 3 + i * 60 + 30, H - 66 - 6 + 33];
const PICK_TO = [() => hotbarXY(0), () => hotbarXY(1), () => hotbarXY(2), () => [Math.round((W - 546) / 2) + 546 - 60, H - 66 - 6 - 21 - 33 + 16]];
// 血量、护甲、经验
function hudOpts(t, T) {
  return { hearts: t < T.tKnock ? (t < T.tHit ? 10 : 8.5) : 4, armor: t >= T.tPick[3] + PICK_FLY ? 5 : 0, xp: 0.2 + 0.6 * prog(t, T.tBreak, T.tLast - T.tBreak), level: t >= T.tHit ? 3 : 0 };
}
// 原版样式的鼠标指针
function cursor(g, x, y) {
  g.save(); g.translate(Math.round(x), Math.round(y)); g.scale(2.4, 2.4);
  g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 13); g.lineTo(3, 10); g.lineTo(5.5, 15); g.lineTo(7.5, 14); g.lineTo(5, 9); g.lineTo(9, 9); g.closePath();
  g.fillStyle = '#ffffff'; g.fill(); g.lineWidth = 1; g.strokeStyle = '#000000'; g.stroke();
  g.restore();
}
const MID_ITEMS = [[0, 0, 'sprite:sword:sword_diamond', 1], [2, 2, 'sprite:ingot:ingot_gold', 6], [4, 1, 'sprite:scroll:scroll', 1], [6, 0, 'sprite:gem:gem_emerald', 3], [8, 2, 'tile:planks', 64]];
const README_TIP = [['SkyWars 插件说明（README，2013）', '#ffff55'], ['Plugin for automating the Skyblock Warriors map!', '#aaaaaa'], ['让 Skyblock Warriors 这张地图自动运行', '#ffffff']];
// 原版样式的箱子界面：浅灰面板、立体边、3 行 × 9 格；格子 18 像素，界面放大 5 倍
const GUI = { s: 5, w: 176, h: 78 };
function guiBox(g, x, y, w, h, s) {
  g.fillStyle = '#000000';
  g.fillRect(x + s, y, w - 2 * s, s); g.fillRect(x + s, y + h - s, w - 2 * s, s); g.fillRect(x, y + s, s, h - 2 * s); g.fillRect(x + w - s, y + s, s, h - 2 * s);
  g.fillStyle = '#c6c6c6'; g.fillRect(x + s, y + s, w - 2 * s, h - 2 * s);
  g.fillStyle = '#ffffff'; g.fillRect(x + s, y + s, w - 3 * s, 2 * s); g.fillRect(x + s, y + s, 2 * s, h - 3 * s);
  g.fillStyle = '#555555'; g.fillRect(x + 2 * s, y + h - 3 * s, w - 3 * s, 2 * s); g.fillRect(x + w - 3 * s, y + 2 * s, 2 * s, h - 3 * s);
}
function slotXY(c, r) { const s = GUI.s, x0 = Math.round(W / 2 - GUI.w * s / 2), y0 = Math.round(H / 2 - 40 - GUI.h * s / 2); return [x0 + (7 + 18 * c) * s, y0 + (17 + 18 * r) * s]; }
function chestGui(g, t, o) {
  const s = GUI.s, x0 = Math.round(W / 2 - GUI.w * s / 2), y0 = Math.round(H / 2 - 40 - GUI.h * s / 2);
  g.fillStyle = 'rgba(16,16,16,0.52)'; g.fillRect(0, 0, W, H);
  guiBox(g, x0, y0, GUI.w * s, GUI.h * s, s);
  HUD.mcText(g, o.title, x0 + 8 * s, y0 + 13 * s, { size: 36, color: '#404040', shadow: false });
  for (let r = 0; r < 3; r++) for (let c = 0; c < 9; c++) {
    const [x, y] = slotXY(c, r);
    g.fillStyle = '#373737'; g.fillRect(x, y, 18 * s, 18 * s);
    g.fillStyle = '#ffffff'; g.fillRect(x + s, y + s, 17 * s, 17 * s);
    g.fillStyle = '#8b8b8b'; g.fillRect(x + s, y + s, 16 * s, 16 * s);
  }
  o.items.forEach(([c, r, icon, n]) => {
    const [x, y] = slotXY(c, r);
    O.pixelIcon(g, icon, x + 9 * s, y + 9 * s, 16 * s);
    if (n > 1) HUD.mcText(g, String(n), x + 17 * s, y + 17 * s, { size: 30, align: 'right' });
  });
  if (o.hover && t >= o.tHover - 0.5) {
    const [mx, my] = slotXY(...o.hover), k = E.inOutCubic(prog(t, o.tHover - 0.5, 0.5));
    const cx = lerp(mx + 40 * s, mx + 11 * s, k), cy = lerp(my + 30 * s, my + 10 * s, k);
    if (k >= 1) {
      g.fillStyle = 'rgba(255,255,255,0.42)'; g.fillRect(mx + s, my + s, 16 * s, 16 * s);
      const tx = cx + 12 * s, ty = cy - 14 * s, tw = 196 * s, th = 38 * s;
      const bx = Math.min(tx, W - tw - 30);
      g.fillStyle = 'rgba(16,0,16,0.94)'; g.fillRect(bx - s, ty, tw + 2 * s, th); g.fillRect(bx, ty - s, tw, th + 2 * s);
      g.fillStyle = 'rgba(80,0,255,0.6)'; g.fillRect(bx, ty, tw, s); g.fillRect(bx, ty + th - s, tw, s); g.fillRect(bx, ty, s, th); g.fillRect(bx + tw - s, ty, s, th);
      o.tip.forEach(([str, col], i) => HUD.mcText(g, str, bx + 4 * s, ty + (11 + 11 * i) * s, { size: 30, color: col }));
    }
    g.save(); g.translate(Math.round(cx), Math.round(cy)); g.scale(2.4, 2.4);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 13); g.lineTo(3, 10); g.lineTo(5.5, 15); g.lineTo(7.5, 14); g.lineTo(5, 9); g.lineTo(9, 9); g.closePath();
    g.fillStyle = '#ffffff'; g.fill(); g.lineWidth = 1; g.strokeStyle = '#000000'; g.stroke();
    g.restore();
  }
}
// 检查用：任意时刻镜头的 [x, y, z, yaw, pitch]（tools/render.mjs probe 用它量转头、移动的速度）
window.__camProbe = t => { const T = mt(), S = matchWorld(); return t >= T.tKnock ? fallCam(t, T) : path(t, camAt(t, T, S)); };
// 每一段都是同一局，场景之间硬切（其实是连着的）
const subLift = t => (t >= mt().tDead ? 0 : H - HUD.HUD_TOP + 8);
for (const id of ['cage', 'chest', 'bridge', 'fight', 'loot', 'hypixel', 'china', 'later', 'final']) {
  SCENES[id] = { trans: 'cut', bars: () => 0, subLift, frame: matchFrame, overlay: matchOverlay, cues: s => matchCues(id, s), look: () => 'contrast(1.04)' };
}
// 音效和配乐提示点
function matchCues(id, s) {
  const T = mt(), c = [];
  const at_ = (t, sfx, o = {}) => { if (t >= s.start && t < s.end) c.push({ t, sfx, ...o }); };
  if (id === 'cage') c.push({ t: 0, sfx: 'score', name: 'question' });
  T.tCount.forEach(t0 => at_(t0, 'tick'));
  at_(T.tBreak, 'shatter'); at_(T.tBreak, 'score', { name: 'run' }); at_(T.tBreak + 0.5, 'step');
  at_(T.tOpen, 'chest'); at_(T.tClose, 'click');
  S_TOASTS(T).forEach(t0 => at_(t0, 'ding'));
  const S = matchWorld(), dtB = (T.tBuildEnd - T.tBuild) / S.myBridge.length;
  S.myBridge.forEach((m, k) => at_(T.tBuild + k * dtB, 'place'));
  at_(T.tWar, 'score', { name: 'duel' }); at_(T.tHit, 'hit'); at_(T.tHit + 0.25, 'fall');
  at_(T.tAsk, 'score', { name: 'forum' }); at_(T.tMidOpen, 'chest'); at_(T.tHover, 'click'); at_(T.tShort + 0.6, 'whoosh');
  at_(T.tHyp, 'score', { name: 'hypixel' }); for (let i = 0; i < 12; i += 2) at_(T.tMega + 0.3 + 0.1 * i, 'pop');
  at_(T.tCn, 'score', { name: 'china' }); at_(T.tStop, 'score', { name: 'decline' });
  at_(T.tOut, 'score', { name: 'beyond' }); at_(T.tLoop, 'swell', { dur: 1.6 });
  at_(T.tLast, 'score', { name: 'chain' }); at_(T.tKnock, 'hit'); at_(T.tKnock + 0.1, 'fall'); at_(T.tDead, 'score', { name: 'after' });
  at_(T.tAskEnd, 'score', { name: 'outro' });
  return c;
}
const S_TOASTS = T => MATCH_TOASTS(T).map(x => x[0]);

// =================================================================== 封面（不加黑边）
// 一剑把对手打出岛边的那一刻：对手飞在半空、身后是虚空，主角握剑站在中岛上；左边压暗写大字。
// 这张晴天正午的圆岛地图只给封面用，姿势直接摆好；window.__coverCam = { u, pos, target, fov } 可以临时换取景（挑封面构图时用）
const ARENA_IRON = '#c9ccd1';
const FIGHT = { hero: 3.3, foe: 5.3 };
// 被打飞的对手：先往外飞，过了岛边就一路往下掉（u：挨打以后过了几秒）
function knockPath(u) {
  return [DUEL.foe + 3.4 * u - 0.6 * u * u, 1 + 3.2 * u - 6.5 * u * u, 0.5 + 0.4 * u];
}
function arenaWorld() {
  return once('arena', () => {
    const st = new Stage({ preset: 'cine_day', focus: [0.5, 0, 9], shadowSpan: 28 });
    const v = new Voxels();
    const spots = skywarsMap(v);
    // 主角那座岛上的箱子（已经打开）、搭向中岛的那条木板路
    const home = spots[0], chestCell = [home.x + 2, home.z + 1];
    let z0 = home.z; while (v.get(0, 0, z0 - 1)) z0--;
    let z1 = 0; while (v.get(0, 0, z1 + 1)) z1++;
    for (let z = z0 - 1; z > z1; z--) v.set(0, 0, z, 'planks');
    st.add(buildVoxelMesh(v));
    st.add(decoMesh([...scatterDeco(v, 0.5, 0.5, 6.2, 920, 0.1, (x, z) => (x > 0 && Math.abs(z) < 2.5) || Math.abs(x) < 2 || (Math.abs(x) <= 3 && z < -1)),
      ...spots.flatMap((s, i) => scatterDeco(v, s.x + 0.5, s.z + 0.5, 3.3, 930 + i, 0.12, (x, z) => i === 0 && (Math.abs(x - 0.5) < 2 || Math.abs(z - chestCell[1]) < 1.5)))].filter(d => d[3] !== 3)));
    const hero = makePlayer({ classic: 'steve', armor: ARENA_IRON }); hero.hold(itemMesh('sword', 'sword_iron', 0.62)); st.add(hero);
    const foe = makePlayer({ classic: 'alex', armor: ARENA_IRON }); foe.hold(itemMesh('sword', 'sword_iron', 0.62)); st.add(foe);
    const chest = makeChest(); at(chest, chestCell[0] + 0.5, 1, chestCell[1] + 0.5, -Math.PI / 2); chest.setOpen(1); st.add(chest);
    MID_CHESTS.forEach(([x, z, ry]) => { const c = makeChest(); at(c, x + 0.5, 1, z + 0.5, ry); st.add(c); });
    // 打中那一下溅出的白色碎屑
    const fx = new Bursts(60); st.add(fx.mesh);
    fx.add(0.02, [DUEL.foe - 0.3, 2.0, 0.5], { n: 26, speed: 2.4, gravity: 10, size: 0.06, colors: ['#ffffff', '#dddddd'], seed: 52, life: 0.6 });
    mists(st).forEach(m => m.update(8));
    return { st, hero, foe, fx };
  });
}
function coverStage(u) {
  const S = arenaWorld();
  u = window.__coverCam?.u ?? u;
  at(S.hero, FIGHT.hero, 1, 0.5, Math.PI / 2); S.hero.pose({ look: [0, 0.05] });
  const [x, y, z] = knockPath(u);
  at(S.foe, x, y, z, -Math.PI / 2); S.foe.group.rotation.z = -Math.min(1.6, u * 1.6); S.foe.pose({ cheer: 0.8, look: [0, -0.4] });
  S.fx.update(u);
  return S.st;
}
const coverLook = (st, pos, target, fov) => { const o = window.__coverCam; return o && o.pos ? st.look(o.pos, o.target, o.fov) : st.look(pos, target, fov); };
SCENES.__cover = {
  bars: () => 0,
  satGuard: false,
  glow: 0.18,
  look() { return 'saturate(1.18) brightness(1.02)'; },
  frame() {
    const st = coverStage(0.3);
    coverLook(st, [-1.2, 3.4, 9.6], [1.9, 1.5, -1.6], 36);
    return st;
  },
  overlay(g) {
    const gr = g.createLinearGradient(0, 0, W * 0.72, 0);
    gr.addColorStop(0, 'rgba(6,12,24,0.78)'); gr.addColorStop(0.6, 'rgba(6,12,24,0.4)'); gr.addColorStop(1, 'rgba(6,12,24,0)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    O.kicker(g, '我的世界小游戏起源 · 第二期', 118, 330, 1, { align: 'left', size: 40, spacing: 8, color: O.COL.brass, family: O.FONT.serif, weight: 600 });
    O.txt(g, '空岛战争', 104, 590, { size: 250, family: O.FONT.serif, weight: 900, color: O.COL.bone, spacing: 12, shadowBlur: 40, shadowColor: 'rgba(0,0,0,0.6)' });
    O.txt(g, '到底是谁发明的？', 116, 740, { size: 104, family: O.FONT.serif, weight: 900, color: O.COL.bone, spacing: 6, shadowBlur: 30, shadowColor: 'rgba(0,0,0,0.6)' });
  },
};
// 4:3：只用画面中间 1440 宽（render.mjs 导出时裁掉两边）；上面是天空和片名，下面是这一剑
SCENES.__cover43 = {
  bars: () => 0,
  satGuard: false,
  glow: 0.18,
  look() { return 'saturate(1.18) brightness(1.02)'; },
  frame() {
    const st = coverStage(0.26);
    coverLook(st, [1.6, 3.4, 9.8], [4.6, 3.8, 0.5], 40);
    return st;
  },
  overlay(g) {
    const gr = g.createLinearGradient(0, 0, 0, H * 0.64);
    gr.addColorStop(0, 'rgba(6,12,24,0.8)'); gr.addColorStop(0.65, 'rgba(6,12,24,0.42)'); gr.addColorStop(1, 'rgba(6,12,24,0)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H * 0.64);
    O.kicker(g, '我的世界小游戏起源 · 第二期', W / 2, 130, 1, { size: 42, spacing: 8, color: O.COL.brass, family: O.FONT.serif, weight: 600 });
    O.txt(g, '空岛战争', W / 2, 372, { size: 236, family: O.FONT.serif, weight: 900, color: O.COL.bone, spacing: 14, align: 'center', shadowBlur: 40, shadowColor: 'rgba(0,0,0,0.65)' });
    O.txt(g, '到底是谁发明的？', W / 2, 510, { size: 96, family: O.FONT.serif, weight: 900, color: O.COL.bone, spacing: 6, align: 'center', shadowBlur: 30, shadowColor: 'rgba(0,0,0,0.6)' });
  },
};

