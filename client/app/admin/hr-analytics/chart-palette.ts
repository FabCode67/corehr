"use client"

import { useSyncExternalStore } from "react"

/**
 * Categorical chart colors, brand-adjacent (NCBA blue / cyan family) but
 * stepped so every adjacent pair stays distinguishable for colorblind
 * readers and clears 3:1 contrast on the card surface. Validated as a set
 * in both modes (light on #ffffff, dark on the #101c32 card) — the old
 * palette's navy #0A2647 was too dark to read as a series color, and its
 * cyan fell below 3:1 on white.
 *
 * Order matters: slots are assigned in this order, never cycled. Anything
 * past slot 6 folds into "Other" (OTHER_COLOR) instead of a 7th hue.
 */
export const CHART_COLORS_LIGHT = ["#2563B8", "#E07A2E", "#00A3A3", "#6A5ACD", "#D4537E", "#B8860B"] as const
export const CHART_COLORS_DARK = ["#3D84DB", "#E07A2E", "#00A3A3", "#8A7CE6", "#D4537E", "#B8860B"] as const

/** Neutral for the folded "Other" slice — deliberately not a hue. */
export const OTHER_COLOR_LIGHT = "#7D8696"
export const OTHER_COLOR_DARK = "#7A859B"

/** Fixed series roles so the same thing is the same color on every chart. */
export const SERIES = {
  hires: 2, // teal
  exits: 1, // orange
  net: 0, // blue
  turnover: 0, // blue — the turnover % line under Hiring vs Exit
} as const

function readIsDark() {
  return document.documentElement.classList.contains("dark")
}

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
  return () => observer.disconnect()
}

/** Current palette, following the app's `.dark` class on <html> (the theme
 *  toggle) — dark mode gets its own validated steps, not a CSS invert. */
export function useChartPalette() {
  const isDark = useSyncExternalStore(subscribe, readIsDark, () => false)
  return {
    isDark,
    colors: isDark ? CHART_COLORS_DARK : CHART_COLORS_LIGHT,
    other: isDark ? OTHER_COLOR_DARK : OTHER_COLOR_LIGHT,
  }
}
