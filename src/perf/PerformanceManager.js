// Keeps the frame rate up by measuring it, on every graphics profile.
//
// Each frame's time is recorded (only while playing: not paused, not in a menu, not with the page hidden,
// and not for the first frames after a pause, which carry the time spent away). Once a second the last
// second (or the last five frames, if that takes longer) is judged against the screen's own frame time
// (60 fps unless the screen is measured faster):
//  - two slow seconds in a row (average frame over 1.2x the target, or one frame in twenty over 2x) take
//    one step down;
//  - eight good seconds in a row (average within 1.08x of the target), and at least 30 s since the last
//    step down, take one step up, back towards where it started.
// A step is the resolution (device pixel ratio) by 0.125 while it is above `dprFloor`, then the quality
// level by one (what a level does is the game's: `applyQuality(level)`), then the resolution again down to
// `dprMin`. Steps up go back the same way, to the profile's top quality level and highest resolution. So a
// slow device settles where its frames are smooth, whatever kind of device it is.
export class PerformanceManager {
  // renderer: the WebGLRenderer. setDpr(dpr): resize everything to that pixel ratio. applyQuality(level).
  // dpr / dprMin / dprFloor / dprMax: start, lowest, lowest before the quality drops, highest.
  // level / maxLevel: start and highest quality level (0 is the lowest).
  constructor({ renderer, setDpr, applyQuality, dpr, dprMin = 0.75, dprFloor = 1, dprMax = dpr, level = 0, maxLevel = level }) {
    Object.assign(this, { renderer, setDpr, applyQuality, dpr, dprMin, dprFloor: Math.min(dprFloor, dpr), dprMax, level, maxLevel });
    this.frames = new Float32Array(240); // the last frame times, ms (a ring)
    this.n = 0; // frames recorded
    this.sec = []; // this second's frame times
    this.secStart = 0;
    this.slow = this.good = 0;
    this.lastDrop = -1e9;
    this.skip = 0; // frames still to ignore (after a pause)
    this.calmAt = 0; // and no judging before this time (after a change)
    this.target = 1000 / 60;
    this.log = []; // what changed and why (the readout shows the latest)
    this.locked = false; // true: no automatic changes (testing)
    // Graphics profiles (gfx/profiles.js, main.js applyProfile):
    this.qualityFixed = false; // true (Settings › Adjust automatically off): only the resolution moves
    this.cpuMs = 0; this.gpuMs = null; // the processor's and the graphics chip's time per frame (running averages; gpu null where unknown)
    this.cpuLevel = 0; this.cpuMax = 2; this.applyCpu = null; // the processor's steps (less animation, particles, detail)
    this.onFloor = null; this.onCeiling = null; // slow for 30 s with nothing left to lower; 2 minutes to spare at the top
    this.floorAt = 0; this.ceilAt = 0;
  }

  // The processor's and the graphics chip's time for the last frame (ms; gpu null where it can't be measured).
  work(cpu, gpu) {
    this.cpuMs = this.cpuMs ? this.cpuMs * 0.9 + cpu * 0.1 : cpu;
    this.gpuMs = gpu;
  }
  // Which one holds the frame rate up: 'cpu', 'gpu', or null (unknown: no GPU time where the browser won't tell).
  bound() {
    if (this.gpuMs == null) return null;
    return this.cpuMs > this.gpuMs * 1.15 ? 'cpu' : 'gpu';
  }

  // Each frame: ms since the last one; active: false while the game isn't being played.
  sample(ms, active, now = performance.now()) {
    this.now = now;
    if (!active || document.hidden) { this.skip = 3; this.secStart = 0; this.sec.length = 0; return; }
    if (this.skip > 0) { this.skip--; return; }
    if (now < this.calmAt) return; // (just after a change: give it a moment to settle)
    this.frames[this.n++ % this.frames.length] = ms;
    // A faster screen (90 or 120 Hz) shows as frames well under 16.7 ms: aim for its rate then.
    if (this.n > 120 && this.n % 120 === 0) {
      const p10 = this.percentile(0.1);
      this.target = p10 < 9.5 ? 1000 / 120 : p10 < 12 ? 1000 / 90 : 1000 / 60;
    }
    if (!this.secStart) { this.secStart = now; return; }
    this.sec.push(ms);
    if (now - this.secStart < 1000 || this.sec.length < 5) return; // (a very slow device: over more than a second)
    const sec = this.sec;
    this.sec = [];
    this.secStart = now;
    this.judge(now, sec); // (a change restarts the count: settle())
  }

  judge(now, s) {
    const n = s.length;
    const avg = s.reduce((a, b) => a + b, 0) / n;
    const spikes = s.filter((t) => t > this.target * 2).length;
    if (avg > this.target * 1.2 || spikes > n / 20) { this.slow++; this.good = 0; } else if (avg < this.target * 1.08) { this.good++; this.slow = 0; } else this.slow = this.good = 0;
    if (this.locked) return;
    if (this.slow) this.ceilAt = 0; else if (this.good) this.floorAt = 0;
    if (this.slow >= 2) {
      this.slow = 0;
      if (this.down(`${(1000 / avg).toFixed(0)} fps`)) { this.lastDrop = now; this.floorAt = 0; }
      else if (!this.floorAt) this.floorAt = now;
      else if (now - this.floorAt >= 30000) { this.floorAt = 0; this.onFloor?.(); }
    } else if (this.good >= 8 && now - this.lastDrop > 30000) {
      this.good = 0;
      if (this.up()) this.ceilAt = 0;
      else if (!this.ceilAt) this.ceilAt = now;
      else if (now - this.ceilAt >= 120000) { this.ceilAt = 0; this.onCeiling?.(); }
    }
  }

