// 3D viewer for the whole body.
// Every layer is drawn with two BatchedMeshes (solid + see-through), so thousands of parts cost a
// handful of draw calls. Each structure is one instance (plus a mirrored instance for the left side);
// per-instance colour and visibility give highlight, quiz marks, isolate and layer modes.
import {
  WebGLRenderer, Scene, PerspectiveCamera, HemisphereLight, DirectionalLight, Mesh, Group, BatchedMesh,
  BufferGeometry, BufferAttribute, MeshPhongMaterial, Raycaster, Vector2, Vector3, Box3, Sphere, Color, Matrix4,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { tubeGeometry } from "./tubes.js";

export const LAYERS = ["skin", "muscle", "organ", "brain", "artery", "vein", "nerve", "bone"];
export const COLORS = {
  skin: 0xd9a58a, muscle: 0xb4473f, organ: 0xc98a6b, brain: 0xe8b3b8, artery: 0xd93636, vein: 0x3f63c9,
  nerve: 0xf0c419, bone: 0xebdfc6,
};
const MIN_TUBE_R = { nerve: 0.0009, artery: 0.0009, vein: 0.0008 };
const HI = new Color(0x18c29c), OK = new Color(0x22c55e), BAD = new Color(0xef4444);
const IDENTITY = new Matrix4();

function meshGeometry(m, mirror) {
  const pos = mirror ? m.position.slice() : m.position;
  if (mirror) for (let k = 0; k < pos.length; k += 3) pos[k] = -pos[k];
  let index = m.index;
  if (mirror) {
    index = m.index.slice();
    for (let k = 0; k < index.length; k += 3) { const t = index[k + 1]; index[k + 1] = index[k + 2]; index[k + 2] = t; }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setIndex(new BufferAttribute(index, 1));
  g.computeVertexNormals();
  return g;
}

function mirrorPoints(p) {
  const q = p.slice();
  for (let k = 0; k < q.length; k += 3) q[k] = -q[k];
  return q;
}

/** Concatenate several geometries (same attributes) into one, for one batch slot per structure. */
function merge(geos) {
  if (geos.length === 1) return geos[0];
  let nv = 0, ni = 0;
  for (const g of geos) { nv += g.attributes.position.count; ni += g.index.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let v = 0, i = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, v * 3);
    nor.set(g.attributes.normal.array, v * 3);
    const src = g.index.array;
    for (let k = 0; k < src.length; k++) idx[i + k] = src[k] + v;
    v += g.attributes.position.count;
    i += src.length;
  }
  const out = new BufferGeometry();
  out.setAttribute("position", new BufferAttribute(pos, 3));
  out.setAttribute("normal", new BufferAttribute(nor, 3));
  out.setIndex(new BufferAttribute(idx, 1));
  return out;
}

export class Viewer {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new WebGLRenderer({ canvas, antialias: devicePixelRatio < 2, powerPreference: "low-power" });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene = new Scene();
    this.camera = new PerspectiveCamera(35, 1, 0.005, 30);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.minDistance = 0.04;
    this.controls.maxDistance = 6;
    this.scene.add(new HemisphereLight(0xffffff, 0x445566, 1.6));
    const key = new DirectionalLight(0xffffff, 1.4);
    key.position.set(1, 2, 2);
    this.camera.add(key);
    this.scene.add(this.camera);

    this.solidMat = new MeshPhongMaterial({ color: 0xffffff, shininess: 22 });
    this.ghostMat = new MeshPhongMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, depthWrite: false });
    this.xrayMat = new MeshPhongMaterial({ color: 0x18c29c, emissive: 0x18c29c, emissiveIntensity: 0.6,
      transparent: true, opacity: 0.9, depthTest: false, depthWrite: false });
    this.xray = new Group();
    this.scene.add(this.xray);

    this.state = Object.fromEntries(LAYERS.map((l) => [l, "on"]));
    this.state.skin = "off"; // inner / covering layers are loaded only when asked for
    this.state.organ = "off";
    this.state.brain = "off";
    this.region = null; // show only one body region when set
    this.byId = new Map(); // sid -> { s, box, sphere, slots: [{ batch, solid, ghost }], pickable }
    this.batches = [];
    this.selected = null;
    this.isolated = null;
    this.marks = {};
    this.onPick = () => {};
    this.onHover = () => {};
    this.anim = null;
    this.home = new Sphere(new Vector3(0, 1, 0), 1);
    this._initPointer();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  setBackground(css) {
    this.scene.background = new Color(css);
    this.dirty = true;
  }

  /**
   * Add structures that just finished loading as one batch.
   * kind "mesh" uses s.meshes, kind "tube" uses s.tubes. Mirrored structures get a second (left) slot.
   */
  addBatch(structures, kind, layer) {
    const items = [];
    for (const s of structures) {
      const src = kind === "mesh" ? s.meshes : s.tubes;
      if (!src || !src.length) continue;
      for (const mirror of s.mirror ? [false, true] : [false]) {
        const geos = src.map((x) =>
          kind === "mesh" ? meshGeometry(x, mirror)
            : tubeGeometry(mirror ? mirrorPoints(x.points) : x.points, x.radius, MIN_TUBE_R[layer] || 0.0006));
        items.push({ s, geo: merge(geos), mirror });
      }
    }
    if (!items.length) return;
    let nv = 0, ni = 0;
    for (const it of items) { nv += it.geo.attributes.position.count; ni += it.geo.index.count; }
    const solid = new BatchedMesh(items.length, nv, ni, this.solidMat);
    const ghost = new BatchedMesh(items.length, nv, ni, this.ghostMat);
    ghost.renderOrder = 2;
    const batch = { layer, kind, solid, ghost, sidOf: [] };
    const color = new Color(COLORS[layer]);
    for (const { s, geo, mirror } of items) {
      const a = solid.addInstance(solid.addGeometry(geo));
      const b = ghost.addInstance(ghost.addGeometry(geo));
      solid.setMatrixAt(a, IDENTITY);
      ghost.setMatrixAt(b, IDENTITY);
      solid.setColorAt(a, color);
      ghost.setColorAt(b, color);
      batch.sidOf[a] = s.id;
      geo.computeBoundingBox();
      let e = this.byId.get(s.id);
      if (!e) {
        e = { s, box: new Box3(), rbox: new Box3(), sphere: new Sphere(), slots: [], pickable: false };
        this.byId.set(s.id, e);
      }
      e.box.union(geo.boundingBox); // both sides: for the home view
      if (!mirror) e.rbox.union(geo.boundingBox); // modelled side: focus, labels, topic framing
      e.rbox.getBoundingSphere(e.sphere);
      e.slots.push({ batch, solid: a, ghost: b });
      geo.dispose(); // the batch holds its own copy
    }
    if (kind === "mesh") for (const it of items) it.s.meshes = []; // free decoded arrays (batch has them)
    this.scene.add(solid, ghost);
    this.batches.push(batch);
    this.paint();
  }

  /** Bounding sphere of everything loaded (or of one region). */
  computeHome(region = null) {
    const all = new Box3();
    for (const e of this.byId.values()) if (!region || e.s.region === region) all.union(e.box);
    if (!all.isEmpty()) all.getBoundingSphere(this.home);
    return this.home;
  }

  resetView(animate = true) {
    const c = this.home.center, r = this.home.radius;
    const vfov = (this.camera.fov * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * this.camera.aspect);
    const dist = (r / Math.sin(Math.min(vfov, hfov) / 2)) * (this.camera.aspect < 1 ? 0.62 : 0.9);
    this.flyTo(c.clone(), c.clone().add(new Vector3(0, 0.05, 1).normalize().multiplyScalar(dist)), animate);
  }

  focus(id, animate = true) {
    const e = this.byId.get(id);
    if (!e) return;
    const c = e.rbox.getCenter(new Vector3());
    const size = e.rbox.getSize(new Vector3());
    const narrow = this.canvas.clientWidth < 600;
    // keep the current viewing direction; fit the box (as seen roughly from the front)
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    const flat = new Vector3(Math.max(size.x, size.z), size.y, Math.min(size.x, size.z));
    const dist = this._fitDist(flat, this.camera.aspect, narrow ? 1.7 : 1.6); // some context around it
    const halfH = dist * Math.tan((this.camera.fov * Math.PI) / 360);
    const w = this.canvas.clientWidth;
    if (narrow) c.y -= halfH * 0.3; // above the info card
    else if (w > 760) {
      // the info card covers the left ~440px: move the model right, along the screen's horizontal axis
      const right = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
      c.addScaledVector(right, -(440 / w) * halfH * this.camera.aspect);
    }
    this.flyTo(c, c.clone().add(dir.multiplyScalar(dist)), animate);
  }

  flyTo(target, pos, animate) {
    if (!animate || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.controls.target.copy(target);
      this.camera.position.copy(pos);
      this.anim = null;
      this.dirty = true;
      return;
    }
    this.anim = { t0: performance.now(), from: [this.controls.target.clone(), this.camera.position.clone()], to: [target, pos] };
  }

  setLayer(layer, mode) {
    this.state[layer] = mode;
    this.paint();
  }

  setRegion(region) {
    this.region = region;
    this.paint();
  }

  /** Mode of one structure after layer state, region, isolation and marks. */
  modeOf(s) {
    if (this.marks[s.id] || this.isolated === s.id || this.selected === s.id || (this.focusSet && this.focusSet.has(s.id))) return "on";
    if (this.region && s.region !== this.region) return "off";
    let mode = this.state[s.layer] || "off";
    if ((this.isolated != null || this.focusSet) && mode === "on") mode = "ghost";
    return mode;
  }

  /** Topic view: these ids solid, the rest of the shown layers see-through. */
  setFocusSet(ids) {
    this.focusSet = ids && ids.length ? new Set(ids) : null;
    this.paint();
  }

  /** Camera distance that fits a box (width, height, depth) into a view of the given aspect, looking along -Z. */
  _fitDist(size, aspect, pad) {
    const v = (this.camera.fov * Math.PI) / 180;
    const h = 2 * Math.atan(Math.tan(v / 2) * aspect);
    const dh = Math.max(size.y, 0.06) / 2 / Math.tan(v / 2);
    const dw = Math.max(size.x, 0.06) / 2 / Math.tan(h / 2);
    return Math.max(dh, dw) * pad + size.z / 2;
  }

  /** Fly to fit a set of structures. */
  fitIds(ids, animate = true) {
    // e.box covers both sides of a mirrored structure: fit the right side only, so it fills the view
    const box = new Box3();
    for (const id of ids) {
      const e = this.byId.get(id);
      if (!e) continue;
      box.union(e.rbox);
    }
    if (box.isEmpty()) return;
    const c = box.getCenter(new Vector3());
    const size = box.getSize(new Vector3());
    const w = this.canvas.clientWidth;
    const sheet = w <= 760; // phones: article is a bottom sheet; desktop: a 400px side panel
    const vfov = (this.camera.fov * Math.PI) / 180;
    if (sheet) {
      // fit into the top ~62% of the canvas, above the sheet
      const dist = this._fitDist(size, this.camera.aspect / 0.62, 1.12) / 0.62;
      const halfH = dist * Math.tan(vfov / 2);
      c.y -= halfH * 0.36; // model sits in the upper part
      return this.flyTo(c, c.clone().add(new Vector3(0, 0.03, 1).normalize().multiplyScalar(dist)), animate);
    }
    const free = Math.max(0.4, (w - 400) / w);
    const dist = this._fitDist(size, this.camera.aspect * free, 1.12);
    const halfW = dist * Math.tan(vfov / 2) * this.camera.aspect;
    c.x += (400 / w) * halfW; // move the model left, out from under the panel
    this.flyTo(c, c.clone().add(new Vector3(0, 0.05, 1).normalize().multiplyScalar(dist)), animate);
  }

  /** Repaint every instance: which batch shows it (solid / see-through / none) and its colour. */
  paint(marks = this.marks) {
    this.marks = marks;
    const tmp = new Color();
    for (const e of this.byId.values()) {
      const mode = this.modeOf(e.s);
      const mk = marks[e.s.id];
      // a number mark is a custom colour (e.g. one colour per liver segment)
      const col = this.selected === e.s.id || mk === "hint" || mk === "hi" ? HI : mk === "ok" ? OK : mk === "bad" ? BAD : typeof mk === "number" ? tmp.setHex(mk) : tmp.setHex(COLORS[e.s.layer]);
      for (const sl of e.slots) {
        sl.batch.solid.setVisibleAt(sl.solid, mode === "on");
        sl.batch.ghost.setVisibleAt(sl.ghost, mode === "ghost");
        sl.batch.solid.setColorAt(sl.solid, col);
      }
      e.pickable = mode === "on" && mk !== "hint";
    }
    this.dirty = true;
  }

  applyLayers(marks = {}) {
    this.paint(marks);
  }

  select(id) {
    this.selected = id;
    if (id == null) this.isolated = null; // nothing selected: nothing to isolate
    this.paint();
    this.showXray(id);
  }

  isolate(id) {
    this.isolated = this.isolated === id ? null : id;
    this.paint();
  }

  /** Glowing see-through copy of thin structures so they show through muscle. id or array of ids. */
  showXray(id) {
    for (const m of this.xray.children) m.geometry.dispose();
    this.xray.clear();
    for (const one of Array.isArray(id) ? id : [id]) {
      const e = one != null && this.byId.get(one);
      if (!e || !e.s.tubes || !e.s.tubes.length) continue;
      for (const t of e.s.tubes) {
        const r = t.radius.map((x) => Math.max(x * 1.6, 0.0016));
        for (const pts of e.s.mirror ? [t.points, mirrorPoints(t.points)] : [t.points]) {
          const m = new Mesh(tubeGeometry(pts, r), this.xrayMat);
          m.renderOrder = 10;
          this.xray.add(m);
        }
      }
    }
    this.dirty = true;
  }

  _initPointer() {
    this._ray = new Raycaster();
    this._ndc = new Vector2();
    let down = null;
    this.canvas.addEventListener("pointerdown", (e) => (down = { x: e.clientX, y: e.clientY, t: performance.now() }));
    this.canvas.addEventListener("pointerup", (e) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      const quick = performance.now() - down.t < 450;
      down = null;
      if (moved > 8 || !quick) return; // rotate / pan, not a tap
      this.onPick(this.pickAt(e.clientX, e.clientY, e.pointerType === "mouse" ? 10 : 18));
    });
    let last = 0;
    this.canvas.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse" || e.buttons) return this.onHover(null);
      const now = performance.now();
      if (now - last < 90) return;
      last = now;
      const r = this.canvas.getBoundingClientRect();
      this.onHover(this.pickAt(e.clientX, e.clientY, 8), e.clientX - r.left, e.clientY - r.top);
    });
    this.canvas.addEventListener("pointerleave", () => this.onHover(null));
  }

  /** Structure under a screen point; thin nerves/vessels win within `slop` px. */
  pickAt(clientX, clientY, slop = 18) {
    const rect = this.canvas.getBoundingClientRect();
    this._ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this._ray.setFromCamera(this._ndc, this.camera);
    let best = null;
    const hits = [];
    for (const b of this.batches) {
      hits.length = 0;
      b.solid.raycast(this._ray, hits);
      for (const h of hits) {
        const sid = b.sidOf[h.batchId];
        const e = this.byId.get(sid);
        if (!e || !e.pickable) continue;
        if (!best || h.distance < best.distance) best = { distance: h.distance, sid };
      }
    }
    const near = this._nearestTube(clientX - rect.left, clientY - rect.top, rect, best ? best.distance : Infinity, slop);
    return near != null ? near : best ? best.sid : null;
  }

  _nearestTube(px, py, rect, hitDist, slop) {
    const v = new Vector3();
    let best = null, bestD = slop * slop;
    const ray = this._ray.ray;
    const worldPerPx = (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / rect.height; // at distance 1
    const tmp = new Sphere();
    for (const e of this.byId.values()) {
      const s = e.s;
      if (!e.pickable || !s.tubes || !s.tubes.length) continue;
      for (const t of s.tubes) {
        const p = t.points;
        if (!t.sphere) {
          const b = new Box3();
          for (let k = 0; k < p.length; k += 3) b.expandByPoint(v.set(p[k], p[k + 1], p[k + 2]));
          t.sphere = b.getBoundingSphere(new Sphere());
        }
        for (const sign of s.mirror ? [1, -1] : [1]) {
          // quick reject: the tube's bounding sphere (grown by the finger slop) misses the pick ray
          tmp.copy(t.sphere);
          tmp.center.x *= sign;
          const d = tmp.center.distanceTo(this.camera.position);
          tmp.radius += slop * worldPerPx * d;
          if (!ray.intersectsSphere(tmp)) continue;
          for (let k = 0; k < p.length; k += 6) { // every other point is plenty for a finger
            v.set(p[k] * sign, p[k + 1], p[k + 2]);
            if (v.distanceTo(this.camera.position) > hitDist + 0.01) continue;
            v.project(this.camera);
            if (v.z > 1 || v.x < -1.1 || v.x > 1.1 || v.y < -1.1 || v.y > 1.1) continue;
            const sx = ((v.x + 1) / 2) * rect.width, sy = ((1 - v.y) / 2) * rect.height;
            const d = (sx - px) ** 2 + (sy - py) ** 2;
            if (d < bestD) { bestD = d; best = s.id; }
          }
        }
      }
    }
    return best;
  }

  screenPos(id) {
    const e = this.byId.get(id);
    if (!e) return null;
    const v = e.sphere.center.clone();
    if (e.s.mirror) {
      // the sphere is the modelled side only; label whichever side is nearer the camera
      const m = v.clone();
      m.x = -m.x;
      if (m.distanceTo(this.camera.position) < v.distanceTo(this.camera.position)) v.copy(m);
    }
    v.project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    return { x: ((v.x + 1) / 2) * r.width, y: ((1 - v.y) / 2) * r.height, behind: v.z > 1 };
  }

  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  frame() {
    if (this.anim) {
      const k = Math.min(1, (performance.now() - this.anim.t0) / 600);
      const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      this.controls.target.lerpVectors(this.anim.from[0], this.anim.to[0], e);
      this.camera.position.lerpVectors(this.anim.from[1], this.anim.to[1], e);
      if (k === 1) { this.anim = null; this.dirty = true; }
    }
    const moved = this.controls.update();
    if (!moved && !this.anim && !this.dirty) return;
    this.dirty = false;
    this.renderer.render(this.scene, this.camera);
    if (this.onFrame) this.onFrame();
  }

  invalidate() {
    this.dirty = true;
  }
}
