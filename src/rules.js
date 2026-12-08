// Owner: Yuvraj
// Incident lifecycle. Status may only move forward, so a replayed or stale
// signed update (same or older status) is rejected without trusting clocks.

export const STATUS_ORDER = ['Pending', 'Acknowledged', 'In Progress', 'Resolved'];

/**
 * Returns true only if moving from → to is a valid forward transition.
 * Rejects: going back, staying the same, unknown statuses.
 */
export function canTransition(from, to) {
  const a = STATUS_ORDER.indexOf(from);
  const b = STATUS_ORDER.indexOf(to);
  return a !== -1 && b !== -1 && b > a;
}
