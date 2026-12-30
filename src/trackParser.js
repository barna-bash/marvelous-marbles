/* ============================================================
   Bahn-Notation: Parser und Prüfer

   Eine Bahn lässt sich als Text beschreiben (Notation unten). Der
   Parser liest diesen Text, der Prüfer rechnet die Teilefolge Zelle
   für Zelle nach – genau wie buildModelPlan() sie später verplant.
   Damit fällt jeder Entwurfsfehler (Kollision, falsche Ebene,
   fehlendes Teil, Kanal-Lücke, zu wenig Bestand) als Meldung auf,
   bevor eine Anleitung angezeigt wird.

   Notation (zeilenweise, # = Kommentar):
     id: giga-schnecke            eindeutige Kennung (Pflicht)
     name: Giga-Schnecke          Anzeigename (Pflicht)
     beschreibung: Text           Kurzbeschreibung (optional, Alias: desc)
     set: mega585                 Set-Vorlage aus pieces.json (Pflicht)
     start: 0 0 ost 7             Spalte Reihe Richtung Start-Ebene
                                  Richtung: o/ost, s/süd, w/west, n/nord oder 0–3
     teile: start s8*2 c4r r4 ... Teilefolge, ein Teil pro Token,
                                  s8*3 = s8 dreimal; mehrzeilig möglich
     tunnel: 3 12 20              optionale Indizes in die Teilefolge
                                  (nur Teile mit Tunneldach, s4/s8/r4/r8)

   Fortsetzungszeilen ohne Schlüssel (z. B. „s2 c2r r2“) gehören
   immer zum zuletzt geöffneten Abschnitt teile/tunnel.
   ============================================================ */

import { D, PRESETS, PIECE_ROWS, tryPlace, tp, ndir } from "./engine.js";
import { traceMarblePhysics } from "./physics.js";

/* Rasterrahmen beim Nachrechnen: groß genug für ausladende Entwürfe,
   OFF hält auch negative Design-Koordinaten im gültigen Bereich. */
export const GRID = 200;
export const OFF = 100;

const PIECE_KEYS = Object.keys(D);
const DIR_WORDS = {
  o: 0, ost: 0, e: 0, east: 0, "0": 0,
  s: 1, "süd": 1, sued: 1, south: 1, "1": 1,
  w: 2, west: 2, "2": 2,
  n: 3, nord: 3, north: 3, "3": 3,
};

const pieceName = (k) => (D[k] ? D[k].name : k);
const invName = (inv) => {
  const row = PIECE_ROWS.find((r) => r.inv === inv);
  return row ? row.name : inv;
};
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const samePt = (a, b) => !!a && !!b && Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
const tokens = (s) => String(s).split(/[\s,]+/).filter(Boolean);

/* ---------- Parser ---------- */

