import fs from 'fs';
await import('/tmp/prelude.mjs');
let src = fs.readFileSync('/home/claude/sakura/dist/game.mjs', 'utf8');
src = src.replace("import * as THREE from 'three';", 'const THREE = globalThis.__THREE;').replace(/import \{ (\w+) \} from 'three\/addons\/[^']+';/g, (m, n) => `const ${n} = globalThis.__THREE.${n};`);
src += `\nglobalThis.__F = { startGame, playerUpdate, prayAtShrine, drawOmikuji, buyDrink, petCat, sitOn, standUp, takePhoto, openBook, closeModal, cycleTime, setQuality, hangEma, doInteract, updateInteract, groundAt, H, CATS, VENDS, BENCHES, INTER, PL, KEYIN, TRAIN, XING, updateTrain, updateCrossing, TOD, updateTOD, getState: () => STATE, setState: s => { STATE = s; }, loop, COLL, SURF, TREES, LANTERN_SPOTS, OCCL, LIGHTS, STAMPS, SAVE, updateStamps };\n`;
fs.writeFileSync('/tmp/sakura_play.mjs', src);
const errs = []; const oe = console.error; console.error = (...a) => { errs.push(a.map(x => x && x.stack ? x.stack : String(x)).join(' ')); };
process.on('unhandledRejection', e => errs.push('UNHANDLED ' + (e && e.stack || e)));
await import('/tmp/sakura_play.mjs');
for (let i = 0; i < 400 && !globalThis.__sakura; i++) await new Promise(r => setTimeout(r, 25));
const F = globalThis.__F;
console.log('counts: coll', F.COLL.length, 'surf', F.SURF.length, 'trees', F.TREES.length, 'lanterns', F.LANTERN_SPOTS.length, 'occl', F.OCCL.length, 'lights', F.LIGHTS.length, 'inter', F.INTER.length, 'vends', F.VENDS.length, 'benches', F.BENCHES.length);
F.startGame();
class V3 { constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;} set(x,y,z){this.x=x;this.y=y;this.z=z;return this;} copy(v){this.x=v.x;this.y=v.y;this.z=v.z;return this;} }
F.PL.pos = new V3(66.4, 4, 4); F.PL.vel = new V3();
const PL = F.PL, K = F.KEYIN;
const step = (n, dt = 1 / 60) => { for (let i = 0; i < n; i++) F.playerUpdate(dt); };
const walk = (name, x, z, yaw, secs, keys = ['KeyW']) => { PL.pos.set(x, F.groundAt(x, z, 100), z); PL.vel.set(0, 0, 0); PL.yaw = yaw; for (const k of keys) K[k] = true; step(Math.round(secs * 60)); for (const k of keys) K[k] = false; console.log(name.padEnd(26), 'end', PL.pos.x.toFixed(1), PL.pos.y.toFixed(2), PL.pos.z.toFixed(1)); };
walk('start promenade north', 66.4, 4, 0.0, 6);
walk('shrine stairs up', 0, -104, 0.0, 14);
walk('stairs top to haiden', 0, -143, 0.0, 8);
walk('station ramp', 7, 81.6, -Math.PI / 2, 4); walk('platform end east', 50, 82, -Math.PI / 2, 6); walk('coping to rail', 66, 10, -Math.PI / 2, 4);
walk('beach stairs down', -39, 101.5, Math.PI, 5);
walk('red bridge east', 66, -50, -Math.PI / 2, 7);
walk('dankazura south', 0, -40, Math.PI, 5);
walk('crossing south', 2.5, 75, Math.PI, 6);
walk('pagoda stairs down', -50, -170, Math.PI / 2, 6);
walk('terrace west to pagoda', -66, -166, Math.PI / 2, 6);
walk('pagoda front steps up', -88, -156, 0, 4);
walk('fuji viewpoint rail', -45, -178, Math.PI / 2, 4);
walk('into river (blocked)', 66, 10, -Math.PI / 2, 4);
walk('into sea (blocked)', -20, 108, Math.PI, 12);
walk('hill climb north', 120, -140, 0, 10);
// interactions
const tryAct = (label) => { const it = F.INTER.find(i => i.label.includes(label)); if (!it) { console.log('missing inter', label); return; } try { it.act(); console.log('act ok:', label); } catch (e) { errs.push(label + ' ' + e.stack); } };
tryAct('参拜'); tryAct('签'); tryAct('饮料'); tryAct('猫'); tryAct('净手'); tryAct('五重塔');
try { F.closeModal(); } catch (e) { errs.push('close ' + e.stack); }
const bench = F.INTER.find(i => i.label.includes('坐下')); bench.act(); step(10); F.standUp(); console.log('bench ok');
try { F.openBook(); F.closeModal('book'); console.log('book ok'); } catch (e) { errs.push('book ' + e.stack); }
try { F.cycleTime(); F.cycleTime(); F.cycleTime(); console.log('time ok', F.TOD.hour.toFixed(2), F.TOD.elev.toFixed(1)); } catch (e) { errs.push('time ' + e.stack); }
try { F.setQuality('ultra'); F.setQuality('low'); console.log('quality ok'); } catch (e) { errs.push('quality ' + e.stack); }
try { F.hangEma('希望明年春天还能来看樱花'); console.log('ema ok'); } catch (e) { errs.push('ema ' + e.stack); }
try { F.takePhoto(); console.log('photo ok'); } catch (e) { errs.push('photo ' + e.stack); }
// train cycle
const T = F.TRAIN; let stops = 0, act = 0, maxX = -1e9, minX = 1e9;
for (let i = 0; i < 60 * 60 * 6; i++) { F.updateTrain(1 / 60); F.updateCrossing(1 / 60); if (T.state === 'dwell') stops++; if (F.XING.active) act++; maxX = Math.max(maxX, T.x); minX = Math.min(minX, T.x); }
console.log('train: dwell frames', stops, 'crossing active frames', act, 'x range', minX.toFixed(0), maxX.toFixed(0), 'state', T.state);
// sun positions
console.log('DIAMOND', globalThis.__sakura && 0, F.TOD && 0);
for (const h of [5, 6, 12, 17.44, 18.5, 20.5, 0]) { F.TOD.mode = 'free'; F.TOD.hour = h; F.updateTOD(0); console.log('hour', h, 'elev', F.TOD.elev.toFixed(1), 'sun', F.TOD.sunDir.x.toFixed(2), F.TOD.sunDir.y.toFixed(2), F.TOD.sunDir.z.toFixed(2)); }
// run a few full frames in play state
try { F.setState('play'); for (let i = 0; i < 5; i++) F.loop(1000 + i * 16); console.log('loop ok'); } catch (e) { errs.push('loop ' + e.stack); }
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n---\n') : 'NO ERRORS');