  down(why) {
    // Held up by the processor: lowering the resolution wouldn't help; its own work goes first.
    if (!this.qualityFixed && this.bound() === 'cpu' && this.cpuLevel < this.cpuMax && this.applyCpu) return this.setCpu(this.cpuLevel + 1, `${why}, processor`);
    if (this.dpr > this.dprFloor + 1e-3) return this.setResolution(Math.max(this.dprFloor, this.dpr - 0.125), why);
    if (this.level > 0 && !this.qualityFixed) return this.setLevel(this.level - 1, why);
    if (this.dpr > this.dprMin + 1e-3) return this.setResolution(Math.max(this.dprMin, this.dpr - 0.125), why);
    return false;
  }

  up() {
    if (this.cpuLevel > 0 && this.applyCpu) return this.setCpu(this.cpuLevel - 1, 'smooth');
    if (this.dpr < this.dprFloor - 1e-3) return this.setResolution(Math.min(this.dprFloor, this.dpr + 0.125), 'smooth');
    if (this.level < this.maxLevel && !this.qualityFixed) return this.setLevel(this.level + 1, 'smooth');
    if (this.dpr < this.dprMax - 1e-3) return this.setResolution(Math.min(this.dprMax, this.dpr + 0.125), 'smooth');
    return false;
  }

  setResolution(dpr, why = 'set') {
    this.dpr = dpr;
    this.setDpr(dpr);
    this.note(`res ${dpr.toFixed(3)} (${why})`);
    this.settle(300); // (a resize stalls a frame or two)
    return true;
  }

  setLevel(level, why = 'set') {
    this.level = level;
    this.applyQuality(level);
    this.note(`quality ${level} (${why})`);
    this.settle(800); // (new shadow maps and shaders take a moment)
    return true;
  }

  setCpu(level, why = 'set') {
    this.cpuLevel = level;
    this.applyCpu?.(level);
    this.note(`processor ${level} (${why})`);
    this.settle(500);
    return true;
  }

  settle(ms) { this.calmAt = (this.now ?? performance.now()) + ms; this.secStart = 0; this.sec.length = 0; }

  note(s) { this.log.push(`${((this.now ?? performance.now()) / 1000).toFixed(0)}s ${s}`); if (this.log.length > 20) this.log.shift(); }

  // Over the recorded frames: their average, and the time that fraction q of them are under.
  average() { const k = Math.min(this.n, this.frames.length); let a = 0; for (let i = 0; i < k; i++) a += this.frames[i]; return k ? a / k : 0; }
  percentile(q) {
    const k = Math.min(this.n, this.frames.length);
    if (!k) return 0;
    const a = Array.from(this.frames.subarray(0, k)).sort((x, y) => x - y);
    return a[Math.min(k - 1, Math.floor(q * k))];
  }
}

// The on-screen readout (?perf in the address, or Settings): frame rate, frame times, resolution, quality
// level, draw calls and triangles, and the last change the manager made. For testing on real phones.
export function perfOverlay(pm, renderer, extra = () => '') {
  const el = document.createElement('div');
  el.id = 'perf';
  Object.assign(el.style, {
    position: 'fixed', left: '4px', top: '4px', zIndex: 50, pointerEvents: 'none', whiteSpace: 'pre',
    font: '11px/1.3 ui-monospace, monospace', color: '#fff', background: 'rgba(0,0,0,0.55)', padding: '4px 6px', borderRadius: '4px',
  });
  document.body.appendChild(el);
  let last = 0;
  return {
    el,
    update(now = performance.now()) {
      if (now - last < 500) return;
      last = now;
      const avg = pm.average(), r = renderer.info.render, m = renderer.info.memory;
      el.textContent = `${avg ? (1000 / avg).toFixed(0) : '-'} fps  ${avg.toFixed(1)} ms  p95 ${pm.percentile(0.95).toFixed(1)}  target ${(1000 / pm.target).toFixed(0)}\n`
        + `res ${pm.dpr.toFixed(2)}x  quality ${pm.level}/${pm.maxLevel}  cpu step ${pm.cpuLevel}  ${innerWidth}x${innerHeight}\n`
        + `1% low ${pm.n > 60 ? (1000 / pm.percentile(0.99)).toFixed(0) : '-'} fps  cpu ${pm.cpuMs.toFixed(1)} ms  gpu ${pm.gpuMs == null ? 'n/a' : pm.gpuMs.toFixed(1) + ' ms'}${pm.bound() ? `  (${pm.bound()}-bound)` : ''}\n`
        + `calls ${r.calls}  tris ${(r.triangles / 1000).toFixed(0)}k  geo ${m.geometries}  tex ${m.textures}\n`
        + extra() + (pm.log.length ? pm.log[pm.log.length - 1] : '');
    },
    remove() { el.remove(); },
  };
}
