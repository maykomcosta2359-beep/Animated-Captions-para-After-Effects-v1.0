const { spawn } = require("child_process");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { buildAssDocument } = require("./viralStyles");
let TOOLS = path.join(__dirname, "tools");
const CFG_FILE = path.join(__dirname, "config.json");
if (fs.existsSync(CFG_FILE)) {
try {
const cfg = JSON.parse(fs.readFileSync(CFG_FILE, "utf8").replace(/^\uFEFF/, ""));
if (cfg && cfg.toolsDir && fs.existsSync(cfg.toolsDir)) {
TOOLS = cfg.toolsDir;
}
} catch (_) {}
}
const FFMPEG = path.join(TOOLS, "ffmpeg", "ffmpeg.exe");
const WHISPER = path.join(TOOLS, "whisper", "Release", "whisper-cli.exe");
const MODEL = path.join(TOOLS, "models", "ggml-small.bin");
function run(cmd, args, cwd) {
return new Promise((resolve, reject) => {
const p = spawn(cmd, args, { windowsHide: true, cwd: cwd || __dirname });
let err = "";
p.stderr.on("data", (d) => (err += d));
p.on("error", reject);
p.on("close", (code) =>
code === 0
? resolve(err)
: reject(new Error(`${path.basename(cmd)} falhou (${code}): ${err.slice(-500)}`))
);
});
}
async function transcribe(opts) {
const file = typeof opts === "string" ? opts : opts.path;
const language = (typeof opts === "object" && opts.language) || "pt";
const maxChars = Number(opts && opts.maxChars) || 36;
const trimStart = Number(opts && opts.trimStart) || 0;
const trimDuration = Number(opts && opts.trimDuration) || 0;
const timelineOffset = Number(opts && opts.timelineOffset) || 0;
if (!file || !fs.existsSync(file)) throw new Error("Arquivo não encontrado: " + file);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wcap-"));
const wav = path.join(tmp, "audio.wav");
const out = path.join(tmp, "out");
try {
const ffArgs = ["-y"];
if (trimStart > 0) ffArgs.push("-ss", String(trimStart));
ffArgs.push("-i", file);
if (trimDuration > 0) ffArgs.push("-t", String(trimDuration));
ffArgs.push("-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", wav);
await run(FFMPEG, ffArgs);
const wArgs = ["-m", MODEL, "-f", wav, "-l", language, "-ml", String(maxChars), "-sow", "-oj", "-of", out];
await run(WHISPER, wArgs);
const j = JSON.parse(fs.readFileSync(out + ".json", "utf8"));
const cues = [];
for (const s of j.transcription || []) {
const t = (s.text || "").replace(/\s+/g, " ").trim();
if (!t || /^\[.*\]$/.test(t) || /^\(.*\)$/.test(t)) continue;
let start = s.offsets.from / 1000 + timelineOffset;
let end = s.offsets.to / 1000 + timelineOffset;
if (end <= start) end = start + 0.4;
const maxHold = Math.max(2.2, t.length * 0.14);
if (end - start > maxHold) end = start + maxHold;
if (cues.length && start < cues[cues.length - 1].end) {
cues[cues.length - 1].end = Math.max(cues[cues.length - 1].start + 0.15, start - 0.02);
}
cues.push({
start: Number(start.toFixed(2)),
end: Number(end.toFixed(2)),
text: t,
});
}
return { text: cues.map((c) => c.text).join(" "), cues };
} finally {
fs.rmSync(tmp, { recursive: true, force: true });
}
}
function fmtSrtTime(sec) {
const ms = Math.max(0, Math.round(sec * 1000));
const h = String(Math.floor(ms / 3600000)).padStart(2, "0");
const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, "0");
const s = String(Math.floor((ms % 60000) / 1000)).padStart(2, "0");
const r = String(ms % 1000).padStart(3, "0");
return `${h}:${m}:${s},${r}`;
}
function fmtAssTime(sec) {
const cs = Math.max(0, Math.round(sec * 100));
const h = Math.floor(cs / 360000);
const m = String(Math.floor((cs % 360000) / 6000)).padStart(2, "0");
const s = String(Math.floor((cs % 6000) / 100)).padStart(2, "0");
const r = String(cs % 100).padStart(2, "0");
return `${h}:${m}:${s}.${r}`;
}
function toSrt(cues) {
return cues
.map((c, i) => `${i + 1}\n${fmtSrtTime(c.start)} --> ${fmtSrtTime(c.end)}\n${c.text}`)
.join("\n\n") + "\n";
}
function parseSrtText(text) {
const toSec = (ts) => {
const m = ts.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
if (!m) return 0;
return +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4].padEnd(3, "0") / 1000;
};
return String(text || "")
.replace(/\r/g, "")
.trim()
.split(/\n\s*\n/)
.map((block) => {
const lines = block.split("\n");
const i = lines.findIndex((l) => l.includes("-->"));
if (i < 0) return null;
const [a, b] = lines[i].split("-->");
return {
start: Number(toSec(a).toFixed(2)),
end: Number(toSec(b).toFixed(2)),
text: lines.slice(i + 1).join(" ").trim(),
};
})
.filter(Boolean);
}
const STATES_DIR = path.join(__dirname, "output", "_saved_states");
function stateFilePath(projectName, seqName) {
fs.mkdirSync(STATES_DIR, { recursive: true });
const key = `${slugWords(projectName || "proj")}__${slugWords(seqName || "seq")}`;
return path.join(STATES_DIR, `${key}.json`);
}
function saveSequenceState(body) {
const { projectName, seqName, state } = body || {};
if (!seqName || !state) return { ok: false };
const fp = stateFilePath(projectName, seqName);
fs.writeFileSync(fp, JSON.stringify({ ...state, savedAt: Date.now() }, null, 2), "utf8");
const seqOnlyFp = path.join(STATES_DIR, `seq__${slugWords(seqName)}.json`);
fs.writeFileSync(seqOnlyFp, JSON.stringify({ ...state, savedAt: Date.now() }, null, 2), "utf8");
return { ok: true };
}
function loadSequenceState(body) {
const { projectName, seqName, sourcePath } = body || {};
if (!seqName) return { found: false };
fs.mkdirSync(STATES_DIR, { recursive: true });
const candidates = [
stateFilePath(projectName, seqName),
path.join(STATES_DIR, `seq__${slugWords(seqName)}.json`),
];
for (const fp of candidates) {
if (fs.existsSync(fp)) {
try {
const data = JSON.parse(fs.readFileSync(fp, "utf8"));
if (data && Array.isArray(data.cues) && data.cues.length) {
return { found: true, source: "state", state: data };
}
} catch (_) {}
}
}
const slugsToCheck = [slugWords(seqName)];
if (sourcePath) {
slugsToCheck.push(slugWords(path.basename(sourcePath, path.extname(sourcePath))));
}
for (const sl of slugsToCheck) {
const dir = path.join(__dirname, "output", sl);
if (!fs.existsSync(dir)) continue;
const srts = fs
.readdirSync(dir)
.filter((n) => /\.srt$/i.test(n))
.map((n) => ({ full: path.join(dir, n), mtime: fs.statSync(path.join(dir, n)).mtimeMs }))
.sort((a, b) => b.mtime - a.mtime);
if (srts.length) {
const cues = parseSrtText(fs.readFileSync(srts[0].full, "utf8"));
if (cues.length) {
return { found: true, source: "srt", state: { cues, lastSourcePath: sourcePath || "" } };
}
}
}
return { found: false };
}
function hexToAssColor(hex) {
const clean = String(hex || "#FFFFFF").replace("#", "").padEnd(6, "F");
const r = clean.slice(0, 2);
const g = clean.slice(2, 4);
const b = clean.slice(4, 6);
return `&H00${b}${g}${r}`.toUpperCase();
}
function toAss(cues, { width, height, fontSize, marginV, fadeMs, textColor, animStyle }) {
const color = hexToAssColor(textColor || "#FFFFFF");
const outline = Math.max(2, Math.round(fontSize * 0.06));
const shadow = Math.max(1, Math.round(fontSize * 0.03));
const marginH = Math.max(16, Math.round(width * 0.06));
const style = animStyle || "fade";
const header = [
"[Script Info]",
"ScriptType: v4.00+",
`PlayResX: ${width}`,
`PlayResY: ${height}`,
"WrapStyle: 0",
"",
"[V4+ Styles]",
"Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
`Style: Default,Segoe UI,${fontSize},${color},&H000000FF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,${outline},${shadow},2,${marginH},${marginH},${marginV},1`,
"",
"[Events]",
"Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
];
const events = [];
const cx = Math.round(width / 2);
const yEnd = Math.max(20, height - marginV);
const slideDist = Math.max(18, Math.round(height * 0.045));
for (const c of cues) {
const durMs = Math.max(100, Math.round((c.end - c.start) * 1000));
const f = Math.min(fadeMs, Math.floor(durMs * 0.45));
const rawText = String(c.text || "").replace(/\\/g, "").replace(/[{}]/g, "");
const safeText = rawText.replace(/\r?\n/g, "\\N");
if (style === "typewriter" && rawText.length > 1) {
const chars = Array.from(rawText);
const typeDur = Math.min((c.end - c.start) * 0.65, chars.length * 0.045);
const step = typeDur / chars.length;
for (let i = 0; i < chars.length; i++) {
const t0 = c.start + i * step;
const isLast = i === chars.length - 1;
const t1 = isLast ? c.end : c.start + (i + 1) * step;
const part = chars.slice(0, i + 1).join("").replace(/\r?\n/g, "\\N");
const tag = isLast ? `{\\fad(0,${f})}` : "";
events.push(`Dialogue: 0,${fmtAssTime(t0)},${fmtAssTime(t1)},Default,,0,0,0,,${tag}${part}`);
}
continue;
}
let tag = `{\\fad(${f},${f})}`;
if (style === "zoom") {
const t1 = Math.min(170, Math.floor(durMs * 0.35));
const t2 = Math.min(270, Math.floor(durMs * 0.55));
tag = `{\\fad(${Math.min(120, f)},${f})\\fscx72\\fscy72\\t(0,${t1},\\fscx106\\fscy106)\\t(${t1},${t2},\\fscx100\\fscy100)}`;
} else if (style === "slideUp") {
const moveIn = Math.max(80, f || 220);
tag = `{\\fad(${f},${f})\\move(${cx},${yEnd + slideDist},${cx},${yEnd},0,${moveIn})}`;
} else if (style === "slideLeft") {
const moveIn = Math.max(80, f || 220);
tag = `{\\fad(${f},${f})\\move(${cx + slideDist},${yEnd},${cx},${yEnd},0,${moveIn})}`;
} else if (style === "blur") {
const bIn = Math.max(80, f || 220);
tag = `{\\fad(${f},${f})\\blur8\\t(0,${bIn},\\blur0)}`;
}
events.push(`Dialogue: 0,${fmtAssTime(c.start)},${fmtAssTime(c.end)},Default,,0,0,0,,${tag}${safeText}`);
}
return header.concat(events).join("\n") + "\n";
}
function slugWords(text) {
return String(text || "")
.replace(/\*/g, "")
.normalize("NFD")
.replace(/[\u0300-\u036f]/g, "")
.replace(/[^a-zA-Z0-9]+/g, "_")
.replace(/^_+|_+$/g, "")
.slice(0, 22) || "fala";
}
async function renderFade(opts) {
const cues = Array.isArray(opts.cues) ? opts.cues.filter((c) => c && String(c.text || "").trim()) : [];
if (!cues.length) throw new Error("Nenhuma legenda para renderizar.");
const width = Math.max(320, parseInt(opts.width, 10) || 1080);
const height = Math.max(240, parseInt(opts.height, 10) || 1920);
const fps = Math.max(12, Math.min(60, Number(opts.fps) || 30));
const fadeMs = Math.max(0, parseInt(opts.fadeMs, 10) ?? 250);
const fontSize = Math.max(18, parseInt(opts.fontSize, 10) || 68);
const marginV = Math.max(20, parseInt(opts.marginV, 10) || 220);
const textColor = opts.textColor || "#FFFFFF";
const accentColor = opts.accentColor || "#4DFF88";
const animStyle = ["editorial", "karaoke"].includes(opts.animStyle) ? opts.animStyle : "editorial";
const glowIntensity = opts.glowIntensity !== undefined ? Number(opts.glowIntensity) : 100;
const heroScale = opts.heroScale !== undefined ? Number(opts.heroScale) : 220;
const posXPct = opts.posXPct !== undefined ? Number(opts.posXPct) : 50;
const outlineWidth = opts.outlineWidth !== undefined ? Number(opts.outlineWidth) : 0;
const outlineColor = opts.outlineColor || "#000000";
const motionType = ["blurFade", "pop"].includes(opts.motionType) ? opts.motionType : "blurFade";
const baseRaw = opts.sourcePath
? path.basename(opts.sourcePath, path.extname(opts.sourcePath))
: "sequencia";
const outDir = path.join(__dirname, "output", slugWords(baseRaw));
fs.mkdirSync(outDir, { recursive: true });
const stamp = Date.now().toString().slice(-5);
const srtPath = path.join(outDir, `${slugWords(baseRaw)}_legendas_${stamp}.srt`);
const movPath = path.join(outDir, `${slugWords(baseRaw)}_legendas_fade_${stamp}.mov`);
fs.writeFileSync(srtPath, toSrt(cues), "utf8");
const maxEnd = Math.max(...cues.map((c) => Number(c.end) || 0));
const totalFrames = Math.max(fps, Math.ceil((maxEnd + 0.6) * fps));
const duration = Number((totalFrames / fps).toFixed(4));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wfade-"));
try {
delete require.cache[require.resolve("./viralStyles")];
const { buildAssDocument: buildAss } = require("./viralStyles");
const assContent = buildAss(cues, {
width,
height,
fontSize,
marginV,
fadeMs,
textColor,
accentColor,
animStyle,
glowIntensity,
heroScale,
posXPct,
outlineWidth,
outlineColor,
motionType,
});
fs.writeFileSync(path.join(tmp, "subs.ass"), assContent, "utf8");
await run(
FFMPEG,
[
"-y",
"-hide_banner",
"-f", "lavfi",
"-i", `color=c=black@0.0:s=${width}x${height}:d=${duration}:r=${fps},format=rgba`,
"-vf", "ass=subs.ass:alpha=1",
"-c:v", "png",
"-compression_level", "1",
movPath,
],
tmp
);
const clips = [];
if (opts.sliceByPhrase) {
const activeCues = cues
.map((c, origIdx) => ({ c, origIdx }))
.filter(({ c }) => c.style !== "none" && Number(c.end) > Number(c.start));
const BATCH = 28;
for (let b = 0; b < activeCues.length; b += BATCH) {
const chunk = activeCues.slice(b, b + BATCH);
const sliceArgs = ["-y", "-hide_banner", "-i", movPath];
const batchMeta = [];
chunk.forEach(({ c, origIdx }) => {
const idx = origIdx + 1; // Mantém o mesmo número #N do painel!
const startFrame = Math.max(0, Math.round(Number(c.start) * fps));
const endFrame = Math.min(totalFrames, Math.max(startFrame + 4, Math.round(Number(c.end) * fps)));
const numFrames = Math.max(4, endFrame - startFrame);
const exactStart = Number((startFrame / fps).toFixed(6));
const exactEnd = Number(((startFrame + numFrames) / fps).toFixed(6));
const fileName = `${String(idx).padStart(2, "0")}_${slugWords(c.text)}_legfade_${stamp}.mov`;
const clipPath = path.join(outDir, fileName);
sliceArgs.push(
"-ss", exactStart.toFixed(6),
"-frames:v", String(numFrames),
"-c", "copy",
clipPath
);
batchMeta.push({ cueIndex: origIdx, index: idx, start: exactStart, end: exactEnd, movPath: clipPath, fileName });
});
await run(FFMPEG, sliceArgs, tmp);
clips.push(...batchMeta);
}
try { fs.unlinkSync(movPath); } catch (_) {}
}
return { movPath, srtPath, clips, duration, width, height, count: cues.length };
} finally {
fs.rmSync(tmp, { recursive: true, force: true });
}
}
function readJson(req) {
return new Promise((resolve, reject) => {
let body = "";
req.on("data", (d) => (body += d));
req.on("end", () => {
try { resolve(body ? JSON.parse(body) : {}); }
catch (e) { reject(new Error("JSON inválido: " + e.message)); }
});
req.on("error", reject);
});
}
function serve(port) {
http.createServer(async (req, res) => {
res.setHeader("Access-Control-Allow-Origin", "*");
res.setHeader("Access-Control-Allow-Headers", "content-type");
res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
const send = (code, obj) => {
res.writeHead(code, { "content-type": "application/json; charset=utf-8" });
res.end(JSON.stringify(obj));
};
try {
console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
if (req.method === "GET" && req.url === "/health") {
return send(200, { ok: true, model: path.basename(MODEL) });
}
if (req.method === "POST" && req.url === "/transcribe") {
const body = await readJson(req);
const r = await transcribe(body);
return send(200, r);
}
if (req.method === "POST" && req.url === "/render-fade") {
const body = await readJson(req);
const r = await renderFade(body);
return send(200, r);
}
if (req.method === "POST" && req.url === "/save-state") {
const body = await readJson(req);
return send(200, saveSequenceState(body));
}
if (req.method === "POST" && req.url === "/load-state") {
const body = await readJson(req);
return send(200, loadSequenceState(body));
}
send(404, { error: "Rota não encontrada." });
} catch (e) {
console.error("Erro:", e.message);
send(500, { error: e.message });
}
}).listen(port, "127.0.0.1", () => console.log(`Auxiliar ouvindo em http://127.0.0.1:${port}`));
}
if (require.main === module) {
const a = process.argv.slice(2);
if (a[0] === "--serve") serve(parseInt(a[1], 10) || 3737);
else if (a[0]) {
transcribe({ path: a[0], language: a[1] || "pt" })
.then((r) => console.log(JSON.stringify(r, null, 2)))
.catch((e) => { console.error(e.message); process.exit(1); });
} else {
console.log("Uso: node helper.js <arquivo> [idioma]  |  node helper.js --serve [porta]");
}
}
module.exports = { transcribe, renderFade };