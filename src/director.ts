import { PerspectiveCamera, Vector3 } from 'three';
import { TAU } from './config';
import { clamp, closeUp, mix, phaseAt, smooth, World } from './world';

/** Camera: an intro crane shot, a wide orbit, a close-up pan, and whatever the visitor adds. */
export class Director {
  yaw = 0;
  pitch = 0;
  zoom = 1;
  yawV = 0;
  pitchV = 0;
  idle = 99;
  readonly look = new Vector3();
  private readonly pos = new Vector3();

  constructor(readonly camera: PerspectiveCamera) {}

  azimuth(t: number): number {
    return phaseAt(t) + this.yaw;
  }

  steer(dt: number, dragging: boolean): void {
    this.idle = dragging ? 0 : this.idle + dt;
    if (!dragging) {
      this.yaw += this.yawV * dt;
      this.pitch += this.pitchV * dt;
      const k = Math.exp(-dt * 2.6);
      this.yawV *= k;
      this.pitchV *= k;
      if (this.idle > 7) {
        const back = 1 - Math.exp(-dt * 0.5);
        this.pitch -= this.pitch * back;
        this.zoom += (1 - this.zoom) * back;
      }
    }
    this.pitch = clamp(this.pitch, -0.36, 0.85);
    this.zoom = clamp(this.zoom, 0.42, 1.5);
  }

  update(t: number, world: World, butterfly: Vector3): void {
    const phi = phaseAt(t);
    const az = this.azimuth(t);
    const cam = this.camera;
    const tall = clamp((1.35 - cam.aspect) / 0.85);
    cam.fov = mix(36, 48, tall);

    // Wide orbit.
    const D = (7.5 + 0.45 * Math.sin(phi * 2 + 0.6)) * mix(1, 1.24, tall) * this.zoom;
    const el = 0.17 + 0.07 * Math.sin(phi * 3 + 1.1) + this.pitch;
    const target = new Vector3(0, mix(1.52, 1.44, tall), 0);
    this.pos.set(Math.sin(az) * Math.cos(el) * D, Math.max(0.22, target.y + Math.sin(el) * D), Math.cos(az) * Math.cos(el) * D);
    this.look.copy(target);

    // Close-up: slide across the hero's spiral.
    const k = closeUp(phi) * (1 - smooth(0, 0.3, Math.abs(this.pitch)) * 0.35);
    if (k > 0) {
      const h = world.head(0, phi, true);
      const p = ((phi % TAU) + TAU) % TAU;
      const s = clamp((p - 2.6) / 2.4) * 2 - 1;
      const near = 1.95 * mix(1, 1.18, tall) * this.zoom;
      const c = h.c.clone()
        .addScaledVector(h.n, near)
        .addScaledVector(h.r, 0.95 * s)
        .addScaledVector(h.u, 0.18 - 0.3 * s + this.pitch * near);
      const l = h.c.clone().addScaledVector(h.r, 0.2 * s).addScaledVector(h.u, -0.06 * s);
      this.pos.lerp(c, k);
      this.look.lerp(l, k);
    }

    // Intro: low and close to the butterfly, then craning out into the orbit.
    const i = 1 - smooth(6, 14, t);
    if (i > 0) {
      const d = mix(5.2, 6.2, smooth(0, 7, t)) * mix(1, 1.22, tall) * this.zoom;
      const e = mix(0.02, 0.24, smooth(1, 6, t)) + this.pitch;
      const q = new Vector3(Math.sin(az) * Math.cos(e) * d, Math.max(0.25, 1.5 + Math.sin(e) * d), Math.cos(az) * Math.cos(e) * d);
      const l = new Vector3(0, 1.35, 0).lerp(butterfly, 0.42 * (1 - smooth(4, 11, t)));
      this.pos.lerp(q, i);
      this.look.lerp(l, i);
    }

    cam.position.copy(this.pos);
    cam.lookAt(this.look);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
}
