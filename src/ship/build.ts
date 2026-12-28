import { BufferAttribute, BufferGeometry, Matrix4, Quaternion, Vector3 } from 'three';

export type P3 = [number, number, number];
export interface Finish { colour: number; /** 0 paint, 1 bare metal */ metal?: number; rough?: number; /** How worn: 0 new, 1 heavily used */ wear?: number }

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/**
 * Collects simple machined parts into one mesh. Every vertex knows its place on its own face in metres,
 * so the paint shader can chip edges, where real paint wears first, without any texture per part.
 */
export class Parts {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly face: number[] = [];
  private readonly look: number[] = [];
  private readonly index: number[] = [];
  private seed = 1;

  private vertex(p: Vector3, n: Vector3, f: Finish, face: number[], seed: number): number {
    this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z);
    this.col.push(linear(((f.colour >> 16) & 255) / 255), linear(((f.colour >> 8) & 255) / 255), linear((f.colour & 255) / 255));
    this.face.push(...face); this.look.push(f.metal ?? 0, f.rough ?? 0.6, f.wear ?? 0.5, seed);
    return this.pos.length / 3 - 1;
  }

  /** Box with chamfered edges, centred on the matrix. */
  box(w: number, h: number, d: number, m: Matrix4, f: Finish, bevel = 0.004): this {
    const half = [w / 2, h / 2, d / 2], b = Math.min(bevel, ...half.map((v) => v * 0.9)), nm = new Quaternion(), s = new Vector3(), o = new Vector3();
    m.decompose(o, nm, s);
    const seed = (this.seed = (this.seed * 16807) % 2147483647) / 2147483647, at = (v: P3) => new Vector3(...v).applyMatrix4(m), dir = (v: P3) => new Vector3(...v).applyQuaternion(nm);
    // ids[axis][sign][corner]: corner bit 0 = first other axis, bit 1 = second other axis
    const ids: number[][][] = [];
    for (let a = 0; a < 3; a++) {
      const u = (a + 1) % 3, v = (a + 2) % 3; ids.push([]);
      for (let sg = 0; sg < 2; sg++) {
        const n: P3 = [0, 0, 0]; n[a] = sg ? 1 : -1; const q: number[] = [];
        for (let c = 0; c < 4; c++) {
          const p: P3 = [0, 0, 0]; p[a] = n[a] * half[a]; const pu = (c & 1 ? 1 : -1) * (half[u] - b), pv = (c & 2 ? 1 : -1) * (half[v] - b); p[u] = pu; p[v] = pv;
          q.push(this.vertex(at(p), dir(n), f, [pu, pv, half[u] - b, half[v] - b], seed));
        }
        ids[a].push(q);
        if (sg) this.index.push(q[0], q[1], q[3], q[0], q[3], q[2]); else this.index.push(q[0], q[3], q[1], q[0], q[2], q[3]);
      }
    }
    const tri = (i: number, j: number, k: number, out: Vector3) => { // wind so that the face looks outwards
      const g = (q: number) => new Vector3(this.pos[q * 3], this.pos[q * 3 + 1], this.pos[q * 3 + 2]), A = g(i), n = g(j).sub(A).cross(g(k).sub(A));
      if (n.dot(out) > 0) this.index.push(i, j, k); else this.index.push(i, k, j);
    };
    for (let a = 0; a < 3; a++) { // the edge between faces a and u, running along v
      const u = (a + 1) % 3;
      for (let sa = 0; sa < 2; sa++) for (let su = 0; su < 2; su++) {
        const out: P3 = [0, 0, 0]; out[a] = sa ? 1 : -1; out[u] = su ? 1 : -1; const o3 = dir(out);
        const A = ids[a][sa], B = ids[u][su], a0 = A[su], a1 = A[su | 2], b0 = B[sa << 1], b1 = B[(sa << 1) | 1];
        tri(a0, a1, b0, o3); tri(a1, b1, b0, o3);
      }
    }
    for (let c = 0; c < 8; c++) {
      const x = c & 1, y = (c >> 1) & 1, z = (c >> 2) & 1;
      tri(ids[0][x][y | (z << 1)], ids[1][y][z | (x << 1)], ids[2][z][x | (y << 1)], dir([x * 2 - 1, y * 2 - 1, z * 2 - 1]));
    }
    return this;
  }

  /** Bar from one point to another. `up` sets which way its height faces. */
  beam(a: P3, b: P3, w: number, h: number, f: Finish, up: P3 = [0, 1, 0], bevel = 0.004): this {
    const A = new Vector3(...a), B = new Vector3(...b), z = B.clone().sub(A), l = z.length(); z.normalize();
    const x = new Vector3(...up).cross(z).normalize(), y = z.clone().cross(x);
    return this.box(w, h, l, new Matrix4().makeBasis(x, y, z).setPosition(A.add(B).multiplyScalar(0.5)), f, bevel);
  }

  /** Flat sheet between four corners, given round its edge; seen from both sides, so it also blocks light. */
  sheet(p: [P3, P3, P3, P3], f: Finish): this {
    const v = p.map((q) => new Vector3(...q)), n = v[1].clone().sub(v[0]).cross(v[3].clone().sub(v[0])).normalize(), w = v[0].distanceTo(v[1]), h = v[0].distanceTo(v[3]);
    const seed = (this.seed = (this.seed * 16807) % 2147483647) / 2147483647;
    for (const s of [1, -1]) {
      const q = v.map((c, i) => this.vertex(c, n.clone().multiplyScalar(s), f, [i === 1 || i === 2 ? w / 2 : -w / 2, i > 1 ? h / 2 : -h / 2, w / 2, h / 2], seed));
      if (s > 0) this.index.push(q[0], q[1], q[2], q[0], q[2], q[3]); else this.index.push(q[0], q[2], q[1], q[0], q[3], q[2]);
    }
    return this;
  }

  /** Shape turned about the y axis from a list of [radius, height]; sharp corners stay sharp. */
  turned(profile: [number, number][], m: Matrix4, f: Finish, sides = 24): this {
    const q = new Quaternion(), s = new Vector3(), o = new Vector3(); m.decompose(o, q, s);
    const seed = (this.seed = (this.seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i + 1 < profile.length; i++) {
      const [r0, y0] = profile[i], [r1, y1] = profile[i + 1], l = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / l, ny = (r0 - r1) / l, base = this.pos.length / 3;
      for (let k = 0; k <= sides; k++) {
        const a = (2 * Math.PI * k) / sides, c = Math.cos(a), z = Math.sin(a), n = new Vector3(c * nr, ny, z * nr).applyQuaternion(q), round = a * Math.max(r0, r1);
        this.vertex(new Vector3(c * r0, y0, z * r0).applyMatrix4(m), n, f, [round, -l / 2, 1e3, l / 2], seed);
        this.vertex(new Vector3(c * r1, y1, z * r1).applyMatrix4(m), n, f, [round, l / 2, 1e3, l / 2], seed);
      }
      for (let k = 0; k < sides; k++) { const v = base + k * 2; this.index.push(v, v + 1, v + 3, v, v + 3, v + 2); }
    }
    return this;
  }

  cylinder(r: number, h: number, m: Matrix4, f: Finish, sides = 16, bevel = 0): this {
    const b = Math.min(bevel, r * 0.5, h * 0.4), y = h / 2;
    return this.turned(b > 0 ? [[0, -y], [r - b, -y], [r, -y + b], [r, y - b], [r - b, y], [0, y]] : [[0, -y], [r, -y], [r, y], [0, y]], m, f, sides);
  }

  /** Hose or pipe through points. */
  pipe(points: P3[], r: number, f: Finish, sides = 8, steps = 8): this {
    const pts = points.map((p) => new Vector3(...p)), path: Vector3[] = [], g = (i: number) => pts[Math.max(0, Math.min(pts.length - 1, i))], seed = (this.seed = (this.seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i + 1 < pts.length; i++) for (let k = 0; k < steps || (i === pts.length - 2 && k === steps); k++) {
      const t = k / steps, [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)], h = (n: 'x' | 'y' | 'z') => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t ** 3);
      path.push(new Vector3(h('x'), h('y'), h('z')));
    }
    const base = this.pos.length / 3; let side = new Vector3(0.3, 1, 0.2), along = 0;
    path.forEach((p, i) => {
      const t = (path[i + 1] ?? p).clone().sub(path[i - 1] ?? p).normalize(); if (i) along += p.distanceTo(path[i - 1]);
      const x = side.clone().addScaledVector(t, -side.dot(t)).normalize(), y = t.clone().cross(x); side = x;
      for (let k = 0; k <= sides; k++) { const a = (2 * Math.PI * k) / sides, n = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a)); this.vertex(p.clone().addScaledVector(n, r), n, f, [a * r, along, 1e3, 1e3], seed); }
    });
    for (let i = 0; i + 1 < path.length; i++) for (let k = 0; k < sides; k++) { const a = base + i * (sides + 1) + k, b = a + sides + 1; this.index.push(a, a + 1, b, a + 1, b + 1, b); }
    return this;
  }

  /** Six-sided bolt heads at the given places, facing along `n`. */
  bolts(points: P3[], n: P3, r = 0.005, f: Finish = { colour: 0x8a8781, metal: 1, rough: 0.45, wear: 0.4 }): this {
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(...n).normalize());
    for (const p of points) this.turned([[r, 0], [r * 0.92, r * 0.7], [0, r * 0.75]], new Matrix4().compose(new Vector3(...p), q, new Vector3(1, 1, 1)), f, 6);
    return this;
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry(), set = (n: string, a: number[], k: number) => g.setAttribute(n, new BufferAttribute(new Float32Array(a), k));
    set('position', this.pos, 3); set('normal', this.nor, 3); set('color', this.col, 3); set('face', this.face, 4); set('look', this.look, 4);
    return g.setIndex(this.index.reverse().flatMap((_, i, a) => (i % 3 ? [] : [a[i + 2], a[i + 1], a[i]]))); // small parts, added last, are drawn first and hide what is behind them
  }
}

export const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): Matrix4 => {
  const m = new Matrix4().makeRotationY(ry).multiply(new Matrix4().makeRotationX(rx)).multiply(new Matrix4().makeRotationZ(rz));
  return m.setPosition(x, y, z);
};
/** Evenly spaced points on a line, for bolts. */
export const row = (a: P3, b: P3, n: number): P3[] => Array.from({ length: n }, (_, i) => a.map((v, k) => v + ((b[k] - v) * i) / Math.max(1, n - 1)) as P3);
