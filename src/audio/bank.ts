/** The recorded library (public/audio, made offline by tools/audio): loading, decoding, and choosing a variation that was not just heard. */
import type { Rng } from '../core/rng.ts';

interface Index { mark: number; sprites: Record<string, Record<string, [number, number][]>>; beds: Record<string, [number, number]> }
export interface Take { buf: AudioBuffer; at: number; dur: number }
/** In the order they are wanted: hands and feet first, the far country last. */
const FIRST = ['gunSt', 'gun', 'hits', 'feet', 'windSoft', 'engineIdle', 'engineRun', 'rollGrass', 'deckWhirr'];
const base = `${import.meta.env?.BASE_URL ?? '/'}audio/`;

export class Bank {
  private index: Index | null = null; private readonly raw = new Map<string, Promise<ArrayBuffer>>(); private readonly bufs = new Map<string, { buf: AudioBuffer; shift: number }>();
  private readonly takes = new Map<string, Take[]>(); private readonly bags = new Map<string, number[]>(); private readonly last = new Map<string, number>(); private readonly rng: Rng;
  constructor(rng: Rng) { this.rng = rng; }

  /** Fetches the bytes ahead of the first click, so that the first shot is never waiting for the network. */
  async prefetch(): Promise<void> {
    if (this.index) return; const r = await fetch(`${base}library.json`); if (!r.ok) throw new Error(`sound library: HTTP ${r.status}`); this.index = await r.json() as Index;
    const names = [...Object.keys(this.index.sprites), ...Object.keys(this.index.beds)].sort((a, b) => rank(a) - rank(b));
    for (const n of names) { const p = fetch(`${base}${n}.mp3`).then((x) => { if (!x.ok) throw new Error(`${n}.mp3: HTTP ${x.status}`); return x.arrayBuffer(); }); p.catch(() => {}); this.raw.set(n, p); }
  }
  /** Decodes the sounds under the player's hands, then lets the rest follow. `all` waits for everything (offline renders). */
  async open(ctx: BaseAudioContext, all: boolean): Promise<void> {
    await this.prefetch(); const names = [...this.raw.keys()], now = names.filter((n) => rank(n) < 99), later = names.filter((n) => rank(n) >= 99);
    await Promise.all(now.map((n) => this.decode(ctx, n)));
    const rest = (async () => { for (const n of later) await this.decode(ctx, n).catch((e) => console.warn('Sound left out:', String(e))); })(); if (all) await rest;
  }
  private async decode(ctx: BaseAudioContext, n: string) {
    const bytes = await this.raw.get(n)!; this.raw.delete(n); const buf = await ctx.decodeAudioData(bytes), ix = this.index!, d = buf.getChannelData(0), end = Math.min(d.length, Math.floor(buf.sampleRate * 0.13));
    // every file opens with a click at a known time: where it lands is this decoder's delay
    let at = 0, pk = 0; for (let i = 0; i < end; i++) { const v = Math.abs(d[i]!); if (v > pk) { pk = v; at = i; } } const shift = pk > 0.2 ? at / buf.sampleRate - ix.mark : 0; this.bufs.set(n, { buf, shift });
    const s = ix.sprites[n]; if (s) for (const [id, list] of Object.entries(s)) this.takes.set(id, list.map(([t, dur]) => ({ buf, at: t + shift, dur })));
  }
  /** Every variation comes once before any comes again, and never the same one twice running. */
  take(id: string): Take | null {
    const list = this.takes.get(id); if (!list?.length) return null; if (list.length === 1) return list[0]!;
    let bag = this.bags.get(id); if (!bag?.length) { bag = list.map((_, i) => i); for (let i = bag.length - 1; i > 0; i--) { const k = Math.floor(this.rng.next() * (i + 1)); [bag[i], bag[k]] = [bag[k]!, bag[i]!]; } if (bag[bag.length - 1] === this.last.get(id)) bag.reverse(); this.bags.set(id, bag); }
    const i = bag.pop()!; this.last.set(id, i); return list[i]!;
  }
  bed(id: string): { buf: AudioBuffer; start: number; len: number } | null { const b = this.bufs.get(id), t = this.index?.beds[id]; return b && t ? { buf: b.buf, start: t[0] + b.shift, len: t[1] } : null; }
}
const rank = (n: string) => { const i = FIRST.indexOf(n); return i < 0 ? 99 : i; };
