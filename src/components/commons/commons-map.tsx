"use client"

import { useEffect, useRef, useState } from "react"

import { formatSharePercent } from "@/server/commons/thresholds"
import { dotRadius, projectCity } from "@/server/commons/map-geometry"
import type { MapDot, MapPayload } from "@/server/commons/map-types"

function CityResult({ payload, cityId }: { payload: MapPayload; cityId: string }) {
  const result = payload.results[cityId]
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    const heading = headingRef.current
    if (!heading) return
    heading.focus()
    if (window.matchMedia("(max-width: 719px)").matches) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      heading.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" })
    }
  }, [cityId])

  if (!result) return null
  const summary = result.summary
  return (
    <section className="commons-map-result" aria-live="polite">
      <p className="commons-kicker">{result.cityName}</p>
      <h2 ref={headingRef} tabIndex={-1}>{result.headline}</h2>
      <p className="commons-lead">{result.note}</p>
      {summary.band !== "hidden" ? (
        <div className="commons-bars" aria-label={`Top picks in ${result.cityName}`}>
          <p className="commons-kicker">Top picks</p>
          {summary.topPicks.map((pick) => {
            const share = summary.answerCount ? pick.count / summary.answerCount : 0
            const value = summary.band === "percent" ? formatSharePercent(pick.count, summary.answerCount) : String(pick.count)
            return (
              <div key={pick.name} className="commons-bar-row">
                <span className="commons-bar-label">{pick.name}</span>
                <span className="commons-bar-track">
                  <span className="commons-bar" style={{ width: `${share * 100}%` }} />
                </span>
                <span>{value}</span>
              </div>
            )
          })}
        </div>
      ) : null}
      <div className="commons-split">
        <p className="commons-kicker">Top picks by assistant</p>
        {result.assistantLines.map((line) => <p key={line}>{line}</p>)}
      </div>
    </section>
  )
}

function spreadDots(cities: MapDot[], kind: "world" | "india") {
  const maxCount = Math.max(1, ...cities.map((city) => city.answerCount))
  const maxRadius = kind === "india" ? 16 : 14
  const minRadius = kind === "india" ? 5 : 3.5
  const placed = cities.map((city) => {
    const point = projectCity(city.lon, city.lat, kind)
    return { city, x: point.x, y: point.y, radius: dotRadius(city.answerCount, maxCount, maxRadius, minRadius) }
  })
  for (let pass = 0; pass < 8; pass += 1) {
    for (let i = 0; i < placed.length; i += 1) {
      for (let j = i + 1; j < placed.length; j += 1) {
        const a = placed[i]!
        const b = placed[j]!
        const dx = b.x - a.x
        const dy = b.y - a.y
        const dist = Math.hypot(dx, dy) || 0.01
        const minDist = a.radius + b.radius + 2
        if (dist >= minDist) continue
        const push = (minDist - dist) / 2
        const ux = dx / dist
        const uy = dy / dist
        a.x -= ux * push
        a.y -= uy * push
        b.x += ux * push
        b.y += uy * push
      }
    }
  }
  return placed
}

function Dots({
  payload,
  kind,
  selected,
  onSelect,
}: {
  payload: MapPayload
  kind: "world" | "india"
  selected: string | null
  onSelect: (cityId: string) => void
}) {
  const cities = kind === "india" ? payload.cities.filter((city) => city.countryName === "India") : payload.cities
  return (
    <>
      {spreadDots(cities, kind).map(({ city, x, y, radius }) => {
        const label = city.pickLabel
          ? `${city.cityName}, ${city.answerCount} answers, ${city.caption}`
          : `${city.cityName}, ${city.answerCount} answers`
        return (
          <g key={`${kind}-${city.cityId}`}>
            <circle
              className="commons-map-hit"
              cx={x}
              cy={y}
              r={Math.max(radius + 6, 12)}
              tabIndex={0}
              role="button"
              aria-label={label}
              aria-pressed={selected === city.cityId}
              onClick={() => onSelect(city.cityId)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault()
                  onSelect(city.cityId)
                }
              }}
            />
            <circle
              cx={x}
              cy={y}
              r={radius}
              fill={city.hollow ? "none" : city.color}
              stroke={city.hollow ? city.color : selected === city.cityId ? "#f6efe2" : city.color}
              strokeWidth={city.hollow ? 2 : selected === city.cityId ? 2.5 : 1}
              pointerEvents="none"
            />
          </g>
        )
      })}
    </>
  )
}

export function CommonsMap({ payload, worldLand, indiaLand }: { payload: MapPayload; worldLand: string[]; indiaLand: string[] }) {
  const [selected, setSelected] = useState<string | null>(null)

  return (
    <div className="commons-map-layout">
      <div className="commons-map-stage">
        <svg className="commons-map-svg" viewBox="0 0 960 480" role="group" aria-label="World map of shared answers, land and coastlines only">
          <rect width="960" height="480" fill="#1d3a34" />
          {worldLand.map((path, index) => (
            <path key={`world-${index}`} d={path} fill="#cbb892" stroke="#8d7d68" strokeWidth="0.6" />
          ))}
          <Dots payload={payload} kind="world" selected={selected} onSelect={setSelected} />
        </svg>
        <ul className="commons-map-legend" aria-label="Map legend">
          {payload.legend.map((item) => (
            <li key={item.name}>
              <span
                className="commons-map-swatch"
                style={{
                  background: item.hollow ? "transparent" : item.color,
                  borderColor: item.color,
                }}
              />
              {item.name}
            </li>
          ))}
        </ul>
        <figure className="commons-map-inset">
          <svg viewBox="0 0 280 320" role="group" aria-label="India inset, so nearby cities stay selectable">
            <rect width="280" height="320" fill="#1d3a34" />
            {indiaLand.map((path, index) => (
              <path key={`india-${index}`} d={path} fill="#cbb892" stroke="#8d7d68" strokeWidth="0.8" />
            ))}
            <Dots payload={payload} kind="india" selected={selected} onSelect={setSelected} />
          </svg>
          <figcaption>India</figcaption>
        </figure>
        <div className="commons-map-cities">
          {payload.cities.map((city) => (
            <button
              key={city.cityId}
              type="button"
              className="commons-map-city"
              aria-pressed={selected === city.cityId}
              onClick={() => setSelected(city.cityId)}
            >
              {city.cityName}
              <span>{city.caption}{city.pickLabel ? "" : " answers"}</span>
            </button>
          ))}
        </div>
      </div>
      {selected ? <CityResult payload={payload} cityId={selected} /> : <p className="commons-lead">Select a city to see its result.</p>}
    </div>
  )
}
