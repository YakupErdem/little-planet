/**
 * Feeds shader pipelines to the browser a few at a time where that is needed (`lanes`, 0 = no limit), and reports how many are done.
 * Safari compiles in a single process, about a second per large shader; a hundred requests at once stall it for minutes.
 */
type Device = GPUDevice;
export class CompileQueue {
  done = 0; asked = 0; onProgress: (done: number, asked: number) => void = () => {};
  private last = performance.now(); private lanes: Promise<unknown>[];
  constructor(device: Device | undefined, lanes: number) {
    const serial = lanes > 0; this.lanes = Array.from({ length: Math.max(1, lanes) }, () => Promise.resolve());
    if (!device?.createRenderPipelineAsync) return;
    const make = device.createRenderPipelineAsync.bind(device);
    device.createRenderPipelineAsync = (d) => {
      const lane = this.asked++ % this.lanes.length;
      // three reuses and clears its descriptor right after this call, so a delayed request needs its own copy
      const own = serial ? copy(d) : d, run = () => make(own), p = serial ? this.lanes[lane].then(run) : run();
      this.lanes[lane] = p.then(() => {}, () => {}).then(() => { this.done++; this.last = performance.now(); this.onProgress(this.done, this.asked); });
      return p;
    };
  }
  /** Waits for `work`, but gives up once nothing has finished for `ms`: some browsers never settle a GPU promise. */
  async watch(work: Promise<unknown>, ms: number) {
    let open = true; this.last = performance.now(); const end = work.catch((e) => console.warn('shader warm-up:', e)).then(() => { open = false; });
    while (open && performance.now() - this.last < ms) await Promise.race([end, new Promise((r) => setTimeout(r, 500))]);
    if (open) console.warn(`shader warm-up stalled at ${this.done}/${this.asked}; the rest compiles at first use`);
  }
}
function copy(d: GPURenderPipelineDescriptor): GPURenderPipelineDescriptor {
  const c = { ...d, vertex: { ...d.vertex, buffers: d.vertex.buffers && [...d.vertex.buffers] }, primitive: d.primitive && { ...d.primitive } } as GPURenderPipelineDescriptor;
  if (d.fragment) c.fragment = { ...d.fragment, targets: [...d.fragment.targets] };
  if (d.depthStencil) c.depthStencil = { ...d.depthStencil };
  if (d.multisample) c.multisample = { ...d.multisample };
  return c;
}
/** Safari and every iOS browser. */
export const isWebKit = () => /Apple/.test(navigator.vendor);
