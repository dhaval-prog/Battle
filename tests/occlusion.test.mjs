import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Occlusion, OCC_LAYER, TINY_LAYER, OCC } from '../src/world/occlusion.js';

// a camera at head height looking north (-z), a wall across the view 10 m off
function setup({ quality = 'high', turned = false } = {}) {
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 500);
  cam.position.set(0, 1.6, 0); cam.lookAt(0, 1.6, -10); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  const occ = new Occlusion({ quality });
  if (turned) occ.addOccluder({ matrix: new THREE.Matrix4().makeRotationY(0.4).setPosition(0, 4, -10), size: new THREE.Vector3(20, 8, 1) });
  else occ.addOccluder({ box: new THREE.Box3(new THREE.Vector3(-10, 0, -11), new THREE.Vector3(10, 8, -10)) });
  const box = (name, x, y, z, s = 0.5) => { const m = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), new THREE.MeshBasicMaterial()); m.name = name; m.position.set(x, y, z); scene.add(m); return m; };
  return { scene, cam, occ, box };
}
const drawn = (m) => m.layers.isEnabled(0);

test('occlusion: what is behind the wall is hidden (still casting shadows), what is not stays', () => {
  const { scene, cam, occ, box } = setup();
  const behind = box('behind', 1, 1, -20), side = box('side', 30, 1, -20), front = box('front', 0, 1, -5), over = box('over', 0, 12, -20, 1), edge = box('edge', 20.1, 1, -20);
  occ.addOccludees(scene); occ.finish(scene); occ.update(cam);
  assert.equal(drawn(behind), false); assert.ok(behind.layers.isEnabled(OCC_LAYER), 'still on the shadows\' layer');
  assert.ok(drawn(side)); assert.ok(drawn(front)); assert.ok(drawn(over), 'seen over the top of the wall');
  assert.ok(drawn(edge), 'a box peeking past the wall\'s end is drawn (the buffer is conservative)');
  // the camera walks round the wall: drawn again
  cam.position.set(25, 1.6, 0); cam.lookAt(1, 1, -20); cam.updateMatrixWorld();
  occ.update(cam);
  assert.ok(drawn(behind));
  assert.equal(behind.layers.mask, 1, 'its own layers back');
});

test('occlusion: a turned box hides what is behind it, a piece that moves is followed', () => {
  const { scene, cam, occ, box } = setup({ turned: true });
  const behind = box('behind', 0, 1.5, -25), mover = box('mover', 2, 1, -25);
  occ.addOccludees(scene); occ.finish(scene); occ.update(cam);
  assert.equal(drawn(behind), false);
  assert.equal(drawn(mover), false);
  mover.position.set(40, 1, -25); mover.updateMatrixWorld();
  occ.update(cam);
  assert.ok(drawn(mover), 'moved out from behind it: drawn');
});

test('occlusion: an occluder that does not count now hides nothing; the camera inside one ignores it', () => {
  const { scene, cam, occ, box } = setup();
  let on = false;
  occ.occluders[0].active = () => on;
  const behind = box('behind', 1, 1, -20);
  occ.addOccludees(scene); occ.finish(scene); occ.update(cam);
  assert.ok(drawn(behind));
  on = true; occ.update(cam); assert.equal(drawn(behind), false);
  cam.position.set(0, 1.6, -10.5); cam.updateMatrixWorld(); occ.update(cam);
  assert.ok(drawn(behind), 'in the wall: it hides nothing');
});

test('occlusion: a wall that reaches past the camera\'s near plane is clipped, not lost', () => {
  const { scene, cam, occ, box } = setup();
  // a long wall on the right running from behind the camera to far ahead, seen at a slant
  occ.addOccluder({ box: new THREE.Box3(new THREE.Vector3(2, 0, -60), new THREE.Vector3(3, 6, 10)) });
  const behindIt = box('behindIt', 12, 1, -20, 1);
  occ.addOccludees(scene); occ.finish(scene); occ.update(cam);
  assert.equal(drawn(behindIt), false);
});

