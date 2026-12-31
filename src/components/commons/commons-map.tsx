"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"

import { formatSharePercent } from "@/server/commons/thresholds"
import { dotRadius, projectCity, type MapViewKind } from "@/server/commons/map-geometry"
import type { MapDot, MapPayload } from "@/server/commons/map-types"

function cityLine(city: MapDot): string {
  if (city.invite) return `${city.cityName}: ${city.invite}`
  return `${city.cityName}: ${city.caption}`
}

function CityResult({ payload, cityId }: { payload: MapPayload; cityId: string }) {
  const result = payload.results[cityId]
  const headingRef = useRef<HTMLHeadingElement>(null)
  const city = payload.cities.find((item) => item.cityId === cityId)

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
    <section className="commons-map-result" id="city-result" aria-live="polite">
      <p className="commons-kicker">{result.cityName}</p>
      <h2 ref={headingRef} tabIndex={-1}>{result.headline}</h2>
      <p className="commons-lead">{result.note}</p>
      {city?.invite ? (
        <p className="commons-map-add">
          <Link className="commons-btn" href={`/questions/${payload.questionId}?city=${city.cityId}`}>
            Add yours from {city.cityName}
          </Link>
        </p>
      ) : null}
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

function spreadDots(cities: MapDot[], kind: MapViewKind) {
  const maxCount = Math.max(1, ...cities.map((city) => city.answerCount))
  const maxRadius = kind === "india" ? 18 : kind === "region" ? 22 : 18
  const minRadius = kind === "india" ? 7 : kind === "region" ? 8 : 6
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
        const minDist = a.radius + b.radius + 3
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

function DotMark({ city, x, y, radius, selected }: { city: MapDot; x: number; y: number; radius: number; selected: boolean }) {
  const stroke = city.hollow ? city.color : selected ? "#f6efe2" : city.color
  if (city.color2) {
    return (
      <>
        <path d={`M${x},${y - radius} A${radius},${radius} 0 0 0 ${x},${y + radius} Z`} fill={city.color} pointerEvents="none" />
        <path d={`M${x},${y - radius} A${radius},${radius} 0 0 1 ${x},${y + radius} Z`} fill={city.color2} pointerEvents="none" />
        <circle cx={x} cy={y} r={radius} fill="none" stroke={selected ? "#f6efe2" : "#14110e"} strokeWidth={selected ? 2.5 : 1} pointerEvents="none" />
      </>
    )
  }
  return (
    <circle
      cx={x}
      cy={y}
      r={radius}
      fill={city.hollow ? "none" : city.color}
      stroke={stroke}
      strokeWidth={city.hollow ? 2 : selected ? 2.5 : 1}
      pointerEvents="none"
    />
  )
}

function Dots({
  payload,
  kind,
  selected,
  onSelect,
}: {
  payload: MapPayload
  kind: MapViewKind
  selected: string | null
  onSelect: (cityId: string) => void
}) {
  const cities = kind === "india" ? payload.cities.filter((city) => city.countryName === "India") : payload.cities
  return (
    <>
      {spreadDots(cities, kind).map(({ city, x, y, radius }) => {
        const label = cityLine(city)
        return (
          <g key={`${kind}-${city.cityId}`}>
            <circle
              className="commons-map-hit"
              cx={x}
              cy={y}
              r={Math.max(radius + 8, 14)}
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
            <DotMark city={city} x={x} y={y} radius={radius} selected={selected === city.cityId} />
          </g>
        )
      })}
    </>
  )
}

export function CommonsMap({
  payload,
  worldLand,
  regionLand,
  indiaLand,
}: {
  payload: MapPayload
  worldLand: string[]
  regionLand: string[]
  indiaLand: string[]
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const [view, setView] = useState<"region" | "world">("region")
  const selectedCity = payload.cities.find((city) => city.cityId === selected) ?? null
  const land = view === "world" ? worldLand : regionLand
  const box = view === "world" ? "0 0 960 480" : "0 0 960 560"

  return (
    <div className="commons-map-layout">
      <div className="commons-map-stage">
        <div className="commons-map-toggle">
          <button type="button" className="commons-map-city" aria-pressed={view === "region"} onClick={() => setView("region")}>South Asia</button>
          <button type="button" className="commons-map-city" aria-pressed={view === "world"} onClick={() => setView("world")}>World</button>
        </div>
        <svg className="commons-map-svg" viewBox={box} role="group" aria-label={view === "world" ? "World map of shared answers, land and coastlines only" : "South Asia map of shared answers, land and coastlines only"}>
          <rect width="960" height={view === "world" ? 480 : 560} fill="#1d3a34" />
          {land.map((path, index) => (
            <path key={`${view}-${index}`} d={path} fill="#cbb892" stroke="#8d7d68" strokeWidth="0.6" />
          ))}
          <Dots payload={payload} kind={view} selected={selected} onSelect={setSelected} />
        </svg>
        {selectedCity ? (
          <p className="commons-map-phone-summary">
            <a href="#city-result">{cityLine(selectedCity)}</a>
          </p>
        ) : null}
        <ul className="commons-map-legend" aria-label="Map legend">
          {payload.legend.map((item) => (
            <li key={item.name}>
              <span
                className="commons-map-swatch"
                style={{
                  background: item.hollow ? "transparent" : item.color2 ? `linear-gradient(90deg, ${item.color} 50%, ${item.color2} 50%)` : item.color,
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
              {cityLine(city)}
            </button>
          ))}
        </div>
      </div>
      {selected ? <CityResult payload={payload} cityId={selected} /> : <p className="commons-lead">Select a city to see its result.</p>}
    </div>
  )
}
