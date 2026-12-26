// Tarkov screenshot names look like:
//   2026-06-29[21-03]_255.48, 2.51, -86.50_0.02925, 0.91889, -0.06964, 0.38723_17.46 (0).png
//   date[time]        _x, y, z            _rotation quaternion x, y, z, w      _in-game hour
// Screenshots taken in menus have no coordinates.
const N = String.raw`(-?\d+(?:\.\d+)?)`;
const PATTERN = new RegExp(
  String.raw`^\d{4}-\d{2}-\d{2}\[\d{2}-\d{2}\]_${N}, ${N}, ${N}_${N}, ${N}, ${N}, ${N}_.*\.png$`,
  'i',
);

/** Returns { x, y, z, yaw } or null. y is height; yaw is degrees clockwise from the +z axis. */
export function parseScreenshotName(name) {
  const match = PATTERN.exec(name);
  if (!match) return null;
  const [x, y, z, qx, qy, qz, qw] = match.slice(1).map(Number);
  // Direction the camera faces, flattened onto the ground plane.
  const forwardX = 2 * (qx * qz + qw * qy);
  const forwardZ = 1 - 2 * (qx * qx + qy * qy);
  const yaw = (Math.atan2(forwardX, forwardZ) * 180) / Math.PI;
  return { x, y, z, yaw };
}
