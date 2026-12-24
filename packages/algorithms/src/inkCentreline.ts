// Guo–Hall thinning removes one side at a time, keeping narrow ridges,
// endpoints and holes. Look up the two removal tests for all 8-neighbour masks.
// Bits start at north and proceed clockwise.
const rules = Array.from({ length: 256 }, (_, bits) => {
  const [n, ne, e, se, s, sw, w, nw] = [1, 2, 4, 8, 16, 32, 64, 128].map((v) => Number(!!(bits & v))) as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const connections = (1 - n) * (ne | e) + (1 - e) * (se | s) + (1 - s) * (sw | w) + (1 - w) * (nw | n);
  const neighbours = Math.min((nw | n) + (ne | e) + (se | s) + (sw | w), (n | ne) + (e | se) + (s | sw) + (w | nw));
  if (connections !== 1 || neighbours < 2 || neighbours > 3) return 0;
  return Number(!(w && (s || sw || !nw))) + 2 * Number(!(e && (n || ne || !se)));
});

function thin(ink: Uint8Array, stride: number, offsets: number[]) {
  // Only revisit pixels next to a deletion. This also bounds the work for
  // large solid shapes that need hundreds of successive peeling steps.
  const pending = new Uint8Array(ink.length);
  const a: number[] = [],
    b: number[] = [];
  function queue(i: number) {
    if (!(pending[i]! & 1)) a.push(i);
    if (!(pending[i]! & 2)) b.push(i);
    pending[i] = 3;
  }
  for (let i = stride; i < ink.length - stride; i++) {
    if (ink[i] && !(ink[i - 1] && ink[i + 1] && ink[i - stride] && ink[i + stride])) queue(i);
  }
  const remove: number[] = [];
  function peel(front: number[], phase: number) {
    for (const i of front) {
      pending[i] = pending[i]! & ~phase;
      if (!ink[i]) continue;
      let bits = 0;
      for (let k = 0; k < 8; k++) bits |= ink[i + offsets[k]!]! << k;
      if (rules[bits]! & phase) remove.push(i);
    }
    front.length = 0;
    for (const i of remove) ink[i] = 0;
    for (const i of remove) for (const d of offsets) if (ink[i + d]) queue(i + d);
    remove.length = 0;
  }
  while (a.length || b.length) {
    peel(a, 1);
    peel(b, 2);
  }
}

// Consume every skeleton edge once. Continue straight through junctions
// where possible, keeping the pen down along feathers and engraved curves.
export function centreLines(ink: Uint8Array, stride: number, emit: (path: number[], isolated: boolean) => void) {
  const offsets = [-stride, 1 - stride, 1, stride + 1, stride, stride - 1, -1, -1 - stride];
  thin(ink, stride, offsets);
  const graph = new Uint8Array(ink.length);
  const vertices: number[] = [];
  for (let i = 0; i < ink.length; i++) {
    if (!ink[i]) continue;
    let edges = 0;
    for (let k = 0; k < 8; k++) {
      if (!ink[i + offsets[k]!]) continue;
      // Do not draw a diagonal shortcut over a horizontal/vertical corner.
      if (k % 2 && (ink[i + offsets[k - 1]!] || ink[i + offsets[(k + 1) % 8]!])) continue;
      edges |= 1 << k;
    }
    graph[i] = edges;
    // Remember the original endpoints before walking consumes the edges.
    if (!(edges & (edges - 1))) ink[i] = 2;
    if (edges) vertices.push(i);
    else emit([i], true);
  }
  const turns = [0, 1, -1, 2, -2, 3, -3, 4];
  function walk(i: number) {
    const path = [i];
    let heading = 0;
    while (graph[i]) {
      for (const turn of turns) {
        const k = (heading + turn + 8) % 8;
        if (!(graph[i]! & (1 << k))) continue;
        graph[i] = graph[i]! & ~(1 << k);
        i += offsets[k]!;
        graph[i] = graph[i]! & ~(1 << ((k + 4) % 8));
        heading = k;
        path.push(i);
        break;
      }
    }
    emit(path, ink[path[0]!] === 2 && ink[i] === 2);
  }
  for (const i of vertices) if (graph[i] && !(graph[i]! & (graph[i]! - 1))) walk(i);
  for (const i of vertices) while (graph[i]) walk(i);
}
