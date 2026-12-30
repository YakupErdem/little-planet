/** Lets the page paint and answer input between two pieces of loading work. */
// A message, not a timer: browsers slow timers to one a second or less in a tab that is not in front, and loading would crawl
const channel = new MessageChannel(), waiting: (() => void)[] = []; channel.port1.onmessage = () => waiting.shift()?.();
export const breathe = () => new Promise<void>((r) => { waiting.push(r); channel.port2.postMessage(0); });
