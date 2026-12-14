"use client"

import * as React from "react"
import Image from "next/image"

import { cn } from "@/lib/utils"

const sizes = {
  xs: { className: "size-5 rounded-md", pixels: 20 },
  sm: { className: "size-7 rounded-lg", pixels: 28 },
  md: { className: "size-9 rounded-xl", pixels: 36 },
} as const

type BrandLogoProps = {
  name: string
  src?: string
  size?: keyof typeof sizes
  className?: string
  decorative?: boolean
}

export function BrandLogo({ name, src, size = "sm", className, decorative = false }: BrandLogoProps) {
  const [failed, setFailed] = React.useState(!src)
  const dimensions = sizes[size]

  return (
    <span
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : `${name} logo`}
      className={cn(
        "inline-grid shrink-0 place-items-center overflow-hidden border bg-white text-[9px] font-semibold text-muted-foreground",
        dimensions.className,
        className,
      )}
      role={decorative ? undefined : "img"}
    >
      {failed ? (
        <span aria-hidden="true">{initials(name)}</span>
      ) : (
        <Image
          alt=""
          className="size-full object-contain p-0.5"
          height={dimensions.pixels}
          onError={() => setFailed(true)}
          src={src as string}
          unoptimized
          width={dimensions.pixels}
        />
      )}
    </span>
  )
}

function initials(name: string) {
  const words = name.replace(/\.[a-z]+$/i, "").split(/[^a-z0-9]+/i).filter(Boolean)
  if (words.length > 1) return words.slice(0, 2).map((word) => word[0]).join("").toUpperCase()
  return words[0]?.slice(0, 2).toUpperCase() ?? "?"
}