export function parseTrack(text) {
  const errors = [], warnings = [];
  const model = { id: "", name: "", desc: "", set: "", start: null, sequence: [], tunnels: [] };
  let section = null;

  const addPieces = (value, line) => {
    for (const tok of tokens(value)) {
      const m = tok.match(/^([A-Za-z0-9]+)(?:\*(\d+))?$/);
      if (!m) { errors.push(`Line ${line}: "${tok}" is not a valid piece (example: s8 or c4r*2).`); continue; }
      const count = m[2] ? Number(m[2]) : 1;
      if (count < 1 || count > 99) { errors.push(`Line ${line}: "${tok}" – the count after * must be between 1 and 99.`); continue; }
      for (let i = 0; i < count; i++) model.sequence.push(m[1]);
    }
  };
  const addTunnels = (value, line) => {
    for (const tok of tokens(value)) {
      const n = Number(tok);
      if (!Number.isInteger(n) || n < 1) { errors.push(`Line ${line}: "${tok}" is not a tunnel index (counted from piece 1).`); continue; }
      model.tunnels.push(n - 1);
    }
  };
  const addStart = (value, line) => {
    const t = tokens(value);
    if (t.length !== 4) { errors.push(`Line ${line}: "start:" needs four values (column row direction start-level), e.g. "start: 0 0 east 7".`); return; }
    const x = Number(t[0]), y = Number(t[1]), level = Number(t[3]);
    const dir = DIR_WORDS[t[2].toLowerCase()];
    if (!Number.isInteger(x) || !Number.isInteger(y)) { errors.push(`Line ${line}: column and row must be whole numbers.`); return; }
    if (dir == null) { errors.push(`Line ${line}: direction "${t[2]}" is unknown (e/east, s/south, w/west, n/north or 0–3).`); return; }
    if (!Number.isInteger(level) || level < 0) { errors.push(`Line ${line}: start level must be a whole number from 0 up.`); return; }
    model.start = [x, y, dir, level];
  };

  String(text || "").split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1;
    const clean = raw.replace(/#.*$/, "").trim();
    if (!clean) return;
    const m = clean.match(/^([^\s:]+)\s*:\s*(.*)$/);
    if (m) {
      const key = m[1].toLowerCase();
      const value = m[2].trim();
      section = null;
      if (key === "id") model.id = value;
      else if (key === "name") model.name = value;
      else if (key === "desc" || key === "beschreibung") model.desc = value;
      else if (key === "set") model.set = value;
      else if (key === "start") { addStart(value, line); section = "start"; }
      else if (key === "teile" || key === "strecke" || key === "sequenz") { section = "teile"; addPieces(value, line); }
      else if (key === "tunnel" || key === "tunnels") { section = "tunnel"; addTunnels(value, line); }
      else errors.push(`Line ${line}: unknown key "${m[1]}" (allowed: id, name, beschreibung, set, start, teile, tunnel).`);
      return;
    }
    if (section === "teile") addPieces(clean, line);
    else if (section === "tunnel") addTunnels(clean, line);
    else if (section === "start") addStart(clean, line);
    else errors.push(`Line ${line}: "${clean}" has no key – expected something like "teile: …".`);
  });

  if (!model.id) errors.push("Missing id (“id: …”).");
  if (!model.name) errors.push("Missing display name (“name: …”).");
  if (!model.set) errors.push(`Missing set (“set: …”, known: ${Object.keys(PRESETS).join(", ")}).`);
  if (!model.start) errors.push("Missing start position (“start: column row direction level”).");
  if (!model.sequence.length) errors.push("Missing piece sequence (“teile: s2 c2r r2 …”).");
  if (!model.desc) warnings.push("Without a description (“beschreibung: …”) the model card stays empty.");

  const trace = traceModel(model);
  return {
    ok: !errors.length && trace.ok,
    model,
    trace,
    errors: [...errors, ...trace.errors],
    warnings: [...warnings, ...trace.warnings],
  };
}

/* ---------- Prüfer: Teilefolge nachrechnen ---------- */

