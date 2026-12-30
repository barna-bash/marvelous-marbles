import React, { useState, useEffect, useMemo } from "react";
import {
  TRACK_COLORS, SIZES, STYLES, PRESETS, PIECE_ROWS, generateAny, setCustomCatalog, buildColorInventory,
} from "./engine";
import {
  COLOR_KEYS, COLOR_HEX, isMixedInv, emptyColorMap, splitCountAcrossColors, totalColorStock,
} from "./inventory";
import { physicsCheckSummary } from "./physics";
import { MODELS, buildModelPlan } from "./models";
import Scene3D from "./Scene3D";

/* ---------- Display helpers ---------- */
const colName = (x) => { let s = "", n = x + 1; while (n > 0) { n--; s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26); } return s; };
const ref = (c) => "Column " + colName(c[0]) + ", row " + (c[1] + 1);
const DIRWORD = ["east →", "south ↓", "west ←", "north ↑"];
const PERSP = {
  anleitung: { label: "🏗️ Instructions", az: 0.61, el: 28, hint: "Angled view like a building booklet" },
  draufsicht: { label: "🗺️ Top view", az: 0, el: 88, hint: "From above, like a floor plan" },
  vogel: { label: "🦅 Bird's-eye", az: 2.2, el: 55, hint: "Steep angled view from above" },
  seite: { label: "👀 Side view", az: Math.PI / 2, el: 8, hint: "Almost eye level" },
};

/* ---------- Height profile ---------- */
function Profile({ plan }) {
  const prof = plan.profile;
  const maxL = Math.max(2, plan.startLevel);
  const sx = (t) => 8 + (t / Math.max(1, plan.travel)) * 284;
  const sy = (l) => 82 - (l / maxL) * 70;
  const pts = prof.map((p) => sx(p[0]) + "," + sy(p[1])).join(" ");
  const area = "8,84 " + pts + " " + sx(plan.travel) + ",84";
  return (
    <svg viewBox="0 0 300 92" className="w-full h-auto">
      <rect x={0} y={0} width={300} height={92} fill="transparent" />
      <polygon points={area} fill="#66BB6A33" />
      <polyline points={pts} fill="none" stroke="#43A047" strokeWidth={2.2} strokeLinejoin="round" />
      {prof.filter((p, i) => i > 0 && p[1] < prof[i - 1][1]).map((p, i) => (
        <circle key={i} cx={sx(p[0])} cy={sy(p[1])} r={2.4} fill="#2E7D32" />
      ))}
      {[0, ...Array(maxL).keys()].filter((v, i, a) => a.indexOf(v) === i).map((l) => (
        <text key={l} x={3} y={sy(l) + 3} fontSize={8} fill="#78909C">{l}</text>
      ))}
      <text x={8} y={10} fontSize={9} fill="#455A64" fontWeight="bold">Height profile: start on level {plan.startLevel}</text>
      <text x={292} y={90} fontSize={9} fill="#455A64" textAnchor="end">Finish: level 0</text>
    </svg>
  );
}

/* ---------- small UI pieces ---------- */
const Stars = ({ v, label }) => (
  <span className="whitespace-nowrap">
    <span className="text-amber-500">{"★".repeat(Math.round(v))}</span>
    <span className="text-slate-300">{"★".repeat(5 - Math.round(v))}</span>
    {label ? <span className="ml-1 text-xs text-slate-500">{label}</span> : null}
  </span>
);
const Chip = ({ children, tone }) => (
  <span className={"inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold " + (tone || "bg-slate-100 text-slate-700")}>{children}</span>
);
const MixedSwatch = ({ className = "w-3.5 h-3.5" }) => (
  <span className={className + " rounded-sm border border-slate-300 overflow-hidden inline-grid grid-cols-2 shrink-0"}>
    {TRACK_COLORS.map((c) => <span key={c} style={{ background: c }} />)}
  </span>
);
const PartSwatch = ({ row, className }) => (
  row.mixed ? <MixedSwatch className={className} /> : (
    <span className={className + " rounded-sm border border-slate-300 shrink-0"} style={{ background: row.color }} />
  )
);

/* ---------- App ---------- */
function loadState() {
  try {
    const raw = localStorage.getItem("hubelino-gen-v2");
    if (raw) return JSON.parse(raw);
  } catch (e) { }
  return null;
}
function saveState(st) {
  try { localStorage.setItem("hubelino-gen-v2", JSON.stringify(st)); } catch (e) { }
}
const newSeed = () => Math.random().toString(36).slice(2, 8);

