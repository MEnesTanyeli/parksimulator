export interface LookDelta { x: number; y: number }

export interface GameInput {
  readonly forward: number;
  readonly steer: number;
  readonly run: boolean;
  readonly handbrake: boolean;
  consumeLook(target: LookDelta): void;
  consumeInteraction(): boolean;
}

const controlKeys = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ShiftLeft', 'ShiftRight', 'Space', 'KeyE']);

export class DesktopInput implements GameInput {
  private readonly held = new Set<string>();
  private use = false;
  private lookX = 0;
  private lookY = 0;
  private wasLocked = false;
  private ignoreLookUntil = 0;
  enabled = false;

  constructor(private readonly canvas: HTMLCanvasElement, onPause: () => void) {
    window.addEventListener('keydown', event => {
      if (event.code === 'Escape' && !event.repeat) {
        onPause();
        return;
      }
      if (!this.enabled || !controlKeys.has(event.code)) return;
      event.preventDefault();
      this.held.add(event.code);
      if (event.code === 'KeyE' && !event.repeat) this.use = true;
    });
    window.addEventListener('keyup', event => this.held.delete(event.code));
    window.addEventListener('blur', () => {
      this.clear();
      if (this.enabled) onPause();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.enabled) onPause();
    });
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === canvas;
      if (locked && !this.enabled) {
        this.wasLocked = false;
        document.exitPointerLock();
        return;
      }
      if (this.wasLocked && !locked && this.enabled) onPause();
      if (locked) {
        this.lookX = 0;
        this.lookY = 0;
        this.ignoreLookUntil = performance.now() + 100;
      }
      this.wasLocked = locked;
    });
    canvas.addEventListener('click', () => { if (this.enabled) this.capture(); });
    document.addEventListener('mousemove', event => {
      if (!this.enabled || performance.now() < this.ignoreLookUntil) return;
      const dragging = event.target === canvas && (event.buttons & 1) !== 0;
      if (document.pointerLockElement !== canvas && !dragging) return;
      if (Math.abs(event.movementX) > 560 || Math.abs(event.movementY) > 400) return;
      this.lookX += event.movementX;
      this.lookY += event.movementY;
    });
  }

  get forward(): number { return Number(this.held.has('KeyW')) - Number(this.held.has('KeyS')); }
  get steer(): number { return Number(this.held.has('KeyD')) - Number(this.held.has('KeyA')); }
  get run(): boolean { return this.held.has('ShiftLeft') || this.held.has('ShiftRight'); }
  get handbrake(): boolean { return this.held.has('Space'); }

  consumeLook(target: LookDelta): void {
    target.x = this.lookX;
    target.y = this.lookY;
    this.lookX = 0;
    this.lookY = 0;
  }

  consumeInteraction(): boolean {
    const use = this.use;
    this.use = false;
    return use;
  }

  capture(): void {
    this.canvas.focus({ preventScroll: true });
    if (!this.canvas.requestPointerLock || document.pointerLockElement === this.canvas) return;
    try {
      this.canvas.requestPointerLock()?.catch(() => { /* Drag remains available when locking is unavailable. */ });
    } catch {
      // Embedders can disallow pointer lock.
    }
  }

  release(): void {
    this.enabled = false;
    this.clear();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  private clear(): void {
    this.use = false;
    this.held.clear();
    this.lookX = 0;
    this.lookY = 0;
  }
}
