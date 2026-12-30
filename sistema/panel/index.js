const statusEl = document.getElementById("status");
const cuesEl = document.getElementById("cues");
const previewStage = document.getElementById("previewStage");
const previewInner = document.getElementById("previewInner");
const HELPER_URL = "http://127.0.0.1:3737";
const csInterface = typeof CSInterface !== "undefined" ? new CSInterface() : null;
const nodeRequire =
(typeof window !== "undefined" && window.cep_node && window.cep_node.require) ||
(typeof require === "function" ? require : null);
function resolveEnginePaths() {
const localApp =
(typeof process !== "undefined" && process.env && process.env.LOCALAPPDATA) ||
(nodeRequire ? nodeRequire("os").homedir() + "\\AppData\\Local" : "");
const engineDir = localApp + "\\AnimatedCaptions\\engine";
const portableNode = engineDir + "\\tools\\node\\node.exe";
const sysNode = "C:\\Program Files\\nodejs\\node.exe";
let nodeExe = "node.exe";
if (nodeRequire) {
const fs = nodeRequire("fs");
if (fs.existsSync(portableNode)) nodeExe = portableNode;
else if (fs.existsSync(sysNode)) nodeExe = sysNode;
}
return {
dir: engineDir,
vbs: engineDir + "\\iniciar-auxiliar.vbs",
js: engineDir + "\\helper.js",
nodeExe,
};
}
let cues = [];
let activePreviewCueIdx = 0;
let lastTimelineSelectedIdx = -1;
let currentLoadedCompKey = "";
let lastRestoreAttemptMs = 0;
let saveStateTimer = null;
let lastSourcePath = "";
let lastSyncedDim = "";
let activeCompFps = 30;
let liveSyncTimer = null;
let isRenderingTimeline = false;
let isPollingAE = false;
let hostScriptReloaded = false;
const GLOBAL_CONTROL_IDS = [
"lang", "maxChars", "animStyle", "motionType", "textColor", "accentColor",
"glowIntensity", "outlineWidth", "outlineColor", "fontSize", "heroScale",
"fadeMs", "posXPct", "marginV", "seqW", "seqH",
];
function setStatus(msg) {
statusEl.textContent = msg;
}
function buildEvalScriptCall(fnName, argObj) {
if (argObj === undefined) return `${fnName}()`;
const safeJson = JSON.stringify(argObj)
.replace(/\u2028/g, "\\u2028")
.replace(/\u2029/g, "\\u2029");
return `${fnName}(${JSON.stringify(safeJson)})`;
}
function evalAE(fnName, argObj) {
return new Promise((resolve, reject) => {
if (!csInterface) {
return reject(new Error("CSInterface indisponível fora do After Effects."));
}
const script = buildEvalScriptCall(fnName, argObj);
csInterface.evalScript(script, (res) => {
if (!res || res === "EvalScript error.") {
if (!hostScriptReloaded && typeof SystemPath !== "undefined") {
hostScriptReloaded = true;
const extRoot = csInterface.getSystemPath(SystemPath.EXTENSION);
const jsxPath = extRoot.replace(/\\/g, "/") + "/jsx/hostscript.jsx";
csInterface.evalScript(`$.evalFile(${JSON.stringify(jsxPath)})`, () => {
csInterface.evalScript(script, (res2) => {
if (!res2 || res2 === "EvalScript error.") {
return reject(new Error("Falha ao comunicar com o ExtendScript do After Effects."));
}
try {
resolve(JSON.parse(res2));
} catch (e2) {
reject(new Error("Resposta inválida do After Effects: " + res2));
}
});
});
return;
}
return reject(new Error("Erro ao executar comando no After Effects."));
}
try {
resolve(JSON.parse(res));
} catch (e) {
reject(new Error("Retorno inesperado do After Effects: " + res));
}
});
});
}
function collectGlobalSettings() {
const g = {};
GLOBAL_CONTROL_IDS.forEach((id) => {
const el = document.getElementById(id);
if (el) g[id] = el.value;
});
const sl = document.getElementById("sliceByPhrase");
if (sl) g.sliceByPhrase = sl.checked;
return g;
}
function applyGlobalSettings(g) {
if (!g || typeof g !== "object") return;
GLOBAL_CONTROL_IDS.forEach((id) => {
const el = document.getElementById(id);
if (el && g[id] !== undefined && g[id] !== null && g[id] !== "") {
el.value = g[id];
}
});
const sl = document.getElementById("sliceByPhrase");
if (sl && typeof g.sliceByPhrase === "boolean") sl.checked = g.sliceByPhrase;
}
function syncCompDimensions(st) {
if (!st || !st.hasComp) return;
const w = Math.round(Number(st.width) || 0);
const h = Math.round(Number(st.height) || 0);
if (st.fps) activeCompFps = Number(st.fps) || 30;
if (w && h) {
document.getElementById("seqW").value = w;
document.getElementById("seqH").value = h;
const key = `${w}x${h}`;
if (key !== lastSyncedDim) {
lastSyncedDim = key;
document.getElementById("fontSize").value = Math.max(18, Math.round(Math.min(w, h) * 0.062));
document.getElementById("marginV").value = Math.max(30, Math.round(h * 0.16));
}
}
}
async function persistCurrentStateNow() {
if (!cues.length || !csInterface) return;
try {
const st = await evalAE("aeGetStatus");
if (!st || !st.ok || !st.hasComp) return;
const cleanCues = cues.map((c) => ({
start: c.start,
end: c.end,
text: c.text,
style: c.style,
motion: c.motion,
textColor: c.textColor,
accentColor: c.accentColor,
posXPct: c.posXPct,
marginV: c.marginV,
scalePct: c.scalePct,
glowPct: c.glowPct,
outlinePx: c.outlinePx,
words: c.words,
}));
const state = {
cues: cleanCues,
globals: collectGlobalSettings(),
lastSourcePath,
};
const projKey = "AE_" + (st.projectName || "Projeto_AE");
const lsKey = `animcap_${projKey}_${st.compName}`;
try { localStorage.setItem(lsKey, JSON.stringify(state)); } catch (_) {}
await callHelper("/save-state", "POST", {
projectName: projKey,
seqName: st.compName,
state,
}, false);
} catch (_) {}
}
function scheduleSaveState() {
if (saveStateTimer) clearTimeout(saveStateTimer);
saveStateTimer = setTimeout(persistCurrentStateNow, 450);
}
async function tryRestoreCompState(st) {
if (!st || !st.hasComp) return false;
const projKey = "AE_" + (st.projectName || "Projeto_AE");
const compKey = `${projKey}::${st.compName}`;
lastRestoreAttemptMs = Date.now();
const mediaPath = st.mediaPath || "";
let helperReachable = false;
try {
const res = await callHelper("/load-state", "POST", {
projectName: projKey,
seqName: st.compName,
sourcePath: mediaPath,
}, false);
helperReachable = true;
if (res && res.found && res.state && Array.isArray(res.state.cues) && res.state.cues.length) {
currentLoadedCompKey = compKey;
cues = res.state.cues;
lastSourcePath = res.state.lastSourcePath || mediaPath || "";
if (res.state.globals) applyGlobalSettings(res.state.globals);
syncCompDimensions(st);
activePreviewCueIdx = 0;
renderCues();
setStatus(`Legendas restauradas (${cues.length} falas da composição "${st.compName}").\nClique em qualquer camada de legenda para editar!`);
if (res.source === "srt") scheduleSaveState();
return true;
}
} catch (_) {}
try {
const raw = localStorage.getItem(`animcap_${projKey}_${st.compName}`);
if (raw) {
const saved = JSON.parse(raw);
if (saved && Array.isArray(saved.cues) && saved.cues.length) {
currentLoadedCompKey = compKey;
cues = saved.cues;
lastSourcePath = saved.lastSourcePath || mediaPath || "";
if (saved.globals) applyGlobalSettings(saved.globals);
syncCompDimensions(st);
activePreviewCueIdx = 0;
renderCues();
setStatus(`Legendas restauradas (${cues.length} falas de "${st.compName}").`);
scheduleSaveState();
return true;
}
}
} catch (_) {}
try {
const rec = await evalAE("aeReconstructCues");
if (rec && rec.ok && Array.isArray(rec.cues) && rec.cues.length) {
currentLoadedCompKey = compKey;
cues = rec.cues;
lastSourcePath = mediaPath || "";
activePreviewCueIdx = 0;
renderCues();
setStatus(`Reconectado a ${cues.length} camadas de legenda existentes na composição "${st.compName}".`);
scheduleSaveState();
return true;
}
} catch (_) {}
if (helperReachable) currentLoadedCompKey = compKey;
return false;
}
async function jumpAEPlayhead(sec) {
if (!csInterface) return;
try {
await evalAE("aeJumpPlayhead", { sec: Math.max(0, Number(sec) || 0) });
} catch (_) {}
}
function focusCueInPanel(idx, openDrawer = true) {
if (idx < 0 || idx >= cues.length) return;
activePreviewCueIdx = idx;
const nodes = cuesEl.querySelectorAll(".cue");
nodes.forEach((el, i) => {
if (i === idx) {
el.classList.add("selected-cue");
if (openDrawer && !cues[i]._open) {
cues[i]._open = true;
const dr = el.querySelector(".cue-drawer");
if (dr) {
dr.style.display = "block";
renderCueDrawer(cues[i], dr);
}
}
el.scrollIntoView({ block: "nearest", behavior: "smooth" });
} else {
el.classList.remove("selected-cue");
if (cues[i] && cues[i]._autoOpened && cues[i]._open) {
cues[i]._open = false;
cues[i]._autoOpened = false;
const dr = el.querySelector(".cue-drawer");
if (dr) dr.style.display = "none";
}
}
});
if (openDrawer && cues[idx]) cues[idx]._autoOpened = true;
updateLivePreview(false);
}
async function pollTimelineSelection() {
if (!csInterface || isRenderingTimeline || isPollingAE) return;
isPollingAE = true;
try {
const st = await evalAE("aeGetStatus");
if (!st || !st.ok || !st.hasComp) return;
syncCompDimensions(st);
const projKey = "AE_" + (st.projectName || "Projeto_AE");
const compKey = `${projKey}::${st.compName}`;
if (compKey !== currentLoadedCompKey && Date.now() - lastRestoreAttemptMs > 1800) {
await tryRestoreCompState(st);
}
if (!cues.length) return;
if (!st.hasCaptionSelected) {
lastTimelineSelectedIdx = -1;
return;
}
let matchedIdx = typeof st.selectedCueIdx === "number" ? st.selectedCueIdx : -1;
if (matchedIdx < 0 && typeof st.selectedStartSec === "number" && st.selectedStartSec >= 0) {
let bestDist = 0.25;
cues.forEach((c, ci) => {
const d = Math.abs(c.start - st.selectedStartSec);
if (d < bestDist) {
bestDist = d;
matchedIdx = ci;
}
});
}
if (matchedIdx >= 0 && matchedIdx < cues.length && matchedIdx !== lastTimelineSelectedIdx) {
lastTimelineSelectedIdx = matchedIdx;
focusCueInPanel(matchedIdx, true);
}
} catch (_) {
} finally {
isPollingAE = false;
}
}
setInterval(pollTimelineSelection, 750);
const toggleAdvBtn = document.getElementById("toggleAdv");
const advBox = document.getElementById("advBox");
toggleAdvBtn.addEventListener("click", () => {
const open = advBox.style.display === "block";
advBox.style.display = open ? "none" : "block";
toggleAdvBtn.textContent = (open ? "▸" : "▾") + " Mais ajustes (Tamanho, Posição X/Y, Resolução)";
});
async function startHelperFromPlugin() {
try {
try {
const ping = await fetch(HELPER_URL + "/health");
if (ping.ok) {
setStatus("Servidor auxiliar já está ativo em segundo plano!");
return true;
}
} catch (_) {}
if (!nodeRequire) {
throw new Error("Node.js do painel CEP não disponível. Abra iniciar-auxiliar.bat manualmente.");
}
setStatus("Iniciando servidor auxiliar invisível em segundo plano...");
const cp = nodeRequire("child_process");
const fs = nodeRequire("fs");
const eng = resolveEnginePaths();
if (fs.existsSync(eng.js) && (eng.nodeExe === "node.exe" || fs.existsSync(eng.nodeExe))) {
const child = cp.spawn(eng.nodeExe, [eng.js, "--serve", "3737"], {
cwd: eng.dir,
detached: true,
stdio: "ignore",
windowsHide: true,
});
child.unref();
} else if (fs.existsSync(eng.vbs)) {
const child = cp.spawn("wscript.exe", ["//B", eng.vbs], {
cwd: eng.dir,
detached: true,
stdio: "ignore",
windowsHide: true,
});
child.unref();
} else {
throw new Error("Motor local não encontrado em " + eng.dir + ". Execute o INSTALAR_PLUGIN.bat.");
}
for (let i = 0; i < 10; i++) {
await new Promise((r) => setTimeout(r, 500));
try {
const res = await fetch(HELPER_URL + "/health");
if (res.ok) {
setStatus("Servidor auxiliar ativo em segundo plano!");
return true;
}
} catch (_) {}
}
} catch (e) {
setStatus("Não foi possível iniciar o auxiliar automaticamente: " + e.message);
}
return false;
}
async function callHelper(route, method = "GET", body = null, autoStart = true) {
let res;
try {
res = await fetch(HELPER_URL + route, {
method,
headers: body ? { "content-type": "application/json" } : undefined,
body: body ? JSON.stringify(body) : undefined,
});
} catch (e) {
if (autoStart) {
const started = await startHelperFromPlugin();
if (started) return callHelper(route, method, body, false);
}
throw new Error("Sem conexão com o servidor local 127.0.0.1:3737 (" + e.message + "). Clique em 'Ligar Auxiliar'.");
}
const data = await res.json();
if (!res.ok) throw new Error(data.error || `Erro HTTP ${res.status}`);
return data;
}
function toSeconds(ts) {
const m = ts.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
if (!m) return 0;
return +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4].padEnd(3, "0") / 1000;
}
function parseSrt(text) {
return String(text || "")
.replace(/^\uFEFF/, "")
.replace(/\r/g, "")
.trim()
.split(/\n\s*\n/)
.map((block) => {
const lines = block.split("\n");
const i = lines.findIndex((l) => l.includes("-->"));
if (i < 0) return null;
const [a, b] = lines[i].split("-->");
return {
start: Number(toSeconds(a).toFixed(2)),
end: Number(toSeconds(b).toFixed(2)),
text: lines.slice(i + 1).join(" ").trim(),
};
})
.filter(Boolean);
}
const CUE_STYLE_OPTIONS = [["default", "Visual: Global"], ["editorial", "★ Editorial"], ["karaoke", "★ Karaokê"], ["none", "Ocultar"]];
const CUE_MOTION_OPTIONS = [["default", "Anim: Global"], ["blurFade", "Blur + Fade"], ["pop", "Pop / Zoom"]];
function splitPreviewSample(raw) {
const txt = String(raw || "como fazer *esse efeito* agora").trim();
const m = txt.match(/^(.*?)\*(.+?)\*(.*)$/);
if (m) return { top: m[1].trim(), hero: m[2].trim(), bottom: m[3].trim() };
const w = txt.split(/\s+/).filter(Boolean);
if (w.length <= 1) return { top: "", hero: w[0] || "legendas", bottom: "" };
if (w.length === 2) return { top: w[0], hero: w[1], bottom: "" };
const mid = Math.floor(w.length / 2);
return {
top: w.slice(0, mid).join(" "),
hero: w[mid],
bottom: w.slice(mid + 1).join(" "),
};
}
function updateLivePreview(animate = false) {
const activeCue = cues[activePreviewCueIdx] || null;
const style =
activeCue && activeCue.style && activeCue.style !== "default"
? activeCue.style
: document.getElementById("animStyle").value;
const motion =
activeCue && activeCue.motion && activeCue.motion !== "default"
? activeCue.motion
: document.getElementById("motionType").value;
const textCol =
(activeCue && activeCue.textColor && activeCue.textColor !== "default"
? activeCue.textColor
: document.getElementById("textColor").value) || "#FFFFFF";
const accCol =
(activeCue && activeCue.accentColor && activeCue.accentColor !== "default"
? activeCue.accentColor
: document.getElementById("accentColor").value) || "#FF7A00";
const glowPct =
activeCue && activeCue.glowPct !== undefined && activeCue.glowPct !== ""
? Number(activeCue.glowPct)
: Number(document.getElementById("glowIntensity").value) || 0;
const outPx =
activeCue && activeCue.outlinePx !== undefined && activeCue.outlinePx !== ""
? Number(activeCue.outlinePx)
: Number(document.getElementById("outlineWidth").value) || 0;
const outCol = document.getElementById("outlineColor").value || "#000000";
const posX =
activeCue && activeCue.posXPct !== undefined && activeCue.posXPct !== ""
? Number(activeCue.posXPct)
: Number(document.getElementById("posXPct").value) || 50;
previewStage.style.alignItems =
style === "glow" && posX === 50
? "flex-start"
: posX <= 32
? "flex-start"
: posX >= 68
? "flex-end"
: "center";
previewInner.style.textAlign =
previewStage.style.alignItems === "flex-start"
? "left"
: previewStage.style.alignItems === "flex-end"
? "right"
: "center";
const sampleText = activeCue ? activeCue.text : "como fazer *esse efeito* agora";
const parts = splitPreviewSample(sampleText);
const glowRadius = Math.round((glowPct / 100) * 14);
const strokeCss = outPx > 0 ? `-webkit-text-stroke:${Math.min(3, outPx * 0.45)}px ${outCol};` : "";
const makeGlowCss = (col, mult = 1) =>
glowRadius * mult > 1
? `text-shadow: 0 0 ${Math.round(glowRadius * mult)}px ${col}, 0 1px 3px rgba(0,0,0,0.8);`
: `text-shadow: 0 1px 3px rgba(0,0,0,0.85);`;
if (style === "fade") {
previewInner.innerHTML = `<div style="font-weight:700;font-size:15px;color:${textCol};${strokeCss}${makeGlowCss(textCol, 0.7)}">${sampleText.replace(/\*/g, "")}</div>`;
} else if (style === "marcaTexto") {
const lightAccs = ["#FFD426", "#FFE600", "#B4E600", "#4DFF88", "#FFFFFF", "#FFF6D6"];
const ink = lightAccs.includes(accCol.toUpperCase()) ? "#111" : "#FFF";
previewInner.innerHTML =
(parts.top ? `<div style="font-size:10px;font-weight:700;color:${textCol};">${parts.top}</div>` : "") +
`<div style="display:inline-block;background:${accCol};color:${ink};font-weight:800;font-size:19px;padding:1px 8px;transform:rotate(-1.2deg);margin:2px 0;">${parts.hero}</div>` +
(parts.bottom ? `<div style="font-size:10px;color:${textCol};">${parts.bottom}</div>` : "");
} else if (style === "karaoke") {
previewInner.innerHTML =
`<div style="font-weight:800;font-size:15px;color:${textCol};${strokeCss}">` +
`${parts.top ? parts.top + " " : ""}<span style="color:${accCol};${makeGlowCss(accCol, 1)};font-size:17px;">${parts.hero}</span>${parts.bottom ? " " + parts.bottom : ""}</div>`;
} else if (style === "slam") {
previewInner.innerHTML =
(parts.top ? `<div style="font-family:Impact,sans-serif;font-size:11px;color:${textCol};">${parts.top.toUpperCase()}</div>` : "") +
`<div style="font-family:Impact,sans-serif;font-size:23px;color:${accCol};${makeGlowCss(accCol, 0.9)}">${parts.hero.toUpperCase()}</div>` +
(parts.bottom ? `<div style="font-family:Impact,sans-serif;font-size:11px;color:${textCol};">${parts.bottom.toUpperCase()}</div>` : "");
} else if (style === "papel") {
const letters = Array.from(parts.hero.toUpperCase().slice(0, 9));
const bgs = ["#FF3E8A", "#FFD600", "#FFFFFF", "#1E77E5", "#00C855", "#FF5522"];
previewInner.innerHTML = letters
.map((ch, i) => {
if (ch === " ") return "&nbsp;";
const bg = bgs[i % bgs.length];
const fg = bg === "#FFD600" || bg === "#FFFFFF" ? "#111" : "#FFF";
const rot = ((i * 7) % 13) - 6;
return `<span style="display:inline-block;background:${bg};color:${fg};font-weight:800;padding:1px 4px;margin:1px;transform:rotate(${rot}deg);font-size:13px;">${ch}</span>`;
})
.join("");
} else {
const isSerif = style === "editorial" || style === "underline" || style === "essential";
const heroCol = style === "essential" || style === "glow" ? textCol : accCol;
const effGlow = style === "essential" ? 0 : glowRadius;
const heroShadow =
effGlow > 1
? `text-shadow: 0 0 ${effGlow}px ${heroCol}, 0 1px 3px rgba(0,0,0,0.85);`
: `text-shadow: 0 1px 3px rgba(0,0,0,0.85);`;
const fontFam = isSerif ? "Georgia, serif" : "'Segoe UI', Arial, sans-serif";
const italicCss = isSerif ? "font-style:italic;" : "";
const barHtml =
style === "underline"
? `<div style="height:2px;background:${heroCol};box-shadow:0 0 6px ${heroCol};margin:1px auto;width:85%;"></div>`
: "";
previewInner.innerHTML =
(parts.top ? `<div style="font-size:10px;font-weight:700;color:${textCol};${strokeCss}">${parts.top}</div>` : "") +
`<div style="font-family:${fontFam};${italicCss}font-weight:800;font-size:22px;color:${heroCol};${strokeCss}${heroShadow}">${parts.hero}</div>` +
barHtml +
(parts.bottom ? `<div style="font-size:10px;color:${textCol};opacity:.92;${strokeCss}">${parts.bottom}</div>` : "");
}
if (animate) {
previewInner.style.transition = "none";
previewInner.style.opacity = motion === "cut" ? "1" : "0.15";
previewInner.style.transform =
motion === "pop"
? "scale(0.68)"
: motion === "slideUp"
? "translateY(14px)"
: motion === "slideLeft" || motion === "blurWipe"
? "translateX(16px)"
: "scale(0.92)";
setTimeout(() => {
previewInner.style.transition = "transform 0.28s cubic-bezier(.2,.9,.3,1.2), opacity 0.25s ease";
previewInner.style.opacity = "1";
previewInner.style.transform = "translate(0,0) scale(1)";
}, 25);
}
}
function scheduleLiveTimelineSync() {
updateLivePreview(true);
scheduleSaveState();
const liveChk = document.getElementById("liveSync");
if (!liveChk || !liveChk.checked || !cues.length) return;
if (liveSyncTimer) clearTimeout(liveSyncTimer);
liveSyncTimer = setTimeout(() => {
if (!isRenderingTimeline) applyCaptionsToComp();
}, 1100);
}
previewStage.addEventListener("click", () => updateLivePreview(true));
[
"animStyle", "motionType", "textColor", "accentColor",
"glowIntensity", "outlineWidth", "outlineColor",
"fontSize", "heroScale", "fadeMs", "posXPct", "marginV",
].forEach((id) => {
const el = document.getElementById(id);
if (el) {
el.addEventListener("change", scheduleLiveTimelineSync);
el.addEventListener("input", () => updateLivePreview(false));
}
});
function isWordEdited(w) {
if (!w) return false;
return Boolean(
(w.sizePct && Number(w.sizePct) !== 100) ||
(w.glowPct !== undefined && w.glowPct !== "" && w.glowPct !== null) ||
(w.outlinePx !== undefined && w.outlinePx !== "" && w.outlinePx !== null) ||
(w.color && w.color !== "default") ||
(w.font && w.font !== "sans") ||
(w.anim && w.anim !== "default") ||
Number(w.dx) ||
Number(w.dy) ||
w.underline ||
w.lineBreak
);
}
function syncCueWords(c) {
const tokens = String(c.text || "").replace(/\*/g, "").trim().split(/\s+/).filter(Boolean);
if (!Array.isArray(c.words)) c.words = [];
while (c.words.length < tokens.length) {
c.words.push({
sizePct: 100, glowPct: "", outlinePx: "", color: "default",
font: "sans", anim: "default", dx: 0, dy: 0, underline: false, lineBreak: false,
});
}
if (c.words.length > tokens.length) c.words.length = tokens.length;
return tokens;
}
function makeSelect(options, currentVal, onChange) {
const s = document.createElement("select");
options.forEach(([v, lbl]) => {
const o = document.createElement("option");
o.value = v;
o.textContent = lbl;
if (String(currentVal) === String(v)) o.selected = true;
s.appendChild(o);
});
s.addEventListener("change", () => onChange(s.value));
return s;
}
function makeNumField(labelTxt, val, placeholder, min, max, step, onChange) {
const lbl = document.createElement("label");
lbl.textContent = labelTxt;
const inp = document.createElement("input");
const isOptionalGlobal = placeholder === "Global";
inp.type = isOptionalGlobal ? "text" : "number";
if (val !== undefined && val !== null && val !== "" && !Number.isNaN(val)) {
inp.value = String(val);
} else {
inp.value = "";
}
if (placeholder) inp.placeholder = placeholder;
if (!isOptionalGlobal) {
if (min !== undefined) inp.min = min;
if (max !== undefined) inp.max = max;
if (step !== undefined) inp.step = step;
}
inp.addEventListener("input", () => {
const raw = inp.value.trim();
if (isOptionalGlobal && raw === "") {
onChange("");
} else {
const n = Number(raw);
if (!Number.isNaN(n)) onChange(n);
}
});
lbl.appendChild(inp);
return lbl;
}
function renderCueDrawer(c, drawerEl) {
drawerEl.innerHTML = "";
const quickRow = document.createElement("div");
quickRow.className = "mini-btns";
[
["◀ Esq", 18],
["● Centro", 50],
["Dir ▶", 82],
].forEach(([txt, xVal]) => {
const b = document.createElement("button");
b.textContent = txt;
b.addEventListener("click", () => {
c.posXPct = xVal;
renderCueDrawer(c, drawerEl);
scheduleLiveTimelineSync();
});
quickRow.appendChild(b);
});
drawerEl.appendChild(quickRow);
const r1 = document.createElement("div");
r1.className = "row";
r1.appendChild(makeNumField("Pos X %", c.posXPct ?? "", "Global", 8, 92, 4, (v) => { c.posXPct = v; scheduleLiveTimelineSync(); }));
r1.appendChild(makeNumField("Altura Y", c.marginV ?? "", "Global", 10, 1800, 10, (v) => { c.marginV = v; scheduleLiveTimelineSync(); }));
r1.appendChild(makeNumField("Tam. %", c.scalePct ?? 100, "100", 40, 300, 10, (v) => { c.scalePct = v; scheduleLiveTimelineSync(); }));
drawerEl.appendChild(r1);
const r2 = document.createElement("div");
r2.className = "row";
r2.appendChild(makeNumField("Glow %", c.glowPct ?? "", "Global", 0, 250, 15, (v) => { c.glowPct = v; scheduleLiveTimelineSync(); }));
r2.appendChild(makeNumField("Borda px", c.outlinePx ?? "", "Global", 0, 14, 1, (v) => { c.outlinePx = v; scheduleLiveTimelineSync(); }));
drawerEl.appendChild(r2);
const rColors = document.createElement("div");
rColors.className = "row";
const cTxtLbl = document.createElement("label");
cTxtLbl.textContent = "Cor texto";
cTxtLbl.appendChild(
makeSelect(
[["default", "Global"], ["#FFFFFF", "Branco"], ["#FFE600", "Amarelo"]],
c.textColor || "default",
(v) => { c.textColor = v; scheduleLiveTimelineSync(); }
)
);
rColors.appendChild(cTxtLbl);
const cAccLbl = document.createElement("label");
cAccLbl.textContent = "Cor destaque";
cAccLbl.appendChild(
makeSelect(
[["default", "Global"], ["#FF7A00", "Laranja Viral"], ["#4DFF88", "Verde Neon"]],
c.accentColor || "default",
(v) => { c.accentColor = v; scheduleLiveTimelineSync(); }
)
);
rColors.appendChild(cAccLbl);
drawerEl.appendChild(rColors);
const tokens = syncCueWords(c);
if (!tokens.length) return;
const wTitle = document.createElement("div");
wTitle.className = "hint";
wTitle.style.marginTop = "5px";
wTitle.textContent = "Palavras individuais (clique numa palavra p/ editar só ela):";
drawerEl.appendChild(wTitle);
const chipsWrap = document.createElement("div");
chipsWrap.className = "word-chips";
tokens.forEach((tok, wIdx) => {
const chip = document.createElement("button");
chip.className =
"chip" +
(c._selectedWord === wIdx ? " active" : "") +
(isWordEdited(c.words[wIdx]) ? " edited" : "");
chip.textContent = tok + (c.words[wIdx].lineBreak ? " ↵" : "");
chip.addEventListener("click", () => {
c._selectedWord = c._selectedWord === wIdx ? -1 : wIdx;
renderCueDrawer(c, drawerEl);
});
chipsWrap.appendChild(chip);
});
drawerEl.appendChild(chipsWrap);
if (typeof c._selectedWord === "number" && c._selectedWord >= 0 && c._selectedWord < tokens.length) {
const wIdx = c._selectedWord;
const wObj = c.words[wIdx];
const wBox = document.createElement("div");
wBox.className = "word-box";
const headTxt = document.createElement("div");
headTxt.className = "time";
headTxt.textContent = `Palavra: "${tokens[wIdx]}"`;
wBox.appendChild(headTxt);
const wr1 = document.createElement("div");
wr1.className = "row";
wr1.appendChild(makeNumField("Tam. %", wObj.sizePct ?? 100, "100", 40, 380, 15, (v) => { wObj.sizePct = Number(v) || 100; scheduleLiveTimelineSync(); }));
wr1.appendChild(makeNumField("Glow %", wObj.glowPct ?? "", "Global", 0, 250, 20, (v) => { wObj.glowPct = v; scheduleLiveTimelineSync(); }));
wr1.appendChild(makeNumField("Borda px", wObj.outlinePx ?? "", "Global", 0, 14, 1, (v) => { wObj.outlinePx = v; scheduleLiveTimelineSync(); }));
wBox.appendChild(wr1);
const wr2 = document.createElement("div");
wr2.className = "row";
const colLbl = document.createElement("label");
colLbl.textContent = "Cor";
colLbl.appendChild(
makeSelect(
[["default", "Padrão"], ["#FF7A00", "Laranja Viral"], ["#4DFF88", "Verde Neon"]],
wObj.color || "default",
(v) => { wObj.color = v; scheduleLiveTimelineSync(); }
)
);
wr2.appendChild(colLbl);
const fnLbl = document.createElement("label");
fnLbl.textContent = "Fonte";
fnLbl.appendChild(
makeSelect(
[
["sans", "Sans Bold"],
["serifItalic", "Serif Itálico"],
["sansItalic", "Sans Itálico"],
["script", "Manuscrita"],
],
wObj.font || "sans",
(v) => { wObj.font = v; scheduleLiveTimelineSync(); }
)
);
wr2.appendChild(fnLbl);
const anLbl = document.createElement("label");
anLbl.textContent = "Animação";
anLbl.appendChild(
makeSelect(
[["default", "Blur + Fade"], ["pop", "Pop / Zoom"]],
wObj.anim || "default",
(v) => { wObj.anim = v; scheduleLiveTimelineSync(); }
)
);
wr2.appendChild(anLbl);
wBox.appendChild(wr2);
const wr3 = document.createElement("div");
wr3.className = "row";
wr3.appendChild(makeNumField("Mover X", wObj.dx || 0, "0", -400, 400, 6, (v) => { wObj.dx = Number(v) || 0; scheduleLiveTimelineSync(); }));
wr3.appendChild(makeNumField("Mover Y", wObj.dy || 0, "0", -400, 400, 6, (v) => { wObj.dy = Number(v) || 0; scheduleLiveTimelineSync(); }));
wBox.appendChild(wr3);
const chkRow = document.createElement("div");
chkRow.className = "chk-row";
const ulLbl = document.createElement("label");
const ulChk = document.createElement("input");
ulChk.type = "checkbox";
ulChk.checked = Boolean(wObj.underline);
ulChk.addEventListener("change", () => { wObj.underline = ulChk.checked; scheduleLiveTimelineSync(); });
ulLbl.appendChild(ulChk);
ulLbl.appendChild(document.createTextNode("Sublinhar"));
chkRow.appendChild(ulLbl);
const brLbl = document.createElement("label");
const brChk = document.createElement("input");
brChk.type = "checkbox";
brChk.checked = Boolean(wObj.lineBreak);
brChk.addEventListener("change", () => {
wObj.lineBreak = brChk.checked;
renderCueDrawer(c, drawerEl);
scheduleLiveTimelineSync();
});
brLbl.appendChild(brChk);
brLbl.appendChild(document.createTextNode("Nova linha ↵"));
chkRow.appendChild(brLbl);
const rstBtn = document.createElement("button");
rstBtn.textContent = "Resetar";
rstBtn.style.width = "auto";
rstBtn.style.fontSize = "10px";
rstBtn.addEventListener("click", () => {
c.words[wIdx] = {
sizePct: 100, glowPct: "", outlinePx: "", color: "default",
font: "sans", anim: "default", dx: 0, dy: 0, underline: false, lineBreak: false,
};
renderCueDrawer(c, drawerEl);
scheduleLiveTimelineSync();
});
chkRow.appendChild(rstBtn);
wBox.appendChild(chkRow);
drawerEl.appendChild(wBox);
}
}
function renderCues() {
cuesEl.innerHTML = "";
if (!cues.length) {
cuesEl.innerHTML = '<span class="time">Nenhuma fala encontrada.</span>';
return;
}
cues.forEach((c, idx) => {
if (!c.style) c.style = "default";
if (!c.motion) c.motion = "default";
const d = document.createElement("div");
d.className = "cue" + (idx === activePreviewCueIdx ? " selected-cue" : "");
const head = document.createElement("div");
head.className = "cue-head";
const span = document.createElement("div");
span.className = "time";
span.textContent = `▶ #${idx + 1}`;
span.title = `Ir para ${c.start.toFixed(2)}s na Composição`;
span.addEventListener("click", () => {
focusCueInPanel(idx, false);
jumpAEPlayhead(c.start + Math.min(0.25, Math.max(0.05, (c.end - c.start) * 0.35)));
});
const selStyle = makeSelect(CUE_STYLE_OPTIONS, c.style, (val) => {
cues[idx].style = val;
activePreviewCueIdx = idx;
scheduleLiveTimelineSync();
});
const selMotion = makeSelect(CUE_MOTION_OPTIONS, c.motion, (val) => {
cues[idx].motion = val;
activePreviewCueIdx = idx;
scheduleLiveTimelineSync();
});
const gearBtn = document.createElement("button");
gearBtn.className = "gear-btn";
gearBtn.title = "Posição, Glow, Contorno e Palavras desta fala";
gearBtn.textContent = "⚙";
head.appendChild(span);
head.appendChild(selStyle);
head.appendChild(selMotion);
head.appendChild(gearBtn);
const inp = document.createElement("input");
inp.type = "text";
inp.value = c.text;
const drawer = document.createElement("div");
drawer.className = "cue-drawer";
drawer.style.display = c._open ? "block" : "none";
if (c._open) renderCueDrawer(c, drawer);
inp.addEventListener("focus", () => {
activePreviewCueIdx = idx;
cuesEl.querySelectorAll(".cue").forEach((el, i) => el.classList.toggle("selected-cue", i === idx));
updateLivePreview(false);
jumpAEPlayhead(c.start + Math.min(0.25, Math.max(0.05, (c.end - c.start) * 0.35)));
});
inp.addEventListener("input", () => {
cues[idx].text = inp.value;
activePreviewCueIdx = idx;
if (c._open) renderCueDrawer(c, drawer);
scheduleLiveTimelineSync();
});
gearBtn.addEventListener("click", () => {
activePreviewCueIdx = idx;
c._autoOpened = false;
c._open = !c._open;
drawer.style.display = c._open ? "block" : "none";
if (c._open) renderCueDrawer(c, drawer);
cuesEl.querySelectorAll(".cue").forEach((el, i) => el.classList.toggle("selected-cue", i === idx));
updateLivePreview(false);
jumpAEPlayhead(c.start + Math.min(0.25, Math.max(0.05, (c.end - c.start) * 0.35)));
});
d.appendChild(head);
d.appendChild(inp);
d.appendChild(drawer);
cuesEl.appendChild(d);
});
updateLivePreview(false);
}
async function checkConnections() {
const lines = [];
let st = null;
try {
st = await evalAE("aeGetStatus");
if (!st || !st.ok) {
lines.push("After Effects: erro (" + ((st && st.error) || "sem resposta") + ")");
} else if (!st.hasComp) {
lines.push(`After Effects: conectado (${st.projectName}) — crie ou abra uma Composição.`);
} else {
syncCompDimensions(st);
lines.push(`After Effects: OK (${st.projectName} / ${st.compName} • ${st.width}x${st.height} @ ${Math.round(st.fps)}fps)`);
}
} catch (e) {
lines.push("After Effects: " + e.message);
}
let helperOk = false;
try {
const h = await callHelper("/health", "GET", null, true);
lines.push(`Transcrição local: OK (${h.model})`);
helperOk = true;
} catch (_) {
lines.push("Transcrição local: offline -> clique em 'Ligar Auxiliar'");
}
setStatus(lines.join("\n"));
updateLivePreview(false);
if (helperOk && st && st.ok && st.hasComp && !cues.length) {
await tryRestoreCompState(st);
}
}
document.getElementById("check").addEventListener("click", checkConnections);
document.getElementById("startHelper").addEventListener("click", startHelperFromPlugin);
async function runTranscription(payload, label) {
setStatus(`Transcrevendo ${label} localmente com Whisper...\nIsso leva alguns segundos.`);
const language = document.getElementById("lang").value;
const maxChars = parseInt(document.getElementById("maxChars").value, 10) || 24;
const res = await callHelper("/transcribe", "POST", { ...payload, language, maxChars });
cues = res.cues || [];
activePreviewCueIdx = 0;
lastSourcePath = payload.path;
renderCues();
scheduleSaveState();
setStatus(`Transcrição concluída: ${cues.length} falas.\nEscolha o Visual + Animação e clique em 3. Aplicar na Composição!`);
}
document.getElementById("transcribeSeq").addEventListener("click", async () => {
try {
const info = await evalAE("aeFindActiveCompMedia");
if (!info || !info.ok) {
setStatus((info && info.error) || "Abra uma composição no After Effects primeiro.");
return;
}
if (!info.found || !info.mediaPath) {
setStatus(`Não encontrei camada de vídeo/áudio na composição "${info.compName || ""}".\nUse o botão 1B para escolher o vídeo no PC.`);
return;
}
syncCompDimensions({ hasComp: true, width: info.width, height: info.height, fps: info.fps });
await runTranscription(
{
path: info.mediaPath,
trimStart: info.trimStart || 0,
trimDuration: info.trimDuration || 0,
timelineOffset: info.timelineOffset || 0,
},
`camada "${info.layerName}" da composição "${info.compName}"`
);
} catch (e) {
setStatus("Erro ao transcrever composição: " + e.message);
}
});
document.getElementById("transcribeFile").addEventListener("click", async () => {
try {
const picked = await evalAE("aePickMediaFile");
if (!picked || !picked.ok || picked.cancelled || !picked.path) return;
await runTranscription({ path: picked.path }, picked.name || "arquivo");
} catch (e) {
setStatus("Erro ao escolher arquivo: " + e.message);
}
});
document.getElementById("loadSrt").addEventListener("click", async () => {
try {
const picked = await evalAE("aePickSrtFile");
if (!picked || !picked.ok || picked.cancelled || !picked.path) return;
if (!nodeRequire) throw new Error("Módulo fs indisponível no CEP.");
const fs = nodeRequire("fs");
const content = fs.readFileSync(picked.path, "utf8");
cues = parseSrt(content);
activePreviewCueIdx = 0;
lastSourcePath = picked.path;
renderCues();
scheduleSaveState();
setStatus(`${cues.length} legendas carregadas de ${picked.name}.`);
} catch (e) {
setStatus("Erro ao ler SRT: " + e.message);
}
});
async function applyCaptionsToComp() {
if (isRenderingTimeline) return;
isRenderingTimeline = true;
try {
if (!cues.length) {
setStatus("Transcreva um vídeo ou carregue um .srt primeiro.");
return;
}
let st = null;
try {
st = await evalAE("aeGetStatus");
if (st && st.ok && st.hasComp) {
syncCompDimensions(st);
}
} catch (_) {}
const width = parseInt(document.getElementById("seqW").value, 10) || 1080;
const height = parseInt(document.getElementById("seqH").value, 10) || 1920;
const fps = Math.max(12, Math.min(60, Number(activeCompFps) || 30));
const fadeMs = parseInt(document.getElementById("fadeMs").value, 10) ?? 200;
const fontSize = parseInt(document.getElementById("fontSize").value, 10) || 30;
const heroScale = parseInt(document.getElementById("heroScale").value, 10) || 220;
const glowIntensity = parseInt(document.getElementById("glowIntensity").value, 10) ?? 100;
const outlineWidth = parseInt(document.getElementById("outlineWidth").value, 10) ?? 0;
const outlineColor = document.getElementById("outlineColor").value || "#000000";
const posXPct = parseInt(document.getElementById("posXPct").value, 10) || 50;
const marginV = parseInt(document.getElementById("marginV").value, 10) || 150;
const textColor = document.getElementById("textColor").value;
const accentColor = document.getElementById("accentColor").value || "#FF7A00";
const animStyle = document.getElementById("animStyle").value || "editorial";
const motionType = document.getElementById("motionType").value || "auto";
const sliceChk = document.getElementById("sliceByPhrase");
const sliceByPhrase = Boolean(sliceChk && sliceChk.checked);
const cleanCues = cues.map((c) => ({
start: c.start,
end: c.end,
text: c.text,
style: c.style,
motion: c.motion,
textColor: c.textColor,
accentColor: c.accentColor,
posXPct: c.posXPct,
marginV: c.marginV,
scalePct: c.scalePct,
glowPct: c.glowPct,
outlinePx: c.outlinePx,
words: c.words,
}));
setStatus(
sliceByPhrase
? `Renderizando e picotando ${cleanCues.length} camadas (${animStyle})...`
: `Renderizando camada única transparente (${animStyle} + ${motionType})...`
);
const rendered = await callHelper("/render-fade", "POST", {
cues: cleanCues,
width,
height,
fps,
fadeMs,
fontSize,
heroScale,
glowIntensity,
outlineWidth,
outlineColor,
posXPct,
marginV,
textColor,
accentColor,
animStyle,
motionType,
sliceByPhrase,
sourcePath: lastSourcePath || (st && st.compName) || "composicao_ae",
});
const useSliced = sliceByPhrase && Array.isArray(rendered.clips) && rendered.clips.length > 0;
const applied = await evalAE("aeApplyCaptions", {
useSliced,
movPath: rendered.movPath,
clips: rendered.clips || [],
});
if (!applied || !applied.ok) {
setStatus("Arquivos gerados, mas não inseridos na composição:\n" + ((applied && applied.error) || "Abra uma composição no After Effects."));
return;
}
await persistCurrentStateNow();
setStatus(
useSliced
? `Pronto! ${applied.addedCount} camadas por frase inseridas na composição "${applied.compName}"!`
: `Pronto! ${rendered.count} legendas aplicadas em camada única na composição "${applied.compName}"!`
);
} catch (e) {
setStatus("Erro ao gerar legendas no After Effects: " + e.message);
} finally {
isRenderingTimeline = false;
}
}
document.getElementById("applyFade").addEventListener("click", applyCaptionsToComp);
checkConnections();