export function traceModel(model) {
  const errors = [], warnings = [];
  const empty = { ok: false, errors, warnings, pieces: [], used: {}, maxFlat: 0, maxFlatRun: 0, crossings: 0, travel: 0, drops: 0 };
  const seq = Array.isArray(model && model.sequence) ? model.sequence : [];
  const preset = model && PRESETS[model.set];

  if (!preset) errors.push(`The set "${model && model.set}" is unknown.`);
  const inv = preset ? preset.inv : {};

  const start = model && model.start;
  const startOk = Array.isArray(start) && start.length === 4 && start.every(isNum) && Number.isInteger(start[3]) && start[3] >= 0;
  if (!startOk) errors.push("The start position is missing or incomplete (column, row, direction, start level).");

  if (!seq.length) {
    errors.push("The piece sequence is empty.");
    return empty;
  }
  const unknown = [...new Set(seq.filter((k) => !D[k]))];
  for (const k of unknown) errors.push(`Unknown piece "${k}" (known: ${PIECE_KEYS.join(", ")}).`);
  if (unknown.length) return empty;
  if (errors.length || !startOk) return empty;

  const occ = new Map(), used = {}, pieces = [];
  let ox = start[0] + OFF, oy = start[1] + OFF, dir = start[2], level = start[3];
  const startLevel = level;
  let flat = 0, maxFlat = 0, drops = 0, crossings = 0, travel = 0;
  let lastExit = null;

  for (let i = 0; i < seq.length; i++) {
    const k = seq[i], def = D[k];
    const cell = tryPlace(def, ox, oy, dir, level, occ, GRID, GRID);
    if (!cell) {
      const reason = level - def.drop < 0
        ? `it drops below level 0 (level ${level}, a slide lowers by 1)`
        : "it collides with another piece or leaves the grid";
      errors.push(`Piece ${i + 1} (${def.name}, "${k}"): does not fit – ${reason}. Previous pieces: ${seq.slice(0, i).join(" ")}`);
      return { ...empty, pieces, used };
    }
    if (i > 0 && !samePt(tp([0, 0.5], dir, [ox, oy]), lastExit)) {
      errors.push(`Piece ${i + 1} (${def.name}): the channel does not connect to piece ${i}.`);
    }
    if (i < seq.length - 1 && !def.exit) {
      errors.push(`Piece ${i + 1} (${def.name}): has no exit, so the sequence cannot continue.`);
    }

    for (const key of cell.cells) {
      let s = occ.get(key);
      if (!s) occ.set(key, s = new Set());
      for (const l of cell.levels) s.add(l);
    }
    used[def.inv] = (used[def.inv] || 0) + 1;
    pieces.push({
      k, ox, oy, dir, level, drop: def.drop, len: def.len, crossing: cell.crossing, def,
      cells: cell.cells.map((key) => key.split(",").map(Number)),
    });
    crossings += cell.crossing;
    maxFlat = Math.max(maxFlat, flat);
    flat = def.drop ? 0 : flat + def.len;
    if (def.drop) drops++;
    travel += def.len;
    level -= def.drop;

    if (def.exit) {
      const ne = tp([def.exit[0], def.exit[1]], dir, [ox, oy]);
      const nd = ndir(dir, def.exit[2]);
      lastExit = tp([0, 0.5], nd, ne);
      ox = ne[0]; oy = ne[1]; dir = nd;
    } else {
      lastExit = null;
    }
  }

  if (level !== 0) {
    errors.push(level > 0
      ? `The track ends on level ${level} instead of 0: start level ${startLevel} needs ${level} more slide(s).`
      : `The track drops below level 0 (ends on level ${level}).`);
  }
  if (startLevel === 0) warnings.push("Start level 0: without a drop the marble will not roll by itself.");
  if (startLevel > 20) warnings.push(`Tallest tower: ${startLevel} bricks (about ${Math.round(startLevel * 1.9)} cm) – build it against a wall with wide supports.`);

  for (const key of Object.keys(used)) {
    const need = used[key], have = inv[key] || 0;
    if (need > have) errors.push(`Inventory: ${need}× ${invName(key)} needed, set "${model.set}" only has ${have}.`);
  }
  const maxFlatRun = Math.max(maxFlat, flat);
  const physics = pieces.length ? traceMarblePhysics(pieces) : null;
  if (physics && !physics.ok) {
    for (const issue of physics.issues) {
      if (issue.type === "stall") {
        warnings.push(`Physics: marble would stop after “${issue.piece}”.`);
      } else if (issue.type === "slow_entry") {
        warnings.push(`Physics: too slow for “${issue.piece}” (${issue.speed.toFixed(2)} studs/s).`);
      }
    }
  }
  const flatWarn = physics ? Math.max(maxFlatRun, physics.maxFlat) : maxFlatRun;
  if (flatWarn > 40) warnings.push(`${Math.round(flatWarn)} studs with no drop in a row (about ${Math.round(flatWarn * 1.6)} cm): the marble gets very slow, add another slide.`);
  else if (flatWarn > 24) warnings.push(`${Math.round(flatWarn)} studs with no drop in a row: the marble slows down there.`);

  const tunnels = Array.isArray(model.tunnels) ? model.tunnels : [];
  const seen = new Set();
  for (const idx of tunnels) {
    if (!Number.isInteger(idx) || idx < 0 || idx >= pieces.length) { errors.push(`Tunnel index ${idx + 1}: there are only ${pieces.length} pieces.`); continue; }
    if (seen.has(idx)) { warnings.push(`Tunnel index ${idx + 1} is listed twice.`); continue; }
    seen.add(idx);
    const p = pieces[idx];
    if (!p.def.tun) errors.push(`Tunnel index ${idx + 1} (${p.def.name}): this piece cannot take a tunnel roof – only medium/long tracks and slides.`);
  }
  if (seen.size > (inv.tunnel || 0)) errors.push(`Inventory: ${seen.size} tunnel roofs planned, set "${model.set}" only has ${inv.tunnel || 0}.`);
  if (seen.size > 0 && seen.size < 2 && pieces.length > 20) warnings.push("Only one tunnel roof on this long track – more would be more exciting.");

  return {
    ok: !errors.length, errors, warnings, pieces, used,
    startLevel, maxFlat, maxFlatRun, crossings, travel, drops,
    occupancy: occ,
  };
}