test('occlusion: tiny pieces are not drawn on low settings, come back up close; outlines go first', () => {
  const { scene, cam, occ, box } = setup({ quality: 'verylow' });
  const far = box('far', -40, 1, 60, 0.1); // behind the camera's back: out of the view
  const crumb = box('crumb', -6, 1, -9, 0.05); // ahead, in front of the wall, but tiny
  const outlined = box('outlined', -3, 1, -9.5, 0.1); const shell = new THREE.Mesh(outlined.geometry); shell.userData.outline = true; outlined.add(shell);
  occ.addOccludees(scene); occ.finish(scene); occ.update(cam, { getDrawingBufferSize: (v) => v.set(1280, 720) });
  assert.ok(drawn(far), 'out of the view: left alone');
  assert.equal(drawn(crumb), false); assert.ok(crumb.layers.isEnabled(TINY_LAYER));
  assert.ok(drawn(outlined)); assert.equal(shell.layers.isEnabled(0), false, 'its outline too thin to see');
  cam.position.set(-6, 1.2, -8.6); cam.lookAt(-6, 1, -9); cam.updateMatrixWorld(); occ.update(cam, { getDrawingBufferSize: (v) => v.set(1280, 720) });
  assert.ok(drawn(crumb));
  assert.ok(OCC.tinyPx.verylow > OCC.tinyPx.high);
});

test('occlusion: off, everything is drawn again', () => {
  const { scene, cam, occ, box } = setup();
  const behind = box('behind', 1, 1, -20);
  occ.addOccludees(scene); occ.finish(scene); occ.update(cam);
  assert.equal(drawn(behind), false);
  occ.enabled = false; occ.update(cam);
  assert.ok(drawn(behind));
});

test('occlusion: raycasts still hit what is not drawn', () => {
  const { scene, cam, occ, box } = setup();
  const behind = box('behind', 0, 1.6, -20);
  occ.addOccludees(scene); occ.finish(scene); occ.update(cam);
  assert.equal(drawn(behind), false);
  const hit = new THREE.Raycaster(new THREE.Vector3(0, 1.6, -15), new THREE.Vector3(0, 0, -1)).intersectObjects(scene.children, true);
  assert.equal(hit[0]?.object, behind);
});

test('batching: static pieces drawn as one per material per cell; a piece that moves leaves, put back it rejoins', () => {
  const scene = new THREE.Scene(), root = new THREE.Group(); root.name = 'street'; scene.add(root);
  const mat = new THREE.MeshLambertMaterial(), other = new THREE.MeshLambertMaterial(), geo = new THREE.BoxGeometry(0.3, 0.3, 0.3);
  const pieces = [];
  for (let i = 0; i < 6; i++) { const g = new THREE.Group(); g.position.set(i * 0.8, 0, -5); const m = new THREE.Mesh(geo, i < 4 ? mat : other); g.add(m); root.add(g); pieces.push(m); }
  const see = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.5 })); see.position.set(1, 0, -5); root.add(see);
  const cam = new THREE.PerspectiveCamera(60, 1.5, 0.1, 100); cam.position.set(2, 1, 2); cam.lookAt(2, 0, -5); cam.updateMatrixWorld();
  const occ = new Occlusion(); occ.batch(root); occ.addOccludees(scene); occ.finish(scene); occ.update(cam);
  const proxies = root.children.filter((c) => c.userData.batch);
  assert.equal(proxies.length, 2, 'one batch per material');
  assert.equal(proxies.find((p) => p.material === mat).geometry.index.count, geo.index.count * 4);
  assert.ok(pieces.every((m) => !m.layers.isEnabled(0)), 'the pieces themselves not drawn');
  assert.ok(see.layers.isEnabled(0), 'see-through: drawn its own way');
  // a kick: the piece leaves its batch (its triangles folded away), drawn itself
  const P = proxies.find((p) => p.material === mat), I = P.geometry.index.array, n = geo.index.count;
  const before = Array.from(I.slice(n, 2 * n));
  pieces[1].parent.position.x += 0.5; root.updateMatrixWorld(true); occ.update(cam);
  assert.ok(pieces[1].layers.isEnabled(0));
  assert.ok(Array.from(I.slice(n, 2 * n)).every((v) => v === I[n]), 'folded away');
  // hidden: out too (and not drawn, being hidden)
  pieces[2].parent.visible = false; occ.update(cam);
  assert.equal(occ.batched.find((b) => b.o === pieces[2]).in, false);
  // a new match: back where it was, back in its batch
  pieces[1].parent.position.x -= 0.5; pieces[2].parent.visible = true; root.updateMatrixWorld(true); occ.update(cam);
  assert.deepEqual(Array.from(I.slice(n, 2 * n)), before);
  assert.ok(!pieces[1].layers.isEnabled(0) && !pieces[2].layers.isEnabled(0));
  // a raycast finds the piece, never the batch
  const hit = new THREE.Raycaster(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)).intersectObjects(scene.children, true)[0];
  assert.equal(hit.object, pieces[0]);
});

