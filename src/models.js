/* ============================================================
   Ready-made building instructions

   Two sources, one plan type:

   - HANDMADE tracks as a fixed piece sequence (MODELS below),
   - GIANT tracks from the track notation (src/trackTexts.js),
     parsed at startup.

   The builder places the sequence the same way the random
   generator does and produces the same plan type as generateAny(),
   so the plan view, 3D view, step-by-step, parts list and height
   profile stay unchanged.

   Model format:
     id        unique key
     name      display name
     desc      short description
     set       preset key from PRESETS (the set the model fits)
     start     [x, y, direction, startLevel] – direction: 0=East, 1=South, 2=West, 3=North
     sequence  piece keys from D
     tunnels   optional: indices in sequence that get a tunnel roof

   Every sequence is traced by traceModel() before building
   (collisions, levels, channel join, inventory) and the finished
   plan is checked by validatePlan(). Errors show on the model
   card instead of a broken plan.

   Note: official Hubelino instructions are copyrighted and are
   linked, not copied (see the Ready-made tab in App.jsx). The
   models here are original designs in the Hubelino style.
   ============================================================ */

import { PRESETS, finalize, mulberry32, hashStr } from "./engine.js";
import { parseTrack, traceModel, validatePlan } from "./trackParser.js";
import { TRACK_TEXTS } from "./trackTexts.js";

const HANDMADE = [
  {
    id: "erste-runde",
    name: "First lap",
    desc: "A small stair track to start with: two slides, four curves, no crossings.",
    set: "mini45",
    start: [2, 0, 0, 2],
    sequence: ["s2", "c2r", "r2", "c2l", "s2", "c2r", "r2", "c2l"],
    tunnels: [],
  },
  {
    id: "schlangenweg",
    name: "Snake path",
    desc: "Winds down three levels, with a large U-turn and wide curves.",
    set: "basis123",
    start: [2, 0, 0, 3],
    sequence: ["s4", "c4r", "r4", "c4l", "s2", "w6", "r4", "c4l", "s2", "r2", "c2r", "s2"],
    tunnels: [2, 6],
  },
  {
    id: "wilde-achterbahn",
    name: "Wild coaster",
    desc: "Four levels, a U-turn slide and several over/under crossings – the track crosses itself!",
    set: "maxi213",
    start: [2, 0, 0, 4],
    sequence: ["s8", "cr4r", "s4", "wr6", "r4", "c4r", "s2", "cr4l", "s2"],
    tunnels: [0],
  },
  {
    id: "tunnel-strecke",
    name: "Tunnel run",
    desc: "Long straights, three tunnels and a crossing: at the end the marble runs under the first straight!",
    set: "maxi213",
    start: [2, 0, 0, 3],
    sequence: ["s8", "x2", "r4", "c4r", "s4", "r2", "c2r", "s4", "r4", "c2r", "s2", "s8", "c2l", "s2"],
    tunnels: [0, 4, 8],
  },
  {
    id: "mega-wirbel",
    name: "Mega whirl",
    desc: "Five levels spiraling inward: the track winds around itself on the way down.",
    set: "mega585",
    start: [2, 0, 0, 5],
    sequence: ["s8", "c4r", "r4", "c4r", "r4", "c4r", "r4", "c4r", "r2", "c2r", "r2", "c2l", "s2"],
    tunnels: [0],
  },
];

/* Giant tracks from the track notation. If reading fails, the
   model stays in the list (the card then shows the error) so a
   typo in one track does not drop the whole library. */
function parseTextTracks() {
  return TRACK_TEXTS.map((text, i) => {
    const parsed = parseTrack(text);
    const model = { ...parsed.model, parsed };
    if (!parsed.ok) {
      model.id = model.id || "track-" + (i + 1);
      model.name = model.name || "Track " + (i + 1);
      model.desc = model.desc || "This track could not be read.";
      model.set = PRESETS[model.set] ? model.set : "mega585";
    }
    return model;
  });
}

export const MODELS = [...HANDMADE, ...parseTextTracks()];

/* Places a model and returns the same plan type as generateAny().
   On design errors (notation, collision, wrong set, does not end
   on level 0) it returns { error }. */
export function buildModelPlan(model) {
  if (model.parsed && !model.parsed.ok) {
    return { error: "Track notation: " + model.parsed.errors.join(" ") };
  }
  const preset = PRESETS[model.set];
  if (!preset) return { error: "Model \"" + model.name + "\": the set \"" + model.set + "\" is unknown." };
  const inv = preset.inv;

  const trace = traceModel(model);
  if (!trace.ok) {
    return { error: "Model \"" + model.name + "\": " + trace.errors.join(" ") };
  }

  const rng = mulberry32(hashStr(model.id));
  const plan = finalize(
    { pieces: trace.pieces, used: trace.used, occ: trace.occupancy, maxFlat: trace.maxFlat, startLevel: trace.startLevel },
    inv, rng, model.tunnels,
  );
  plan.name = model.name;

  /* Shift coordinates so the bounding box starts at (0,0) –
     the instruction positions (column/row) come from that. */
  const x0 = plan.bbox[0], y0 = plan.bbox[1];
  const shift = (pt) => [pt[0] - x0, pt[1] - y0];
  for (const p of plan.pieces) {
    p.ox -= x0; p.oy -= y0;
    p.entry = shift(p.entry);
    if (p.exitPt) p.exitPt = shift(p.exitPt);
    p.chan = p.chan.map(shift);
    p.path = p.path.map((s) => s.line
      ? { line: [shift(s.line[0]), shift(s.line[1])] }
      : { arc: { c: shift(s.arc.c), r: s.arc.r, a0: s.arc.a0, a1: s.arc.a1 } });
    p.cells = p.cells.map(shift);
    p.bx -= x0; p.by -= y0;
  }
  for (const t of plan.towers) t.cell = shift(t.cell);
  plan.bbox = [0, 0, plan.bbox[2], plan.bbox[3]];

  const checks = validatePlan(plan, inv);
  if (!checks.ok) {
    return { error: "Model \"" + model.name + "\" cannot be built: " + checks.errors.join(" ") };
  }

  plan.checks = { ok: checks.ok, errors: checks.errors, warnings: checks.warnings };
  plan.isModel = true;
  plan.modelId = model.id;
  plan.modelDesc = model.desc;
  plan.set = model.set;
  return plan;
}