export default function App() {
  const saved = useMemo(loadState, []);
  const [size, setSize] = useState(saved?.size || "gross");
  const [style, setStyle] = useState(saved?.style || "gemischt");
  const initialPresetId = !saved ? "maxi213" : PRESETS[saved.presetId] ? saved.presetId : "custom";
  const [presetId, setPresetId] = useState(initialPresetId);
  const [inv, setInv] = useState(saved?.inv || (PRESETS[initialPresetId] || PRESETS.maxi213).inv);
  const [invColors, setInvColors] = useState(() => {
    if (saved?.invColors) return saved.invColors;
    const baseInv = saved?.inv || PRESETS.maxi213.inv;
    return buildColorInventory(baseInv);
  });
  const [customPieces, setCustomPieces] = useState(saved?.customPieces || []);
  const [seed, setSeed] = useState(saved?.seed || newSeed());
  const [tab, setTab] = useState("plan");
  const [marbleOn, setMarbleOn] = useState(saved?.marbleOn !== false);
  const [persp, setPersp] = useState(saved?.persp || (saved?.view === "2d" ? "draufsicht" : "anleitung"));
  const [az, setAz] = useState(null);
  const [el, setEl] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [upto3d, setUpto3d] = useState(null);
  const [history, setHistory] = useState(saved?.history || []);
  const [flash, setFlash] = useState("");
  const [modelId, setModelId] = useState(saved?.modelId || null);
  const [stepSel, setStepSel] = useState(0);

  const P = PERSP[persp] || PERSP.anleitung;
  const azNow = az == null ? P.az : az;
  const elNow = el == null ? P.el : el;
  const setPreset = (key) => { setPersp(key); setAz(null); setEl(null); };
  const nudge = (dAz, dEl) => {
    setPersp(null);
    setAz((((azNow + dAz) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI));
    setEl(Math.max(5, Math.min(88, elNow + dEl)));
  };
  useEffect(() => {
    saveState({
      size, style, presetId, inv, invColors, customPieces, seed, marbleOn, persp, zoom, history, modelId,
    });
  }, [size, style, presetId, inv, invColors, customPieces, seed, marbleOn, persp, zoom, history, modelId]);

  useEffect(() => {
    setCustomCatalog(customPieces);
  }, [customPieces]);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(""), 3000);
    return () => clearTimeout(t);
  }, [flash]);

  const genPlan = useMemo(() => {
    try { return generateAny(size, style, inv, seed, invColors); }
    catch (e) { return { error: "Unexpected error: " + e.message }; }
  }, [size, style, inv, invColors, seed]);
  const modelPlans = useMemo(() => MODELS.map((m) => {
    try { return { model: m, plan: buildModelPlan(m) }; }
    catch (e) { return { model: m, plan: { error: "Unexpected error: " + e.message } }; }
  }), []);
  const activeEntry = modelPlans.find((e) => e.model.id === modelId) || null;
  const activeModel = activeEntry ? activeEntry.model : null;
  const plan = activeEntry ? activeEntry.plan : genPlan;
  useEffect(() => { setStepSel(0); }, [plan]);
  const invView = activeModel && PRESETS[activeModel.set] ? PRESETS[activeModel.set].inv : inv;
  useEffect(() => { setUpto3d(null); }, [plan]);

  const syncColorsToInv = (nextInv, prevColors) => {
    const stock = {};
    for (const row of PIECE_ROWS) {
      if (!isMixedInv(row.inv)) continue;
      const n = nextInv[row.inv] || 0;
      const prev = prevColors?.[row.inv];
      if (prev && totalColorStock(prev) === n) stock[row.inv] = { ...prev };
      else stock[row.inv] = splitCountAcrossColors(n);
    }
    return stock;
  };
  const applyPreset = (id) => {
    const next = { ...PRESETS[id].inv };
    setPresetId(id);
    setInv(next);
    setInvColors(syncColorsToInv(next, null));
  };
  const setTypeCount = (invKey, n) => {
    const nextInv = { ...inv, [invKey]: Math.max(0, n) };
    setPresetId("custom");
    setInv(nextInv);
    setInvColors(syncColorsToInv(nextInv, invColors));
  };
  const setColorCount = (invKey, colorKey, n) => {
    setPresetId("custom");
    setInvColors({
      ...invColors,
      [invKey]: { ...emptyColorMap(), ...invColors[invKey], [colorKey]: Math.max(0, n) },
    });
  };
  const addCustomPiece = () => {
    const cloneFrom = "s4";
    const id = "custom_" + Math.random().toString(36).slice(2, 6);
    const next = [...customPieces, { k: id, cloneFrom, name: "Extra medium track", inv: id }];
    setCustomPieces(next);
    setTypeCount(id, 1);
  };
  const verdict = (v) => {
    if (!plan.ok || activeModel) return;
    setHistory([{ name: plan.name, seed, size, style, verdict: v, ts: Date.now() }, ...history].slice(0, 30));
    setFlash(v === "ok" ? "Great! The track is saved in History. You can rebuild the same one anytime with its code." : "Noted! The track is saved in History.");
  };

  const usedOf = (k) => (plan.ok ? (plan.used[k] || 0) : 0);
  const tabs = [
    { id: "plan", label: "🗺️ Plan" },
    { id: "models", label: "📖 Ready-made" },
    { id: "steps", label: "🧱 Step by step" },
    { id: "parts", label: "📋 Parts list" },
    { id: "inv", label: "🧰 My pieces" },
    { id: "hist", label: "📜 History" },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-b from-sky-50 via-amber-50 to-emerald-50 text-slate-800">
      <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
        {/* Header */}
        <header className="flex flex-wrap items-center gap-3">
          <div className="text-4xl">🎢</div>
          <div className="flex-1 min-w-[240px]">
            <h1 className="text-2xl font-extrabold tracking-tight">Marvelous Marbles</h1>
            <p className="text-sm text-slate-500">Random marble-run plans that fit the pieces you have. Never build without instructions again!</p>
          </div>
          <button onClick={() => { setSeed(newSeed()); setFlash(""); setModelId(null); }}
            className="rounded-full bg-amber-400 hover:bg-amber-300 text-slate-900 font-bold px-5 py-2.5 shadow transition">
            🎲 New track
          </button>
        </header>

        {/* Controls */}
        {!activeModel ? (
        <div className="bg-white rounded-2xl shadow p-4 flex flex-wrap gap-4 items-end">
          <div>
            <div className="text-xs font-bold text-slate-400 uppercase tracking-wide mb-1">Size</div>
            <div className="flex rounded-xl overflow-hidden border border-slate-200">
              {Object.entries(SIZES).map(([k, s]) => (
                <button key={k} onClick={() => setSize(k)}
                  className={"px-3.5 py-2 text-sm font-semibold " + (size === k ? "bg-slate-800 text-white" : "bg-white text-slate-600 hover:bg-slate-50")}>
                  {s.emoji} {s.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="text-xs font-bold text-slate-400 uppercase tracking-wide mb-1">Style</div>
            <select value={style} onChange={(e) => setStyle(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold bg-white">
              {Object.entries(STYLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
          <div>
            <div className="text-xs font-bold text-slate-400 uppercase tracking-wide mb-1">My set</div>
            <select value={presetId} onChange={(e) => applyPreset(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold bg-white max-w-[260px]">
              {Object.entries(PRESETS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
              {presetId === "custom" ? <option value="custom">Custom inventory</option> : null}
            </select>
          </div>
          <div>
            <div className="text-xs font-bold text-slate-400 uppercase tracking-wide mb-1">Track code</div>
            <div className="flex items-center gap-2">
              <input value={seed} onChange={(e) => setSeed(e.target.value || "x")}
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono w-28 bg-white" />
              <label className="flex items-center gap-1.5 text-sm text-slate-600 select-none cursor-pointer">
                <input type="checkbox" checked={marbleOn} onChange={(e) => setMarbleOn(e.target.checked)} />
                🔴 Marble
              </label>
            </div>
          </div>
        </div>
        ) : (
        <div className="bg-white rounded-2xl shadow p-4 flex flex-wrap gap-3 items-center">
          <div className="text-3xl">📖</div>
          <div className="flex-1 min-w-[240px]">
            <div className="font-extrabold">Ready-made track: “{activeModel.name}”</div>
            <div className="text-sm text-slate-500">{activeModel.desc}</div>
            <div className="text-xs text-slate-400 mt-0.5">Fits: {PRESETS[activeModel.set]?.label}</div>
          </div>
          <label className="flex items-center gap-1.5 text-sm text-slate-600 select-none cursor-pointer">
            <input type="checkbox" checked={marbleOn} onChange={(e) => setMarbleOn(e.target.checked)} />
            🔴 Marble
          </label>
          <button onClick={() => setTab("models")}
            className="rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-4 py-2 text-sm">
            📖 Overview
          </button>
          <button onClick={() => setModelId(null)}
            className="rounded-full bg-slate-800 hover:bg-slate-700 text-white font-bold px-4 py-2 text-sm">
            ✖ Close
          </button>
        </div>
        )}

        {flash ? <div className="rounded-xl bg-emerald-100 text-emerald-800 text-sm font-semibold px-4 py-2.5">{flash}</div> : null}

        {/* Tabs */}
        <div className="flex flex-wrap gap-2">
          {tabs.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={"rounded-full px-4 py-2 text-sm font-bold transition " + (tab === t.id ? "bg-slate-800 text-white shadow" : "bg-white text-slate-600 hover:bg-slate-100")}>
              {t.label}
            </button>
          ))}
        </div>

        {plan.error ? (
          <div className="bg-white rounded-2xl shadow p-6">
            <div className="text-3xl mb-2">🤔</div>
            <h2 className="font-bold text-lg mb-1">{activeModel ? "This ready-made track has an error" : "The generator could not start"}</h2>
            <p className="text-sm text-slate-600 mb-4">{plan.error}</p>
            <div className="flex gap-2">
              {activeModel ? (
                <button onClick={() => { setModelId(null); setTab("models"); }} className="rounded-full bg-slate-800 text-white font-bold px-4 py-2 text-sm">📖 Back to overview</button>
              ) : (
                <>
                  <button onClick={() => setSeed(newSeed())} className="rounded-full bg-amber-400 hover:bg-amber-300 font-bold px-4 py-2 text-sm">🎲 New track</button>
                  <button onClick={() => setTab("inv")} className="rounded-full bg-slate-800 text-white font-bold px-4 py-2 text-sm">Check inventory</button>
                </>
              )}
            </div>
          </div>
        ) : null}

        {/* ---------- Tab: Plan ---------- */}
        {tab === "plan" && plan.ok ? (
          <div className="space-y-5">
            <div className="bg-white rounded-2xl shadow p-5">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-3">
                <h2 className="text-xl font-extrabold">“{plan.name}”</h2>
                <Chip tone="bg-emerald-100 text-emerald-700"><Stars v={plan.stats.fun} /> Fun</Chip>
                <Chip tone="bg-sky-100 text-sky-700">Difficulty: <Stars v={plan.stats.diff} /></Chip>
                {activeModel ? (
                  <Chip tone="bg-sky-100 text-sky-700">Set: {PRESETS[activeModel.set]?.label}</Chip>
                ) : (
                  <Chip>Code: <span className="font-mono">{seed}</span></Chip>
                )}
              </div>
              <div className="flex flex-wrap gap-2 mb-4 text-xs">
                <Chip tone="bg-amber-100 text-amber-800">{plan.pieces.length} pieces</Chip>
                <Chip tone="bg-amber-100 text-amber-800">Start: level {plan.startLevel} ({plan.startLevel} bricks high)</Chip>
                <Chip tone="bg-amber-100 text-amber-800">{plan.stats.turns} curves &amp; U-turns</Chip>
                <Chip tone="bg-amber-100 text-amber-800">{plan.stats.slides} slides</Chip>
                {plan.stats.crossings > 0 ? <Chip tone="bg-purple-100 text-purple-700">{plan.stats.crossings}× over/under crossing!</Chip> : null}
                {plan.tun > 0 ? <Chip tone="bg-blue-100 text-blue-700">{plan.tun} tunnels</Chip> : null}
                <Chip tone="bg-orange-100 text-orange-800">{plan.towers.length} support towers (about {plan.bricks} bricks)</Chip>
              </div>
              <div className="flex flex-wrap items-center gap-2 mb-4">
                <div className="flex flex-wrap rounded-xl overflow-hidden border border-slate-200">
                  {Object.entries(PERSP).map(([key, p]) => (
                    <button key={key} onClick={() => setPreset(key)} title={p.hint}
                      className={"px-3.5 py-2 text-sm font-semibold border-l border-slate-200 first:border-l-0 " + (persp === key ? "bg-slate-800 text-white" : "bg-white text-slate-600 hover:bg-slate-50")}>
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="flex rounded-xl overflow-hidden border border-slate-200" title="Rotate view">
                  <button onClick={() => nudge(-Math.PI / 12, 0)} title="Rotate left"
                    className="px-3 py-2 text-sm font-bold bg-white text-slate-600 hover:bg-slate-50">⟲</button>
                  <button onClick={() => nudge(Math.PI / 12, 0)} title="Rotate right"
                    className="px-3 py-2 text-sm font-bold bg-white text-slate-600 hover:bg-slate-50 border-l border-slate-200">⟳</button>
                  <button onClick={() => nudge(0, 10)} title="Higher / from above"
                    className="px-3 py-2 text-sm font-bold bg-white text-slate-600 hover:bg-slate-50 border-l border-slate-200">⬆︎</button>
                  <button onClick={() => nudge(0, -10)} title="Lower / eye level"
                    className="px-3 py-2 text-sm font-bold bg-white text-slate-600 hover:bg-slate-50 border-l border-slate-200">⬇︎</button>
                  <button onClick={() => setZoom((z) => Math.max(0.4, z * 0.85))} title="Zoom in"
                    className="px-3 py-2 text-sm font-bold bg-white text-slate-600 hover:bg-slate-50 border-l border-slate-200">➕</button>
                  <button onClick={() => setZoom((z) => Math.min(3, z * 1.18))} title="Zoom out"
                    className="px-3 py-2 text-sm font-bold bg-white text-slate-600 hover:bg-slate-50 border-l border-slate-200">➖</button>
                </div>
                <span className="text-xs text-slate-400">
                  Real 3D view (Three.js): pick a perspective or rotate with the arrows – the top view is one of those perspectives.
                </span>
              </div>
              <div>
                <Scene3D plan={plan} az={azNow} el={elNow} zoom={zoom} marble={marbleOn} showTowers upto={upto3d} />
                <div className="mt-3 flex items-center gap-3">
                    <span className="text-xs font-semibold text-slate-600 shrink-0">🏗️ Build progress:</span>
                    <input
                      type="range" min={0} max={plan.pieces.length}
                      value={upto3d == null ? plan.pieces.length : upto3d}
                      onChange={(e) => setUpto3d(+e.target.value)}
                      className="w-full max-w-md accent-slate-800" />
                    <span className="text-xs text-slate-500 shrink-0">
                      Step {upto3d == null ? plan.pieces.length : upto3d} of {plan.pieces.length}
                      {upto3d != null && upto3d < plan.pieces.length ? " – rest shown as a shadow" : ""}
                    </span>
                  </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                <span><MixedSwatch className="inline-grid w-2.5 h-2.5 align-middle" /> Track pieces mixed yellow, red, blue and green</span>
                <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-[#F7F7F4] border border-slate-300 align-middle" /> Tunnel roof</span>
                <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-[#C6D654] align-middle" /> Light-green baseplate</span>
                <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-white border border-slate-300 align-middle" /> Support tower of white bricks (number = height)</span>
                <span>The rolling marble shows the travel direction – order and positions are in the step-by-step instructions.</span>
              </div>
            </div>

            <div className="bg-white rounded-2xl shadow p-5">
              <h3 className="font-bold mb-2">Height profile</h3>
              <Profile plan={plan} />
              <p className="text-xs text-slate-500 mt-1">Each green dot is a slide: the marble drops by one brick height.</p>
            </div>

            <div className="bg-white rounded-2xl shadow p-5">
              <h3 className="font-bold mb-3">🔍 Marble check</h3>
              <ul className="space-y-2 text-sm">
                <li className="flex gap-2"><span>✅</span><span>The track always goes downhill, from level {plan.startLevel} to level 0. The marble never has to roll uphill.</span></li>
                {(plan.physics ? physicsCheckSummary(plan.physics) : []).map((line, i) => (
                  <li key={"ph-" + i} className="flex gap-2">
                    <span>{line.tone === "warn" ? "⚠️" : "✅"}</span><span>{line.text}</span>
                  </li>
                ))}
                <li className="flex gap-2"><span>✅</span><span>All {plan.stats.trackUsed} track pieces {activeModel ? "fit completely in your set (" + (PRESETS[activeModel.set]?.label || "") + ")" : "come from your inventory, nothing is missing"}.</span></li>
                <li className="flex gap-2"><span>✅</span><span>No collisions: every piece sits cleanly beside the others, or at least one brick height apart when they stack.</span></li>
                {plan.stats.crossings > 0 ? (
                  <li className="flex gap-2"><span>🤩</span><span>Exciting: the marble runs {plan.stats.crossings === 1 ? "once" : plan.stats.crossings + " times"} under or over another track level!</span></li>
                ) : null}
                {plan.maxFlat > 24 ? (
                  <li className="flex gap-2"><span>⚠️</span><span>Longer flat stretch ({Math.round(plan.maxFlat)} studs with no drop): the marble slows down there. If you want more speed, add an extra slide at that spot.</span></li>
                ) : (
                  <li className="flex gap-2"><span>✅</span><span>The flat stretches are short enough for the marble to keep rolling well.</span></li>
                )}
                {plan.checks?.ok ? (
                  <li className="flex gap-2"><span>✅</span><span>Checked automatically: all {plan.pieces.length} pieces join without gaps, none collide, and the marble arrives exactly on level 0.</span></li>
                ) : null}
                {invView.bricks > 0 && plan.bricks > invView.bricks ? (
                  <li className="flex gap-2"><span>⚠️</span><span>The support towers need about {plan.bricks} bricks, and the set has {invView.bricks}. Top up with your other Duplo bricks.</span></li>
                ) : invView.bricks === 0 ? (
                  <li className="flex gap-2"><span>ℹ️</span><span>The {plan.towers.length} support towers need about {plan.bricks} bricks: use the building bricks you already have (Duplo).</span></li>
                ) : (
                  <li className="flex gap-2"><span>✅</span><span>Support towers: about {plan.bricks} of {invView.bricks} bricks are needed.</span></li>
                )}
              </ul>
              {!activeModel ? (
                <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold mr-1">Did you build it? How was it?</span>
                  <button onClick={() => verdict("ok")} className="rounded-full bg-emerald-500 hover:bg-emerald-400 text-white text-sm font-bold px-4 py-2">🏆 Runs great!</button>
                  <button onClick={() => verdict("fix")} className="rounded-full bg-orange-500 hover:bg-orange-400 text-white text-sm font-bold px-4 py-2">🔧 Needs a rebuild</button>
                </div>
              ) : null}
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs text-amber-900 leading-relaxed">
              <b>Building tip:</b> Lay out the baseplate(s) first, or build freely on the table. The white towers in the plan show where support towers go (number = height in bricks). If a track runs under another, the tower sits a little to the side. And: the plan is a suggestion – if something does not work at first, the track may differ a little, as long as the marble rolls!
            </div>
          </div>
        ) : null}

        {/* ---------- Tab: Ready-made ---------- */}
        {tab === "models" ? (
          <div className="space-y-5">
            <div className="bg-white rounded-2xl shadow p-5">
              <h3 className="font-bold mb-1">📖 Ready-made building instructions</h3>
              <p className="text-sm text-slate-600 mb-2">
                Fixed models to rebuild – no dice roll. Pick a track, look at the finished build in the 3D view, and follow it step by step.
              </p>
              <p className="text-xs text-slate-500 leading-relaxed">
                The <b>official Hubelino instruction PDFs</b> for every set are on{" "}
                <a href="https://www.hubelino.de/anleitungen/" target="_blank" rel="noreferrer" className="text-sky-700 underline">hubelino.de/anleitungen</a>.
                They are copyrighted, so this app links to them instead of copying them.
                The models below are original designs in the Hubelino style, with the same piece colors as the generator.
              </p>
            </div>
            <div className="grid md:grid-cols-2 gap-4">
              {modelPlans.map(({ model, plan: mp }) => (
                <div key={model.id} className="bg-white rounded-2xl shadow p-4 flex flex-col">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="font-bold">{model.name}</span>
                    {mp.ok ? <Stars v={mp.stats.diff} label="Difficulty" /> : null}
                    {activeModel && activeModel.id === model.id ? <Chip tone="bg-emerald-100 text-emerald-700">open</Chip> : null}
                  </div>
                  <p className="text-xs text-slate-500 mb-2">{model.desc}</p>
                  {mp.ok ? (
                    <>
                      <Scene3D plan={mp} mini az={0.61} el={32} zoom={1.15} marble={false} showTowers />
                      <div className="flex flex-wrap gap-1.5 my-2 text-[11px]">
                        <Chip tone="bg-amber-100 text-amber-800">{mp.pieces.length} pieces</Chip>
                        <Chip tone="bg-amber-100 text-amber-800">Start: level {mp.startLevel}</Chip>
                        {mp.stats.crossings > 0 ? <Chip tone="bg-purple-100 text-purple-700">{mp.stats.crossings}× over/under crossing</Chip> : null}
                        {mp.tun > 0 ? <Chip tone="bg-blue-100 text-blue-700">{mp.tun} tunnels</Chip> : null}
                        {mp.checks?.ok ? <Chip tone="bg-emerald-100 text-emerald-700">✅ checked</Chip> : null}
                      </div>
                      {mp.checks?.warnings?.length ? (
                        <p className="text-[11px] text-amber-600 mb-2">⚠ {mp.checks.warnings[0]}</p>
                      ) : null}
                      <div className="text-xs text-slate-400 mb-2">Fits: {PRESETS[model.set]?.label}</div>
                      <button onClick={() => { setModelId(model.id); setTab("plan"); }}
                        className="mt-auto rounded-full bg-slate-800 hover:bg-slate-700 text-white text-sm font-bold px-4 py-2">
                        ▶ View instructions
                      </button>
                    </>
                  ) : (
                    <p className="text-sm text-red-500">⚠️ {mp.error}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* ---------- Tab: Step by step ---------- */}
        {tab === "steps" && plan.ok ? (
          <div className="space-y-5">
            <div className="bg-white rounded-2xl shadow p-5">
              <h3 className="font-bold mb-2">How to build “{plan.name}”</h3>
              <ol className="list-decimal ml-5 text-sm space-y-1 text-slate-600">
                <li>Gather the pieces from the parts list (Parts list tab).</li>
                <li>Build all support towers first. Then attach the track pieces in order, from the highest tower down to the last piece.</li>
                <li>The position shows where the piece sits: column = letter (from the left), row = number (from the top). Click a step card and the 3D view above highlights that piece in orange and shows the track built so far.</li>
                <li>Last, clip on the tunnel roofs, put the marble on the first track piece, and let it roll!</li>
              </ol>
            </div>

            <div className="bg-white rounded-2xl shadow p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="font-bold">
                  3D view – step {Math.min(stepSel, plan.pieces.length - 1) + 1} of {plan.pieces.length}
                </h3>
                <div className="flex rounded-xl overflow-hidden border border-slate-200">
                  <button onClick={() => setStepSel((s) => Math.max(0, s - 1))}
                    className="px-3 py-2 text-sm font-bold bg-white text-slate-600 hover:bg-slate-50">⟲ Back</button>
                  <button onClick={() => setStepSel((s) => Math.min(plan.pieces.length - 1, s + 1))}
                    className="px-3 py-2 text-sm font-bold bg-white text-slate-600 hover:bg-slate-50 border-l border-slate-200">Next ⟳</button>
                </div>
              </div>
              <Scene3D
                plan={plan}
                upto={Math.min(stepSel, plan.pieces.length - 1)}
                hl={Math.min(stepSel, plan.pieces.length - 1)}
                az={0.61} el={30} zoom={1} marble={false} showTowers
              />
              <p className="text-xs text-slate-500 mt-2">Orange: the piece from the selected step. Semi-transparent: the rest of the track that is still missing.</p>
            </div>

            <div className="bg-white rounded-2xl shadow p-5">
              <h3 className="font-bold mb-3">Phase 1: Support towers ({plan.towers.length} towers, about {plan.bricks} bricks)</h3>
              <div className="grid sm:grid-cols-2 gap-2">
                {plan.towers.map((t, i) => (
                  <div key={i} className="flex items-center gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-sm">
                    <span className="font-bold text-amber-700">{i + 1}.</span>
                    <span>Tower of <b>{t.h}</b> bricks at <b>{ref(t.cell)}</b></span>
                    {t.shifted ? <span className="text-xs text-red-500 font-semibold">⚠ track runs underneath: shift it</span> : null}
                  </div>
                ))}
              </div>
              <p className="text-xs text-slate-500 mt-2">Tip: towers of 2×2 or 2×4 bricks, with a flat top. On long tracks, add an extra brick in the middle if something wobbles.</p>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              {plan.pieces.map((p, i) => {
                const n = i + 1;
                const color = p.color || TRACK_COLORS[0];
                const isFirst = i === 0;
                const isLast = i === plan.pieces.length - 1;
                return (
                  <div key={i} onClick={() => setStepSel(i)}
                    className={"bg-white rounded-2xl shadow p-4 cursor-pointer transition " + (stepSel === i ? "ring-2 ring-orange-400" : "hover:shadow-md")}>
                    <div className="flex items-center gap-2 mb-2">
                      <span className="w-7 h-7 rounded-full bg-slate-800 text-white text-xs font-bold flex items-center justify-center shrink-0">{n}</span>
                      <span className="w-3.5 h-3.5 rounded-sm shrink-0" style={{ background: color }} />
                      <span className="font-bold text-sm">
                        {isFirst ? "First piece on the highest tower: " + p.def.name + " (" + p.def.size + ")" : isLast ? "Last piece, the marble finishes here: " + p.def.name + " (" + p.def.size + ")" : "1× " + p.def.name + " (" + p.def.size + ")"}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 space-y-0.5">
                      <div>📍 Position: <b>{ref([p.ox, p.oy])}</b></div>
                      <div>🧭 Facing: <b>{DIRWORD[p.dir]}</b></div>
                      <div>📶 Level: <b>{p.drop ? p.level + " → " + (p.level - 1) + " (slide: drops 1 brick)" : "" + p.level}</b></div>
                      {p.tunnel ? <div className="text-blue-700 font-semibold">🚇 Then clip on the tunnel roof!</div> : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* ---------- Tab: Parts list ---------- */}
        {tab === "parts" && plan.ok ? (
          <div className="bg-white rounded-2xl shadow p-5">
            <h3 className="font-bold mb-3">Parts list for “{plan.name}”</h3>
            {activeModel ? <p className="text-xs text-slate-500 mb-2">This model fits completely in: <b>{PRESETS[activeModel.set]?.label}</b></p> : null}
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-400 uppercase tracking-wide border-b border-slate-100">
                  <th className="py-2">Piece</th>
                  <th className="py-2">Size</th>
                  <th className="py-2 text-center">needed</th>
                  <th className="py-2 text-center">{activeModel ? "in set" : "in inventory"}</th>
                  <th className="py-2"></th>
                </tr>
              </thead>
              <tbody>
                {PIECE_ROWS.map((row) => {
                  const isBricks = row.inv === "bricks";
                  const isKugeln = row.inv === "kugeln";
                  const used = isBricks ? plan.bricks : isKugeln ? 1 : row.inv === "tunnel" ? plan.tun : usedOf(row.inv);
                  const have = invView[row.inv] || 0;
                  const show = used > 0 || !isBricks && !isKugeln;
                  if (!show) return null;
                  const okHave = isBricks ? (have === 0 || have >= used) : have >= used;
                  return (
                    <tr key={row.inv} className="border-b border-slate-50">
                      <td className="py-2 flex items-center gap-2">
                        <PartSwatch row={row} className="w-3.5 h-3.5" />
                        {row.name}
                      </td>
                      <td className="py-2 text-slate-500">{row.size}</td>
                      <td className="py-2 text-center font-bold">{isBricks ? "about " + used : used}</td>
                      <td className="py-2 text-center text-slate-500">{have === 0 ? (isBricks ? "0 (add Duplo)" : "0") : have}</td>
                      <td className="py-2 text-center">{okHave ? "✅" : "⚠️"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="text-xs text-slate-500 mt-3">
              Lay out all the pieces before you start: building goes much faster. The marbles are for playing, not for building. 😉
            </p>
          </div>
        ) : null}

        {/* ---------- Tab: My pieces ---------- */}
        {tab === "inv" ? (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl shadow p-5">
              <h3 className="font-bold mb-1">What do you have at home?</h3>
              <p className="text-sm text-slate-600 mb-3">
                Pick a set as a starting point, or count your pieces and set the numbers below. The generator only uses what you actually have.
              </p>
              <div className="flex flex-wrap gap-2">
                {Object.entries(PRESETS).map(([k, p]) => (
                  <button key={k} onClick={() => applyPreset(k)}
                    className={"rounded-full px-4 py-2 text-sm font-semibold " + (presetId === k ? "bg-slate-800 text-white" : "bg-slate-100 hover:bg-slate-200 text-slate-700")}>
                    {p.label}
                  </button>
                ))}
                {presetId === "custom" ? <span className="rounded-full px-4 py-2 text-sm font-semibold bg-slate-800 text-white">Custom inventory</span> : null}
              </div>
              {PRESETS[presetId] ? (
                <p className="text-xs text-slate-500 mt-2">{PRESETS[presetId].official === false ? "Recommended collection" : "Official set contents"} ({PRESETS[presetId].label}): {PRESETS[presetId].desc}</p>
              ) : null}
            </div>
            <div className="bg-white rounded-2xl shadow p-5">
              <div className="grid sm:grid-cols-2 gap-2">
                {PIECE_ROWS.map((row) => (
                  <div key={row.inv} className="flex items-center gap-2 rounded-xl border border-slate-100 px-3 py-2">
                    <PartSwatch row={row} className="w-4 h-4" />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold truncate">{row.name}</div>
                      <div className="text-xs text-slate-400">{row.size}</div>
                    </div>
                    <button
                      onClick={() => setTypeCount(row.inv, (inv[row.inv] || 0) - 1)}
                      className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold">−</button>
                    <input type="number" value={inv[row.inv] || 0} min={0}
                      onChange={(e) => setTypeCount(row.inv, parseInt(e.target.value || "0", 10))}
                      className="w-14 text-center rounded-lg border border-slate-200 text-sm font-bold py-1" />
                    <button
                      onClick={() => setTypeCount(row.inv, (inv[row.inv] || 0) + 1)}
                      className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold">+</button>
                  </div>
                ))}
                {customPieces.map((c) => (
                  <div key={c.k} className="flex items-center gap-2 rounded-xl border border-amber-100 bg-amber-50/40 px-3 py-2 sm:col-span-2">
                    <MixedSwatch className="w-4 h-4" />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold truncate">{c.name} (custom)</div>
                      <div className="text-xs text-slate-400">Cloned from catalog piece “{c.cloneFrom}”</div>
                    </div>
                    <button onClick={() => setTypeCount(c.inv, (inv[c.inv] || 0) - 1)} className="w-7 h-7 rounded-lg bg-white font-bold">−</button>
                    <input type="number" value={inv[c.inv] || 0} min={0}
                      onChange={(e) => setTypeCount(c.inv, parseInt(e.target.value || "0", 10))}
                      className="w-14 text-center rounded-lg border border-slate-200 text-sm font-bold py-1" />
                    <button onClick={() => setTypeCount(c.inv, (inv[c.inv] || 0) + 1)} className="w-7 h-7 rounded-lg bg-white font-bold">+</button>
                  </div>
                ))}
              </div>
              {PIECE_ROWS.some((r) => r.mixed && (inv[r.inv] || 0) > 0) ? (
                <div className="mt-4 border-t border-slate-100 pt-4">
                  <h4 className="text-sm font-bold mb-2">Colors per piece type</h4>
                  <p className="text-xs text-slate-500 mb-3">The generator only uses a color while you still have that brick. Count yellow, red, blue and green separately when you know your mix.</p>
                  <div className="space-y-3">
                    {PIECE_ROWS.filter((r) => r.mixed && (inv[r.inv] || 0) > 0).map((row) => (
                      <div key={row.inv} className="rounded-xl border border-slate-100 p-3">
                        <div className="text-sm font-semibold mb-2">{row.name} <span className="text-slate-400 font-normal">({inv[row.inv]} total)</span></div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {COLOR_KEYS.map((ck) => (
                            <label key={ck} className="flex items-center gap-2 text-xs">
                              <span className="w-3 h-3 rounded-sm border border-slate-300 shrink-0" style={{ background: COLOR_HEX[ck] }} />
                              <span className="capitalize w-12">{ck}</span>
                              <input type="number" min={0} className="w-12 text-center border rounded py-0.5"
                                value={invColors[row.inv]?.[ck] || 0}
                                onChange={(e) => setColorCount(row.inv, ck, parseInt(e.target.value || "0", 10))} />
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" onClick={addCustomPiece}
                  className="rounded-full bg-amber-100 hover:bg-amber-200 text-amber-900 text-sm font-semibold px-4 py-2">
                  + Add custom block (clone from medium track)
                </button>
              </div>
              <p className="text-xs text-slate-500 mt-3">
                Note: the set presets follow the marble-run sets on hubelino.de, using the manufacturer’s piece counts. Short, medium and long track match the 4-, 8- and 16-stud tracks. Expansions with special parts (funnel, catapult, swing, seesaw, switch, marble pump) are not used by the generator. If your set looks different (for example the newer pi system with other track pieces), just change the numbers. For bricks: every building brick counts, including Duplo from other brands.
              </p>
            </div>
          </div>
        ) : null}

        {/* ---------- Tab: History ---------- */}
        {tab === "hist" ? (
          <div className="bg-white rounded-2xl shadow p-5">
            <h3 className="font-bold mb-1">Tracks you have built</h3>
            <p className="text-sm text-slate-600 mb-4">After building, you can rate the track on the Plan tab, and it lands here. The code always rebuilds the exact same track.</p>
            {history.length === 0 ? (
              <p className="text-sm text-slate-400">Nothing built yet. Start with “New track”! 🎲</p>
            ) : (
              <div className="space-y-2">
                {history.map((h, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-100 px-4 py-3">
                    <span className="text-lg">{h.verdict === "ok" ? "🏆" : "🔧"}</span>
                    <div className="flex-1 min-w-[140px]">
                      <div className="font-bold text-sm">“{h.name}”</div>
                      <div className="text-xs text-slate-400">{SIZES[h.size]?.label || h.size} · Code <span className="font-mono">{h.seed}</span> · {new Date(h.ts).toLocaleDateString("en-GB")}</div>
                    </div>
                    <button
                      onClick={() => { setSize(h.size); setStyle(h.style || "gemischt"); setSeed(h.seed); setModelId(null); setTab("plan"); }}
                      className="rounded-full bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold px-3.5 py-2">
                      Build again
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}

        <footer className="text-center text-xs text-slate-400 pt-2 pb-6">
          Unofficial fan tool for marble-run fans. Hubelino is a trademark of Hubelino GmbH; this tool is not affiliated. All plans are suggestions: always build support towers so nothing can tip over.
        </footer>
      </div>
    </div>
  );
}
