// Refresh the saved forecast (SNAP) inside an itinerary HTML file.
// Usage: node tools/bake-weather.mjs <in.html> [out.html]   (out defaults to in, edited in place)
// Uses the page's own WXCORE code, so the saved data matches what the Update weather button makes.
import { readFileSync, writeFileSync } from "node:fs";
import vm from "node:vm";

const [, , inPath, outPath = inPath] = process.argv;
if (!inPath) { console.error("usage: node tools/bake-weather.mjs <in.html> [out.html]"); process.exit(1); }
let html = readFileSync(inPath, "utf8");

const a = html.indexOf("var WXCORE = (function");
const b = html.indexOf("})();", a);
if (a < 0 || b < 0) throw new Error("WXCORE block not found");
const ctx = {};
vm.createContext(ctx);
vm.runInContext(html.slice(a, b + 5) + "\nthis.WXCORE = WXCORE;", ctx);

const r = await fetch(ctx.WXCORE.url());
if (!r.ok) throw new Error("Open-Meteo " + r.status);
const data = ctx.WXCORE.summarizeAll(await r.json());
if (!Object.keys(data).length) throw new Error("empty forecast");
const snap = JSON.stringify({ at: new Date().toISOString(), data }).replace(/</g, "\\u003c");

// SNAP is the first object in a "var SNAP = {...}, CLIM = {...};" line: replace only that object.
const s0 = html.indexOf("var SNAP = {");
if (s0 < 0) throw new Error("SNAP not found");
const o = s0 + "var SNAP = ".length;
let depth = 0, end = -1, inStr = false;
for (let i = o; i < html.length; i++) {
  const c = html[i];
  if (inStr) { if (c === "\\") i++; else if (c === '"') inStr = false; continue; }
  if (c === '"') inStr = true;
  else if (c === "{") depth++;
  else if (c === "}") { depth--; if (depth === 0) { end = i + 1; break; } }
}
if (end < 0) throw new Error("SNAP object not closed");
JSON.parse(html.slice(o, end)); // the old one must be valid JSON, or the bounds are wrong
html = html.slice(0, o) + snap + html.slice(end);
writeFileSync(outPath, html);
let live = 0;
for (const k of Object.keys(data)) for (const d of Object.keys(data[k])) if (data[k][d].day) live++;
console.log("saved forecast", new Date().toISOString(), "places", Object.keys(data).length, "place-days", live);
