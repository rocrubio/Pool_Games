/* Dragging looks about and the wheel comes closer, at the foosball table and at darts. */
import type { Pose } from '../../render/room/plan';
import type { SidePort } from './types';

export class Look {
  yaw = 0;
  pitch = 0;
  zoom = 1;
  private readonly off = new AbortController();

  /** `buttons` are the mouse buttons that drag, as in `PointerEvent.buttons`. */
  constructor(port: SidePort, pose: () => Pose, buttons = 3) {
    const { signal } = this.off;
    const view = document.querySelector<HTMLElement>('#view')!;
    view.addEventListener(
      'pointermove',
      (e) => {
        if (!(e.buttons & buttons) || !port.active()) return;
        this.yaw = clamp(this.yaw - e.movementX * 0.004, -0.9, 0.9);
        this.pitch = clamp(this.pitch + e.movementY * 0.003, -0.45, 0.3);
        port.view.steer(pose());
      },
      { signal },
    );
    window.addEventListener(
      'wheel',
      (e) => {
        // The wheel over the chat or anything else that scrolls is meant for that.
        if (!port.active() || (e.target as Element | null)?.closest?.('.scroll, .chat')) return;
        this.zoom = clamp(this.zoom * (e.deltaY > 0 ? 1.08 : 1 / 1.08), 0.75, 1.5);
        port.view.steer(pose());
      },
      { signal, passive: true },
    );
  }

  dispose(): void {
    this.off.abort();
  }
}

/** Typing somewhere: the keys belong to what is written, not to the table. */
export const typing = (target: EventTarget | null): boolean =>
  !!(target as Element | null)?.matches?.(
    'textarea, select, input:not([type=radio]):not([type=checkbox])',
  );

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** A pose turned about the point it looks at. */
export function orbit(pose: Pose, yaw: number, pitch: number, zoom: number): Pose {
  const [lx, ly, lz] = pose.look;
  const [x, y, z] = [pose.at[0] - lx, pose.at[1] - ly, pose.at[2] - lz];
  const d = Math.hypot(x, y, z);
  const a = Math.atan2(x, z) + yaw;
  const up = clamp(Math.asin(y / d) + pitch, 0.12, 1.45);
  const r = d * zoom;
  return {
    ...pose,
    at: [
      lx + r * Math.cos(up) * Math.sin(a),
      ly + r * Math.sin(up),
      lz + r * Math.cos(up) * Math.cos(a),
    ],
  };
}