test('batching: a piece of many materials goes into each material\'s batch, part by part', () => {
  const scene = new THREE.Scene(), root = new THREE.Group(); scene.add(root);
  const a = new THREE.MeshLambertMaterial(), b = new THREE.MeshLambertMaterial(), geo = new THREE.BoxGeometry(0.3, 0.3, 0.3);
  const boxes = [0, 1].map((i) => { const m = new THREE.Mesh(geo, [a, b, a, b, a, b]); m.position.x = i; root.add(m); return m; });
  const occ = new Occlusion(); occ.batch(root); occ.addOccludees(scene); occ.finish(scene);
  const proxies = root.children.filter((c) => c.userData.batch);
  assert.equal(proxies.length, 2);
  for (const p of proxies) assert.equal(p.geometry.index.count, 2 * 3 * 6, 'three faces of each box (2 triangles each)');
  assert.ok(boxes.every((m) => !m.layers.isEnabled(0)));
  boxes[0].material = [b, b, b, b, b, b]; // (another look: out of both batches, drawn itself)
  const cam = new THREE.PerspectiveCamera(); cam.position.set(0, 0, 5); cam.updateMatrixWorld();
  occ.update(cam);
  assert.ok(boxes[0].layers.isEnabled(0)); assert.ok(!boxes[1].layers.isEnabled(0));
});

test('batching: a piece and its outline are batched together or not at all', () => {
  const scene = new THREE.Scene(), root = new THREE.Group(); scene.add(root);
  const shellMat = new THREE.MeshBasicMaterial({ side: THREE.BackSide }), shared = new THREE.MeshLambertMaterial(), geo = new THREE.BoxGeometry(0.3, 0.3, 0.3);
  const withShell = (mat, x) => { const m = new THREE.Mesh(geo, mat); m.position.x = x; const s = new THREE.Mesh(geo, shellMat); s.userData.outline = true; s.scale.setScalar(1); m.add(s); root.add(m); return m; };
  const lone = withShell(new THREE.MeshLambertMaterial(), 0); // (its own material: no batch for it, so none for its outline)
  const a = withShell(shared, 1), b = withShell(shared, 2);
  const occ = new Occlusion(); occ.batch(root); occ.addOccludees(scene); occ.finish(scene);
  const cam = new THREE.PerspectiveCamera(); cam.position.set(1, 0, 5); cam.updateMatrixWorld(); occ.update(cam);
  assert.ok(drawn(lone) && drawn(lone.children[0]), 'the lone piece and its outline drawn their own way');
  assert.ok(!drawn(a) && !drawn(a.children[0]) && !drawn(b.children[0]), 'the pair batched, outlines with them');
  assert.equal(occ.items.find((it) => it.o === lone).oMask, 1);
  occ.enabled = false; occ.batching = false; occ.update(cam);
  assert.ok([lone, a, b].every((m) => drawn(m) && drawn(m.children[0])), 'off: everything drawn itself');
});
