/** Area scales with answers: radius follows the square root of the count. */
export function dotRadius(answerCount: number, maxCount: number, maxRadius: number, minRadius: number): number {
  if (maxCount <= 0 || answerCount <= 0) return minRadius
  return minRadius + (maxRadius - minRadius) * Math.sqrt(answerCount / maxCount)
}

function project(
  lon: number,
  lat: number,
  box: { x: number; y: number; w: number; h: number },
  view: { west: number; south: number; east: number; north: number },
): { x: number; y: number } {
  return {
    x: box.x + ((lon - view.west) / (view.east - view.west)) * box.w,
    y: box.y + ((view.north - lat) / (view.north - view.south)) * box.h,
  }
}

export function projectCity(lon: number, lat: number, kind: "world" | "india"): { x: number; y: number } {
  const box = kind === "world"
    ? { x: 0, y: 0, w: 960, h: 480 }
    : { x: 0, y: 0, w: 280, h: 320 }
  const view = kind === "world"
    ? { west: -180, south: -90, east: 180, north: 90 }
    : { west: 67, south: 6, east: 90, north: 36 }
  return project(lon, lat, box, view)
}

export function landView(kind: "world" | "india") {
  return kind === "world"
    ? { box: { x: 0, y: 0, w: 960, h: 480 }, view: { west: -180, south: -90, east: 180, north: 90 } }
    : { box: { x: 0, y: 0, w: 280, h: 320 }, view: { west: 67, south: 6, east: 90, north: 36 } }
}
