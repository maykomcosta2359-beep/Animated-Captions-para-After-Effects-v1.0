function fmtAssTime(sec) {
const cs = Math.max(0, Math.round(sec * 100));
const h = Math.floor(cs / 360000);
const m = String(Math.floor((cs % 360000) / 6000)).padStart(2, "0");
const s = String(Math.floor((cs % 6000) / 100)).padStart(2, "0");
const r = String(cs % 100).padStart(2, "0");
return `${h}:${m}:${s}.${r}`;
}
function hexToAssBgr(hex) {
const clean = String(hex || "#FFFFFF").replace("#", "").trim().padEnd(6, "F");
const r = clean.slice(0, 2);
const g = clean.slice(2, 4);
const b = clean.slice(4, 6);
return `&H${b}${g}${r}&`.toUpperCase();
}
function hexToStyleColor(hex, alphaHex = "00") {
const clean = String(hex || "#FFFFFF").replace("#", "").trim().padEnd(6, "F");
const r = clean.slice(0, 2);
const g = clean.slice(2, 4);
const b = clean.slice(4, 6);
return `&H${alphaHex}${b}${g}${r}`.toUpperCase();
}
function calcGlowParams(glowPct, fs) {
const g = Math.max(0, Math.min(250, Number(glowPct) || 0));
if (g <= 2) return null;
const norm = Math.min(1, g / 100);
const boost = Math.max(0, (g - 100) / 100);
const alphaInner = Math.max(0x22, Math.min(0xEC, Math.round(0xDC - norm * 0x68 - boost * 0x34)));
const alphaHex = alphaInner.toString(16).padStart(2, "0").toUpperCase();
const blur = Math.max(3, Math.round(fs * (0.08 + norm * 0.085 + boost * 0.1)));
const bord = Math.max(2, Math.round(fs * (0.045 + norm * 0.05 + boost * 0.055)));
return { alphaHex, blur, bord, doubleHalo: g >= 130 };
}
function emitGlowLayers(events, { t0, t1, an, fontTag, fs, colorBgr, glowColorBgr, glowPct, posOrMoveTag, animTag, text }) {
const gp = calcGlowParams(glowPct, fs);
if (!gp) return;
const glowAnim = String(animTag || "").replace(/\\blur\d+(\.\d+)?/g, "");
const gc = glowColorBgr || colorBgr;
events.push(
`Dialogue: 1,${fmtAssTime(t0)},${fmtAssTime(t1)},Clean,,0,0,0,,` +
`{\\an${an}${fontTag}\\fs${fs}\\1c${gc}\\3c${gc}\\1a&H${gp.alphaHex}&\\3a&H${gp.alphaHex}&\\bord${gp.bord}\\blur${gp.blur}\\shad0${posOrMoveTag}${glowAnim}}${text}`
);
if (gp.doubleHalo) {
const outerBlur = Math.round(gp.blur * 1.85);
const outerBord = Math.round(gp.bord * 1.55);
events.push(
`Dialogue: 0,${fmtAssTime(t0)},${fmtAssTime(t1)},Clean,,0,0,0,,` +
`{\\an${an}${fontTag}\\fs${fs}\\1c${gc}\\3c${gc}\\1a&HA8&\\3a&HA0&\\bord${outerBord}\\blur${outerBlur}\\shad0${posOrMoveTag}${glowAnim}}${text}`
);
}
}
function buildOutlineTag(outlinePx, outlineColorBgr, shadowPx = 2) {
const b = Math.max(0, Number(outlinePx) || 0);
if (b > 0) {
return `\\bord${b}\\3c${outlineColorBgr || "&H000000&"}\\3a&H00&\\shad${shadowPx}\\4c&H000000&\\4a&H85&`;
}
return `\\bord0\\shad${shadowPx}\\4c&H000000&\\4a&H85&`;
}
function buildLineMotion(motion, { x, y, an, fs, height, fIn, fOut, isHero }) {
const m = motion || "auto";
const slideY = Math.max(14, Math.round(height * 0.032));
const slideX = Math.max(20, Math.round(fs * 0.9));
if (m === "cut") {
return { posOrMove: `\\pos(${x},${y})`, anim: `\\fad(0,0)`, charMode: null };
}
if (m === "fade") {
return { posOrMove: `\\pos(${x},${y})`, anim: `\\fad(${fIn},${fOut})`, charMode: null };
}
if (m === "pop" || m === "zoom") {
const over = isHero ? 107 : 104;
return {
posOrMove: `\\pos(${x},${y})`,
anim: `\\fad(${Math.min(110, fIn)},${fOut})\\fscx70\\fscy70\\t(0,155,\\fscx${over}\\fscy${over})\\t(155,245,\\fscx100\\fscy100)`,
charMode: null,
};
}
if (m === "slideUp") {
const dur = Math.max(90, fIn || 180);
return {
posOrMove: `\\move(${x},${y + slideY},${x},${y},0,${dur})`,
anim: `\\fad(${fIn},${fOut})`,
charMode: null,
};
}
if (m === "slideLeft") {
const dur = Math.max(90, fIn || 180);
return {
posOrMove: `\\move(${x + slideX},${y},${x},${y},0,${dur})`,
anim: `\\fad(${fIn},${fOut})`,
charMode: null,
};
}
if (m === "blur" || m === "blurFade") {
const dur = Math.max(110, fIn || 180);
const popExtra = isHero ? `\\fscx88\\fscy88\\t(0,${dur},\\blur0\\fscx100\\fscy100)` : `\\t(0,${dur},\\blur0)`;
return {
posOrMove: `\\pos(${x},${y})`,
anim: `\\fad(${fIn},${fOut})\\blur9${popExtra}`,
charMode: null,
};
}
if (m === "blurWipe") {
return { posOrMove: `\\pos(${x},${y})`, anim: `\\fad(${fIn},${fOut})`, charMode: "blurWipe" };
}
if (m === "staggerChars") {
return {
posOrMove: `\\pos(${x},${y})`,
anim: `\\fad(${Math.min(130, fIn)},${fOut})\\blur6\\t(0,160,\\blur0)`,
charMode: isHero ? "staggerChars" : null,
};
}
if (m === "typewriter") {
return { posOrMove: `\\pos(${x},${y})`, anim: `\\fad(0,${fOut})`, charMode: "typewriter" };
}
return null;
}
function emitStyledLine(events, {
layer = 3, t0, t1, x, y, an = 5, fontTag, isItalicSerif = false,
fs, colorBgr, glowColorBgr, glowPct, outlineTag, motion, height, fIn, fOut, isHero = false,
autoPosOrMove, autoAnim, text,
}) {
if (!text) return;
const mv = buildLineMotion(motion, { x, y, an, fs, height, fIn, fOut, isHero });
const charMode = mv && mv.charMode;
const estW = estimateWordWidth(text, fs, isItalicSerif);
const centerForChars = an === 4 || an === 1 ? Math.round(x + estW / 2) : an === 6 || an === 3 ? Math.round(x - estW / 2) : x;
if (charMode === "staggerChars") {
emitStaggeredChars(events, {
word: text, wx: centerForChars, wy: y, t0, t1, fs, fontTag,
colorBgr, outlineTag, glowPct, fadeOutMs: fOut,
});
return;
}
if (charMode === "blurWipe") {
emitBlurWipeChars(events, {
word: text, wx: centerForChars, wy: y, t0, t1, fs, fontTag,
colorBgr, outlineTag, glowPct, fadeOutMs: fOut,
});
return;
}
if (charMode === "typewriter" && text.length > 1) {
const chars = Array.from(text);
const typeDur = Math.min(Math.max(0.12, (t1 - t0) * 0.65), chars.length * 0.042);
const step = typeDur / chars.length;
for (let i = 0; i < chars.length; i++) {
const s0 = t0 + i * step;
const isLast = i === chars.length - 1;
const s1 = isLast ? t1 : t0 + (i + 1) * step;
const part = chars.slice(0, i + 1).join("");
const anim = isLast ? `\\fad(0,${fOut})` : "";
if (isLast && glowPct > 2) {
emitGlowLayers(events, {
t0: s0, t1: s1, an, fontTag, fs, colorBgr, glowColorBgr: glowColorBgr || colorBgr,
glowPct, posOrMoveTag: `\\pos(${x},${y})`, animTag: anim, text: part,
});
}
events.push(
`Dialogue: ${layer},${fmtAssTime(s0)},${fmtAssTime(s1)},Clean,,0,0,0,,` +
`{\\an${an}${fontTag}\\fs${fs}\\1c${colorBgr}${outlineTag}\\pos(${x},${y})${anim}}${part}`
);
}
return;
}
const posOrMoveTag = mv ? mv.posOrMove : autoPosOrMove;
const animTag = mv ? mv.anim : autoAnim;
emitGlowLayers(events, {
t0, t1, an, fontTag, fs, colorBgr, glowColorBgr: glowColorBgr || colorBgr,
glowPct, posOrMoveTag, animTag, text,
});
events.push(
`Dialogue: ${layer},${fmtAssTime(t0)},${fmtAssTime(t1)},Clean,,0,0,0,,` +
`{\\an${an}${fontTag}\\fs${fs}\\1c${colorBgr}${outlineTag}${posOrMoveTag}${animTag}}${text}`
);
}
function emitUnderlineBar(events, { t0, t1, cx, yBottom, barW, barH, colorBgr, glowPct, fadeOutMs }) {
const xLeft = Math.round(cx - barW / 2);
const w = Math.max(12, Math.round(barW));
const h = Math.max(3, Math.round(barH));
const gp = calcGlowParams(glowPct, barH * 8);
if (gp) {
events.push(
`Dialogue: 1,${fmtAssTime(t0)},${fmtAssTime(t1)},Clean,,0,0,0,,` +
`{\\an4\\pos(${xLeft},${yBottom})\\1c${colorBgr}\\3c${colorBgr}\\1a&H78&\\3a&H80&\\bord${Math.max(3, h)}\\blur${Math.max(5, h * 2)}\\shad0\\fad(60,${fadeOutMs})\\fscx0\\fscy100\\t(0,240,\\fscx100)\\p1}m 0 0 l ${w} 0 l ${w} ${h} l 0 ${h}{\\p0}`
);
}
events.push(
`Dialogue: 3,${fmtAssTime(t0)},${fmtAssTime(t1)},Clean,,0,0,0,,` +
`{\\an4\\pos(${xLeft},${yBottom})\\1c${colorBgr}\\bord0\\shad0\\fad(60,${fadeOutMs})\\fscx0\\fscy100\\t(0,240,\\fscx100)\\p1}m 0 0 l ${w} 0 l ${w} ${h} l 0 ${h}{\\p0}`
);
}
function cleanAssText(str) {
return String(str || "")
.replace(/\\/g, "")
.replace(/[{}]/g, "")
.trim();
}
const STOPWORDS = new Set([
"a", "o", "as", "os", "um", "uma", "de", "do", "da", "dos", "das", "em", "no", "na",
"nos", "nas", "por", "para", "com", "sem", "que", "e", "ou", "se", "mas", "mais",
"como", "eu", "tu", "ele", "ela", "nós", "você", "isso", "esse", "essa", "este",
"esta", "já", "só", "ao", "aos", "à", "às", "é", "foi", "ser", "ter", "vai", "vou"
]);
function splitViralParts(raw) {
const text = cleanAssText(raw).replace(/\s+/g, " ");
if (!text) return { top: "", hero: "", bottom: "" };
const starMatch = text.match(/^(.*?)\*(.+?)\*(.*)$/);
if (starMatch) {
return {
top: starMatch[1].trim(),
hero: starMatch[2].trim(),
bottom: starMatch[3].trim(),
};
}
const words = text.split(" ");
if (words.length === 1) return { top: "", hero: words[0], bottom: "" };
if (words.length === 2) return { top: words[0], hero: words[1], bottom: "" };
if (words.length === 3) {
const len1 = words[1].replace(/[.,!?]/g, "").length;
const len2 = words[2].replace(/[.,!?]/g, "").length;
if (len2 >= len1 && !STOPWORDS.has(words[2].toLowerCase())) {
return { top: `${words[0]} ${words[1]}`, hero: words[2], bottom: "" };
}
return { top: words[0], hero: words[1], bottom: words[2] };
}
let bestIdx = Math.floor(words.length / 2);
let bestScore = -999;
for (let i = 1; i < words.length; i++) {
const cleanW = words[i].replace(/[.,!?;:]/g, "").toLowerCase();
let score = cleanW.length * 2;
if (STOPWORDS.has(cleanW)) score -= 10;
const centerDist = Math.abs(i - words.length * 0.55);
score -= centerDist * 2.2;
if (score > bestScore) {
bestScore = score;
bestIdx = i;
}
}
let heroStart = bestIdx;
let heroEnd = bestIdx;
if (words[bestIdx].length <= 5 && bestIdx + 1 < words.length && (words[bestIdx].length + words[bestIdx + 1].length) <= 13) {
heroEnd = bestIdx + 1;
} else if (STOPWORDS.has(words[bestIdx - 1].toLowerCase()) && bestIdx > 1 && words[bestIdx].length <= 8) {
heroStart = bestIdx - 1;
}
return {
top: words.slice(0, heroStart).join(" "),
hero: words.slice(heroStart, heroEnd + 1).join(" "),
bottom: words.slice(heroEnd + 1).join(" "),
};
}
function charAdvanceFactor(ch) {
if ("mwMW@%".includes(ch)) return 1.36;
if ("iltfrjI!.,;:'| ".includes(ch)) return 0.58;
if ("ABCDEFGHKNOPQRSTUVXYZ".includes(ch)) return 1.12;
return 0.94;
}
function estimateWordWidth(word, fs, isItalicSerif) {
const factor = isItalicSerif ? 0.49 : 0.49;
let units = 0;
for (const ch of Array.from(word)) units += charAdvanceFactor(ch);
return Math.max(fs * 0.32, units * fs * factor);
}
function emitBlurWipeChars(events, { word, wx, wy, t0, t1, fs, fontTag, colorBgr, outlineTag, glowPct, fadeOutMs }) {
const chars = Array.from(word);
const stepFactors = chars.map(charAdvanceFactor);
const unitPx = fs * 0.55;
const totalW = stepFactors.reduce((a, b) => a + b, 0) * unitPx;
let curX = wx - totalW / 2;
chars.forEach((ch, idx) => {
const cw = stepFactors[idx] * unitPx;
const cxChar = Math.round(curX + cw / 2);
curX += cw;
if (ch === " ") return;
const delay = Math.min(0.42, idx * 0.028);
const tc = Math.min(t1 - 0.06, t0 + delay);
const animTag = `\\fad(120,${fadeOutMs})\\blur10\\t(0,170,\\blur0)`;
const posTag = `\\pos(${cxChar},${wy})`;
emitGlowLayers(events, {
t0: tc, t1, an: 5, fontTag, fs, colorBgr, glowColorBgr: colorBgr, glowPct,
posOrMoveTag: posTag, animTag, text: ch,
});
events.push(
`Dialogue: 2,${fmtAssTime(tc)},${fmtAssTime(t1)},Clean,,0,0,0,,` +
`{\\an5${fontTag}\\fs${fs}\\1c${colorBgr}${outlineTag}${posTag}${animTag}}${ch}`
);
});
}
function emitStaggeredChars(events, { word, wx, wy, t0, t1, fs, fontTag, colorBgr, outlineTag, glowPct, fadeOutMs }) {
const chars = Array.from(word);
const stepFactors = chars.map(charAdvanceFactor);
const unitPx = fs * 0.55;
const totalW = stepFactors.reduce((a, b) => a + b, 0) * unitPx;
let curX = wx - totalW / 2;
const order = [];
for (let i = 0; i < chars.length; i += 2) order.push(i);
for (let i = 1; i < chars.length; i += 2) order.push(i);
const rankOf = new Array(chars.length).fill(0);
order.forEach((origIdx, rank) => { rankOf[origIdx] = rank; });
chars.forEach((ch, idx) => {
const cw = stepFactors[idx] * unitPx;
const cxChar = Math.round(curX + cw / 2);
curX += cw;
if (ch === " ") return;
const delay = Math.min(0.38, rankOf[idx] * 0.032);
const tc = Math.min(t1 - 0.06, t0 + delay);
const animTag = `\\fad(90,${fadeOutMs})\\blur7\\fscx72\\fscy72\\t(0,140,\\blur0\\fscx100\\fscy100)`;
const posTag = `\\pos(${cxChar},${wy})`;
emitGlowLayers(events, {
t0: tc, t1, an: 5, fontTag, fs, colorBgr, glowColorBgr: colorBgr, glowPct,
posOrMoveTag: posTag, animTag, text: ch,
});
events.push(
`Dialogue: 2,${fmtAssTime(tc)},${fmtAssTime(t1)},Clean,,0,0,0,,` +
`{\\an5${fontTag}\\fs${fs}\\1c${colorBgr}${outlineTag}${posTag}${animTag}}${ch}`
);
});
}
function renderPerWordCustomCue(c, cfg) {
const {
width, height, fontSize, marginV, posXPct, fadeMs,
textColor, accentColor, glowIntensity, outlineWidth, outlineColor,
} = cfg;
const events = [];
const rawWords = cleanAssText(c.text).replace(/\*/g, "").split(/\s+/).filter(Boolean);
if (!rawWords.length) return events;
const overrides = Array.isArray(c.words) ? c.words : [];
const durMs = Math.max(120, Math.round((c.end - c.start) * 1000));
const f = Math.min(fadeMs, Math.floor(durMs * 0.4));
const cx = Math.round(width * (Math.max(8, Math.min(92, posXPct)) / 100));
const yBase = Math.max(Math.round(height * 0.12), height - marginV);
const outColBgr = hexToAssBgr(outlineColor || "#000000");
const wordObjs = rawWords.map((txt, idx) => {
const ov = overrides[idx] || {};
const sizePct = Number(ov.sizePct) || 100;
const fs = Math.max(12, Math.round(fontSize * (sizePct / 100)));
const fontKey = ov.font || "sans";
const isSerif = fontKey === "serifItalic";
const isScript = fontKey === "script";
const fontTag = isSerif
? "\\fnGeorgia\\b1\\i1"
: isScript
? "\\fnSegoe Script\\b1"
: fontKey === "sansItalic"
? "\\fnSegoe UI\\b0\\i1"
: "\\fnSegoe UI\\b1\\fsp-1";
const colHex =
ov.color === "accent"
? accentColor
: ov.color && ov.color.startsWith("#")
? ov.color
: textColor;
const glowPct = ov.glowPct !== undefined && ov.glowPct !== "" && ov.glowPct !== null
? Number(ov.glowPct)
: glowIntensity;
const outPx = ov.outlinePx !== undefined && ov.outlinePx !== "" && ov.outlinePx !== null
? Number(ov.outlinePx)
: outlineWidth;
return {
text: txt,
fs,
wPx: estimateWordWidth(txt, fs, isSerif),
fontTag,
colorBgr: hexToAssBgr(colHex || "#FFFFFF"),
glowPct,
outlineTag: buildOutlineTag(outPx, outColBgr, 2),
anim: ov.anim && ov.anim !== "default" ? ov.anim : "blurFade",
dx: Number(ov.dx) || 0,
dy: Number(ov.dy) || 0,
underline: Boolean(ov.underline),
lineBreak: Boolean(ov.lineBreak),
};
});
const maxLineW = width * 0.84;
const lines = [];
let curLine = [];
let curW = 0;
wordObjs.forEach((wo) => {
const gap = curLine.length ? Math.round(wo.fs * 0.25) : 0;
if (curLine.length && curW + gap + wo.wPx > maxLineW) {
lines.push(curLine);
curLine = [wo];
curW = wo.wPx;
} else {
curLine.push(wo);
curW += gap + wo.wPx;
}
if (wo.lineBreak) {
lines.push(curLine);
curLine = [];
curW = 0;
}
});
if (curLine.length) lines.push(curLine);
const lineHeights = lines.map((ln) => Math.max(...ln.map((w) => w.fs)));
const lineSteps = lineHeights.map((lh) => Math.round(lh * 0.88));
const totalBlockH = lineSteps.reduce((a, b) => a + b, 0);
let curY = Math.max(
Math.round(height * 0.08),
Math.min(height - Math.round(totalBlockH * 0.55), Math.round(yBase - totalBlockH / 2))
);
let globalWordIdx = 0;
lines.forEach((ln, lIdx) => {
const lh = lineHeights[lIdx];
const gapPx = Math.round(lh * 0.19);
const totalLineW = ln.reduce((acc, w, i) => acc + w.wPx + (i > 0 ? gapPx : 0), 0);
let curX = cx - totalLineW / 2;
if (posXPct <= 32) curX = cx;
else if (posXPct >= 68) curX = cx - totalLineW;
const baseWy = Math.round(curY + lh * 0.44);
curY += lineSteps[lIdx];
ln.forEach((wo) => {
const wx = Math.round(curX + wo.wPx / 2 + wo.dx);
const wy = Math.round(baseWy + wo.dy);
curX += wo.wPx + gapPx;
const tWord = Math.min(c.end - 0.08, c.start + globalWordIdx * 0.065);
globalWordIdx++;
if (wo.anim === "staggerChars") {
emitStaggeredChars(events, {
word: wo.text, wx, wy, t0: tWord, t1: c.end, fs: wo.fs,
fontTag: wo.fontTag, colorBgr: wo.colorBgr, outlineTag: wo.outlineTag,
glowPct: wo.glowPct, fadeOutMs: f,
});
} else if (wo.anim === "blurWipe") {
emitBlurWipeChars(events, {
word: wo.text, wx, wy, t0: tWord, t1: c.end, fs: wo.fs,
fontTag: wo.fontTag, colorBgr: wo.colorBgr, outlineTag: wo.outlineTag,
glowPct: wo.glowPct, fadeOutMs: f,
});
} else {
let posOrMoveTag = `\\pos(${wx},${wy})`;
let animTag = `\\fad(${Math.min(150, f)},${f})\\blur8\\t(0,180,\\blur0)`;
if (wo.anim === "pop") {
animTag = `\\fad(${Math.min(110, f)},${f})\\fscx72\\fscy72\\t(0,155,\\fscx106\\fscy106)\\t(155,245,\\fscx100\\fscy100)`;
} else if (wo.anim === "slideUp") {
posOrMoveTag = `\\move(${wx},${wy + Math.round(wo.fs * 0.35)},${wx},${wy},0,180)`;
animTag = `\\fad(${Math.min(150, f)},${f})`;
} else if (wo.anim === "fade") {
animTag = `\\fad(${f},${f})`;
}
emitGlowLayers(events, {
t0: tWord, t1: c.end, an: 5, fontTag: wo.fontTag, fs: wo.fs,
colorBgr: wo.colorBgr, glowColorBgr: wo.colorBgr, glowPct: wo.glowPct,
posOrMoveTag, animTag, text: wo.text,
});
events.push(
`Dialogue: 2,${fmtAssTime(tWord)},${fmtAssTime(c.end)},Clean,,0,0,0,,` +
`{\\an5${wo.fontTag}\\fs${wo.fs}\\1c${wo.colorBgr}${wo.outlineTag}${posOrMoveTag}${animTag}}${wo.text}`
);
}
if (wo.underline) {
emitUnderlineBar(events, {
t0: Math.min(c.end - 0.06, tWord + 0.05),
t1: c.end,
cx: wx,
yBottom: wy + Math.round(wo.fs * 0.52),
barW: wo.wPx * 0.96,
barH: Math.max(3, Math.round(wo.fs * 0.065)),
colorBgr: wo.colorBgr,
glowPct: wo.glowPct,
fadeOutMs: f,
});
}
});
});
return events;
}
const PAPER_PALETTE = [
{ bg: "&H8A3EFF&", fg: "&HFFFFFF&" },
{ bg: "&H00D8FF&", fg: "&H111111&" },
{ bg: "&HFFFFFF&", fg: "&H111111&" },
{ bg: "&HE5771E&", fg: "&HFFFFFF&" },
{ bg: "&H1A1A1A&", fg: "&HFFFFFF&" },
{ bg: "&H55C800&", fg: "&HFFFFFF&" },
{ bg: "&H2255FF&", fg: "&HFFFFFF&" },
];
const PAPER_FONTS = ["Segoe UI", "Georgia", "Impact", "Arial"];
function hasActiveWordOverrides(c) {
if (!Array.isArray(c.words) || !c.words.length) return false;
return c.words.some(
(w) =>
w &&
((w.sizePct && Number(w.sizePct) !== 100) ||
(w.glowPct !== undefined && w.glowPct !== "" && w.glowPct !== null) ||
(w.outlinePx !== undefined && w.outlinePx !== "" && w.outlinePx !== null) ||
(w.color && w.color !== "default") ||
(w.font && w.font !== "sans") ||
(w.anim && w.anim !== "default") ||
Number(w.dx) ||
Number(w.dy) ||
w.underline ||
w.lineBreak)
);
}
function buildCueEvents(c, style, cfg) {
if (style === "none") return [];
const cueScale = (Number(c.scalePct) || 100) / 100;
const effMotion = c.motion && c.motion !== "default" ? c.motion : cfg.motionType || "auto";
const localCfg = {
...cfg,
motionType: effMotion,
fontSize: Math.max(12, Math.round(cfg.fontSize * cueScale)),
textColor: c.textColor && c.textColor !== "default" ? c.textColor : cfg.textColor,
accentColor: c.accentColor && c.accentColor !== "default" ? c.accentColor : cfg.accentColor,
glowIntensity:
c.glowPct !== undefined && c.glowPct !== "" && c.glowPct !== null
? Number(c.glowPct)
: cfg.glowIntensity,
outlineWidth:
c.outlinePx !== undefined && c.outlinePx !== "" && c.outlinePx !== null
? Number(c.outlinePx)
: cfg.outlineWidth,
marginV:
c.marginV !== undefined && c.marginV !== "" && c.marginV !== null
? Number(c.marginV)
: cfg.marginV,
posXPct:
c.posXPct !== undefined && c.posXPct !== "" && c.posXPct !== null
? Number(c.posXPct)
: cfg.posXPct,
};
if (hasActiveWordOverrides(c)) {
return renderPerWordCustomCue(c, localCfg);
}
const {
width, height, fontSize, marginV, posXPct, fadeMs,
textColor, accentColor, glowIntensity, heroScale, outlineWidth, outlineColor, motionType,
} = localCfg;
const events = [];
const durMs = Math.max(120, Math.round((c.end - c.start) * 1000));
const f = Math.min(fadeMs, Math.floor(durMs * 0.42));
const rawText = cleanAssText(c.text);
if (!rawText) return events;
const primaryBgr = hexToAssBgr(textColor || "#FFFFFF");
const accentBgr = hexToAssBgr(accentColor || "#4DFF88");
const outColBgr = hexToAssBgr(outlineColor || "#000000");
const outTagSub = buildOutlineTag(outlineWidth, outColBgr, 2);
const outTagHero = buildOutlineTag(outlineWidth > 0 ? Math.round(outlineWidth * 1.35) : 0, outColBgr, 3);
const clampedX = Math.max(8, Math.min(92, Number(posXPct) || 50));
const cx = Math.round(width * (clampedX / 100));
const yBase = Math.max(Math.round(height * 0.12), height - marginV);
const heroMult = Math.max(1.0, (Number(heroScale) || 220) / 100);
const horizAn = clampedX <= 30 ? 4 : clampedX >= 70 ? 6 : 5;
if (style === "editorial" || style === "underline" || style === "essential") {
const { top, hero, bottom } = splitViralParts(rawText);
const isMono = style === "essential";
const heroColor = isMono ? primaryBgr : accentBgr;
const effGlow = isMono && (c.glowPct === undefined || c.glowPct === "") ? 0 : glowIntensity;
const heroFs = Math.round(fontSize * (hero.length > 12 ? heroMult * 0.8 : heroMult));
const subFs = Math.max(15, Math.round(fontSize * 0.88));
const yHero = Math.min(height - Math.round(heroFs * 0.8), Math.max(Math.round(height * 0.16), yBase - Math.round(heroFs * 0.35)));
const yTop = yHero - Math.round(heroFs * 0.49);
const yBot = yHero + Math.round(heroFs * 0.5);
if (top) {
const topAnim = `\\fad(${Math.min(150, f)},${f})\\blur7\\t(0,170,\\blur0)`;
const topMove = `\\move(${cx},${yTop - 8},${cx},${yTop},0,170)`;
emitStyledLine(events, {
layer: 3, t0: c.start, t1: c.end, x: cx, y: yTop, an: horizAn,
fontTag: "\\fnSegoe UI\\b1\\fsp-1", fs: subFs, colorBgr: primaryBgr,
glowPct: effGlow * 0.35, outlineTag: outTagSub, motion: motionType,
height, fIn: Math.min(150, f), fOut: f, isHero: false,
autoPosOrMove: topMove, autoAnim: topAnim, text: top,
});
}
if (hero) {
const tHero = Math.min(c.end - 0.08, c.start + 0.08);
const heroAnim = `\\fad(${Math.min(160, f)},${f})\\blur9\\fscx86\\fscy86\\t(0,185,\\blur0\\fscx103\\fscy103)\\t(185,270,\\fscx100\\fscy100)`;
const heroPos = `\\pos(${cx},${yHero})`;
emitStyledLine(events, {
layer: 2, t0: tHero, t1: c.end, x: cx, y: yHero, an: horizAn,
fontTag: "\\fnGeorgia\\b1\\i1", isItalicSerif: true, fs: heroFs, colorBgr: heroColor,
glowPct: effGlow, outlineTag: outTagHero, motion: motionType,
height, fIn: Math.min(160, f), fOut: f, isHero: true,
autoPosOrMove: heroPos, autoAnim: heroAnim, text: hero,
});
if (style === "underline") {
const hw = estimateWordWidth(hero, heroFs, true) * 0.96;
const barCenterX = horizAn === 4 ? cx + hw / 2 : horizAn === 6 ? cx - hw / 2 : cx;
emitUnderlineBar(events, {
t0: Math.min(c.end - 0.06, tHero + 0.06),
t1: c.end,
cx: barCenterX,
yBottom: yHero + Math.round(heroFs * 0.44),
barW: hw,
barH: Math.max(3, Math.round(heroFs * 0.055)),
colorBgr: heroColor,
glowPct: effGlow,
fadeOutMs: f,
});
}
}
if (bottom) {
const tBot = Math.min(c.end - 0.06, c.start + 0.16);
const botY = style === "underline" ? yBot + Math.round(heroFs * 0.1) : yBot;
const botAnim = `\\fad(${Math.min(150, f)},${f})\\blur6\\t(0,170,\\blur0)`;
const botMove = `\\move(${cx},${botY + 8},${cx},${botY},0,170)`;
emitStyledLine(events, {
layer: 3, t0: tBot, t1: c.end, x: cx, y: botY, an: horizAn,
fontTag: "\\fnSegoe UI\\b0\\i1", fs: Math.round(subFs * 0.9), colorBgr: primaryBgr,
glowPct: 0, outlineTag: outTagSub, motion: motionType,
height, fIn: Math.min(150, f), fOut: f, isHero: false,
autoPosOrMove: botMove, autoAnim: botAnim, text: bottom,
});
}
return events;
}
if (style === "glow") {
const { top, hero, bottom } = splitViralParts(rawText);
const heroFs = Math.round(fontSize * (hero.length > 11 ? heroMult * 0.78 : heroMult * 0.95));
const subFs = Math.max(15, Math.round(fontSize * 0.86));
const customX = c.posXPct !== undefined && c.posXPct !== "" && c.posXPct !== null
? Number(c.posXPct)
: (clampedX !== 50 ? clampedX : 14);
const anGlow = customX <= 35 ? 4 : customX >= 68 ? 6 : 5;
const xAnchor = Math.round(width * (customX / 100));
const yHero = Math.min(height - Math.round(heroFs * 0.8), yBase - Math.round(heroFs * 0.3));
const yTop = yHero - Math.round(heroFs * 0.52);
const yBot = yHero + Math.round(heroFs * 0.54);
const emitLine = (txt, fs, x, y, t0, isHero) => {
if (!txt) return;
const col = isHero && accentColor !== "#4DFF88" ? accentBgr : primaryBgr;
const oTag = isHero ? outTagHero : outTagSub;
const animTag = isHero
? `\\fad(${Math.min(150, f)},${f})\\blur10\\fscx88\\fscy88\\t(0,190,\\blur0\\fscx100\\fscy100)`
: `\\fad(${Math.min(140, f)},${f})\\blur6\\t(0,160,\\blur0)`;
emitStyledLine(events, {
layer: 2, t0, t1: c.end, x, y, an: anGlow,
fontTag: "\\fnSegoe UI\\b1\\fsp-1", fs, colorBgr: col,
glowPct: isHero ? glowIntensity : glowIntensity * 0.65,
outlineTag: oTag, motion: motionType, height,
fIn: Math.min(150, f), fOut: f, isHero,
autoPosOrMove: `\\pos(${x},${y})`, autoAnim: animTag, text: txt,
});
};
emitLine(top, subFs, xAnchor, yTop, c.start, false);
emitLine(hero, heroFs, xAnchor, yHero, Math.min(c.end - 0.06, c.start + 0.08), true);
emitLine(bottom, Math.round(subFs * 0.9), xAnchor, yBot, Math.min(c.end - 0.05, c.start + 0.16), false);
return events;
}
if (style === "capcut4") {
const { top, hero, bottom } = splitViralParts(rawText);
const heroFs = Math.round(fontSize * (hero.length > 11 ? heroMult * 0.8 : heroMult));
const subFs = Math.max(15, Math.round(fontSize * 0.85));
const yHero = Math.min(height - Math.round(heroFs * 0.85), yBase - Math.round(heroFs * 0.34));
const yTop = yHero - Math.round(heroFs * 0.5);
const yBot = yHero + Math.round(heroFs * 0.54);
if (top) {
emitStyledLine(events, {
layer: 3, t0: c.start, t1: c.end, x: cx, y: yTop, an: horizAn,
fontTag: "\\fnSegoe UI\\b1\\fsp-1", fs: subFs, colorBgr: primaryBgr,
glowPct: 0, outlineTag: outTagSub, motion: motionType, height,
fIn: 120, fOut: f, isHero: false,
autoPosOrMove: `\\pos(${cx},${yTop})`, autoAnim: `\\fad(120,${f})\\blur6\\t(0,150,\\blur0)`, text: top,
});
}
if (hero) {
const tHero = Math.min(c.end - 0.08, c.start + 0.07);
const effHeroMotion = (!motionType || motionType === "auto") ? "staggerChars" : motionType;
emitStyledLine(events, {
layer: 2, t0: tHero, t1: c.end, x: cx, y: yHero, an: horizAn,
fontTag: "\\fnSegoe UI\\b1\\fsp-1", fs: heroFs, colorBgr: accentBgr,
glowPct: glowIntensity, outlineTag: outTagHero, motion: effHeroMotion, height,
fIn: 120, fOut: f, isHero: true,
autoPosOrMove: `\\pos(${cx},${yHero})`, autoAnim: `\\fad(120,${f})`, text: hero,
});
}
if (bottom) {
const tBot = Math.min(c.end - 0.05, c.start + 0.22);
emitStyledLine(events, {
layer: 3, t0: tBot, t1: c.end, x: cx, y: yBot, an: horizAn,
fontTag: "\\fnSegoe UI\\b0\\i1", fs: subFs, colorBgr: primaryBgr,
glowPct: glowIntensity * 0.45, outlineTag: outTagSub, motion: motionType, height,
fIn: 130, fOut: f, isHero: false,
autoPosOrMove: `\\pos(${cx},${yBot})`, autoAnim: `\\fad(130,${f})\\blur6\\t(0,160,\\blur0)`, text: bottom,
});
}
return events;
}
if (style === "blurWipe") {
const cleanFull = rawText.replace(/\*/g, "");
const fsWipe = Math.round(fontSize * 1.28);
emitBlurWipeChars(events, {
word: cleanFull,
wx: cx,
wy: yBase,
t0: c.start,
t1: c.end,
fs: fsWipe,
fontTag: "\\fnSegoe UI\\b1\\fsp-1",
colorBgr: primaryBgr,
outlineTag: outTagSub,
glowPct: glowIntensity,
fadeOutMs: f,
});
return events;
}
if (style === "kaioh") {
const { top, hero, bottom } = splitViralParts(rawText);
const heroFs = Math.round(fontSize * (hero.length > 11 ? heroMult * 0.78 : heroMult * 0.96));
const subFs = Math.max(15, Math.round(fontSize * 0.86));
const stepShift = Math.round(width * 0.08);
const yHero = Math.min(height - Math.round(heroFs * 0.8), yBase - Math.round(heroFs * 0.32));
const yTop = yHero - Math.round(heroFs * 0.5);
const yBot = yHero + Math.round(heroFs * 0.52);
if (top) {
const xTop = Math.max(Math.round(width * 0.12), cx - stepShift);
emitStyledLine(events, {
layer: 3, t0: c.start, t1: c.end, x: xTop, y: yTop, an: 5,
fontTag: "\\fnSegoe UI\\b1\\fsp-1", fs: subFs, colorBgr: primaryBgr,
glowPct: 0, outlineTag: outTagSub, motion: motionType, height,
fIn: 130, fOut: f, isHero: false,
autoPosOrMove: `\\pos(${xTop},${yTop})`, autoAnim: `\\fad(130,${f})\\blur8\\t(0,170,\\blur0)`, text: top,
});
}
if (hero) {
const tHero = Math.min(c.end - 0.07, c.start + 0.07);
const effHeroMotion = (!motionType || motionType === "auto") ? "blurWipe" : motionType;
emitStyledLine(events, {
layer: 2, t0: tHero, t1: c.end, x: cx, y: yHero, an: 5,
fontTag: "\\fnSegoe UI\\b1\\fsp-1", fs: heroFs, colorBgr: accentBgr,
glowPct: glowIntensity, outlineTag: outTagHero, motion: effHeroMotion, height,
fIn: 130, fOut: f, isHero: true,
autoPosOrMove: `\\pos(${cx},${yHero})`, autoAnim: `\\fad(130,${f})`, text: hero,
});
}
if (bottom) {
const tBot = Math.min(c.end - 0.05, c.start + 0.16);
const xBot = Math.min(Math.round(width * 0.88), cx + stepShift);
emitStyledLine(events, {
layer: 3, t0: tBot, t1: c.end, x: xBot, y: yBot, an: 5,
fontTag: "\\fnSegoe UI\\b1\\fsp-1", fs: subFs, colorBgr: primaryBgr,
glowPct: 0, outlineTag: outTagSub, motion: motionType, height,
fIn: 150, fOut: f, isHero: false,
autoPosOrMove: `\\pos(${xBot},${yBot})`, autoAnim: `\\fad(150,${f})\\blur8\\t(0,190,\\blur0)`, text: bottom,
});
}
return events;
}
if (style === "destaque3") {
const { top, hero, bottom } = splitViralParts(rawText);
const heroFs = Math.round(fontSize * (hero.length > 11 ? heroMult * 0.8 : heroMult));
const subFs = Math.max(15, Math.round(fontSize * 0.84));
const yHero = Math.min(height - Math.round(heroFs * 0.8), yBase - Math.round(heroFs * 0.32));
const yTop = yHero - Math.round(heroFs * 0.49);
const yBot = yHero + Math.round(heroFs * 0.5);
if (top) {
emitStyledLine(events, {
layer: 3, t0: c.start, t1: c.end, x: cx, y: yTop, an: horizAn,
fontTag: "\\fnArial\\b1\\fsp-1", fs: subFs, colorBgr: primaryBgr,
glowPct: 0, outlineTag: outTagSub, motion: motionType, height,
fIn: f, fOut: f, isHero: false,
autoPosOrMove: `\\pos(${cx},${yTop})`, autoAnim: `\\fad(${f},${f})`, text: top,
});
}
if (hero) {
const tHero = Math.min(c.end - 0.06, c.start + 0.06);
const animTag = `\\fad(${f},${f})\\fscx80\\fscy80\\t(0,160,\\fscx105\\fscy105)\\t(160,240,\\fscx100\\fscy100)`;
emitStyledLine(events, {
layer: 2, t0: tHero, t1: c.end, x: cx, y: yHero, an: horizAn,
fontTag: "\\fnArial\\b1\\fsp-2", fs: heroFs, colorBgr: accentBgr,
glowPct: glowIntensity * 0.7, outlineTag: outTagHero, motion: motionType, height,
fIn: f, fOut: f, isHero: true,
autoPosOrMove: `\\pos(${cx},${yHero})`, autoAnim: animTag, text: hero,
});
}
if (bottom) {
const tBot = Math.min(c.end - 0.05, c.start + 0.12);
emitStyledLine(events, {
layer: 3, t0: tBot, t1: c.end, x: cx, y: yBot, an: horizAn,
fontTag: "\\fnArial\\b1\\fsp-1", fs: Math.round(subFs * 0.92), colorBgr: primaryBgr,
glowPct: 0, outlineTag: outTagSub, motion: motionType, height,
fIn: f, fOut: f, isHero: false,
autoPosOrMove: `\\pos(${cx},${yBot})`, autoAnim: `\\fad(${f},${f})`, text: bottom,
});
}
return events;
}
if (style === "papel") {
const cleanNoStar = rawText.replace(/\*/g, "");
const words = cleanNoStar.toUpperCase().split(/\s+/).filter(Boolean);
const rows = [];
let cur = "";
for (const w of words) {
if (cur && (cur.length + 1 + w.length) > 11) {
rows.push(cur);
cur = w;
} else {
cur = cur ? `${cur} ${w}` : w;
}
}
if (cur) rows.push(cur);
const maxRowLen = Math.max(...rows.map((r) => r.length), 1);
const cellW = Math.min(Math.round(fontSize * 1.25), Math.floor((width * 0.86) / maxRowLen));
const cellH = Math.round(cellW * 1.24);
const charFs = Math.max(16, Math.round(cellW * 1.02));
const totalH = rows.length * Math.round(cellH * 1.14);
const startY = Math.max(Math.round(height * 0.12), Math.min(height - totalH, Math.round(yBase - totalH * 0.6)));
const charOut = outlineWidth > 0 ? `\\bord${Math.max(1, Math.round(outlineWidth * 0.6))}\\3c${outColBgr}` : "\\bord0";
let seed = Math.round(c.start * 100) + cleanNoStar.length * 7;
let charIdx = 0;
rows.forEach((rowStr, rIdx) => {
const chars = Array.from(rowStr);
const rowW = chars.length * cellW;
const startX = Math.round(cx - rowW / 2 + cellW / 2);
const yRow = startY + rIdx * Math.round(cellH * 1.14);
chars.forEach((ch, cIdx) => {
if (ch === " ") return;
seed = (seed * 1103515245 + 12345) & 0x7fffffff;
const pal = PAPER_PALETTE[seed % PAPER_PALETTE.length];
const fn = PAPER_FONTS[(seed >> 3) % PAPER_FONTS.length];
const angle = ((seed >> 5) % 15) - 7;
const dy = ((seed >> 9) % 9) - 4;
const x = startX + cIdx * cellW;
const y = yRow + dy;
const bw = Math.round(cellW * 0.96);
const bh = Math.round(cellH * 1.0);
const tIn = Math.min(c.end - 0.08, c.start + Math.min(0.32, charIdx * 0.022));
charIdx++;
events.push(
`Dialogue: 1,${fmtAssTime(tIn)},${fmtAssTime(c.end)},Clean,,0,0,0,,` +
`{\\an5\\pos(${x},${y})\\frz${angle}\\1c${pal.bg}\\bord1\\3c&H222222&\\shad3\\4a&H85&\\fad(${Math.min(90, f)},${f})\\fscx70\\fscy70\\t(0,110,\\fscx100\\fscy100)\\p1}m 0 0 l ${bw} 0 l ${bw} ${bh} l 0 ${bh}{\\p0}`
);
events.push(
`Dialogue: 2,${fmtAssTime(tIn)},${fmtAssTime(c.end)},Clean,,0,0,0,,` +
`{\\an5\\fn${fn}\\b1\\fs${charFs}\\pos(${x},${y})\\frz${angle}\\1c${pal.fg}${charOut}\\shad0\\fad(${Math.min(90, f)},${f})\\fscx70\\fscy70\\t(0,110,\\fscx100\\fscy100)}${ch}`
);
});
});
return events;
}
if (style === "arco") {
const { top, hero, bottom } = splitViralParts(rawText);
const cleanFull = rawText.replace(/\*/g, "");
const archText = cleanFull.length <= 15 ? cleanFull : hero || cleanFull;
const showSubs = archText !== cleanFull;
const chars = Array.from(archText);
const weights = chars.map(charAdvanceFactor);
const totalUnits = weights.reduce((a, b) => a + b, 0) || 1;
const archFs = Math.min(Math.round(fontSize * (heroMult * 0.88)), Math.floor((width * 0.82) / (totalUnits * 0.58)));
const baseStep = archFs * 0.56;
const totalSpan = totalUnits * baseStep;
const radius = Math.max(Math.round(width * 0.72), Math.round(totalSpan * 0.95));
const yArchCenter = Math.max(Math.round(height * 0.14), yBase - Math.round(archFs * 0.5));
const archBord = outlineWidth > 0 ? outlineWidth : Math.max(2, Math.round(archFs * 0.045));
let cursor = -totalSpan / 2;
chars.forEach((ch, idx) => {
const w = weights[idx] * baseStep;
const dx = cursor + w / 2;
cursor += w;
if (ch === " ") return;
const clamped = Math.min(radius * 0.85, Math.max(-radius * 0.85, dx));
const thetaRad = Math.asin(clamped / radius);
const thetaDeg = -(thetaRad * 180) / Math.PI;
const x = Math.round(cx + radius * Math.sin(thetaRad));
const y = Math.round(yArchCenter + radius * (1 - Math.cos(thetaRad)));
const tIn = Math.min(c.end - 0.08, c.start + idx * 0.018);
const posTag = `\\pos(${x},${y})\\frz${thetaDeg.toFixed(1)}`;
const animTag = `\\fad(${Math.min(110, f)},${f})\\fscx75\\fscy75\\t(0,140,\\fscx100\\fscy100)`;
emitGlowLayers(events, {
t0: tIn, t1: c.end, an: 5, fontTag: "\\fnArial\\b1", fs: archFs,
colorBgr: accentBgr, glowColorBgr: accentBgr, glowPct: glowIntensity * 0.6,
posOrMoveTag: posTag, animTag, text: ch,
});
events.push(
`Dialogue: 2,${fmtAssTime(tIn)},${fmtAssTime(c.end)},Clean,,0,0,0,,` +
`{\\an5\\fnArial\\b1\\fs${archFs}\\1c${accentBgr}\\3c${outColBgr}\\bord${archBord}\\shad3\\4a&H80&${posTag}${animTag}}${ch}`
);
});
if (showSubs && top) {
events.push(
`Dialogue: 3,${fmtAssTime(c.start)},${fmtAssTime(c.end)},Clean,,0,0,0,,` +
`{\\an5\\fnSegoe UI\\b1\\fs${Math.round(fontSize * 0.78)}\\1c${primaryBgr}${outTagSub}\\fad(${f},${f})\\pos(${cx},${yArchCenter - Math.round(archFs * 0.72)})}${top}`
);
}
if (showSubs && bottom) {
events.push(
`Dialogue: 3,${fmtAssTime(c.start)},${fmtAssTime(c.end)},Clean,,0,0,0,,` +
`{\\an5\\fnSegoe UI\\b1\\fs${Math.round(fontSize * 0.78)}\\1c${primaryBgr}${outTagSub}\\fad(${f},${f})\\pos(${cx},${yArchCenter + Math.round(archFs * 0.85)})}${bottom}`
);
}
return events;
}
if (style === "karaoke") {
const cleanNoStar = rawText.replace(/\*/g, "");
const words = cleanNoStar.split(/\s+/).filter(Boolean);
if (!words.length) return events;
const kFs = Math.round(fontSize * 1.32);
const maxLineW = width * 0.82;
const wordWidths = words.map((w) => estimateWordWidth(w, kFs, false));
const gapPx = Math.round(kFs * 0.22);
const lines = [];
let cur = [];
let curW = 0;
words.forEach((w, idx) => {
const ww = wordWidths[idx];
const g = cur.length ? gapPx : 0;
if (cur.length && curW + g + ww > maxLineW) {
lines.push(cur);
cur = [{ w, ww, idx }];
curW = ww;
} else {
cur.push({ w, ww, idx });
curW += g + ww;
}
});
if (cur.length) lines.push(cur);
const weights = words.map((w) => Math.max(2, w.length));
const totalWeight = weights.reduce((a, b) => a + b, 0);
const totalDur = Math.max(0.2, c.end - c.start);
let accTime = c.start;
const wordTimes = weights.map((wt, i) => {
const t0 = accTime;
const t1 = i === words.length - 1 ? c.end : Number((accTime + (wt / totalWeight) * totalDur).toFixed(3));
accTime = t1;
return { t0, t1 };
});
const lineStep = Math.round(kFs * 1.12);
const totalH = lines.length * lineStep;
const startY = Math.max(Math.round(height * 0.14), Math.round(yBase - totalH / 2));
const kBord = outlineWidth > 0 ? outlineWidth : Math.max(2, Math.round(kFs * 0.055));
const kOutTag = buildOutlineTag(kBord, outColBgr, 3);
lines.forEach((ln, lIdx) => {
const rowW = ln.reduce((s, it, i) => s + it.ww + (i > 0 ? gapPx : 0), 0);
let curX = horizAn === 4 ? cx : horizAn === 6 ? cx - rowW : cx - rowW / 2;
const wy = Math.round(startY + lIdx * lineStep + kFs * 0.45);
ln.forEach((it) => {
const wx = Math.round(curX + it.ww / 2);
curX += it.ww + gapPx;
const { t0, t1 } = wordTimes[it.idx];
if (t0 - c.start >= 0.03) {
const inFade = `\\fad(${Math.min(100, f)},0)`;
events.push(
`Dialogue: 2,${fmtAssTime(c.start)},${fmtAssTime(t0)},Clean,,0,0,0,,` +
`{\\an5\\fnSegoe UI\\b1\\fsp-1\\fs${kFs}\\1c${primaryBgr}${kOutTag}\\pos(${wx},${wy})${inFade}}${it.w}`
);
}
if (t1 - t0 >= 0.02) {
const isLastMoment = c.end - t1 < 0.03;
const outF = isLastMoment ? f : 0;
const actAnim = `\\fad(0,${outF})\\fscx116\\fscy116\\t(0,140,\\fscx106\\fscy106)`;
const posTag = `\\pos(${wx},${wy})`;
emitGlowLayers(events, {
t0, t1, an: 5, fontTag: "\\fnSegoe UI\\b1\\fsp-1", fs: kFs,
colorBgr: accentBgr, glowColorBgr: accentBgr, glowPct: Math.max(40, glowIntensity),
posOrMoveTag: posTag, animTag: actAnim, text: it.w,
});
events.push(
`Dialogue: 3,${fmtAssTime(t0)},${fmtAssTime(t1)},Clean,,0,0,0,,` +
`{\\an5\\fnSegoe UI\\b1\\fsp-1\\fs${kFs}\\1c${accentBgr}${kOutTag}${posTag}${actAnim}}${it.w}`
);
}
if (c.end - t1 >= 0.03) {
events.push(
`Dialogue: 2,${fmtAssTime(t1)},${fmtAssTime(c.end)},Clean,,0,0,0,,` +
`{\\an5\\fnSegoe UI\\b1\\fsp-1\\fs${kFs}\\1c${primaryBgr}${kOutTag}\\pos(${wx},${wy})\\fad(0,${f})}${it.w}`
);
}
});
});
return events;
}
if (style === "marcaTexto") {
const { top, hero, bottom } = splitViralParts(rawText);
const heroFs = Math.round(fontSize * (hero.length > 11 ? heroMult * 0.76 : heroMult * 0.92));
const subFs = Math.max(15, Math.round(fontSize * 0.85));
const yHero = Math.min(height - Math.round(heroFs * 0.85), yBase - Math.round(heroFs * 0.32));
const yTop = yHero - Math.round(heroFs * 0.72);
const yBot = yHero + Math.round(heroFs * 0.72);
const lightAccents = ["#FFD426", "#FFE600", "#B4E600", "#4DFF88", "#FFFFFF", "#FFF6D6"];
const isLightAcc = lightAccents.includes(String(accentColor || "").toUpperCase());
const heroInkBgr = isLightAcc ? "&H111111&" : "&HFFFFFF&";
if (top) {
emitStyledLine(events, {
layer: 3, t0: c.start, t1: c.end, x: cx, y: yTop, an: horizAn,
fontTag: "\\fnSegoe UI\\b1\\fsp-1", fs: subFs, colorBgr: primaryBgr,
glowPct: 0, outlineTag: outTagSub, motion: motionType, height,
fIn: Math.min(130, f), fOut: f, isHero: false,
autoPosOrMove: `\\pos(${cx},${yTop})`, autoAnim: `\\fad(${Math.min(130, f)},${f})`, text: top,
});
}
if (hero) {
const tHero = Math.min(c.end - 0.08, c.start + 0.06);
const boxW = Math.round(estimateWordWidth(hero, heroFs, false) + heroFs * 0.42);
const boxH = Math.round(heroFs * 1.14);
const boxLeft = horizAn === 4 ? cx - Math.round(heroFs * 0.16) : horizAn === 6 ? cx - boxW + Math.round(heroFs * 0.16) : Math.round(cx - boxW / 2);
const textCenterX = Math.round(boxLeft + boxW / 2);
if (glowIntensity > 10) {
const gp = calcGlowParams(glowIntensity * 0.75, boxH);
if (gp) {
events.push(
`Dialogue: 0,${fmtAssTime(tHero)},${fmtAssTime(c.end)},Clean,,0,0,0,,` +
`{\\an4\\pos(${boxLeft},${yHero})\\frz1.2\\1c${accentBgr}\\3c${accentBgr}\\1a&H85&\\3a&H85&\\bord${gp.bord}\\blur${gp.blur}\\shad0\\fad(40,${f})\\fscx0\\fscy100\\t(0,210,\\fscx100)\\p1}m 0 0 l ${boxW} 0 l ${boxW} ${boxH} l 0 ${boxH}{\\p0}`
);
}
}
events.push(
`Dialogue: 1,${fmtAssTime(tHero)},${fmtAssTime(c.end)},Clean,,0,0,0,,` +
`{\\an4\\pos(${boxLeft},${yHero})\\frz1.2\\1c${accentBgr}\\bord0\\shad3\\4a&H85&\\fad(40,${f})\\fscx0\\fscy100\\t(0,210,\\fscx100)\\p1}m 0 0 l ${boxW} 0 l ${boxW} ${boxH} l 0 ${boxH}{\\p0}`
);
events.push(
`Dialogue: 3,${fmtAssTime(tHero)},${fmtAssTime(c.end)},Clean,,0,0,0,,` +
`{\\an5\\fnSegoe UI\\b1\\fsp-1\\fs${heroFs}\\1c${heroInkBgr}\\bord0\\shad0\\pos(${textCenterX},${yHero})\\frz1.2\\fad(110,${f})}${hero}`
);
}
if (bottom) {
const tBot = Math.min(c.end - 0.05, c.start + 0.16);
emitStyledLine(events, {
layer: 3, t0: tBot, t1: c.end, x: cx, y: yBot, an: horizAn,
fontTag: "\\fnSegoe UI\\b1\\fsp-1", fs: Math.round(subFs * 0.92), colorBgr: primaryBgr,
glowPct: 0, outlineTag: outTagSub, motion: motionType, height,
fIn: Math.min(130, f), fOut: f, isHero: false,
autoPosOrMove: `\\pos(${cx},${yBot})`, autoAnim: `\\fad(${Math.min(130, f)},${f})`, text: bottom,
});
}
return events;
}
if (style === "mascara") {
const { top, hero, bottom } = splitViralParts(rawText);
const heroFs = Math.round(fontSize * (hero.length > 12 ? heroMult * 0.78 : heroMult * 0.95));
const subFs = Math.max(15, Math.round(fontSize * 0.86));
const yHero = Math.min(height - Math.round(heroFs * 0.8), yBase - Math.round(heroFs * 0.32));
const yTop = yHero - Math.round(heroFs * 0.56);
const yBot = yHero + Math.round(heroFs * 0.58);
const emitMaskedLine = (txt, fs, yLine, t0, colBgr, fontT, oTag, gPct) => {
if (!txt) return;
const clipTop = Math.max(0, Math.round(yLine - fs * 0.72));
const clipBot = Math.min(height, Math.round(yLine + fs * 0.56));
const yStart = Math.round(yLine + fs * 1.18);
const maskMove = `\\clip(0,${clipTop},${width},${clipBot})\\move(${cx},${yStart},${cx},${yLine},0,230)`;
const maskAnim = `\\fad(40,${f})`;
emitGlowLayers(events, {
t0, t1: c.end, an: horizAn, fontTag: fontT, fs,
colorBgr: colBgr, glowColorBgr: colBgr, glowPct: gPct,
posOrMoveTag: maskMove, animTag: maskAnim, text: txt,
});
events.push(
`Dialogue: 3,${fmtAssTime(t0)},${fmtAssTime(c.end)},Clean,,0,0,0,,` +
`{\\an${horizAn}${fontT}\\fs${fs}\\1c${colBgr}${oTag}${maskMove}${maskAnim}}${txt}`
);
};
emitMaskedLine(top, subFs, yTop, c.start, primaryBgr, "\\fnSegoe UI\\b1\\fsp-1", outTagSub, 0);
emitMaskedLine(hero, heroFs, yHero, Math.min(c.end - 0.07, c.start + 0.08), accentBgr, "\\fnGeorgia\\b1\\i1", outTagHero, glowIntensity);
emitMaskedLine(bottom, Math.round(subFs * 0.92), yBot, Math.min(c.end - 0.05, c.start + 0.16), primaryBgr, "\\fnSegoe UI\\b0", outTagSub, 0);
return events;
}
if (style === "slam") {
const { top, hero, bottom } = splitViralParts(rawText.toUpperCase());
const heroFs = Math.round(fontSize * (hero.length > 10 ? heroMult * 0.78 : heroMult * 0.96));
const subFs = Math.max(16, Math.round(fontSize * 0.9));
const yHero = Math.min(height - Math.round(heroFs * 0.85), yBase - Math.round(heroFs * 0.32));
const yTop = yHero - Math.round(heroFs * 0.56);
const yBot = yHero + Math.round(heroFs * 0.56);
const slamBord = outlineWidth > 0 ? outlineWidth : Math.max(3, Math.round(fontSize * 0.1));
const slamOutSub = buildOutlineTag(slamBord, outColBgr, 4);
const slamOutHero = buildOutlineTag(Math.round(slamBord * 1.3), outColBgr, 5);
if (top) {
events.push(
`Dialogue: 3,${fmtAssTime(c.start)},${fmtAssTime(c.end)},Clean,,0,0,0,,` +
`{\\an${horizAn}\\fnImpact\\b0\\fs${subFs}\\1c${primaryBgr}${slamOutSub}\\pos(${cx},${yTop})\\fad(50,${f})\\fscx145\\fscy145\\t(0,95,\\fscx100\\fscy100)}${top}`
);
}
if (hero) {
const tHero = Math.min(c.end - 0.07, c.start + 0.06);
const posTag = `\\pos(${cx},${yHero})`;
const slamAnim = `\\fad(40,${f})\\blur6\\fscx190\\fscy190\\t(0,110,\\blur0\\fscx95\\fscy95)\\t(110,175,\\fscx100\\fscy100)`;
emitGlowLayers(events, {
t0: tHero, t1: c.end, an: horizAn, fontTag: "\\fnImpact\\b0", fs: heroFs,
colorBgr: accentBgr, glowColorBgr: accentBgr, glowPct: glowIntensity * 0.85,
posOrMoveTag: posTag, animTag: slamAnim, text: hero,
});
events.push(
`Dialogue: 2,${fmtAssTime(tHero)},${fmtAssTime(c.end)},Clean,,0,0,0,,` +
`{\\an${horizAn}\\fnImpact\\b0\\fs${heroFs}\\1c${accentBgr}${slamOutHero}${posTag}${slamAnim}}${hero}`
);
}
if (bottom) {
const tBot = Math.min(c.end - 0.05, c.start + 0.13);
events.push(
`Dialogue: 3,${fmtAssTime(tBot)},${fmtAssTime(c.end)},Clean,,0,0,0,,` +
`{\\an${horizAn}\\fnImpact\\b0\\fs${Math.round(subFs * 0.94)}\\1c${primaryBgr}${slamOutSub}\\pos(${cx},${yBot})\\fad(60,${f})\\fscx135\\fscy135\\t(0,95,\\fscx100\\fscy100)}${bottom}`
);
}
return events;
}
const cleanSimple = rawText.replace(/\*/g, "");
const safeText = cleanSimple.replace(/\r?\n/g, " ");
const simpleAn = clampedX <= 30 ? 4 : clampedX >= 70 ? 6 : 5;
const simpleBord = outlineWidth !== undefined ? outlineWidth : Math.max(2, Math.round(fontSize * 0.055));
const simpleOutTag = buildOutlineTag(simpleBord, outColBgr, 2);
const simpleMotion =
motionType && motionType !== "auto"
? motionType
: ["zoom", "slideUp", "slideLeft", "typewriter", "blur", "blurWipe", "staggerChars", "fade", "cut"].includes(style)
? style
: "fade";
emitStyledLine(events, {
layer: 2,
t0: c.start,
t1: c.end,
x: cx,
y: yBase,
an: simpleAn,
fontTag: "\\fnSegoe UI\\b1",
fs: fontSize,
colorBgr: primaryBgr,
glowPct: glowIntensity * 0.7,
outlineTag: simpleOutTag,
motion: simpleMotion,
height,
fIn: f,
fOut: f,
isHero: true,
autoPosOrMove: `\\pos(${cx},${yBase})`,
autoAnim: `\\fad(${f},${f})`,
text: safeText,
});
return events;
}
function buildAssDocument(cues, opts) {
const { width, height, fontSize, marginV, fadeMs, textColor, accentColor, animStyle } = opts;
const glowIntensity = opts.glowIntensity !== undefined ? Number(opts.glowIntensity) : 100;
const heroScale = opts.heroScale !== undefined ? Number(opts.heroScale) : 220;
const posXPct = opts.posXPct !== undefined ? Number(opts.posXPct) : 50;
const outlineWidth = opts.outlineWidth !== undefined ? Number(opts.outlineWidth) : 0;
const outlineColor = opts.outlineColor || "#000000";
const motionType = opts.motionType || "auto";
const color = hexToStyleColor(textColor || "#FFFFFF", "00");
const outStyleCol = hexToStyleColor(outlineColor, "00");
const outline = Math.max(0, Number(outlineWidth) || 0);
const shadow = Math.max(1, Math.round(fontSize * 0.03));
const marginH = Math.max(16, Math.round(width * 0.06));
const globalStyle = animStyle || "fade";
const header = [
"[Script Info]",
"ScriptType: v4.00+",
`PlayResX: ${width}`,
`PlayResY: ${height}`,
"WrapStyle: 0",
"ScaledBorderAndShadow: yes",
"",
"[V4+ Styles]",
"Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
`Style: Default,Segoe UI,${fontSize},${color},&H000000FF,${outStyleCol},&H80000000,-1,0,0,0,100,100,0,0,1,${outline},${shadow},2,${marginH},${marginH},${marginV},1`,
`Style: Clean,Segoe UI,${fontSize},${color},&H000000FF,${outStyleCol},&H80000000,-1,0,0,0,100,100,0,0,1,0,0,5,10,10,10,1`,
"",
"[Events]",
"Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
];
const allEvents = [];
for (const c of cues) {
const effectiveStyle = c.style && c.style !== "default" ? c.style : globalStyle;
const evs = buildCueEvents(c, effectiveStyle, {
width,
height,
fontSize,
marginV,
posXPct,
fadeMs,
textColor,
accentColor,
glowIntensity,
heroScale,
outlineWidth,
outlineColor,
motionType,
});
allEvents.push(...evs);
}
return header.concat(allEvents).join("\n") + "\n";
}
module.exports = { buildAssDocument, splitViralParts };