/* ---------- Prüfer: fertiger Plan ---------- */

export function validatePlan(plan, inv) {
  const errors = [], warnings = [];
  const done = (extra) => ({ ok: !errors.length, errors, warnings, ...extra });
  if (!plan || !plan.ok) {
    errors.push((plan && plan.error) || "The plan is incomplete.");
    return done({});
  }
  const pieces = plan.pieces || [];
  if (!pieces.length) { errors.push("The plan contains no pieces."); return done({}); }

  let level = plan.startLevel;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i], def = D[p.k];
    if (!def) { errors.push(`Piece ${i + 1}: unknown piece "${p.k}".`); continue; }
    if (p.level !== level) errors.push(`Piece ${i + 1} (${def.name}): is on level ${p.level}, expected ${level}.`);
    if (p.drop !== def.drop) errors.push(`Piece ${i + 1} (${def.name}): drop ${p.drop} does not match the catalog (${def.drop}).`);
    if (!isNum(p.ox) || !isNum(p.oy)) errors.push(`Piece ${i + 1} (${def.name}): position is missing.`);
    level -= p.drop;
    const next = pieces[i + 1];
    if (next) {
      if (!p.exitPt) errors.push(`Piece ${i + 1} (${def.name}): exit is missing, but piece ${i + 2} follows.`);
      else if (!samePt(p.exitPt, next.entry)) errors.push(`Piece ${i + 1} → ${i + 2}: the channel has a gap.`);
      if (Math.abs(p.level - next.level) > 1) errors.push(`Piece ${i + 1} → ${i + 2}: level jump from ${p.level} to ${next.level}.`);
    }
  }
  if (level !== 0) errors.push(`The plan ends on level ${level} instead of 0.`);

  const prof = plan.profile || [];
  if (!prof.length || prof[prof.length - 1][1] !== 0) errors.push("The height profile does not end on level 0.");
  for (let i = 1; i < prof.length; i++) {
    if (prof[i][1] > prof[i - 1][1]) { errors.push("The height profile goes up – the marble would have to roll uphill."); break; }
  }

  const bbox = plan.bbox || [0, 0, 0, 0];
  if (!(bbox[2] > 0 && bbox[3] > 0)) errors.push("The track bounding box is empty.");
  for (const p of pieces) {
    if (p.bx < bbox[0] - 1e-6 || p.by < bbox[1] - 1e-6 || p.bx + p.bw > bbox[0] + bbox[2] + 1e-6 || p.by + p.bh > bbox[1] + bbox[3] + 1e-6) {
      errors.push(`Piece "${p.k}" lies outside the bounding box.`);
      break;
    }
  }

  const stats = plan.stats || {};
  if (stats.trackUsed !== pieces.length) errors.push(`Stats: counted ${stats.trackUsed} track pieces, plan has ${pieces.length}.`);
  if (stats.crossings !== pieces.filter((p) => p.crossing).length) errors.push("Stats: the number of over/under crossings does not match the plan.");
  if (!(plan.travel > 0)) errors.push("The marble would have no path to roll.");
  if (!Array.isArray(plan.towers)) errors.push("Support towers are missing from the plan.");
  else for (const t of plan.towers) {
    if (!(t.h > 0)) errors.push("A support tower has height 0.");
    if (!Array.isArray(t.cell)) errors.push("A support tower has no position.");
  }

  const budget = inv || (plan.set && PRESETS[plan.set] ? PRESETS[plan.set].inv : null);
  if (budget) {
    for (const k of Object.keys(plan.used || {})) {
      if ((plan.used[k] || 0) > (budget[k] || 0)) errors.push(`Inventory: ${plan.used[k]}× ${invName(k)} in the plan, only ${budget[k] || 0} in the set.`);
    }
    if ((plan.tun || 0) > (budget.tunnel || 0)) errors.push(`Inventory: ${plan.tun} tunnel roofs, only ${budget.tunnel || 0} in the set.`);
  }
  const physics = traceMarblePhysics(pieces);
  if (!physics.ok) {
    for (const issue of physics.issues) {
      if (issue.type === "stall") warnings.push(`Physics: marble would stop after “${issue.piece}”.`);
      else if (issue.type === "slow_entry") warnings.push(`Physics: too slow entering “${issue.piece}”.`);
    }
  }
  const maxFlat = Math.max(plan.maxFlat || 0, physics.maxFlat);
  if (maxFlat > 40) warnings.push(`Long flat stretch (${Math.round(maxFlat)} studs) – the marble gets very slow there.`);
  else if (maxFlat > 24) warnings.push(`Flat stretch of ${Math.round(maxFlat)} studs – the marble slows down there.`);
  return done({});
}

