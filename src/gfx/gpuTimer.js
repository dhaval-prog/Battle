// The graphics chip's own time for a frame, where the browser allows it to be measured (WebGL 2's
// EXT_disjoint_timer_query_webgl2: Chrome on Android and desktops; not Safari). Results come back a few frames
// later; `ms` is a running average, or null where it can't be measured. The PerformanceManager compares it with
// the processor's time for the frame to tell which of the two holds the frame rate up.
export class GpuTimer {
  constructor(renderer) {
    const gl = renderer.getContext();
    this.gl = gl;
    this.ext = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext ? gl.getExtension('EXT_disjoint_timer_query_webgl2') : null;
    this.ok = !!this.ext;
    this.pending = []; // queries waiting for their result
    this.free = [];
    this.active = null;
    this.ms = null;
  }
  begin() {
    if (!this.ok || this.active || this.pending.length > 4) return;
    const q = this.free.pop() ?? this.gl.createQuery();
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.active = q;
  }
  end() {
    if (!this.active) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(this.active);
    this.active = null;
  }
  // Collects finished results (each frame, after end()).
  poll() {
    if (!this.ok) return this.ms;
    const gl = this.gl;
    const lost = gl.getParameter(this.ext.GPU_DISJOINT_EXT); // (a result across a power change is no good)
    while (this.pending.length) {
      const q = this.pending[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      this.pending.shift();
      const ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
      this.free.push(q);
      if (lost) continue;
      const ms = ns / 1e6;
      this.ms = this.ms == null ? ms : this.ms * 0.9 + ms * 0.1;
    }
    return this.ms;
  }
}
