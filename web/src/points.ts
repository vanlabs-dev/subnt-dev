export type Point = { time: number; value: number }

/** The point whose time is nearest `time`. `points` must hold at least one. */
export const nearest = (points: Point[], time: number) =>
  points.reduce((best, point) => (Math.abs(point.time - time) < Math.abs(best.time - time) ? point : best))