/* ---------- Prüfer: Teilekatalog (Datenfehler in pieces.json) ---------- */

export function validateCatalog() {
  const errors = [], warnings = [];
  for (const [k, def] of Object.entries(D)) {
    const blk = def.blk;
    if (!Array.isArray(blk) || blk.length !== 4 || !blk.every((v) => Number.isInteger(v))) { errors.push(`"${k}": blk must be four whole numbers.`); continue; }
    const [bx, by, bw, bh] = blk;
    if (!(bw > 0 && bh > 0)) errors.push(`"${k}": blk has no area.`);
    if (def.drop !== 0 && def.drop !== 1) errors.push(`"${k}": drop must be 0 or 1 (is ${def.drop}).`);
    if (!Number.isFinite(def.len) || def.len < 0) errors.push(`"${k}": length must be a number from 0 up.`);
    if (!Array.isArray(def.exit)) errors.push(`"${k}": exit is missing.`);
    if (def.exit && def.exit.length !== 3) errors.push(`"${k}": exit needs three values [x, y, rotation].`);
    const inside = (pt) => pt[0] >= bx - 1e-6 && pt[0] <= bx + bw + 1e-6 && pt[1] >= by - 1e-6 && pt[1] <= by + bh + 1e-6;
    for (const seg of def.path || []) {
      const pts = seg.line || (seg.arc ? [
        [seg.arc.c[0] + Math.cos(seg.arc.a0 * Math.PI / 180) * seg.arc.r, seg.arc.c[1] + Math.sin(seg.arc.a0 * Math.PI / 180) * seg.arc.r],
        [seg.arc.c[0] + Math.cos(seg.arc.a1 * Math.PI / 180) * seg.arc.r, seg.arc.c[1] + Math.sin(seg.arc.a1 * Math.PI / 180) * seg.arc.r],
      ] : []);
      for (const pt of pts) if (!inside(pt)) errors.push(`"${k}": the channel leaves the brick (${pt.map((v) => Math.round(v * 100) / 100).join(" / ")}).`);
    }
    if (!(def.path || []).length) warnings.push(`"${k}": no channel path is defined.`);
    if (def.inv && !PIECE_ROWS.some((r) => r.inv === def.inv)) errors.push(`"${k}": inventory key "${def.inv}" is missing from partRows.`);
    if (!def.name) errors.push(`"${k}": name is missing.`);
  }
  for (const [setKey, preset] of Object.entries(PRESETS)) {
    for (const invKey of Object.keys(preset.inv)) {
      if (!PIECE_ROWS.some((r) => r.inv === invKey)) errors.push(`Set "${setKey}": inventory key "${invKey}" is missing from partRows.`);
    }
  }
  return { ok: !errors.length, errors, warnings };
}
