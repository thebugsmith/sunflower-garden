import { Plane, Raycaster, Vector2, Vector3 } from 'three';
import { NUM_FLOWERS } from './config';
import type { Butterfly } from './butterfly';
import type { Director } from './director';
import { clamp, phaseAt, World } from './world';

export interface TouchEvents {
  flower(i: number, at: Vector3): void;
  ground(x: number, z: number): void;
  /** A tap landed here: send the butterfly and sparkle. */
  tap(at: Vector3): void;
  /** The finger moved: sparkle at this point. */
  sparkle(at: Vector3): void;
}

/** One finger orbits, two pinch, a tap plants or wakes a flower, any movement stirs the air. */
export class Input {
  dragging = false;
  private readonly active = new Map<number, Vector2>();
  private readonly ray = new Raycaster();
  private readonly ndc = new Vector2();
  private readonly breeze = new Vector3();
  private readonly target = new Vector2();
  private downAt = 0;
  private moved = 0;
  private pinch = 0;
  private lastMove = 0;
  private pinched = false;
  private readonly lastTouch = new Vector3(0, 1.5, 0);

  constructor(
    private readonly el: HTMLElement,
    private readonly dir: Director,
    private readonly world: World,
    private readonly bf: Butterfly,
    private readonly now: () => number,
    private readonly events: TouchEvents,
  ) {
    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.up);
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      dir.zoom *= Math.exp(clamp(e.deltaY, -120, 120) * 0.0011);
      dir.idle = 0;
    }, { passive: false });
    el.addEventListener('keydown', (e) => {
      const k: Record<string, () => void> = {
        ArrowLeft: () => { dir.yawV -= 0.45; },
        ArrowRight: () => { dir.yawV += 0.45; },
        ArrowUp: () => { dir.pitchV += 0.3; },
        ArrowDown: () => { dir.pitchV -= 0.3; },
        '+': () => { dir.zoom *= 0.9; },
        '=': () => { dir.zoom *= 0.9; },
        '-': () => { dir.zoom *= 1.1; },
      };
      const act = k[e.key];
      if (!act) return;
      e.preventDefault();
      act();
      dir.idle = 0;
    });
  }

  private aim(x: number, y: number): void {
    const r = this.el.getBoundingClientRect();
    this.ndc.set(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2);
    this.ray.setFromCamera(this.ndc, this.dir.camera);
  }

  private plane(y: number, max: number): Vector3 | null {
    const p = this.ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -y), new Vector3());
    return p && Math.hypot(p.x, p.z) < max ? p : null;
  }

  private down = (e: PointerEvent): void => {
    this.el.setPointerCapture(e.pointerId);
    this.active.set(e.pointerId, new Vector2(e.clientX, e.clientY));
    this.downAt = performance.now();
    this.moved = 0;
    this.dragging = true;
    this.dir.yawV = this.dir.pitchV = 0;
    if (this.active.size === 1) this.pinched = false;
    if (this.active.size === 2) {
      this.pinched = true;
      this.pinch = this.span();
    }
    if (e.pointerType !== 'mouse') {
      this.aim(e.clientX, e.clientY);
      const p = this.plane(2.2, 8) ?? this.ray.ray.at(5, new Vector3());
      this.lastTouch.set(p.x, clamp(p.y, 0.6, 4.6), p.z);
    }
  };

  private span(): number {
    const [a, b] = [...this.active.values()];
    return a && b ? Math.max(20, a.distanceTo(b)) : 1;
  }

  private move = (e: PointerEvent): void => {
    const t = performance.now();
    const dt = clamp((t - this.lastMove) / 1000, 0.004, 0.1);
    this.lastMove = t;
    const prev = this.active.get(e.pointerId);
    const h = this.el.clientHeight;
    if (prev) {
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      this.moved += Math.hypot(dx, dy);
      prev.set(e.clientX, e.clientY);
      if (this.active.size === 1 && this.moved > 7) {
        const yaw = (-dx / h) * 3.4;
        const pitch = (dy / h) * 1.9;
        this.dir.yaw += yaw;
        this.dir.pitch += pitch;
        this.dir.yawV = this.dir.yawV * 0.6 + (yaw / dt) * 0.4;
        this.dir.pitchV = this.dir.pitchV * 0.6 + (pitch / dt) * 0.4;
      } else if (this.active.size === 2) {
        const s = this.span();
        this.dir.zoom *= this.pinch / s;
        this.pinch = s;
      }
    }
    this.aim(e.clientX, e.clientY);

    // Breeze: pointer velocity mapped onto the ground beneath it.
    const p = this.plane(1, 11) ?? this.ray.ray.at(7, new Vector3());
    if (dt < 0.09) {
      const vx = clamp((p.x - this.target.x) / dt, -9, 9);
      const vz = clamp((p.z - this.target.y) / dt, -9, 9);
      this.breeze.x += vx * 0.055;
      this.breeze.z += vz * 0.055;
      const m = Math.hypot(this.breeze.x, this.breeze.z);
      if (m > 1.9) this.breeze.multiplyScalar(1.9 / m);
    }
    this.target.set(p.x, p.z);

    // Touch: the butterfly goes to the finger and sparkles as it moves.
    if (e.pointerType !== 'mouse') {
      const tp = this.plane(2.2, 8) ?? this.ray.ray.at(5, new Vector3());
      const target = new Vector3(tp.x, clamp(tp.y, 0.6, 4.6), tp.z);
      this.lastTouch.copy(target);
      if (this.moved > 3) {
        this.bf.call.copy(target);
        this.bf.orbitCall = true;
        this.bf.callUntil = this.now() + 0.6;
        this.events.sparkle(target);
      }
    }

    // Desktop: a hovering cursor draws the butterfly over.
    if (e.pointerType === 'mouse' && !this.active.size && (!this.bf.orbitCall || this.now() > this.bf.callUntil)) {
      const n = this.dir.camera.position.clone().setY(0).normalize();
      const q = this.ray.ray.intersectPlane(new Plane(n, -1.5), new Vector3());
      if (q && q.length() < 7) {
        q.y = clamp(q.y, 0.35, 4.6);
        this.bf.call.copy(q);
        this.bf.orbitCall = false;
        this.bf.callUntil = this.now() + 2.2;
      }
    }
  };

  private up = (e: PointerEvent): void => {
    if (!this.active.delete(e.pointerId)) return;
    this.dragging = this.active.size > 0;
    if (performance.now() - this.lastMove > 90) this.dir.yawV = this.dir.pitchV = 0;
    const tap = !this.pinched && this.moved < 8 && performance.now() - this.downAt < 420;
    if (e.pointerType !== 'mouse' && this.lastTouch && !tap) {
      // Ended a drag: leave the butterfly where the finger let go.
      this.bf.call.copy(this.lastTouch);
      this.bf.orbitCall = true;
      this.bf.callUntil = this.now() + 2.5;
    }
    if (e.type === 'pointerup' && !this.pinched && this.moved < 8 && performance.now() - this.downAt < 420) {
      this.tap(e.clientX, e.clientY);
    }
  };

  private tap(x: number, y: number): void {
    this.aim(x, y);
    const phi = phaseAt(this.now());
    let best = -1;
    let depth = 1e9;
    let at = new Vector3();
    for (let i = 0; i < NUM_FLOWERS; i++) {
      if (!this.world.visible(i)) continue;
      const h = this.world.head(i, phi);
      const off = this.ray.ray.distanceToPoint(h.c);
      const z = h.c.distanceTo(this.dir.camera.position);
      if (off < h.R * 2.1 && z < depth) {
        depth = z;
        best = i;
        at = h.c.addScaledVector(h.n, 0.12);
      }
    }
    if (best >= 0) {
      this.events.tap(at);
      return this.events.flower(best, at);
    }
    const g = this.plane(0, 6.8);
    if (g) {
      const groundAt = new Vector3(g.x, 0.35, g.z);
      this.events.tap(groundAt);
      this.events.ground(g.x, g.z);
    } else {
      this.events.tap(this.ray.ray.at(5, new Vector3()));
    }
  }

  update(dt: number): void {
    this.breeze.multiplyScalar(Math.exp(-dt * 2.4));
    const b = this.world.brush;
    const k = 1 - Math.exp(-dt * 9);
    b.x += (this.target.x - b.x) * k;
    b.y += (this.target.y - b.y) * k;
    b.z += (this.breeze.x - b.z) * k;
    b.w += (this.breeze.z - b.w) * k;
  }
}
