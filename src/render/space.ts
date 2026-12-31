import { Vector3 } from 'three';

/** Physics (x along, y across, z up) to Three.js (y up). */
export const v3 = (x: number, y: number, z = 0): Vector3 => new Vector3(x, z, -y);
