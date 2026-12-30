/* ============================================================
   Marble physics for Hubelino-compatible marble runs.

   Speed is in studs per second; horizontal distances use the
   engine's stud grid. Each slide lowers the channel by one brick
   height (LH = 1 level). The model is calibrated so that typical
   official tracks remain buildable, while impossible flat runs
   and under-powered curves are rejected during generation.
   ============================================================ */

export const LH = 1.0;
/** Speed below which the marble stops on level track (studs/s). */
export const V_STALL = 0.35;
/** Gentle release push at the start piece (studs/s). */
export const V_RELEASE = 0.55;
/** Fraction of potential energy retained after a slide. */
export const SLIDE_EFFICIENCY = 0.7;
/** Effective gravity along a slide (studs/s²). */
export const G_STUD = 4.0;
/** Rolling friction on straight flats (speed loss per stud). */
export const FRICTION_FLAT = 0.1;
/** Extra friction per stud of arc length on turns. */
export const FRICTION_CURVE = 0.09;

const MIN_ENTRY = {
  straight: 0.25,
  slide: 0.25,
  c2: 0.9,
  c4: 1.2,
  w6: 1.5,
  wr6: 1.55,
  cr4: 1.25,
  x2: 0.8,
};

function kindMin(def) {
  if (!def) return MIN_ENTRY.straight;
  if (def.drop) {
    const t = def.exit?.[2] || 0;
    if (t === 2) return MIN_ENTRY.wr6;
    if (t === 1 || t === 3) return MIN_ENTRY.cr4;
    return MIN_ENTRY.slide;
  }
  if (def.cross) return MIN_ENTRY.x2;
  const t = def.exit?.[2] || 0;
  if (t === 2) return MIN_ENTRY.w6;
  if (t === 1 || t === 3) return (def.blk?.[2] >= 4 ? MIN_ENTRY.c4 : MIN_ENTRY.c2);
  return MIN_ENTRY.straight;
}

function speedAfterSlide(vIn, dropLevels) {
  const vDrop = Math.sqrt(2 * G_STUD * LH * dropLevels) * SLIDE_EFFICIENCY;
  return Math.hypot(vIn, vDrop);
}

/**
 * Trace marble speed along an ordered list of placed pieces (each has `.def`, optional `.drop`).
 * @returns {{ ok: boolean, issues: object[], maxFlat: number, endSpeed: number, speeds: number[] }}
 */
export function traceMarblePhysics(pieces) {
  let v = V_RELEASE;
  let flatRun = 0;
  let maxFlat = 0;
  const issues = [];
  const speeds = [v];

  for (let i = 0; i < pieces.length; i++) {
    const def = pieces[i].def;
    const need = kindMin(def);
    if (v < need) {
      issues.push({
        index: i,
        type: "slow_entry",
        speed: v,
        need,
        piece: def.name,
      });
    }
    const len = def.len || 2;
    if (def.drop) {
      maxFlat = Math.max(maxFlat, flatRun);
      flatRun = 0;
      v = speedAfterSlide(v, def.drop);
    } else {
      const turn = def.exit?.[2] || 0;
      const loss = FRICTION_FLAT + (turn ? FRICTION_CURVE : 0);
      v = Math.max(0, v - loss * len);
      flatRun += len;
    }
    speeds.push(v);
    if (v < V_STALL && i < pieces.length - 1) {
      const restHasSlide = pieces.slice(i + 1).some((p) => p.def?.drop);
      if (restHasSlide || flatRun > 4) {
        issues.push({ index: i, type: "stall", speed: v, piece: def.name });
      }
    }
  }
  maxFlat = Math.max(maxFlat, flatRun);

  const fatal = issues.some((x) => x.type === "stall" || (x.type === "slow_entry" && x.speed < V_STALL));
  return { ok: !fatal, issues, maxFlat, endSpeed: v, speeds };
}

/** Human-readable summary for the marble check panel. */
export function physicsCheckSummary(result) {
  if (!result) return [];
  const lines = [];
  if (result.ok) {
    lines.push({
      tone: "ok",
      text: `Physics: marble keeps rolling (finish speed ~${result.endSpeed.toFixed(1)} studs/s).`,
    });
  } else {
    const stall = result.issues.find((x) => x.type === "stall");
    const slow = result.issues.find((x) => x.type === "slow_entry");
    if (stall) {
      lines.push({
        tone: "warn",
        text: `Marble would stop after “${stall.piece}” (~${stall.speed.toFixed(2)} studs/s). Add a slide earlier or shorten the flat stretch.`,
      });
    } else if (slow) {
      lines.push({
        tone: "warn",
        text: `Too slow entering “${slow.piece}” (${slow.speed.toFixed(2)} studs/s, need ~${slow.need}). Use a longer slide before this piece.`,
      });
    }
  }
  if (result.maxFlat > 28) {
    lines.push({
      tone: result.maxFlat > 36 ? "warn" : "ok",
      text: `${Math.round(result.maxFlat)} studs without a slide — friction uses most of the speed.`,
    });
  }
  return lines;
}