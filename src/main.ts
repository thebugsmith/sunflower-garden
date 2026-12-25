import { ColorManagement, PerspectiveCamera, Vector3, WebGLRenderer } from 'three';
import { AsciiRenderer } from './ascii';
import { Butterfly } from './butterfly';
import { BASE_FLOWERS, INTRO_END, LOOP, LOOP_ORIGIN, pickQuality, TAU } from './config';
import { Director } from './director';
import { Input } from './input';
import { Music } from './music';
import { Stage } from './stage';
import { phaseAt, smooth, World } from './world';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

function start(): void {
  const canvas = $<HTMLCanvasElement>('garden');
  let gl: WebGLRenderer;
  try {
    gl = new WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, powerPreference: 'high-performance' });
  } catch {
    document.body.classList.add('unsupported');
    return;
  }
  ColorManagement.enabled = false;
  gl.setClearColor(0x000000, 1);
  gl.sortObjects = false;
  gl.autoClear = false;
  gl.info.autoReset = false;

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const quality = pickQuality();
  const world = new World();
  const butterfly = new Butterfly();
  const director = new Director(new PerspectiveCamera(36, 1, 0.05, 60));
  const stage = new Stage(quality, world, butterfly);
  const ascii = new AsciiRenderer(gl);
  const music = new Music();

  let t = calm ? LOOP_ORIGIN + 6 : 0;
  let paused = false;
  let gustUntil = -1;
  let dprCap = quality.maxDpr;
  const sizes = [5.5, 7, 9.5];
  let size = 0;

  const resize = (): void => {
    const w = innerWidth;
    const h = innerHeight;
    const dpr = Math.min(devicePixelRatio || 1, dprCap);
    gl.setPixelRatio(dpr);
    gl.setSize(w, h, false);
    const narrow = Math.min(w, h) < 560 ? 0.82 : 1;
    ascii.resize(Math.floor(w * dpr), Math.floor(h * dpr), sizes[size]! * narrow * dpr);
    director.camera.aspect = ascii.gridAspect;
    butterfly.spread = Math.min(1, Math.max(0.42, ascii.gridAspect / 1.3));
  };
  addEventListener('resize', resize);
  resize();

  const hint = $('hint');
  const soundHint = $<HTMLParagraphElement>('soundHint');
  let soundHintTimer = 0;
  const showSoundHint = (ms = 2500): void => {
    soundHint.classList.add('show');
    window.clearTimeout(soundHintTimer);
    soundHintTimer = window.setTimeout(() => soundHint.classList.remove('show'), ms);
  };
  const hideSoundHint = (): void => {
    window.clearTimeout(soundHintTimer);
    soundHint.classList.remove('show');
  };
  window.setTimeout(() => { if (!music.running) showSoundHint(2500); }, 700);
  const dismissHint = (): void => hint.classList.remove('show');
  const input = new Input(canvas, director, world, butterfly, () => t, {
    flower(i, at) {
      dismissHint();
      world.rebloom(i, t);
      world.pulse(i, t, 1.5);
      stage.pollen(at);
      butterfly.call.copy(at);
      butterfly.orbitCall = true;
      butterfly.callUntil = t + 5;
      music.chime(i);
    },
    ground(x, z) {
      if (t < INTRO_END - 6) return;
      dismissHint();
      const i = world.plant(x, z, t);
      const root = world.f0[i]!;
      stage.pollen(butterfly.call.set(root.x, 0.12, root.y));
      butterfly.call.y = 0.9;
      butterfly.orbitCall = true;
      butterfly.callUntil = t + 4.5;
      music.chime(i);
    },
    tap(at) {
      butterfly.call.copy(at);
      butterfly.orbitCall = true;
      butterfly.callUntil = t + 4;
      stage.sparkle(at);
      stage.sparkle(at.clone().add(new Vector3((Math.random() - 0.5) * 0.3, 0.1 + Math.random() * 0.3, (Math.random() - 0.5) * 0.3)));
    },
    sparkle(at) {
      stage.sparkle(at);
    },
  });

  music.onNote = (n, delay) => {
    window.setTimeout(() => {
      // Neighbouring notes land on flowers a golden angle apart.
      if (t > 13) world.pulse(n % BASE_FLOWERS, t, 0.75);
    }, Math.max(0, delay * 1000));
  };

  /* Controls */
  const sound = $<HTMLButtonElement>('sound');
  const replay = $<HTMLButtonElement>('replay');
  sound.onclick = async () => {
    const on = await music.toggle();
    sound.setAttribute('aria-pressed', String(on));
    sound.textContent = on ? 'sound on' : 'sound off';
  };
  /** The first touch or key unlocks audio (autoplay policy) and starts the score. */
  const unlock = (): void => {
    void music.start().then((ok) => (ok ? hideSoundHint() : showSoundHint(2500)));
  };
  // Listen on the whole window so a tap anywhere (including overlays) unlocks.
  addEventListener('pointerdown', unlock, { once: true, capture: true });
  addEventListener('touchstart', unlock, { once: true, capture: true });
  addEventListener('touchend', unlock, { once: true, capture: true });
  addEventListener('click', unlock, { once: true, capture: true });
  addEventListener('keydown', (e) => { if (e.key !== 'm') unlock(); }, { once: true });
  const seek = (to: number): void => {
    t = to;
    world.reset();
    butterfly.reset();
    for (const b of stage.bursts) b.w = 99;
    world.sun = director.azimuth(t) - TAU / LOOP / 1.2;
  };
  replay.onclick = () => seek(t < INTRO_END - 1 ? INTRO_END : 0);
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'm') sound.click();
    else if (e.key === 'r') replay.click();
    else if (e.key === 'g') {
      size = (size + 1) % sizes.length;
      resize();
    }
    else if (e.key === 'h') document.body.classList.toggle('bare');
    else if (e.key === ' ' && document.activeElement?.tagName !== 'BUTTON') {
      e.preventDefault();
      paused = !paused;
    }
  });
  document.addEventListener('visibilitychange', () => music.hidden(document.hidden));
  canvas.addEventListener('webglcontextrestored', () => { ascii.bake(); resize(); });

  const step = (dt: number): void => {
    t += dt;
    director.steer(dt, input.dragging);
    input.update(dt);
    const az = director.azimuth(t);
    world.sun += (az - world.sun) * (1 - Math.exp(-dt * 1.2));
    world.gust = 0.5 * smooth(0, 0.6, gustUntil - t);
    world.update(t);
    butterfly.update(t, dt, director.yaw, director.camera.position, world);
    director.update(t, world, butterfly.pos);
  };
  const draw = (dt: number): void => {
    const phi = ((phaseAt(t) % TAU) + TAU) % TAU;
    stage.update(t, dt, phi, director.camera, director.azimuth(t), butterfly, world, ascii.rows * 3);
    gl.info.reset();
    ascii.fade = smooth(0, 0.8, t);
    ascii.render(stage.scene, director.camera);
  };

  let last = performance.now();
  let slow = 0;
  let light = false;
  let intro: boolean | null = null;
  const frame = (now: number): void => {
    requestAnimationFrame(frame);
    const raw = (now - last) / 1000;
    last = now;
    if (paused || document.hidden) return;
    const dt = Math.min(raw, 0.05) * (calm ? 0.45 : 1);
    step(dt);
    draw(dt);

    // Give up pixels, then blades, before giving up frames.
    slow = raw > 0.024 && raw < 2 ? slow + raw : Math.max(0, slow - raw * 2);
    if (slow > 1.8) {
      slow = 0;
      if (Math.min(dprCap, devicePixelRatio) > 1) {
        dprCap = Math.max(1, Math.min(dprCap, devicePixelRatio) - 0.5);
        resize();
      } else if (!light) {
        light = true;
        stage.lighten();
      }
    }
    const inIntro = t < INTRO_END - 1;
    if (inIntro !== intro) {
      intro = inIntro;
      replay.textContent = inIntro ? 'skip intro' : 'replay';
      hint.classList.toggle('show', !inIntro);
      if (!inIntro) window.setTimeout(dismissHint, 9000);
    }
  };
  seek(t);
  requestAnimationFrame(frame);
  document.body.classList.add('ready');

  // Deterministic stepping, for tests and stills: garden.at(seconds) draws that moment.
  Object.assign(window, {
    garden: {
      at(to: number, warm = 3) {
        paused = true;
        seek(Math.max(0, to - warm));
        while (t < to - 1e-6) step(Math.min(1 / 60, to - t));
        draw(0);
      },
      /** Advances from here without resetting anything. */
      run(seconds: number) {
        paused = true;
        for (let s = seconds; s > 1e-6; s -= 1 / 60) {
          step(Math.min(1 / 60, s));
          for (const b of stage.bursts) b.w += 1 / 60;
        }
        draw(0);
      },
      play() { paused = false; },
      gust() { gustUntil = t + 2; },
      get time() { return t; },
      get info() { return { ...gl.info.render, cols: ascii.cols, rows: ascii.rows, dpr: gl.getPixelRatio() }; },
      world, director, butterfly, stage, music,
    },
  });
}

start();
