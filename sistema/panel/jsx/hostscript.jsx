/* Ponte ExtendScript (ES3) para Adobe After Effects - Animated Captions */
if (typeof $.global.__animCapLastCompId === "undefined") {
$.global.__animCapLastCompId = -1;
}
function acEscapeStr(s) {
var str = String(s === null || s === undefined ? "" : s);
var out = '"';
for (var i = 0; i < str.length; i++) {
var ch = str.charAt(i);
var code = str.charCodeAt(i);
if (ch === '"') out += '\\"';
else if (ch === "\\") out += "\\\\";
else if (ch === "\b") out += "\\b";
else if (ch === "\f") out += "\\f";
else if (ch === "\n") out += "\\n";
else if (ch === "\r") out += "\\r";
else if (ch === "\t") out += "\\t";
else if (code < 32) {
var hex = code.toString(16);
while (hex.length < 4) hex = "0" + hex;
out += "\\u" + hex;
} else {
out += ch;
}
}
return out + '"';
}
function acJsonStringify(v) {
if (v === null || v === undefined) return "null";
var t = typeof v;
if (t === "boolean") return v ? "true" : "false";
if (t === "number") return isFinite(v) ? String(v) : "null";
if (t === "string") return acEscapeStr(v);
if (v instanceof Array) {
var arr = [];
for (var i = 0; i < v.length; i++) {
arr.push(acJsonStringify(v[i]));
}
return "[" + arr.join(",") + "]";
}
if (t === "object") {
var pairs = [];
for (var k in v) {
if (v.hasOwnProperty(k) && v[k] !== undefined && typeof v[k] !== "function") {
pairs.push(acEscapeStr(k) + ":" + acJsonStringify(v[k]));
}
}
return "{" + pairs.join(",") + "}";
}
return "null";
}
function acJsonParse(jsonStr) {
if (!jsonStr) return {};
if (typeof JSON !== "undefined" && JSON && typeof JSON.parse === "function") {
return JSON.parse(jsonStr);
}
return eval("(" + jsonStr + ")");
}
function acGetProjectName() {
if (!app || !app.project) return "Sem_Projeto";
try {
if (app.project.file) {
var nm = app.project.file.displayName || app.project.file.name || "Projeto_AE";
return String(nm).replace(/\.aepx?$/i, "");
}
} catch (e) {}
return "Projeto_AE";
}
function acGetActiveComp() {
if (!app || !app.project) return null;
try {
var act = app.project.activeItem;
if (act && (act instanceof CompItem)) {
$.global.__animCapLastCompId = act.id;
return act;
}
} catch (e) {}
if ($.global.__animCapLastCompId > 0) {
try {
var prev = app.project.itemByID($.global.__animCapLastCompId);
if (prev && (prev instanceof CompItem)) {
return prev;
}
} catch (e2) {}
}
var firstComp = null;
try {
for (var i = 1; i <= app.project.numItems; i++) {
var it = app.project.item(i);
if (it && (it instanceof CompItem)) {
firstComp = it;
break;
}
}
} catch (e3) {}
if (firstComp) {
$.global.__animCapLastCompId = firstComp.id;
}
return firstComp;
}
function acIsCaptionName(nameStr) {
var s = String(nameStr || "");
return (s.indexOf("_legfade_") >= 0) || (s.indexOf("_legendas_fade_") >= 0);
}
function acIsCaptionLayer(lyr) {
if (!lyr) return false;
var cmt = "";
try { cmt = String(lyr.comment || ""); } catch (e) {}
if (cmt.indexOf("ANIMCAP_LAYER") === 0) return true;
if (acIsCaptionName(lyr.name)) return true;
try {
if (lyr.source && acIsCaptionName(lyr.source.name)) return true;
} catch (e2) {}
return false;
}
function acExtractCueIndex(lyr) {
if (!lyr) return -1;
try {
var cmt = String(lyr.comment || "");
if (cmt.indexOf("ANIMCAP_LAYER:") === 0) {
var raw = cmt.substring("ANIMCAP_LAYER:".length);
if (raw !== "ALL") {
var n = parseInt(raw, 10);
if (!isNaN(n) && n >= 0) return n;
}
}
} catch (e) {}
var nm = String(lyr.name || "");
var m = nm.match(/^(\d+)_.*_legfade_/i);
if (m && m[1]) {
var idx = parseInt(m[1], 10) - 1;
if (!isNaN(idx) && idx >= 0) return idx;
}
return -1;
}
function acFindCompMediaLayer(comp) {
if (!comp) return null;
try {
var sel = comp.selectedLayers;
if (sel && sel.length > 0) {
for (var s = 0; s < sel.length; s++) {
var sl = sel[s];
if (acIsCaptionLayer(sl)) continue;
if (sl && sl.source && (sl.source instanceof FootageItem) && sl.source.file && sl.source.file.exists) {
var fp = sl.source.file.fsName;
if (!acIsCaptionName(fp) && !/\.srt$/i.test(fp)) {
return sl;
}
}
}
}
} catch (e) {}
var fallbackLayer = null;
for (var i = 1; i <= comp.numLayers; i++) {
var lyr = comp.layer(i);
if (!lyr || acIsCaptionLayer(lyr)) continue;
try {
if (lyr.source && (lyr.source instanceof FootageItem) && lyr.source.file && lyr.source.file.exists) {
var fpath = lyr.source.file.fsName;
if (acIsCaptionName(fpath) || /\.srt$/i.test(fpath)) continue;
if (lyr.hasAudio && lyr.audioEnabled) {
return lyr;
}
if (!fallbackLayer) fallbackLayer = lyr;
}
} catch (e2) {}
}
return fallbackLayer;
}
function aeGetStatus() {
try {
if (!app || !app.project) {
return acJsonStringify({ ok: false, error: "After Effects não inicializado." });
}
var projectName = acGetProjectName();
var comp = acGetActiveComp();
if (!comp) {
return acJsonStringify({
ok: true,
hasProject: true,
projectName: projectName,
hasComp: false
});
}
var selectedCueIdx = -1;
var selectedStartSec = -1;
var hasCaptionSelected = false;
try {
var sel = comp.selectedLayers;
if (sel && sel.length > 0) {
for (var i = 0; i < sel.length; i++) {
if (acIsCaptionLayer(sel[i])) {
hasCaptionSelected = true;
selectedCueIdx = acExtractCueIndex(sel[i]);
selectedStartSec = Number(sel[i].inPoint);
break;
}
}
}
} catch (e) {}
var mediaPath = "";
var mediaLyr = acFindCompMediaLayer(comp);
if (mediaLyr && mediaLyr.source && mediaLyr.source.file) {
mediaPath = mediaLyr.source.file.fsName;
}
return acJsonStringify({
ok: true,
hasProject: true,
projectName: projectName,
hasComp: true,
compId: comp.id,
compName: comp.name,
width: Math.round(comp.width),
height: Math.round(comp.height),
fps: Number(comp.frameRate) || 30,
duration: Number(comp.duration) || 0,
hasCaptionSelected: hasCaptionSelected,
selectedCueIdx: selectedCueIdx,
selectedStartSec: selectedStartSec,
mediaPath: mediaPath
});
} catch (err) {
return acJsonStringify({ ok: false, error: String(err.message || err) });
}
}
function aeFindActiveCompMedia() {
try {
var comp = acGetActiveComp();
if (!comp) {
return acJsonStringify({ ok: false, error: "Crie ou abra uma Composição no After Effects primeiro." });
}
var lyr = acFindCompMediaLayer(comp);
if (lyr && lyr.source && lyr.source.file) {
var inPt = Math.max(0, Number(lyr.inPoint) || 0);
var outPt = Number(lyr.outPoint) || Number(comp.duration) || 0;
var stPt = Number(lyr.startTime) || 0;
var trimStart = Math.max(0, inPt - stPt);
var trimDuration = outPt > inPt ? (outPt - inPt) : 0;
return acJsonStringify({
ok: true,
found: true,
mediaPath: lyr.source.file.fsName,
layerName: lyr.name,
compName: comp.name,
width: Math.round(comp.width),
height: Math.round(comp.height),
fps: Number(comp.frameRate) || 30,
trimStart: Number(trimStart.toFixed(3)),
trimDuration: Number(trimDuration.toFixed(3)),
timelineOffset: Number(inPt.toFixed(3))
});
}
for (var i = 1; i <= app.project.numItems; i++) {
var it = app.project.item(i);
if (it && (it instanceof FootageItem) && it.file && it.file.exists) {
var fp = it.file.fsName;
if (!acIsCaptionName(fp) && !/\.(srt|txt|png|jpg|jpeg|psd|ai)$/i.test(fp)) {
return acJsonStringify({
ok: true,
found: true,
mediaPath: fp,
layerName: it.name,
compName: comp.name,
width: Math.round(comp.width),
height: Math.round(comp.height),
fps: Number(comp.frameRate) || 30,
trimStart: 0,
trimDuration: 0,
timelineOffset: 0
});
}
}
}
return acJsonStringify({ ok: true, found: false, compName: comp.name });
} catch (err) {
return acJsonStringify({ ok: false, error: String(err.message || err) });
}
}
function aePickMediaFile() {
try {
var f = File.openDialog("Escolha o vídeo ou áudio para transcrever");
if (!f) return acJsonStringify({ ok: true, cancelled: true });
return acJsonStringify({
ok: true,
cancelled: false,
path: f.fsName,
name: f.displayName || f.name
});
} catch (err) {
return acJsonStringify({ ok: false, error: String(err.message || err) });
}
}
function aePickSrtFile() {
try {
var f = File.openDialog("Escolha o arquivo de legenda .srt");
if (!f) return acJsonStringify({ ok: true, cancelled: true });
return acJsonStringify({
ok: true,
cancelled: false,
path: f.fsName,
name: f.displayName || f.name
});
} catch (err) {
return acJsonStringify({ ok: false, error: String(err.message || err) });
}
}
function aeJumpPlayhead(jsonStr) {
try {
var opts = acJsonParse(jsonStr);
var comp = acGetActiveComp();
if (!comp) return acJsonStringify({ ok: false });
var t = Math.max(0, Number(opts.sec) || 0);
if (comp.duration > 0 && t > comp.duration) t = Math.max(0, comp.duration - 0.04);
comp.time = t;
return acJsonStringify({ ok: true });
} catch (err) {
return acJsonStringify({ ok: false, error: String(err.message || err) });
}
}
function aeReconstructCues() {
try {
var comp = acGetActiveComp();
if (!comp) return acJsonStringify({ ok: true, cues: [] });
var matches = [];
for (var i = 1; i <= comp.numLayers; i++) {
var lyr = comp.layer(i);
if (!acIsCaptionLayer(lyr)) continue;
var nm = String(lyr.name || "");
var m = nm.match(/^(\d+)_(.*?)_legfade_/i);
if (m) {
var s0 = Math.max(0, Number(lyr.inPoint) || 0);
var s1 = Math.max(s0 + 0.2, Number(lyr.outPoint) || (s0 + 1));
matches.push({
idx: parseInt(m[1], 10),
start: Number(s0.toFixed(2)),
end: Number(s1.toFixed(2)),
text: String(m[2]).replace(/_/g, " ")
});
}
}
matches.sort(function (a, b) { return a.idx - b.idx; });
var out = [];
for (var j = 0; j < matches.length; j++) {
out.push({ start: matches[j].start, end: matches[j].end, text: matches[j].text });
}
return acJsonStringify({ ok: true, cues: out });
} catch (err) {
return acJsonStringify({ ok: false, cues: [], error: String(err.message || err) });
}
}
function aeGetOrCreateCaptionsFolder() {
var folderName = "Legendas Animadas";
for (var i = 1; i <= app.project.numItems; i++) {
var it = app.project.item(i);
if ((it instanceof FolderItem) && it.name === folderName) {
return it;
}
}
return app.project.items.addFolder(folderName);
}
function aeApplyCaptions(jsonStr) {
var undoOpened = false;
try {
var payload = acJsonParse(jsonStr);
var comp = acGetActiveComp();
if (!comp) {
return acJsonStringify({
ok: false,
error: "Abra ou clique em uma Composição no After Effects primeiro."
});
}
app.beginUndoGroup("Aplicar Legendas Animadas");
undoOpened = true;
var folder = aeGetOrCreateCaptionsFolder();
var cx = comp.width / 2;
var cy = comp.height / 2;
var savedTransforms = {};
var wasSelectedCueIdx = -1;
for (var li = comp.numLayers; li >= 1; li--) {
var oldLyr = comp.layer(li);
if (!acIsCaptionLayer(oldLyr)) continue;
var cIdx = acExtractCueIndex(oldLyr);
if (oldLyr.selected && cIdx >= 0) wasSelectedCueIdx = cIdx;
if (cIdx >= 0) {
try {
var tr = oldLyr.property("ADBE Transform Group");
var p = tr.property("ADBE Position").value;
var s = tr.property("ADBE Scale").value;
var r = tr.property("ADBE Rotate Z").value;
var o = tr.property("ADBE Opacity").value;
savedTransforms[String(cIdx)] = {
dx: p[0] - cx,
dy: p[1] - cy,
sx: s[0],
sy: s[1],
rot: r,
op: o
};
} catch (eT) {}
}
oldLyr.remove();
}
for (var fi = folder.numItems; fi >= 1; fi--) {
try {
var fit = folder.item(fi);
if ((fit instanceof FootageItem) && acIsCaptionName(fit.name)) {
if (!fit.usedIn || fit.usedIn.length === 0) {
fit.remove();
}
}
} catch (eClean) {}
}
var addedCount = 0;
if (payload.useSliced && payload.clips && payload.clips.length > 0) {
for (var k = payload.clips.length - 1; k >= 0; k--) {
var cl = payload.clips[k];
var clipFile = new File(cl.movPath);
if (!clipFile.exists) continue;
var io = new ImportOptions(clipFile);
var ftg = app.project.importFile(io);
ftg.parentFolder = folder;
try {
if (ftg.mainSource && ftg.mainSource.hasAlpha) {
ftg.mainSource.alphaMode = AlphaMode.STRAIGHT;
}
} catch (eAlpha) {}
var newLyr = comp.layers.add(ftg);
newLyr.startTime = Number(cl.start) || 0;
newLyr.comment = "ANIMCAP_LAYER:" + cl.cueIndex;
newLyr.label = 11; // Laranja na timeline do After Effects
newLyr.selected = (wasSelectedCueIdx >= 0 && cl.cueIndex === wasSelectedCueIdx);
var prevT = savedTransforms[String(cl.cueIndex)];
if (prevT) {
try {
var ntr = newLyr.property("ADBE Transform Group");
if (Math.abs(prevT.dx) > 0.5 || Math.abs(prevT.dy) > 0.5) {
ntr.property("ADBE Position").setValue([cx + prevT.dx, cy + prevT.dy]);
}
if (Math.abs(prevT.sx - 100) > 0.5 || Math.abs(prevT.sy - 100) > 0.5) {
ntr.property("ADBE Scale").setValue([prevT.sx, prevT.sy]);
}
if (Math.abs(prevT.rot) > 0.05) {
ntr.property("ADBE Rotate Z").setValue(prevT.rot);
}
if (Math.abs(prevT.op - 100) > 0.5) {
ntr.property("ADBE Opacity").setValue(prevT.op);
}
} catch (eApplyT) {}
}
addedCount++;
}
} else {
var fullFile = new File(payload.movPath);
if (!fullFile.exists) {
app.endUndoGroup();
undoOpened = false;
return acJsonStringify({ ok: false, error: "Arquivo renderizado não encontrado: " + payload.movPath });
}
var ioFull = new ImportOptions(fullFile);
var ftgFull = app.project.importFile(ioFull);
ftgFull.parentFolder = folder;
try {
if (ftgFull.mainSource && ftgFull.mainSource.hasAlpha) {
ftgFull.mainSource.alphaMode = AlphaMode.STRAIGHT;
}
} catch (eAlpha2) {}
var singleLyr = comp.layers.add(ftgFull);
singleLyr.startTime = 0;
singleLyr.comment = "ANIMCAP_LAYER:ALL";
singleLyr.label = 11;
addedCount = 1;
}
app.endUndoGroup();
undoOpened = false;
return acJsonStringify({
ok: true,
compName: comp.name,
addedCount: addedCount
});
} catch (err) {
if (undoOpened) {
try { app.endUndoGroup(); } catch (eEnd) {}
}
return acJsonStringify({ ok: false, error: String(err.message || err) });
}
}