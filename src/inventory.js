/* Piece counts plus per-color stock for mixed track elements. */

import DATA from "./pieces.json" with { type: "json" };

export const COLOR_KEYS = ["yellow", "red", "blue", "green"];
export const COLOR_HEX = {
  yellow: DATA.palette.yellow,
  red: DATA.palette.red,
  blue: DATA.palette.blue,
  green: DATA.palette.green,
};

const NON_TRACK = new Set(["bricks", "tunnel", "kugeln"]);
const MIXED_INV = new Set(
  (DATA.partRows || []).filter((r) => r.mixed).map((r) => r.inv),
);

export function isMixedInv(invKey) {
  if (NON_TRACK.has(invKey)) return false;
  return MIXED_INV.has(invKey) || invKey.startsWith("custom_");
}

export function isTrackInvKey(invKey) {
  return !NON_TRACK.has(invKey);
}

export function emptyColorMap() {
  return Object.fromEntries(COLOR_KEYS.map((k) => [k, 0]));
}

/** Split a type count evenly across the four track colors (deterministic remainder order). */
export function splitCountAcrossColors(n) {
  const m = emptyColorMap();
  let i = 0;
  for (let left = n; left > 0; left--) {
    m[COLOR_KEYS[i % COLOR_KEYS.length]]++;
    i++;
  }
  return m;
}

/**
 * Build full per-color stock from type counts and optional saved color overrides.
 * @param {Record<string, number>} inv
 * @param {Record<string, Record<string, number>>|null} savedColors
 */
export function buildColorInventory(inv, savedColors = null) {
  const stock = {};
  for (const [invKey, n] of Object.entries(inv || {})) {
    if (!isTrackInvKey(invKey)) continue;
    const total = n || 0;
    if (savedColors?.[invKey]) {
      const row = { ...emptyColorMap(), ...savedColors[invKey] };
      const sum = COLOR_KEYS.reduce((a, k) => a + (row[k] || 0), 0);
      stock[invKey] = sum === total ? row : splitCountAcrossColors(total);
    } else {
      stock[invKey] = splitCountAcrossColors(total);
    }
  }
  return stock;
}

export function cloneColorStock(stock) {
  const out = {};
  for (const [k, row] of Object.entries(stock || {})) {
    out[k] = { ...row };
  }
  return out;
}

export function totalColorStock(row) {
  return COLOR_KEYS.reduce((a, k) => a + (row[k] || 0), 0);
}

export function pickAvailableColor(row, rng, excludeHex = null) {
  const choices = COLOR_KEYS.filter((k) => (row[k] || 0) > 0).filter((k) => {
    if (!excludeHex) return true;
    return COLOR_HEX[k] !== excludeHex;
  });
  if (!choices.length) {
    const fallback = COLOR_KEYS.filter((k) => (row[k] || 0) > 0);
    if (!fallback.length) return null;
    return fallback[Math.floor(rng() * fallback.length)];
  }
  return choices[Math.floor(rng() * choices.length)];
}

export function consumeColor(stock, invKey, colorKey) {
  if (!stock[invKey] || !(stock[invKey][colorKey] > 0)) return false;
  stock[invKey][colorKey]--;
  return true;
}

/** Custom piece types the user added (stored in localStorage by the UI). */
export function mergeCustomPieces(basePieces, customs) {
  if (!customs?.length) return { ...basePieces };
  const merged = { ...basePieces };
  for (const c of customs) {
    if (!c?.k || !basePieces[c.cloneFrom]) continue;
    merged[c.k] = {
      ...basePieces[c.cloneFrom],
      name: c.name || basePieces[c.cloneFrom].name,
      inv: c.inv || c.k,
      custom: true,
    };
  }
  return merged;
}