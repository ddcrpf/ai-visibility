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

export type MapViewKind = "world" | "india" | "region"

export function projectCity(lon: number, lat: number, kind: MapViewKind): { x: number; y: number } {
  const { box, view } = landView(kind)
  return project(lon, lat, box, view)
}

export function landView(kind: MapViewKind) {
  if (kind === "world") return { box: { x: 0, y: 0, w: 960, h: 480 }, view: { west: -180, south: -90, east: 180, north: 90 } }
  if (kind === "region") return { box: { x: 0, y: 0, w: 960, h: 560 }, view: { west: 60, south: 4, east: 98, north: 38 } }
  return { box: { x: 0, y: 0, w: 280, h: 320 }, view: { west: 67, south: 6, east: 90, north: 36 } }
}
