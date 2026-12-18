const checkRegex = /((\d+)#(\d+(\.\d+)?):(\d+(\.\d+)?):(\d+(\.\d+)?))|(([>=])?((((\d+)?:(\d+))?_(\d+))?(\+(\d+(\.\d+)?)\/(\d+(\.\d+)?)|(\.\d+))?|(\d+(\.\d+)?))?([!?~]|@([OSLRUD])?(-?\d+(\.\d+)?)(G(\d+))?))|G(\d+)/gi;
const levelRegex = /((EASY)|(NORMAL)|(HARD)|(EXPERT)|(SPECIAL))_LEVEL_(3[01]|[12][0-9]|0?[1-9])([+]?)/i;
const laneRegex = /lane=(5|7|9|11)/;
const videoRegex = /v=([A-Za-z0-9-_]{11})/;
const stopRegex = /stop=(\d+(\.\d+)?)/;

// 必须在任何可能触发触摸/主循环的逻辑之前初始化（避免 TDZ: Cannot access before initialization）
let playMode = true;

let ruler = 0;
// set canvas size
window.onresize = function(e) {
	ruler = window.innerHeight / 100;
	if (window.innerWidth < 1.732 * window.innerHeight)
		ruler = window.innerWidth / 173.2;
	document.documentElement.style.setProperty("--ruler", ruler + "px");

	let exWidth = Math.max(window.innerWidth, window.innerHeight / 0.5625), 
		exHeight = Math.max(window.innerHeight, window.innerWidth * 0.5625);
	$(".external-source").css({
		"width": exWidth + "px",
		"height": exHeight + "px",
		"top": (window.innerHeight - exHeight) / 2 + "px",
		"left": (window.innerWidth - exWidth) / 2 + "px"
	});
	
	let s = document.fullscreenElement || document.mozFullScreenElement 
			|| document.webkitFullscreenElement || document.msFullscreenElement ? "ENABLED" : "DISABLED";
	$("#fs").prop("data-translate", s).html(Globals.getTranslation(s, document.documentElement.lang));
	if (typeof invalidateLanePadCache === "function") invalidateLanePadCache();
	if (typeof syncOverlayCanvasSize === "function") syncOverlayCanvasSize();
};

let judgmentLine = $("#judgment_line").empty(),
	markTemplate = $("#judgment_mark")[0].content.children[0],
	effectTemplate = $("#effect")[0].content.children[0],
	noteTemplates = $("#notes")[0].content.children,
	simulHints = $("#simul_guide"),
	holdSegments = $("g", "#hold_segments");

function buildNoteSkin(prefix) {
	return {
		notes: {
			note_skill: "notes_" + prefix + "_skill.png",
			note_ens: "notes_" + prefix + "_dia.png",
			note_tap_1: "notes_" + prefix + "_tap.png",
			note_hold_1: "notes_" + prefix + "_longtap.png",
			note_knot_1: "notes_" + prefix + "_longtap_sub.png",
			note_flick_left_1: "notes_" + prefix + "_swipe_left.png",
			note_flick_right_1: "notes_" + prefix + "_swipe_right.png",
			note_flick_up_1: "notes_" + prefix + "_swipe_top.png",
			note_flick_down_1: "notes_" + prefix + "_swipe_bottom.png"
		}
	};
}

const NOTE_SKIN_FILES = {
	a: buildNoteSkin("a"),
	b: buildNoteSkin("b"),
	c: buildNoteSkin("c"),
	d: buildNoteSkin("d"),
	e: buildNoteSkin("e"),
	f: buildNoteSkin("f"),
	g: buildNoteSkin("g"),
	h: buildNoteSkin("h"),
	anipop: buildNoteSkin("anipop"),
	azuki: buildNoteSkin("azuki"),
	bebeduck: buildNoteSkin("bebeduck"),
	cyber: buildNoteSkin("cyber"),
	feirenzai: buildNoteSkin("feirenzai"),
	luoxiaohei: buildNoteSkin("luoxiaohei"),
	pengsoo: buildNoteSkin("pengsoo"),
	wadada: buildNoteSkin("wadada"),
	springfes_2023: buildNoteSkin("springfes_2023"),
	springfes_2025_cyber: buildNoteSkin("springfes_2025_cyber"),
	springfes_2026: buildNoteSkin("springfes_2026")
};

/** 官服 JudgeLineType：弧条 + 键位圆；April 仅有设置预览图 */
const JUDGE_LINE_STYLES = {
	a: {
		label: "TYPE A",
		arc: "assets/official_notes/judgment_arc_default.png",
		arcEstime: "assets/official_notes/judgment_arc_default_estime.png",
		pad: "assets/official_notes/musicgame_main_judgment_lane_a.png",
		padEstime: "assets/official_notes/judgment_lane_estime.png",
		preview: "assets/official_notes/line_preview_A.png"
	},
	b: {
		label: "TYPE B",
		arc: "assets/official_notes/judgment_arc_b.png",
		arcEstime: "assets/official_notes/judgment_arc_b_estime.png",
		pad: "assets/official_notes/musicgame_main_judgment_lane_b.png",
		padEstime: "assets/official_notes/judgment_lane_b_estime.png",
		preview: "assets/official_notes/line_preview_B.png"
	},
	b_bright: {
		label: "TYPE B 亮",
		arc: "assets/official_notes/judgment_arc_b_bright.png",
		arcEstime: "assets/official_notes/judgment_arc_b_bright_estime.png",
		pad: "assets/official_notes/judgment_lane_b_alt.png",
		padEstime: "assets/official_notes/judgment_lane_b_estime.png",
		preview: "assets/official_notes/line_preview_B.png"
	},
	april2020: {
		label: "April 2020",
		arc: "assets/official_notes/judgment_arc_april2020.png",
		arcEstime: "assets/official_notes/judgment_arc_april2020_estime.png",
		pad: "assets/official_notes/judgment_lane_april2020.png",
		padEstime: "assets/official_notes/judgment_lane_estime.png",
		preview: "assets/official_notes/line_preview_April2020.png"
	},
	april2022: {
		label: "April 2022",
		arc: "assets/official_notes/judgment_arc_april2022.png",
		arcEstime: "assets/official_notes/judgment_arc_april2022_estime.png",
		pad: "assets/official_notes/judgment_lane_april2022.png",
		padEstime: "assets/official_notes/judgment_lane_b_estime.png",
		preview: "assets/official_notes/line_preview_April2022.png"
	}
};

const SE_PACK_IDS = [
	"se1",
	"se2",
	"se3",
	"crisp",
	"soft",
	"hanabi",
	"echo",
	"metal",
	"official_stamp",
	"official_step",
	"official_cracker",
	"official_combo",
	"official_ui",
	"notese_1",
	"notese_2",
	"notese_3",
	"notese_dd4fd6e8bcd4",
	"notese_2fa887e7e7da",
	"notese_5ea3e9860bb6",
	"notese_6634ae7c6376",
	"notese_727c9eeb9b51"
];
let noteSkinId = "a";
let sePackId = "se1";
let judgeLineId = "a";

function currentNoteSkin() {
	return NOTE_SKIN_FILES[noteSkinId] || NOTE_SKIN_FILES.a;
}

function currentJudgeLine() {
	return JUDGE_LINE_STYLES[judgeLineId] || JUDGE_LINE_STYLES.a;
}

/** 判定弧图相对键位圆（圆心 50%-40r、半径 80r）的拟合摆放，单位：ruler */
const JUDGE_ARC_LAYOUT = {
	"judgment_arc_default.png": { ox: -71.561, oy: -3.411, w: 143.101, h: 44.317 },
	"musicgame_main_judgment_arc.png": { ox: -71.561, oy: -3.411, w: 143.101, h: 44.317 },
	"judgment_arc_default_estime.png": { ox: -75.106, oy: -6.872, w: 150.207, h: 51.631 },
	"musicgame_main_judgment_arc_estime.png": { ox: -75.106, oy: -6.872, w: 150.207, h: 51.631 },
	"judgment_arc_b.png": { ox: -72.009, oy: -4.002, w: 144.021, h: 45.306 },
	"judgment_arc_b_estime.png": { ox: -75.024, oy: -6.686, w: 150.184, h: 51.491 },
	"judgment_arc_b_bright.png": { ox: -71.66, oy: -3.336, w: 143.164, h: 44.336 },
	"judgment_arc_b_bright_estime.png": { ox: -72.134, oy: -3.769, w: 144.196, h: 45.196 }
};

function applyJudgmentArcLayout(src) {
	const line = document.getElementById("line");
	if (!line) return;
	const name = String(src || "").split("/").pop();
	const L = JUDGE_ARC_LAYOUT[name] || JUDGE_ARC_LAYOUT["judgment_arc_default.png"];
	line.style.setProperty("--arc-ox", L.ox);
	line.style.setProperty("--arc-oy", L.oy);
	line.style.setProperty("--arc-w", L.w);
	line.style.setProperty("--arc-h", L.h);
}

function preloadImage(src) {
	return new Promise(function (resolve) {
		if (!src) return resolve(false);
		const img = new Image();
		img.decoding = "async";
		img.onload = function () {
			if (img.decode)
				img.decode().then(function () { resolve(true); }).catch(function () { resolve(true); });
			else resolve(true);
		};
		img.onerror = function () { resolve(false); };
		img.src = src;
	});
}

/** 进 Live 前预热判定弧/键位图，避免 iPad 开局几秒空白 */
function preloadJudgeLineAssets(styleId) {
	const jl = JUDGE_LINE_STYLES[styleId] || currentJudgeLine();
	const urls = [jl.arc, jl.arcEstime, jl.pad, jl.padEstime, jl.preview].filter(Boolean);
	return Promise.all(urls.map(preloadImage));
}

function judgmentArcSrcName(src) {
	return String(src || "").split("/").pop();
}

function setJudgmentArc(ensembleMode) {
	const img = document.getElementById("judgment_arc_img");
	const line = document.getElementById("line");
	const jl = currentJudgeLine();
	const src = ensembleMode ? jl.arcEstime : jl.arc;
	const name = judgmentArcSrcName(src);
	if (line) line.classList.toggle("ensemble", !!ensembleMode);
	if (!img) {
		applyJudgmentArcLayout(src);
		return;
	}
	img.decoding = "async";
	const showing = judgmentArcSrcName(img.currentSrc || img.getAttribute("src") || img.src);
	// 已是目标图且解码完成：只同步布局，避免演出切换时「先错位再弹回」
	if (showing === name && img.complete && img.naturalWidth > 0) {
		applyJudgmentArcLayout(src);
		return;
	}
	const commit = function () {
		if (judgmentArcSrcName(img.getAttribute("src") || "") !== name)
			img.src = src;
		applyJudgmentArcLayout(src);
	};
	// 先预热目标图，就绪后再同时换 src + 布局，避免旧图被新尺寸拉伸
	const probe = new Image();
	probe.decoding = "async";
	probe.onload = function () {
		commit();
	};
	probe.onerror = commit;
	probe.src = src;
	if (probe.complete && probe.naturalWidth > 0) commit();
}

function applyJudgeLinePads(ensembleMode) {
	const jl = currentJudgeLine();
	const pad = ensembleMode ? jl.padEstime || jl.pad : jl.pad;
	const markTpl = document.getElementById("judgment_mark");
	if (markTpl && markTpl.content && markTpl.content.children[0]) {
		markTpl.content.children[0].setAttribute("src", pad);
		markTemplate = markTpl.content.children[0];
	}
	$(".lane-pad").attr("src", pad);
}

function updateJudgeLinePreview(id) {
	judgeLineId = JUDGE_LINE_STYLES[id] ? id : "a";
	const jl = currentJudgeLine();
	const img = document.getElementById("judge_line_preview_img");
	if (img) {
		img.src = jl.preview;
		img.alt = jl.label + " 判定线预览";
	}
	const sel = document.getElementById("judge_line");
	if (sel && sel.value !== judgeLineId) sel.value = judgeLineId;
}

function applyJudgeLineStyle(id) {
	judgeLineId = JUDGE_LINE_STYLES[id] ? id : "a";
	const ens = $("#line").hasClass("ensemble");
	preloadJudgeLineAssets(judgeLineId);
	setJudgmentArc(ens);
	applyJudgeLinePads(ens);
	updateJudgeLinePreview(judgeLineId);
	if (numLanes) loadJudgmentLine(numLanes);
}
window.applyJudgeLineStyle = applyJudgeLineStyle;

const NOTE_SKIN_LABELS = {
	a: "TYPE A",
	b: "TYPE B",
	c: "TYPE C",
	d: "TYPE D",
	e: "TYPE E",
	f: "TYPE F",
	g: "TYPE G",
	h: "TYPE H",
	bebeduck: "哔鸭记",
	anipop: "喵语连珠",
	azuki: "与泥合奏",
	cyber: "Cyber",
	feirenzai: "非人哉",
	luoxiaohei: "罗小黑",
	pengsoo: "Pengsoo",
	wadada: "吉祥律",
	springfes_2023: "春意闹",
	springfes_2025_cyber: "SpringFes 2025 Cyber",
	springfes_2026: "春意闹 2026"
};

function noteSkinPreviewUrl(id) {
	return "assets/official_notes/notes_preview_" + id + ".png";
}

function updateNoteSkinPreview(id) {
	const skinId = NOTE_SKIN_FILES[id] ? id : "a";
	const skin = NOTE_SKIN_FILES[skinId];
	const base = "assets/official_notes/";
	const img = document.getElementById("note_skin_preview_img");
	const strip = document.getElementById("note_skin_preview_strip");
	const composite = noteSkinPreviewUrl(skinId);
	if (img) {
		img.hidden = false;
		img.onerror = function () {
			img.hidden = true;
			if (strip) {
				strip.hidden = false;
				strip.innerHTML = ["note_tap_1", "note_hold_1", "note_flick_left_1", "note_flick_right_1", "note_flick_up_1", "note_flick_down_1", "note_skill"]
					.map((k) => '<img src="' + base + skin.notes[k] + '" alt="" draggable="false">')
					.join("");
			}
		};
		img.onload = function () {
			if (strip) {
				strip.hidden = true;
				strip.innerHTML = "";
			}
		};
		img.alt = (NOTE_SKIN_LABELS[skinId] || skinId) + " 预览";
		img.src = composite;
	}
	const gallery = document.getElementById("note_skin_gallery");
	if (gallery) {
		gallery.querySelectorAll(".note-skin-thumb").forEach((btn) => {
			btn.classList.toggle("active", btn.dataset.skin === skinId);
		});
	}
	const sel = document.getElementById("note_skin");
	if (sel && sel.value !== skinId) sel.value = skinId;
}

function buildNoteSkinGallery() {
	const gallery = document.getElementById("note_skin_gallery");
	if (!gallery || gallery.dataset.ready === "1") return;
	gallery.innerHTML = "";
	Object.keys(NOTE_SKIN_FILES).forEach((id) => {
		const btn = document.createElement("button");
		btn.type = "button";
		btn.className = "note-skin-thumb" + (id === noteSkinId ? " active" : "");
		btn.dataset.skin = id;
		btn.setAttribute("role", "option");
		btn.title = NOTE_SKIN_LABELS[id] || id;
		btn.innerHTML =
			'<img src="' +
			noteSkinPreviewUrl(id) +
			'" alt="' +
			(NOTE_SKIN_LABELS[id] || id) +
			'" draggable="false">' +
			"<span>" +
			(NOTE_SKIN_LABELS[id] || id) +
			"</span>";
		btn.onclick = function () {
			const sel = document.getElementById("note_skin");
			if (sel) {
				sel.value = id;
				$(sel).trigger("change");
			} else {
				applyNoteSkin(id);
			}
		};
		gallery.appendChild(btn);
	});
	gallery.dataset.ready = "1";
}

function applyNoteSkin(id) {
	noteSkinId = NOTE_SKIN_FILES[id] ? id : "a";
	const skin = currentNoteSkin();
	const base = "assets/official_notes/";
	const tpl = document.getElementById("notes");
	if (tpl && tpl.content) {
		Object.keys(skin.notes).forEach((nid) => {
			const el = tpl.content.getElementById(nid);
			if (el) el.setAttribute("src", base + skin.notes[nid]);
		});
	}
	noteTemplates = $("#notes")[0].content.children;
	$("#note_container .note-img").each(function () {
		const alt = this.getAttribute("alt") || "";
		const map = {
			skill: skin.notes.note_skill,
			ensemble: skin.notes.note_ens,
			tap: skin.notes.note_tap_1,
			long: skin.notes.note_hold_1,
			"long-sub": skin.notes.note_knot_1,
			"swipe-left": skin.notes.note_flick_left_1,
			"swipe-right": skin.notes.note_flick_right_1,
			"swipe-up": skin.notes.note_flick_up_1,
			"swipe-down": skin.notes.note_flick_down_1
		};
		if (map[alt]) this.setAttribute("src", base + map[alt]);
	});
	updateNoteSkinPreview(noteSkinId);
}
window.applyNoteSkin = applyNoteSkin;

function refreshSePools() {
	tapSE = $(".se-tap");
	tapSECursor = 0;
	tapSELength = tapSE.length;
	segmentSE = $(".se-segment");
	segmentSECursor = 0;
	segmentSELength = segmentSE.length;
	holdSE = $(".se-hold");
	holdSECursor = 0;
	holdSELength = holdSE.length;
	sppSE = $(".se-spp");
	sppSECursor = 0;
	sppSELength = sppSE.length;
	skillSE = $(".se-skill");
	skillSECursor = 0;
	skillSELength = skillSE.length;
	flickSE = $(".se-flick");
	flickSECursor = 0;
	flickSELength = flickSE.length;
}

/** Web Audio 打击音：避免手机上 HTMLAudio.play() 抢 BGM 造成「点一下顿一下」 */
let seAudioCtx = null;
let seGain = null;
let seBuffers = Object.create(null);
let seBuffersPack = "";
let seBuffersLoading = null;
let seHoldNode = null;
let seUseWebAudio = true;
const SE_BUFFER_KEYS = ["tap", "segment", "flick", "skill", "spp", "hold"];

function getSeAudioCtx() {
	const AC = window.AudioContext || window.webkitAudioContext;
	if (!AC) return null;
	if (!seAudioCtx) {
		seAudioCtx = new AC();
		seGain = seAudioCtx.createGain();
		seGain.connect(seAudioCtx.destination);
	}
	return seAudioCtx;
}

function resumeSeCtx() {
	const ctx = getSeAudioCtx();
	if (!ctx) return;
	if (ctx.state === "suspended") {
		const p = ctx.resume();
		if (p && p.catch) p.catch(function () {});
	}
}

function setSeGainFromVolume(v) {
	if (!seGain) return;
	const vol = Math.max(0, Math.min(1, (+v || 0) / 100));
	seGain.gain.value = vol;
}

function loadSeBuffers(packId) {
	const ctx = getSeAudioCtx();
	if (!ctx || !seUseWebAudio) return Promise.resolve(false);
	const id = SE_PACK_IDS.indexOf(packId) >= 0 ? packId : "se1";
	if (seBuffersPack === id && SE_BUFFER_KEYS.every((k) => seBuffers[k]))
		return Promise.resolve(true);
	const root = "se/packs/" + id + "/";
	const job = (seBuffersLoading = Promise.all(
		SE_BUFFER_KEYS.map(function (key) {
			return fetch(root + key + ".wav")
				.then(function (r) {
					if (!r.ok) throw new Error(key);
					return r.arrayBuffer();
				})
				.then(function (ab) {
					return ctx.decodeAudioData(ab.slice(0));
				})
				.then(function (buf) {
					seBuffers[key] = buf;
				})
				.catch(function () {
					seBuffers[key] = null;
				});
		})
	).then(function () {
		seBuffersPack = id;
		if (seBuffersLoading === job) seBuffersLoading = null;
		return SE_BUFFER_KEYS.some((k) => seBuffers[k]);
	}));
	return job;
}

function playSeBuffer(key) {
	const ctx = getSeAudioCtx();
	const buf = seBuffers[key];
	if (!ctx || !buf || !seGain) return false;
	try {
		if (ctx.state === "suspended") ctx.resume();
		const src = ctx.createBufferSource();
		src.buffer = buf;
		src.connect(seGain);
		src.start(0);
		return true;
	} catch (e) {
		return false;
	}
}

function startHoldSeWa() {
	if (seHoldNode) return true;
	const ctx = getSeAudioCtx();
	const buf = seBuffers.hold;
	if (!ctx || !buf || !seGain) return false;
	try {
		if (ctx.state === "suspended") ctx.resume();
		const src = ctx.createBufferSource();
		src.buffer = buf;
		src.loop = true;
		src.connect(seGain);
		src.start(0);
		seHoldNode = src;
		return true;
	} catch (e) {
		return false;
	}
}

function stopHoldSeWa() {
	if (!seHoldNode) return;
	try {
		seHoldNode.stop(0);
	} catch (e) {}
	try {
		seHoldNode.disconnect();
	} catch (e2) {}
	seHoldNode = null;
}

function applySePack(id) {
	sePackId = SE_PACK_IDS.indexOf(id) >= 0 ? id : "se1";
	const root = "se/packs/" + sePackId + "/";
	const map = {
		"se-tap": "tap.wav",
		"se-segment": "segment.wav",
		"se-flick": "flick.wav",
		"se-skill": "skill.wav",
		"se-spp": "spp.wav",
		"se-hold": "hold.wav"
	};
	stopHoldSeWa();
	seBuffersPack = "";
	Object.keys(map).forEach((cls) => {
		$("." + cls).each(function () {
			const src = root + map[cls];
			const source = this.querySelector("source");
			if (source) source.setAttribute("src", src);
			else this.setAttribute("src", src);
			try {
				this.pause();
				this.load();
			} catch (e) {}
			this._seUnlocked = false;
		});
	});
	refreshSePools();
	setHitSEVolume(+$("#volume").val() || 100);
	loadSeBuffers(sePackId);
}

window.loadJudgmentLine = loadJudgmentLine;

function loadJudgmentLine(count) {
	count = +count || 0;
	if (count < 2) return;
	if (typeof window.onresize === "function") window.onresize();
	judgmentLine.empty();
	const ens = $("#line").hasClass("ensemble");
	const jl = currentJudgeLine();
	const pad = ens ? jl.padEstime || jl.pad : jl.pad;
	if (markTemplate) markTemplate.setAttribute("src", pad);
	setJudgmentArc(ens);

	const lineEl = document.getElementById("line");
	if (lineEl) {
		lineEl.style.visibility = "visible";
		lineEl.style.opacity = "1";
	}
	const jlHost = document.getElementById("judgment_line");
	if (jlHost) {
		jlHost.style.visibility = "visible";
		jlHost.style.opacity = "1";
	}

	for (let i = 0; i < count; i++) {
		let a = markTemplate.cloneNode(true);
		a.setAttribute("src", pad);
		a.decoding = "async";
		let angle = (210 + 120 * i / (count - 1)) * Math.PI / 180;
		a.style.top = `calc(50% - ${40 + 80 * Math.sin(angle)} * var(--ruler))`;
		a.style.left = `calc(50% + ${80 * Math.cos(angle)} * var(--ruler))`;
		judgmentLine.append(a);
	}
	invalidateLanePadCache();
}

function refreshJudgmentLineLayout() {
	if (numLanes >= 2) loadJudgmentLine(numLanes);
}

window.preloadJudgeLineAssets = preloadJudgeLineAssets;
window.refreshJudgmentLineLayout = refreshJudgmentLineLayout;

const HIT_EFFECT_CLASS = ["hit-tap", "hit-hold", "hit-flick", "hit-skill"];

function preferPerfMode() {
	try {
		if (window.matchMedia("(pointer: coarse)").matches) return true;
		if (navigator.maxTouchPoints > 1) return true;
		if (typeof navigator.deviceMemory === "number" && navigator.deviceMemory <= 4) return true;
	} catch (e) {}
	return false;
}

function isPerfMode() {
	const sel = document.getElementById("perf_mode");
	const v = sel ? sel.value : "auto";
	if (v === "on") return true;
	if (v === "off") return false;
	return preferPerfMode();
}

function syncLivePerfClass() {
	document.body.classList.toggle("live-perf", isPerfMode());
}

let _cachedLanePads = [];
let _cachedLanePadPos = [];
let _lanePadCacheDirty = true;

function invalidateLanePadCache() {
	_lanePadCacheDirty = true;
}

function ensureLanePadCache() {
	if (!_lanePadCacheDirty && _cachedLanePads.length) return;
	_cachedLanePads = Array.from(document.querySelectorAll("#judgment_line .lane-pad"));
	_cachedLanePadPos = _cachedLanePads.map(function (pad) {
		const r = pad.getBoundingClientRect();
		return r.width > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
	});
	// 仅在元素已排版完成时标记干净，否则下次再取
	if (_cachedLanePadPos.length && _cachedLanePadPos[0])
		_lanePadCacheDirty = false;
}

/** note.pos 以中心为 0；键位 DOM 下标为 0..count-1 */
function lanePadIndex(position, count) {
	if (!(count > 1)) return 0;
	return Math.max(0, Math.min(count - 1, Math.round(+position + (count - 1) / 2)));
}

function flashLanePad(position, count) {
	ensureLanePadCache();
	if (!_cachedLanePads.length || !(count > 1)) return;
	const pad = _cachedLanePads[lanePadIndex(position, count)];
	if (!pad) return;
	pad.classList.remove("pad-flash");
	if (pad._flashRaf) cancelAnimationFrame(pad._flashRaf);
	pad._flashRaf = requestAnimationFrame(function () {
		pad._flashRaf = 0;
		pad.classList.add("pad-flash");
	});
	clearTimeout(pad._flashTimer);
	pad._flashTimer = setTimeout(function () {
		pad.classList.remove("pad-flash");
		// 去掉 transition，避免 filter 卡在高亮态
		pad.style.filter = "";
		pad.style.transform = "";
	}, 140);
}

const MAX_HIT_FX = 8;
let _hitFxPool = [];
let _hitFxCursor = 0;

function ensureHitFxPool() {
	if (_hitFxPool.length === MAX_HIT_FX) return _hitFxPool;
	const layer = document.getElementById("hit_fx_layer");
	const host = (layer && layer.appendChild) ? layer : (judgmentLine[0] || judgmentLine);
	if (!host || !effectTemplate) return _hitFxPool;
	while (_hitFxPool.length < MAX_HIT_FX) {
		const el = effectTemplate.cloneNode(true);
		el.classList.add("hit-idle");
		if (host.appendChild) host.appendChild(el);
		_hitFxPool.push({
			el: el,
			burst: el.querySelector(".hit-burst"),
			ring: el.querySelector(".hit-ring"),
			star: el.querySelector(".hit-star"),
			raf: 0,
			timer: 0
		});
	}
	return _hitFxPool;
}

function sweepHitFxLayer() {
	for (let i = 0; i < _hitFxPool.length; i++) {
		const slot = _hitFxPool[i];
		if (!slot) continue;
		if (slot.raf) { cancelAnimationFrame(slot.raf); slot.raf = 0; }
		if (slot.timer) { clearTimeout(slot.timer); slot.timer = 0; }
		slot.el.classList.add("hit-idle");
	}
}

function popTapEffect(position, count, effect) {
	flashLanePad(position, count);
	const pool = ensureHitFxPool();
	if (!pool.length) return;
	const slot = pool[_hitFxCursor = (_hitFxCursor + 1) % pool.length];
	const a = slot.el;
	if (slot.raf) { cancelAnimationFrame(slot.raf); slot.raf = 0; }
	if (slot.timer) { clearTimeout(slot.timer); slot.timer = 0; }

	// 先切回空闲态停掉旧动画，复用现成 DOM 节点（零 cloneNode / appendChild / remove）
	a.classList.remove("hit-tap", "hit-hold", "hit-flick", "hit-skill", "hit-lite", "hit-done");
	a.classList.add("hit-idle");

	const idx = lanePadIndex(position, count);
	const pos = count > 1 && _cachedLanePadPos.length ? _cachedLanePadPos[idx] : null;
	if (pos) {
		a.style.top = pos.y + "px";
		a.style.left = pos.x + "px";
	} else {
		let angle = (270 + 120 * position / Math.max(1, count - 1)) * Math.PI / 180;
		a.style.top = `calc(50% - ${40 + 80 * Math.sin(angle)} * var(--ruler))`;
		a.style.left = `calc(50% + ${80 * Math.cos(angle)} * var(--ruler))`;
	}

	const kind = HIT_EFFECT_CLASS[effect] || "hit-tap";
	a.classList.add(kind);
	const lite = document.body.classList.contains("live-perf");
	if (lite) a.classList.add("hit-lite");

	if (slot.burst) {
		const bSrc = kind === "hit-hold"
			? "assets/official_fx/music_fx_hit_b.png"
			: (kind === "hit-skill"
				? "assets/official_fx/music_es_notes_effect_circle.png"
				: "assets/official_fx/music_fx_hit_a.png");
		if (slot.burst.getAttribute("src") !== bSrc) slot.burst.setAttribute("src", bSrc);
	}
	if (slot.ring && !lite) {
		const rSrc = kind === "hit-skill"
			? "assets/official_fx/music_es_notes_effect_light.png"
			: "assets/official_fx/music_fx_ring_white.png";
		if (slot.ring.getAttribute("src") !== rSrc) slot.ring.setAttribute("src", rSrc);
	}
	if (slot.star) {
		const sSrc = kind === "hit-flick"
			? "assets/official_fx/music_fx_five_star.png"
			: (kind === "hit-skill"
				? "assets/official_fx/music_effect_star.png"
				: "assets/official_fx/music_fx_star.png");
		if (slot.star.getAttribute("src") !== sSrc) slot.star.setAttribute("src", sSrc);
	}

	slot.raf = requestAnimationFrame(function () {
		slot.raf = 0;
		a.classList.remove("hit-idle");
	});
	slot.timer = setTimeout(function () {
		slot.timer = 0;
		a.classList.add("hit-idle");
	}, lite ? 300 : 480);
}

const COMBO_DIGIT_BASE = "assets/official_notes/musicgame_combo_text_";
const COMBO_TAG = {
	normal: "assets/official_notes/musicgame_tag_combo.png",
	perfect: "assets/official_notes/musicgame_tag_combo_pf.png",
	amazing: "assets/official_notes/musicgame_tag_combo_am.png"
};

function precacheComboArt() {
	try {
		["", "pf_", "am_"].forEach(function (prefix) {
			for (let d = 0; d <= 9; d++) {
				const img = new Image();
				img.decoding = "async";
				img.src = COMBO_DIGIT_BASE + prefix + d + ".png";
			}
		});
		Object.keys(COMBO_TAG).forEach(function (k) {
			const img = new Image();
			img.decoding = "async";
			img.src = COMBO_TAG[k];
		});
	} catch (e) {}
}

let _comboDigitsCache = { str: "", kind: "" };
/** 全彩连击：Amazing/Perfect 保持彩字；一旦 Great/Good/Bad 则白字直到本局结束 */
let comboColorAlive = true;

function renderComboDigits(n, kind) {
	const box = document.getElementById("combo_num");
	const tag = document.getElementById("combo_word");
	if (!box) return;
	const prefix = kind === "amazing" ? "am_" : kind === "perfect" ? "pf_" : "";
	const s = String(Math.max(0, n | 0));
	if (s === _comboDigitsCache.str && kind === _comboDigitsCache.kind) return;
	_comboDigitsCache.str = s;
	_comboDigitsCache.kind = kind;
	const imgs = box.querySelectorAll("img");
	if (imgs.length === s.length) {
		for (let i = 0; i < s.length; i++) {
			const src = COMBO_DIGIT_BASE + prefix + s[i] + ".png";
			if (imgs[i].getAttribute("src") !== src) imgs[i].src = src;
			imgs[i].alt = s[i];
		}
	} else {
		box.innerHTML = "";
		for (const ch of s) {
			const img = document.createElement("img");
			img.src = COMBO_DIGIT_BASE + prefix + ch + ".png";
			img.alt = ch;
			img.draggable = false;
			box.appendChild(img);
		}
	}
	if (tag && tag.tagName === "IMG") {
		const tsrc = COMBO_TAG[kind] || COMBO_TAG.normal;
		if (tag.getAttribute("src") !== tsrc) tag.src = tsrc;
	}
}

const gradA = $("#grad_a"), gradB = $("#grad_b"), gradC = $("#grad_c"), gradS = $("#grad_s"),
 	  gaugeA = $(".gauge-a"), gaugeB = $(".gauge-b"), gaugeC = $(".gauge-c"), gaugeS = $(".gauge-s"), gauge2 = $(".gauge-s2, .gauge-sp"),
	  grads = $(".grads"), gaugeFill = $("#gauge_fill"), scoreGaugeRect = $("rect", "#gauge2"),
	  scoreNum = $("#score_num"), scoreNumBase = $(".base", scoreNum), scoreNumShow = $(".show", scoreNum), scoreUp = $("#score_up"),
	  volGaugeRect = $("rect", "#gauge"),
	  ensGaugeRect = $("#ens_fill"),
	  chartDiffSelect = $("#chart_diff"),
	  noteContainer = $("#note_container"),
	  fpsShow = $("#fps");

const SCORE_GRADES = [
	[0, 60000, 200000, 360000, 600000, 1800000],
	[0, 60000, 200000, 360000, 600000, 1800000],
	[0, 66000, 220000, 396000, 660000, 1960000],
	[0, 72000, 240000, 432000, 720000, 2160000],
	[0, 72000, 240000, 432000, 720000, 2160000]
];
/** 刻度字母的 left：与 SVG 刻度线同一套坐标（viewBox 993，刻度 x = p*973+10），用百分比随条宽缩放 */
function markLeft(p) {
	const pct = ((p * 973 + 10) / 993) * 100;
	return `calc(${pct.toFixed(3)}% - 1.5 * var(--ruler))`;
}
let _scoreUiReady = false;
let _scoreUiOverS = false;
let _scoreUiDiff = -1;
let _lastScoreText = "";
let _lastScoreWidth = -1;
let _lastVolWidth = -1;
let _lastEnsWidth = -1;
let _judgeEl = null;
let _judgeFsEl = null;

function formatScoreText(score, challenge) {
	if (challenge) {
		const t = (score / 1000).toFixed(3) + "%";
		return t.padStart(8, "0");
	}
	return String(score | 0).padStart(8, "0");
}

function setScoreNumText(text) {
	if (text === _lastScoreText) return;
	_lastScoreText = text;
	const show = scoreNumShow && scoreNumShow[0];
	const base = scoreNumBase && scoreNumBase[0];
	if (show) show.textContent = text;
	if (base) base.textContent = text;
}

function ensureScoreGaugeChrome(difficulty, overS, challenge) {
	if (_scoreUiReady && _scoreUiDiff === difficulty && _scoreUiOverS === overS && !challenge)
		return;
	_scoreUiReady = true;
	_scoreUiDiff = difficulty;
	_scoreUiOverS = overS;
	$(".gauge-letters").hide();
	const grades = SCORE_GRADES[difficulty] || SCORE_GRADES[0];
	if (challenge) {
		gaugeFill.attr("fill", "url(#g4)");
		gaugeS.show();
		gaugeA.css({left: markLeft(0.8)}).show();
		gaugeB.css({left: markLeft(0.5)}).show();
		gaugeC.css({left: markLeft(0.3)}).show();
		grads.show();
		gradS.attr("d", `M${0.975 * 973 + 10},10 l0,40 Z`);
		gradA.attr("d", `M${0.8 * 973 + 10},10 l0,40 Z`);
		gradB.attr("d", `M${0.5 * 973 + 10},10 l0,40 Z`);
		gradC.attr("d", `M${0.3 * 973 + 10},10 l0,40 Z`);
		return;
	}
	if (!overS) {
		gaugeFill.attr("fill", "url(#g4)");
		gaugeS.show();
		gauge2.hide();
		gaugeA.css({left: markLeft(grades[3] / grades[4])}).show();
		gaugeB.css({left: markLeft(grades[2] / grades[4])}).show();
		gaugeC.css({left: markLeft(grades[1] / grades[4])}).show();
		grads.show();
		// S 刻度在条末；此前未写 gradS，看起来像「积分条解不出来」
		gradS.attr("d", `M${0.975 * 973 + 10},10 l0,40 Z`);
		gradA.attr("d", `M${grades[3] / grades[4] * 973 + 10},10 l0,40 Z`);
		gradB.attr("d", `M${grades[2] / grades[4] * 973 + 10},10 l0,40 Z`);
		gradC.attr("d", `M${grades[1] / grades[4] * 973 + 10},10 l0,40 Z`);
	} else {
		gaugeFill.attr("fill", "url(#g3)");
		gauge2.show();
		grads.hide();
	}
}

function showScore(score, difficulty) {
	const grades = SCORE_GRADES[difficulty] || SCORE_GRADES[0];
	let width = 0;
	if (isChallenge) {
		ensureScoreGaugeChrome(difficulty, false, true);
		width = (score / 1000) * 9.75;
		setScoreNumText(formatScoreText(score, true));
	} else {
		const overS = score >= grades[4];
		ensureScoreGaugeChrome(difficulty, overS, false);
		width = overS
			? Math.min(1, (score - grades[4]) / (grades[5] - grades[4])) * 975
			: score / grades[4] * 975;
		setScoreNumText(formatScoreText(score, false));
	}
	if (width !== _lastScoreWidth) {
		_lastScoreWidth = width;
		const w = Math.max(0, width);
		// mask 裁切 + 直接改 fill 宽，双写避免部分浏览器 mask 不刷新
		const el = scoreGaugeRect && scoreGaugeRect[0];
		if (el) el.setAttribute("width", w);
		else if (scoreGaugeRect && scoreGaugeRect.attr) scoreGaugeRect.attr("width", w);
		if (gaugeFill && gaugeFill[0]) gaugeFill[0].setAttribute("width", w);
		else if (gaugeFill && gaugeFill.attr) gaugeFill.attr("width", w);
		const track = document.getElementById("score_bar_track");
		if (track) track.style.setProperty("--score-pct", Math.max(0, Math.min(100, (w / 975) * 100)) + "%");
		const fillImg = document.getElementById("score_bar_fill_img");
		if (fillImg) {
			const want = (!isChallenge && score >= grades[4])
				? "assets/official_notes/musicgame_bar_score2.png"
				: "assets/official_notes/musicgame_bar_score1.png";
			if (fillImg.getAttribute("src") !== want) fillImg.setAttribute("src", want);
		}
	}
}

function showVoltage(voltage) {
	const w = voltage * 480;
	if (w === _lastVolWidth) return;
	_lastVolWidth = w;
	const el = volGaugeRect && volGaugeRect[0];
	if (el) el.setAttribute("width", w);
	else volGaugeRect.attr("width", w);
}

function showEnsembleGauge(ensValue) {
	if (!isFinite(ensValue)) ensValue = 0;
	ensValue = ensValue > 1 ? 1 : ensValue < 0 ? 0 : ensValue;
	const w = ensValue * 158;
	if (w === _lastEnsWidth) return;
	_lastEnsWidth = w;
	const el = ensGaugeRect && ensGaugeRect[0];
	if (el) el.setAttribute("width", w);
	else if (ensGaugeRect && ensGaugeRect.attr) ensGaugeRect.attr("width", w);
}

let _judgeFlashRaf = 0;
function setJudgmentFlash(c, w, fs) {
	if (!_judgeEl) _judgeEl = document.getElementById("judgment");
	if (!_judgeFsEl) _judgeFsEl = document.getElementById("judgment_fs");
	if (_judgeEl) {
		// 只改判定等级，保留 top/center/bottom 位置 class（勿整段重写 className）
		_judgeEl.classList.remove("amazing", "perfect", "great", "good", "bad", "miss", "beat2", "beat");
		_judgeEl.classList.add("official-judge", c);
		_judgeEl.dataset.judge = w;
		_judgeEl.style.display = "";
		_judgeEl.style.opacity = "";
		// 用 rAF 重播动画，避免同步 offsetWidth 回流卡顿触控
		if (_judgeFlashRaf) cancelAnimationFrame(_judgeFlashRaf);
		_judgeFlashRaf = requestAnimationFrame(function () {
			_judgeFlashRaf = 0;
			if (_judgeEl) _judgeEl.classList.add("beat2");
		});
	}
	if (_judgeFsEl) _judgeFsEl.dataset.judge = fs || "";
}

let _hitScoreEl = null;
let _hitScoreTimer = 0;
let _hitScoreRaf = 0;
/** 判定下方弹出本键加分（官服 PERFECT +9097 一类） */
function showHitScoreDelta(delta) {
	if (!_hitScoreEl) _hitScoreEl = document.getElementById("hit_score_delta");
	if (!_hitScoreEl) return;
	const n = Math.round(+delta || 0);
	if (!(n > 0)) {
		_hitScoreEl.classList.remove("show");
		_hitScoreEl.textContent = "";
		return;
	}
	_hitScoreEl.textContent = "+" + n;
	_hitScoreEl.classList.remove("show");
	if (_hitScoreRaf) cancelAnimationFrame(_hitScoreRaf);
	_hitScoreRaf = requestAnimationFrame(function () {
		_hitScoreRaf = 0;
		if (_hitScoreEl) _hitScoreEl.classList.add("show");
	});
	clearTimeout(_hitScoreTimer);
	_hitScoreTimer = setTimeout(function () {
		_hitScoreEl.classList.remove("show");
	}, 720);
}

let touches = {};

function laneFromClient(x, y) {
	return (Math.atan2((window.innerHeight / 2 - 40 * ruler) - y, x - window.innerWidth / 2) * 180 / Math.PI + 90) * (numLanes - 1) / 120;
}

function beginTouch(id, x, y) {
	resumeSeCtx();
	const lane = laneFromClient(x, y);
	touches[id] = {
		x: x,
		y: y,
		_refX: x,
		_refY: y,
		anchorLane: lane,
		oldLane: lane,
		newLane: lane,
		flickX: 0,
		flickY: 0,
		flickXSize: 0,
		flickYSize: 0,
		phase: 0,
		_instantJudged: false
	};
	tryInstantTapJudge(id);
}

function updateTouch(id, x, y, ended) {
	if (!touches[id]) return;
	const t = touches[id];
	let _oldFlickX = t.flickX,
		_oldFlickY = t.flickY;
	t.oldLane = t.newLane;
	t.newLane = laneFromClient(x, y);
	t.flickX = signWithThreshold(x - t._refX, 1.5 * ruler);
	t.flickY = signWithThreshold(y - t._refY, 1.5 * ruler);
	t.flickXSize = Math.abs(x - t._refX);
	t.flickYSize = Math.abs(y - t._refY);
	t.x = x;
	t.y = y;
	if (_oldFlickX != t.flickX && _oldFlickX != 0) {
		t._refX = t.x;
		t.anchorLane = t.oldLane;
	}
	if (_oldFlickY != t.flickY && _oldFlickY != 0) {
		t._refY = t.y;
		t.anchorLane = t.oldLane;
	}
	if (t.phase == 0 && ended)
		t.phase = 3;
	else
		t.phase = 1 + (ended ? 1 : 0);
	tryInstantFlickJudge(id);
	if (ended) tryInstantHoldEndJudge(id);
}

function signWithThreshold(value, threshold) {
	if (Math.abs(value) < threshold) return 0;
	return Math.sign(value);
}

// 触摸（手机 / iPad）：原生 passive:false，防止 Safari 多指快打被系统手势劫持导致整段失效
(function bindTouchAreaNative() {
	const el = document.getElementById("touch_area");
	if (!el) return;
	el.addEventListener("touchstart", function (e) {
		if (!playMode) return;
		e.preventDefault();
		for (let i = 0; i < e.changedTouches.length; i++) {
			const touch = e.changedTouches[i];
			beginTouch(touch.identifier, touch.clientX, touch.clientY);
		}
	}, { passive: false });

	const onTouchUpdate = function (e) {
		if (!playMode) return;
		e.preventDefault();
		const ended = e.type !== "touchmove";
		const cancelled = e.type === "touchcancel";
		for (let i = 0; i < e.changedTouches.length; i++) {
			const touch = e.changedTouches[i];
			if (cancelled) {
				delete touches[touch.identifier];
			} else {
				updateTouch(touch.identifier, touch.clientX, touch.clientY, ended);
			}
		}
	};
	el.addEventListener("touchmove", onTouchUpdate, { passive: false });
	el.addEventListener("touchend", onTouchUpdate, { passive: false });
	el.addEventListener("touchcancel", onTouchUpdate, { passive: false });

	// 屏蔽 iPadOS Safari 双指缩放手势与长按菜单
	const stopGesture = function (e) {
		if (!playMode) return;
		e.preventDefault();
	};
	el.addEventListener("gesturestart", stopGesture, { passive: false });
	el.addEventListener("gesturechange", stopGesture, { passive: false });
	el.addEventListener("gestureend", stopGesture, { passive: false });
	el.addEventListener("contextmenu", stopGesture);
})();

// 鼠标 / 触控笔（电脑网页必须支持，否则会一直 MISS）
$("#touch_area").on("mousedown", function(e) {
	if (!playMode || e.button !== 0) return;
	e.preventDefault();
	beginTouch("mouse", e.clientX, e.clientY);
});
$(window).on("mousemove", function(e) {
	if (!playMode || !touches.mouse) return;
	updateTouch("mouse", e.clientX, e.clientY, false);
});
$(window).on("mouseup mouseleave", function(e) {
	if (!touches.mouse) return;
	updateTouch("mouse", e.clientX, e.clientY, true);
});

let bpmTimings = {}, notes = [], ensembleStart = -1, ensembleNote = -1, ensembleEnd = -1, tracks = {};
let _activeNoteStart = 0;
let _notePool = {};
let _overlayCanvas = null, _overlayCtx = null, _overlayW = 0, _overlayH = 0, _overlayDpr = 1;
let _lastViewportW = 0, _lastViewportH = 0;

function syncOverlayCanvasSize() {
	if (!_overlayCanvas) _overlayCanvas = document.getElementById("chart_overlay_canvas");
	const vw = (_overlayCanvas && _overlayCanvas.clientWidth) || document.documentElement.clientWidth || window.innerWidth;
	const vh = (_overlayCanvas && _overlayCanvas.clientHeight) || document.documentElement.clientHeight || window.innerHeight;
	if (vw > 0 && vh > 0 && (vw !== _lastViewportW || vh !== _lastViewportH)) {
		_lastViewportW = vw;
		_lastViewportH = vh;
		let nextRuler = vh / 100;
		if (vw < 1.732 * vh) nextRuler = vw / 173.2;
		if (Math.abs(nextRuler - ruler) > 0.001) {
			ruler = nextRuler;
			document.documentElement.style.setProperty("--ruler", ruler + "px");
			invalidateLanePadCache();
		}
	}
	if (!_overlayCanvas) return;
	const dpr = Math.min(window.devicePixelRatio || 1, 2);
	const w = Math.max(1, Math.round(vw * dpr));
	const h = Math.max(1, Math.round(vh * dpr));
	if (_overlayW !== w || _overlayH !== h || _overlayDpr !== dpr) {
		_overlayCanvas.width = w;
		_overlayCanvas.height = h;
		_overlayW = w;
		_overlayH = h;
		_overlayDpr = dpr;
		_overlayCtx = _overlayCanvas.getContext("2d");
	}
}

function clearOverlayCanvas() {
	if (_overlayCtx && _overlayW > 0 && _overlayH > 0) {
		_overlayCtx.setTransform(1, 0, 0, 1, 0, 0);
		_overlayCtx.clearRect(0, 0, _overlayW, _overlayH);
	}
}

/** 硬件加速 Canvas 2D 绘制长条白带（与原 2500×2500 SVG 几何与拐角完全对齐，0 DOM 节点、0 字符串拼接） */
function drawHoldOnCanvas(ctx, note, tt, laneDenom, deg2rad) {
	const pathPts = note.followPath;
	if (!pathPts || pathPts.length < 2) return;
	const nPts = pathPts.length;
	const params = [];
	for (let k = 0; k < nPts; k++) {
		const t = pathPts[k][0];
		const p = pathPts[k][1];
		const mRaw = multiplier(tt - t);
		const m = mRaw < 1 / 3 ? 1 / 3 : (mRaw > 1 ? 1 : mRaw);
		const d = 95 + 705 * (m - 1 / 3) * 1.5;
		const r = 65 * noteSize * m;
		const a = (270 + 120 * p / laneDenom) * deg2rad;
		params.push({
			m: m,
			d: d,
			r: r,
			x: 1250 + d * Math.cos(a),
			y: 1250 - d * Math.sin(a)
		});
	}
	while (params.length > 2 && params[0].m >= 1 && params[1].m >= 1) params.shift();
	while (params.length > 2 && params[params.length - 1].d <= 95.5 && params[params.length - 2].d <= 95.5) params.pop();
	const l = params.length;
	if (l < 2) return;

	const segAng = new Array(l - 1);
	for (let i = 0; i < l - 1; i++) {
		segAng[i] = Math.atan2(params[i + 1].y - params[i].y, params[i + 1].x - params[i].x);
	}

	const HALF_PI = Math.PI * 0.5;
	ctx.beginPath();
	// 1. 左侧边：从头到尾
	for (let i = 0; i < l - 1; i++) {
		const a = segAng[i] - HALF_PI;
		const ca = Math.cos(a), sa = Math.sin(a);
		const p0 = params[i], p1 = params[i + 1];
		if (i === 0) ctx.moveTo(p0.x + p0.r * ca, p0.y + p0.r * sa);
		else ctx.lineTo(p0.x + p0.r * ca, p0.y + p0.r * sa);
		ctx.lineTo(p1.x + p1.r * ca, p1.y + p1.r * sa);
		if (i < l - 2) {
			let diff = segAng[i + 1] - segAng[i];
			while (diff <= -Math.PI) diff += Math.PI * 2;
			while (diff > Math.PI) diff -= Math.PI * 2;
			if (diff > 0.001) {
				ctx.arc(p1.x, p1.y, p1.r, a, segAng[i + 1] - HALF_PI, false);
			}
		}
	}
	// 2. 尾端半圆帽
	const last = params[l - 1];
	const lastA = segAng[l - 2];
	ctx.arc(last.x, last.y, last.r, lastA - HALF_PI, lastA + HALF_PI, false);

	// 3. 右侧边：从尾回退到头
	for (let i = l - 2; i >= 0; i--) {
		const a = segAng[i] + HALF_PI;
		const ca = Math.cos(a), sa = Math.sin(a);
		const p0 = params[i], p1 = params[i + 1];
		ctx.lineTo(p1.x + p1.r * ca, p1.y + p1.r * sa);
		ctx.lineTo(p0.x + p0.r * ca, p0.y + p0.r * sa);
		if (i > 0) {
			let diff = segAng[i] - segAng[i - 1];
			while (diff <= -Math.PI) diff += Math.PI * 2;
			while (diff > Math.PI) diff -= Math.PI * 2;
			if (diff < -0.001) {
				ctx.arc(p0.x, p0.y, p0.r, a, segAng[i - 1] + HALF_PI, false);
			}
		}
	}
	// 4. 头端半圆帽
	const first = params[0];
	const firstA = segAng[0];
	ctx.arc(first.x, first.y, first.r, firstA + HALF_PI, firstA - HALF_PI, false);
	ctx.closePath();
	ctx.fill();
}
let totalCombo = 0, totalCount = 0, totalSkills = 0, totalEnsemble = 0;
let headCursor = -1, tailCursor = -1;
let marks = [];

let score = 0, combo = 0, maxCombo = 0, notePassed = 0, stats = 720000;
let judgeCounts = { amazing: 0, perfect: 0, great: 0, good: 0, bad: 0, miss: 0 };
let liveResultShown = false;
let volSP = 0, ensSP = 0, vol = 0.2;
let skills = [];
let asTimeout = null;
let ensemble = -Infinity;
let offset = 0, songChartOffset = 0, hiSpeed = 7, numLanes = 0, noteSize = 0.7;

/** 曲目级偏移（秒）：nowTime = audioTime + offset + songChartOffset */
window.setSongChartOffset = function (sec) {
	songChartOffset = +sec || 0;
};

function chartNowTime() {
	const audio = VideoSource && VideoSource.player ? VideoSource.player.getCurrentTime() : 0;
	if (window.OfficialJudge && OfficialJudge.chartNow)
		return OfficialJudge.chartNow(audio, offset, songChartOffset);
	return audio + offset + songChartOffset;
}

function laneHitRadius() {
	return 1.05;
}

/** Amazing 仅 Special（极难）；其它难度最高 Perfect */
function judgeOpts() {
	return { allowAmazing: !!isChallenge };
}

function unlockHitSE() {
	resumeSeCtx();
	loadSeBuffers(sePackId || "se1");
	// HTMLAudio 仅作回退；有 Web Audio 缓冲后不再逐个 play 解锁（手机上会卡 BGM）
	if (seBuffersPack && SE_BUFFER_KEYS.some((k) => seBuffers[k])) return;
	try {
		$(".se-tap, .se-segment, .se-flick, .se-skill, .se-spp, .se-hold").each(function () {
			const a = this;
			if (!a || a._seUnlocked) return;
			const p = a.play();
			if (p && p.then)
				p.then(function () {
					a.pause();
					a.currentTime = 0;
					a._seUnlocked = true;
				}).catch(function () {});
			else {
				try {
					a.pause();
					a.currentTime = 0;
				} catch (e2) {}
				a._seUnlocked = true;
			}
		});
	} catch (e) {}
}

function setHitSEVolume(v) {
	setSeGainFromVolume(v);
	const vol = Math.max(0, Math.min(1, (+v || 0) / 100));
	try {
		$(".se-tap, .se-segment, .se-flick, .se-skill, .se-spp, .se-hold").each(function () {
			this.volume = vol;
		});
	} catch (e) {}
}

function setComboVisible(on) {
	const el = document.getElementById("combo");
	if (!el) return;
	if (on) el.classList.add("combo-visible");
	else el.classList.remove("combo-visible");
}

/**
 * 单键（Tap / Hold 头 / SPP）选键：
 * 1) 若正对轨道（laneDist <= 0.55）有窗内候选，优先命中其中最早的音符（防邻轨抢键、防纵连跳键）；
 * 2) 否则在容错半径（laneHitRadius）内按轨道距离最近、再按时间最早命中。
 */
function findBestTapNote(lane, nowTime) {
	const OJ = window.OfficialJudge;
	const radius = laneHitRadius();
	const opts = judgeOpts();
	let bestDirect = null;
	let bestDirectTime = Infinity;
	let bestDirectDist = Infinity;
	let bestNear = null;
	let bestNearDist = Infinity;
	let bestNearTime = Infinity;
	for (let i = _activeNoteStart; i < notes.length; i++) {
		const note = notes[i];
		if (note.processed) continue;
		if (note.time - nowTime > 0.45) continue;
		if (note.type !== 0 && note.type !== 3) continue;
		const dist = Math.abs(note.pos - lane);
		if (dist >= radius) continue;
		const timeDiff = nowTime - note.time;
		const graded = OJ && OJ.gradeTap ? OJ.gradeTap(timeDiff, opts) : null;
		if (!graded) continue;
		if (dist <= 0.55) {
			if (note.time < bestDirectTime - 1e-4 || (Math.abs(note.time - bestDirectTime) <= 1e-4 && dist < bestDirectDist)) {
				bestDirect = { note, graded };
				bestDirectTime = note.time;
				bestDirectDist = dist;
			}
		} else if (!bestDirect) {
			if (dist < bestNearDist - 1e-4 || (Math.abs(dist - bestNearDist) <= 1e-4 && note.time < bestNearTime)) {
				bestNear = { note, graded };
				bestNearDist = dist;
				bestNearTime = note.time;
			}
		}
	}
	return bestDirect || bestNear;
}

/** 手指本帧轨迹（oldLane -> newLane）是否扫过音符轨道 */
function isLaneSwept(notePos, touch, radius) {
	const a = touch.oldLane >= 0 ? touch.oldLane : touch.newLane;
	const b = touch.newLane;
	const lo = Math.min(a, b) - radius;
	const hi = Math.max(a, b) + radius;
	return notePos >= lo && notePos <= hi;
}

/** Flick 划动覆盖区：仅覆盖当前帧轨迹（oldLane -> newLane）及距离不超过 1.2 格的起点，避免长条拖拽跨轨误吃 */
function isLaneInFlickSpan(notePos, touch, radius) {
	const b = touch.oldLane >= 0 ? touch.oldLane : touch.newLane;
	const c = touch.newLane;
	const rawAnchor = typeof touch.anchorLane === "number" ? touch.anchorLane : c;
	const a = Math.abs(rawAnchor - c) <= 1.2 ? rawAnchor : b;
	const lo = Math.min(a, b, c) - radius;
	const hi = Math.max(a, b, c) + radius;
	return notePos >= lo && notePos <= hi;
}

/** 统一 Flick 判定：支持快扫、防连续划动跨拍提前吃成 FAST BAD 断连 */
function tryJudgeFlick(touch, nowTime) {
	const OJ = window.OfficialJudge;
	if (!OJ || !OJ.gradeFlick) return false;
	// 刚消费完前一个 Flick 的极短去抖窗口（55ms），防止单次划动余波直接吞掉紧随其后的下一颗
	if (touch._flickCooldownUntil && nowTime < touch._flickCooldownUntil) return false;
	const radius = laneHitRadius();
	const opts = judgeOpts();
	const earlyMinDist = 2.5 * ruler;
	const recentlyHit = touch._lastHitTime != null && (nowTime - touch._lastHitTime) < 0.16;
	let best = null;
	let bestTime = Infinity;
	let bestDist = Infinity;
	for (let i = _activeNoteStart; i < notes.length; i++) {
		const note = notes[i];
		if (note.processed || note.type !== 2) continue;
		if (note.time - nowTime > 0.45) continue;
		const dir = note.isUDFlick ? touch.flickY : touch.flickX;
		if (!dir || note.flickDir != dir) continue;
		if (!isLaneInFlickSpan(note.pos, touch, radius)) continue;
		const timeDiff = nowTime - note.time;
		const flickSize = note.isUDFlick ? touch.flickYSize : touch.flickXSize;
		if (flickSize <= earlyMinDist && timeDiff < 0) continue;
		// 刚打完前一键（含长条尾 Flick）时，绝不把后面尚未临近判定线的 Flick 提前判成 FAST BAD 断连
		if (recentlyHit && timeDiff < -0.11) continue;
		const graded = OJ.gradeFlick(timeDiff, opts);
		if (!graded) continue;
		const anchor = typeof touch.anchorLane === "number" ? touch.anchorLane : touch.newLane;
		const dist = Math.min(Math.abs(note.pos - anchor), Math.abs(note.pos - touch.newLane));
		if (note.time < bestTime - 1e-4 || (Math.abs(note.time - bestTime) <= 1e-4 && dist < bestDist)) {
			best = { note, graded };
			bestTime = note.time;
			bestDist = dist;
		}
	}
	if (!best) return false;
	addScore(best.note, best.graded.judgment, best.graded.fs);
	touch._refX = touch.x;
	touch._refY = touch.y;
	touch.anchorLane = touch.newLane;
	touch.flickX = 0;
	touch.flickY = 0;
	touch.flickXSize = 0;
	touch.flickYSize = 0;
	touch._lastHitTime = nowTime;
	touch._flickCooldownUntil = nowTime + 0.055;
	return true;
}

/** 按下瞬间立刻判单键，避免等下一帧 mainLoop 导致「点到了却没判定」 */
function tryInstantTapJudge(touchId) {
	if (!playMode || !touches[touchId]) return;
	const touch = touches[touchId];
	if (touch.phase !== 0 && touch.phase !== 3) return;
	const nowTime = chartNowTime();
	const hit = findBestTapNote(touch.newLane, nowTime);
	if (hit) {
		addScore(hit.note, hit.graded.judgment, hit.graded.fs);
		touch._instantJudged = true;
		touch._lastHitTime = nowTime;
	}
}

/** 划动 / 抬手瞬间立刻判 Flick，避免同帧快扫或掉帧吞滑键 */
function tryInstantFlickJudge(touchId) {
	if (!playMode || !touches[touchId]) return;
	tryJudgeFlick(touches[touchId], chartNowTime());
}

/** 抬手瞬间立刻判滑条尾端，避免掉帧导致尾判漏掉 */
function tryInstantHoldEndJudge(touchId) {
	if (!playMode || !touches[touchId]) return;
	const touch = touches[touchId];
	const OJ = window.OfficialJudge;
	if (!OJ || !OJ.gradeTap) return;
	const nowTime = chartNowTime();
	const radius = laneHitRadius();
	const opts = judgeOpts();
	for (let i = _activeNoteStart; i < notes.length; i++) {
		const note = notes[i];
		if (note.processed || note.type !== 1) continue;
		if (note.time - nowTime > 0.45) continue;
		if (!isLaneSwept(note.pos, touch, radius)) continue;
		const graded = OJ.gradeTap(nowTime - note.time, opts);
		if (graded && graded.judgment >= 2)
			addScore(note, graded.judgment, graded.fs);
	}
}
let stopTime = 0;
/** 谱面自身结束时刻（未按 BGM 拉长前）；Easy 等短谱会早于歌曲 */
let chartStopTime = 0;
let chartEndNotified = false;
let fps = Array(50).fill(0), fpsCursor = 0;
let holdSEPlaying = false;
let holdPathFrame = 0;
let asRaf = 0;
let comboSP1 = 0, comboSP2 = 0, comboSP1Lv = 0, comboSP2Lv = 0, perfectSP = 0;
let hasEnsembleNote = false;
let isChallenge = false, aaScore = 0;

let scrollChangeEnd = 0;
let targetScrollSpeed = 1;
let currentScrollSpeed = 1;
let originalScrollSpeed = 1;
let scrollSpeedMarkers = [];

let tapSE = $(".se-tap"), tapSECursor = 0, tapSELength = tapSE.length;
let segmentSE = $(".se-segment"), segmentSECursor = 0, segmentSELength = segmentSE.length;
let holdSE = $(".se-hold"), holdSECursor = 0, holdSELength = holdSE.length;
let sppSE = $(".se-spp"), sppSECursor = 0, sppSELength = sppSE.length;
let skillSE = $(".se-skill"), skillSECursor = 0, skillSELength = skillSE.length;
let flickSE = $(".se-flick"), flickSECursor = 0, flickSELength = flickSE.length;

function bankerRound(v) {
	let _v = Math.round(v);
	if (v % 2 == 0.5) _v--;
	return _v;
}

let judgmentSPTimeout = null;

function playNoteSE(note) {
	try {
		let key = "tap";
		if (note.isSkill) key = "skill";
		else if (note.type == 3) key = "spp";
		else if (note.type == 2) key = "flick";
		else if (note.type == 1) key = "segment";
		if (playSeBuffer(key)) return;
		// 手机上流畅优先：没有 Web Audio 缓冲时宁可不响，也不用 HTMLAudio 卡 BGM
		if (document.body.classList.contains("live-perf") || preferPerfMode()) return;
		// 回退：HTMLAudio（桌面旧环境）
		let p = null;
		if (note.isSkill) p = skillSE[skillSECursor = (skillSECursor + 1) % skillSELength];
		else if (note.type == 3) p = sppSE[sppSECursor = (sppSECursor + 1) % sppSELength];
		else if (note.type == 2) p = flickSE[flickSECursor = (flickSECursor + 1) % flickSELength];
		else if (note.type == 1) p = segmentSE[segmentSECursor = (segmentSECursor + 1) % segmentSELength];
		else p = tapSE[tapSECursor = (tapSECursor + 1) % tapSELength];
		if (!p) return;
		try {
			p.currentTime = 0;
		} catch (e2) {}
		const play = p.play();
		if (play && play.catch) play.catch(function () {});
	} catch (e) {}
}

function releaseNoteElement(note) {
	const el = note.noteElement;
	if (!el) return;
	note.noteElement = null;
	el.style.visibility = "hidden";
	el.style.transform = "translate3d(-9999px,-9999px,0)";
	const key = el._poolKey;
	if (key != null) {
		if (!_notePool[key]) _notePool[key] = [];
		_notePool[key].push(el);
	} else {
		try { el.remove(); } catch (e) {}
	}
}

function detachNoteVisual(note) {
	releaseNoteElement(note);
	note.holdSegmentElement = null;
	note.simulHintElement = null;
}

function addScore(note, judgment, fs) {
	note.processed = true;
	detachNoteVisual(note);

	let judgmentSupport = false;
	if (perfectSP > 0 && (judgment == 2 || judgment == 3)) {
		perfectSP--;
		judgment = 4;
		judgmentSupport = true;
	}
	else if (comboSP1 > 0 && (judgment < 2 && judgment >= 1 - (comboSP1Lv > 1))) {
		comboSP1--;
		judgment = 2 + (comboSP1Lv >= 3) + (comboSP1Lv == 5);
		judgmentSupport = true;
	}
	else if (comboSP2 > 0 && (judgment < 2 && judgment >= 1 - (comboSP2Lv > 1))) {
		comboSP2--;
		judgment = 2 + (comboSP2Lv >= 3) + (comboSP2Lv == 5);
		judgmentSupport = true;
	}

	let j = Math.random();
	let c = "", m = 0, a = 0;
	let judgmentFS = "";

	if (judgment == 5) {
		c = "amazing";
		m = 1;
		a = 10;
		judgeCounts.amazing++;
	}
	else if (judgment == 4) {
		c = "perfect";
		m = 1;
		a = 9;
		judgeCounts.perfect++;
	}
	else if (judgment == 3) {
		c = "great";
		m = 0.8;
		a = 5;
		judgmentFS = fs;
		judgeCounts.great++;
	}
	else if (judgment == 2) {
		c = "good";
		m = 0.5;
		a = 1;
		judgmentFS = fs;
		judgeCounts.good++;
	}
	else {
		combo = 0;
		c = judgment == 1 ? "bad" : "miss";
		judgmentFS = judgment == 1 ? fs : "";
		if (judgment == 1) judgeCounts.bad++;
		else judgeCounts.miss++;
		vol -= 0.5 * [1, 0.5, 1, 0][note.type] / (10 + volSP);
	}

	// 先播打击光效再藏 UI：SPP 成功会立刻 hide hit_fx_layer，原先顺序导致「spp特效没有显示」
	if (judgment > 0) {
		const fxKind = note.type == 3 ? 3 : (note.type + (note.isHoldHead ? 1 : 0));
		popTapEffect(note.pos, numLanes, fxKind);
		playNoteSE(note);
	}

	if (judgment > 1) {
		combo++;
		if (combo > maxCombo) maxCombo = combo;
		vol += 1.2 * m * [1, 0.5, 1, 5][note.type] / (totalCount - hasEnsembleNote * 9);
		if (note.type == 3) {
			// 留给 SPP 圈光播完再藏判定线
			setTimeout(function () { startEnsembleSuccess(); }, 220);
		} else if (note.addEnsemble && totalEnsemble > 0)
			ensemble += (13 + ensSP) * m * [1, 0.5, 1][note.type] / 10 / totalEnsemble;
	}
	else if (note.type == 3)
		endEnsembleTime(false);

	vol = vol > 1 ? 1 : vol < 0 ? 0 : vol;

	let w = c.toUpperCase();
	
	let mult = 1;
	if (combo * 10 > totalCombo * 9) mult = 2;
	else if (combo * 10 > totalCombo * 7) mult = 1.8;
	else if (combo * 10 > totalCombo * 4) mult = 1.6;
	else if (combo * 10 > totalCombo * 2) mult = 1.4;
	else if (combo * 10 > totalCombo) mult = 1.2;

	let t = VideoSource.player.getCurrentTime();
	for (let i of skills) {
		if (!i[2]) {
			if (note.isSkill) {
				i[2] = judgment < 2 ? -t : t;
				scoreUp.addClass("in-effect");
				break;
			}
		}
		else if (i[2] > 0 && t - i[2] < i[0])
			mult += i[1] / 100;
	}

	const prevScore = score;
	let hitGain = 0;
	const nextScore =
		isChallenge && !playMode
			? Math.floor(10000 * (aaScore += a * [1, 0.5, 1, ensemble >= 1 ? 10 : 1][note.type]) / totalCount)
			: (score += (hitGain = bankerRound(bankerRound(stats * 2 / totalCount) * mult * [1, 0.5, 1, ensemble >= 1 ? 10 : 1][note.type] * m)));
	if (isChallenge && !playMode) hitGain = Math.max(0, nextScore - prevScore);
	const diff = +chartDiffSelect.val();
	// 全彩粘性：非 Perfect 档（红/黄等）破彩后本局一律白字，不再「打彩出彩、打普通出白」
	if (judgment > 0 && judgment < 4) comboColorAlive = false;
	const comboKind = !comboColorAlive ? "normal" : judgment >= 5 ? "amazing" : "perfect";
	const lite = document.body.classList.contains("live-perf");

	// 同帧多键（双押/16分连打）合批到单次 rAF 刷新 UI，彻底不阻塞 touchstart 主线程
	_pendingHitUI = {
		nextScore,
		diff,
		vol,
		ensemble,
		combo,
		comboKind,
		c,
		w,
		judgmentFS,
		judgment,
		hitGain,
		lite,
		judgmentSupport
	};
	if (!_hitUIRaf) {
		_hitUIRaf = requestAnimationFrame(flushHitUI);
	}
}

let _pendingHitUI = null;
let _hitUIRaf = 0;
function flushHitUI() {
	_hitUIRaf = 0;
	const p = _pendingHitUI;
	if (!p) return;
	_pendingHitUI = null;
	showScore(p.nextScore, p.diff);
	showVoltage(p.vol);
	showEnsembleGauge(p.ensemble);
	if (p.combo > 0) {
		renderComboDigits(p.combo, p.comboKind);
		setComboVisible(true);
	} else {
		setComboVisible(false);
	}
	setJudgmentFlash(p.c, p.w, p.judgmentFS);
	if (p.judgment > 1) showHitScoreDelta(p.hitGain);
	else showHitScoreDelta(0);
	if (!p.lite) {
		const comboEl = document.getElementById("combo");
		if (comboEl && p.combo > 0) {
			comboEl.classList.remove("beat");
			requestAnimationFrame(function () {
				comboEl.classList.add("beat");
			});
		}
	}
	if (p.judgmentSupport) {
		if (judgmentSPTimeout) clearTimeout(judgmentSPTimeout);
		$("#judgment_sp").show();
		judgmentSPTimeout = setTimeout(function () {
			$("#judgment_sp").hide();
		}, 1000);
	}
}

function startEnsembleTime() {
	// 仅开始灌槽时才出黄光圈；平时中心圈保持普通白边
	$("#ens_marker").addClass("ensemble-time");
	$("#ens_gauge").show().prop("hidden", false);
	$("#ensemble_sp")[["show", "hide"][+!ensSP]]();
	$(".lane-pad").addClass("ensemble-glow");
	setJudgmentArc(true);
	applyJudgeLinePads(true);
	ensemble = 0;
	_lastEnsWidth = -1;
	showEnsembleGauge(0);
}

function startEnsembleSuccess() {
	if (ensemble >= 1) {
		// 演出期间判定线也隐藏；结束前再提前恢复，留给后续键接近缓冲
		$("#score, #voltage, #combo, #ens_marker, #menu_btn, #line, #judgment_line, #hit_fx_layer").addClass("hide-ui");
		document.body.classList.add("ensemble-playing");
		sweepHitFxLayer();
	} else {
		endEnsembleTime(false);
	}
}

function endEnsembleTime(resetEnsemble) {
	$("#ens_marker").removeClass("ensemble-time");
	$("#ensemble_sp, #ens_gauge").hide().prop("hidden", true);
	$("#score, #voltage, #combo, #ens_marker, #menu_btn, #line, #judgment_line, #hit_fx_layer, .ui").removeClass("hide-ui");
	document.body.classList.remove("ensemble-playing");
	$(".lane-pad").removeClass("ensemble-glow");
	setJudgmentArc(false);
	applyJudgeLinePads(false);
	if (resetEnsemble)
		ensemble = -Infinity;
	_lastEnsWidth = -1;
	showEnsembleGauge(0);
}

function popNote(note) {
	let noteIndex = -1;
	if (note.type == 3)
		noteIndex = 1;
	else if (note.isSkill)
		noteIndex = 0;
	else if (note.type == 2)
		noteIndex = (5.5 + note.isUDFlick * 2 + note.flickDir / 2) + 7 * 0;
	else if (note.type == 1)
		noteIndex = 4 + 7 * 0;
	else
		noteIndex = (2 + note.isHoldHead) + 7 * 0;

	const isTail = !!(note.follows && note.type == 1 && !note.isHoldHead);
	const key = noteIndex + (isTail ? "_t" : "");
	const bucket = _notePool[key];
	let el = bucket && bucket.length ? bucket.pop() : null;
	if (!el) {
		el = noteTemplates[noteIndex].cloneNode(true);
		// 仅对普通长条尾端/中间节点（type == 1）做小圆差分；长条尾接 Flick（type == 2）保持正常大小
		if (isTail) el.classList.add("hold-tail-note");
		el._poolKey = key;
		const host = noteContainer[0];
		if (host) host.appendChild(el);
		else noteContainer.append(el);
	}
	el.style.visibility = "visible";
	note._isTail = isTail;
	note.noteElement = el;
}

function multiplier(x) {
	return Math.max(0.0001, Math.min(100, 3 ** (x * hiSpeed * currentScrollSpeed / 5)));
}

function maybeNotifyChartEndedEarly(nowTime) {
	if (chartEndNotified || !playMode) return;
	if (!(chartStopTime > 0) || nowTime < chartStopTime) return;
	let dur = 0;
	try {
		const vs = activeVideoSource();
		if (vs && vs.player && typeof vs.player.getDuration === "function")
			dur = +vs.player.getDuration() || 0;
	} catch (e) {}
	if (!(dur > chartStopTime + 3)) return;
	chartEndNotified = true;
	const modal = document.getElementById("live_chart_end_modal");
	const msg = document.getElementById("live_chart_end_msg");
	if (msg) {
		msg.textContent =
			"本难度谱面已结束（约 " +
			Math.round(chartStopTime) +
			" 秒），歌曲仍有约 " +
			Math.round(Math.max(0, dur - chartStopTime)) +
			" 秒。可继续听完，或返回选歌。";
	}
	if (modal) modal.classList.remove("hidden");
}

function mainLoop(t1) {	
	t1 ||= performance.now();
	let nowTime = chartNowTime();
	maybeNotifyChartEndedEarly(nowTime);

	let trackTime = {};
	for (let trackID in tracks) {
		let track = tracks[trackID];
		trackTime[trackID] = nowTime;
		for (let j = 0; j < track.length; j++) {
			if (nowTime >= track[j].start) {
				let length = Math.min(nowTime, j < track.length - 1 ? track[j + 1].start : Infinity) - track[j].start;
				trackTime[trackID] += length * (track[j].speed - 1);
			}
		}
	}

	let playHoldSE = false;
	
	let hasSkill = false;
	for (let skill of skills) {
		if (skill[2] > 0 && nowTime - skill[2] < skill[0])
			hasSkill = true;
	}
	if (!hasSkill && scoreUp[0] && scoreUp[0].classList.contains("in-effect"))
		scoreUp[0].classList.remove("in-effect");

	if (ensemble < 0 && ensembleStart > 0 && ensembleStart <= nowTime && ensembleEnd > nowTime)
		startEnsembleTime();
	else if (ensemble >= 0 && ensembleEnd > 0 && ensembleEnd <= nowTime)
		endEnsembleTime(true);
	// 成功演出：结束前按 hiSpeed 提前恢复 HUD+判定线，给下一颗键留可见接近段
	if (
		document.body.classList.contains("ensemble-playing") &&
		ensembleEnd > 0 &&
		nowTime >= ensembleEnd - Math.max(1.2, 4 / Math.max(0.5, hiSpeed))
	) {
		$("#score, #voltage, #combo, #menu_btn, #line, #judgment_line").removeClass("hide-ui");
	}

	const leadTime = 5 / hiSpeed;
	// 推进单调活跃游标，跳过整曲前半段已判完的音符
	while (_activeNoteStart < notes.length && notes[_activeNoteStart].processed) {
		_activeNoteStart++;
	}

	if (playMode) {
		const OJ = window.OfficialJudge;
		const radius = laneHitRadius();
		const opts = judgeOpts();
		for (let x in touches) {
			let touch = touches[x];
			if ((touch.phase == 0 || touch.phase == 3) && !touch._instantJudged) {
				const hit = findBestTapNote(touch.newLane, nowTime);
				if (hit) {
					addScore(hit.note, hit.graded.judgment, hit.graded.fs);
					touch._instantJudged = true;
				}
			}
			if (touch.phase >= 1) {
				tryJudgeFlick(touch, nowTime);
				for (let i = _activeNoteStart; i < notes.length; i++) {
					let note = notes[i];
					if (note.processed || note.type != 1) continue;
					if (note.time - nowTime > 0.45) continue;
					if (!isLaneSwept(note.pos, touch, radius)) continue;
					let timeDiff = nowTime - note.time;
					const graded = OJ && OJ.gradeTap ? OJ.gradeTap(timeDiff, opts) : null;
					if (touch.phase == 2 || touch.phase == 3) {
						if (graded && graded.judgment >= 2)
							addScore(note, graded.judgment, graded.fs);
					} else if (touch.phase == 1) {
						if (timeDiff >= 0 && graded)
							addScore(note, graded.judgment, graded.fs);
						else if (timeDiff > (OJ && OJ.TAP ? OJ.TAP.good : 0.12))
							addScore(note, 1, "SLOW");
					}
				}
			}
		}
		for (let i of Object.keys(touches)) {
			if (touches[i].phase >= 2)
				delete touches[i];
			else if (touches[i].phase == 0)
				touches[i].phase = 1;
		}
	}

	syncOverlayCanvasSize();
	const vw = _lastViewportW || window.innerWidth;
	const vh = _lastViewportH || window.innerHeight;
	const halfW = vw * 0.5;
	const originY = vh * 0.5 - 40 * ruler;
	const laneDenom = Math.max(1, numLanes - 1);
	const deg2rad = Math.PI / 180;
	const missLimit = (window.OfficialJudge && OfficialJudge.missAfterSec()) || 0.17;
	const drawHolds = [];
	const drawSimuls = [];
	const simulDrawn = new Set();

	for (let i = notes.length - 1; i >= _activeNoteStart; i--) {
		let note = notes[i];
		if (note.processed) continue;

		const tt = trackTime[note.group];
		const isVisible = note.scrollTime - leadTime <= tt;
		const holdVisible = !!(note.follows && note.headScrollTime - leadTime <= tt);
		// 未出场且无长条可见段：直接跳过，避免对整首 1200+ 音符做三角函数与数组分配
		if (!isVisible && !holdVisible && !note.noteElement) continue;

		if (isVisible) {
			let m = multiplier(tt - note.scrollTime);
			if (!(m > 0) || !isFinite(m)) m = 0.0001;
			if (note._cosA === undefined || note._laneDenom !== laneDenom) {
				const ang = (270 + 120 * note.pos / laneDenom) * deg2rad;
				note._cosA = Math.cos(ang);
				note._sinA = Math.sin(ang);
				note._laneDenom = laneDenom;
			}
			const radius = 9.5 + 70.5 * (m - 1 / 3) * 1.5;

			if (!note.noteElement) {
				popNote(note);
			}
			// 纯像素居中 + GPU 合成层缩放（transform-origin: 0 0），消除 Safari 百分比缓存偏移
			const nx = halfW + radius * note._cosA * ruler;
			const ny = originY - radius * note._sinA * ruler;
			const halfNote = (note._isTail ? 9.5 : 14) * noteSize * ruler * m;
			note.noteElement.style.transform = `translate3d(${(nx - halfNote).toFixed(1)}px,${(ny - halfNote).toFixed(1)}px,0) scale(${m.toFixed(4)})`;

			if (note.simul && note.simul.length > 1 && !simulDrawn.has(note.simul)) {
				simulDrawn.add(note.simul);
				let minP = note.pos, maxP = note.pos, sCount = 0;
				for (let s = 0; s < note.simul.length; s++) {
					const sn = note.simul[s];
					if (!sn.processed) {
						if (sCount === 0 || sn.pos < minP) minP = sn.pos;
						if (sCount === 0 || sn.pos > maxP) maxP = sn.pos;
						sCount++;
					}
				}
				if (sCount > 1) {
					drawSimuls.push({ radius2: radius * 10, minP: minP, maxP: maxP });
				}
			}
		}
		else if (note.noteElement) {
			releaseNoteElement(note);
		}

		if (holdVisible) {
			drawHolds.push({ note: note, tt: tt });
		}

		if (!playMode && note.headTime <= nowTime && note.time > nowTime)
			playHoldSE = true;
		if (!playMode && note.time <= nowTime) {
			addScore(note, isChallenge + 4);
		}
		else if (note.time + missLimit <= nowTime)
			addScore(note, 0, "SLOW");
	}

	// 单次硬件加速 Canvas 2D 绘制全部长条白带与同时押白弧线（取代 2500×2500 带 mask 的大 SVG）
	if (_overlayCtx) {
		const ctx = _overlayCtx;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(0, 0, _overlayW, _overlayH);
		if (drawHolds.length || drawSimuls.length) {
			const s = (ruler / 10) * _overlayDpr;
			ctx.setTransform(s, 0, 0, s, (halfW - 125 * ruler) * _overlayDpr, (originY - 125 * ruler) * _overlayDpr);
			if (drawSimuls.length) {
				ctx.strokeStyle = "#ffffff";
				ctx.lineWidth = 8;
				ctx.lineCap = "round";
				for (let k = 0; k < drawSimuls.length; k++) {
					const sm = drawSimuls[k];
					const angle1 = (270 + 120 * sm.maxP / laneDenom) * deg2rad;
					const angle2 = (270 + 120 * sm.minP / laneDenom) * deg2rad;
					ctx.beginPath();
					ctx.arc(1250, 1250, sm.radius2, -angle1, -angle2, false);
					ctx.stroke();
				}
			}
			if (drawHolds.length) {
				ctx.save();
				ctx.beginPath();
				ctx.arc(1250, 1250, 800, 0, Math.PI * 2, false);
				ctx.arc(1250, 1250, 95, 0, Math.PI * 2, true);
				ctx.clip();
				ctx.fillStyle = "rgba(255, 255, 255, 0.56)";
				for (let k = 0; k < drawHolds.length; k++) {
					drawHoldOnCanvas(ctx, drawHolds[k].note, drawHolds[k].tt, laneDenom, deg2rad);
				}
				ctx.restore();
			}
		}
	}
	// 手动玩：按住长条时播 hold 循环音
	if (playMode) {
		for (let x in touches) {
			const touch = touches[x];
			if (!touch || touch.phase >= 2) continue;
			for (let i = _activeNoteStart; i < notes.length; i++) {
				const note = notes[i];
				if (note.processed) continue;
				if (note.headTime >= note.time) continue;
				if (note.headTime > nowTime) continue;
				if (Math.abs(note.pos - touch.newLane) < 1.05 && note.headTime <= nowTime && note.time > nowTime) {
					playHoldSE = true;
					break;
				}
			}
			if (playHoldSE) break;
		}
	}

	if (playHoldSE) {
		if (!holdSEPlaying) {
			holdSEPlaying = true;
			if (!startHoldSeWa()) {
				if (document.body.classList.contains("live-perf") || preferPerfMode()) {
					/* skip HTML hold SE on mobile */
				} else {
					let p = holdSE[holdSECursor = (holdSECursor + 1) % holdSELength];
					if (p && (p.paused || p.ended)) {
						p.currentTime = 0;
						const hp = p.play();
						if (hp && hp.catch) hp.catch(function () {});
					}
				}
			}
		}
	}
	else if (holdSEPlaying) {
		holdSEPlaying = false;
		stopHoldSeWa();
		holdSE.each(function() {this.pause();});
	}

	holdPathFrame++;

	let renderTime = performance.now() - t1;
	const audioT = nowTime - offset - songChartOffset;
	let mediaEnded = false;
	try {
		const vs = activeVideoSource();
		const el =
			document.getElementById("local_audio") ||
			document.getElementById("local_video");
		if (el && el.ended) mediaEnded = true;
		else if (vs && vs.player && typeof vs.player.getDuration === "function") {
			const dur = +vs.player.getDuration() || 0;
			if (dur > 0 && audioT >= dur - 0.05) mediaEnded = true;
		}
	} catch (e) {}

	if (!mediaEnded && stopTime > audioT) {
		asRaf = requestAnimationFrame(mainLoop);
		asTimeout = null;

		if (document.body.classList.contains("show-debug") && fps[0])
			fpsShow.text((60000 / (t1 - fps[fpsCursor])).toFixed(2) + ` FPS (Rendering time = ${renderTime.toFixed(1)} ms); #Touches = ${Object.keys(touches).length}; Voltage = ${(vol * 100).toFixed(2)}; Ensemble = ${(ensemble * 100).toFixed(2)}`).show();
		fps[fpsCursor] = t1;
		fpsCursor = (fpsCursor + 1) % 50;
	} else {
		stopLoop(false);
		return;
	}
}

function activeVideoSource() {
	try {
		if (typeof VideoSource !== "undefined" && VideoSource) return VideoSource;
	} catch (e) {}
	return window.VideoSource || null;
}

/** 谱面 stop 常短于完整 BGM（如 Easy 仅到 ~55s、歌 118s）；把循环对齐到媒体时长，避免「没谱了循环停了但歌还在硬播」或反过来提前掐歌 */
function syncStopTimeWithMedia() {
	const vs = activeVideoSource();
	let dur = 0;
	try {
		if (vs && vs.player && typeof vs.player.getDuration === "function")
			dur = +vs.player.getDuration() || 0;
	} catch (e) {}
	["local_audio", "local_video"].forEach((id) => {
		const el = document.getElementById(id);
		if (el && el.duration && isFinite(el.duration)) dur = Math.max(dur, el.duration);
	});
	if (dur && isFinite(dur) && dur + 0.25 > stopTime) {
		console.log("[live] extend stopTime", stopTime, "→", dur + 0.25, "(media duration)");
		stopTime = dur + 0.25;
	}
}
window.syncStopTimeWithMedia = syncStopTimeWithMedia;

function hideLiveResult() {
	const modal = document.getElementById("live_result_modal");
	if (modal) modal.classList.add("hidden");
}

function showLiveResult() {
	if (liveResultShown) return;
	liveResultShown = true;
	try {
		const early = document.getElementById("live_chart_end_modal");
		if (early) early.classList.add("hidden");
	} catch (e) {}
	const modal = document.getElementById("live_result_modal");
	if (!modal) return;
	const set = (id, text) => {
		const el = document.getElementById(id);
		if (el) el.textContent = text;
	};
	set("live_result_score", String(score | 0));
	set("live_result_combo", String(maxCombo | 0));
	set("live_result_amazing", String(judgeCounts.amazing | 0));
	set("live_result_perfect", String(judgeCounts.perfect | 0));
	set("live_result_great", String(judgeCounts.great | 0));
	set("live_result_good", String(judgeCounts.good | 0));
	set("live_result_bad", String(judgeCounts.bad | 0));
	set("live_result_miss", String(judgeCounts.miss | 0));
	const amRow = document.getElementById("live_result_amazing_row");
	if (amRow) amRow.style.display = isChallenge ? "" : "none";
	modal.classList.remove("hidden");
}

function stopLoop(manual) {
	clearTimeout(asTimeout);
	asTimeout = null;
	if (asRaf) {
		cancelAnimationFrame(asRaf);
		asRaf = 0;
	}
	holdSEPlaying = false;
	holdPathFrame = 0;
	stopHoldSeWa();
	const vs = activeVideoSource();
	try {
		if (vs && vs.player && typeof vs.player.stopVideo === "function") vs.player.stopVideo();
	} catch (e) {}
	holdSE.each(function () {
		this.pause();
	});
	fpsShow.hide();
	setComboVisible(false);

	if (!manual) showLiveResult();
	else hideLiveResult();
}

function applyPlayerState(state) {
	notes = state.notes;
	_activeNoteStart = 0;
	tracks = state.tracks || { "0": [] };
	stopTime = state.stopTime;
	chartStopTime = state.stopTime;
	chartEndNotified = false;
	try {
		const modal = document.getElementById("live_chart_end_modal");
		if (modal) modal.classList.add("hidden");
	} catch (e) {}
	ensembleStart = state.ensembleStart;
	ensembleNote = state.ensembleNote;
	ensembleEnd = state.ensembleEnd;
	totalCombo = state.totalCombo;
	totalCount = state.totalCount;
	totalSkills = state.totalSkills;
	totalEnsemble = state.totalEnsemble;
	hasEnsembleNote = state.hasEnsembleNote;
	loadJudgmentLine((numLanes = state.numLanes));
	if (state.diffIndex != null) chartDiffSelect.val(state.diffIndex);
	if (state.level != null) $("#chart_lvl").val(state.level).trigger("input");
	syncStopTimeWithMedia();
}

function readChart() {
	noteContainer.empty();
	_notePool = {};
	_activeNoteStart = 0;
	clearOverlayCanvas();
	simulHints.empty();
	holdSegments.empty();
	touches = {};
	flickDir = {};

	// 官方 JSON 直载（大厅 / 编辑器试玩）；可重复 readChart
	if (window.__activeOfficialChart && window.OfficialChart) {
		bpmTimings = {};
		applyPlayerState(window.OfficialChart.toPlayerState(window.__activeOfficialChart));
		console.log("official notes", notes.length, "lanes", numLanes);
		return;
	}

	let file = $("#chart").val().replace(levelRegex, "").replace(videoRegex, "").replace(stopRegex, (_, a) => (stopTime = +a) || "").replace(laneRegex, "");
	bpmTimings = {};
	tracks = {"0": []};
	notes = [];
	ensembleStart = -1;
	ensembleNote = -1;
	ensembleEnd = -1;
	totalCombo = 0;
	totalCount = 0;
	totalSkills = 0;
	totalEnsemble = 0;
	hasEnsembleNote = false;
	let section = 1, bar = 0, beat = 0, time = 0, follow = [];

	let tracking = 0;

	checkRegex.exec("");
	levelRegex.exec("");
	laneRegex.exec("");
	videoRegex.exec("");
	stopRegex.exec("");

	let match = null;
	while (match = checkRegex.exec(file)) {
		if (match[1]) {
			if (+match[7] == 0)
				throw `BPM cannot be 0 in command ${match[0]}`;
			bpmTimings[match[2]] = {
				start: +match[3],
				crots: +match[5],
				bpm: +match[7]
			};
		}
		else if (match[31]) {
			if (!tracks[tracking = +match[31]])
				tracks[tracking] = [];
		}
		else {
			let isFollow = match[10] == "=";

			if (match[11]) {
				if (match[23])
					time = +match[23];
				else {
					section = +(match[14] || section);
					bar = +(match[15] || bar);
					beat = +(match[16] || beat);
					let subBeat = match[17] ? match[18] ? match[18] / match[20] : +match[22] || 0 : 0;
					
					if (!bpmTimings[section])
						throw `The section is not yet defined in command ${match[0]}`;
					time = bpmTimings[section].start + (bar * bpmTimings[section].crots + beat + subBeat) * 60 / bpmTimings[section].bpm;
				}
			}

			if (match[25][0] == "?") {
				if (ensembleStart > -1)
					throw `The ensemble time has started already in command ${match[0]}`;
				ensembleStart = time;
			}
			else if (match[25][0] == "~") {
				if (ensembleEnd > -1)
					throw `The ensemble time has ended in command ${match[0]}`;
				ensembleEnd = time;
			}
			else if (match[10] == ">")
				tracks[tracking].push({start: time, speed: +match[27]});
			else {
				let group = +match[30] || 0;
				let note = {
					time, 
					headTime: time,
					type: match[25][0] == "!" ? 3 : match[26] ? "OSLRUD".indexOf(match[26]) > 1 ? 2 : +isFollow : -1,
					pos: match[25][0] == "!" ? 0 : +match[27],
					isSkill: match[26] == "S",
					isHoldHead: false,
					flickDir: "LU".indexOf(match[26]) >= 0 ? -1 : "DR".indexOf(match[26]) >= 0 ? 1 : 0,
					isUDFlick: +("UD".indexOf(match[26]) >= 0),
					follows: null,
					followPath: [],
					group,
					addEnsemble: false,
					processed: false,
					simul: null,
					simulHint: null                
				};
				if (!tracks[group]) tracks[group] = [];
				if (match[25][0] == "!") hasEnsembleNote = true;

				if (isFollow) {
					note.follows = notes[totalCombo - 1];

					let followEnd = follow[follow.length - 1];
					
					if (followEnd[1] == note.pos)
						follow.push([note.time, note.pos]);
					else {
						let count = Math.abs(note.pos - followEnd[1]) * 4;
						for (let i = 1, p = followEnd[1]; i <= count; i++)
							follow.push([followEnd[0] + (note.time - followEnd[0]) * i / count, p += note.pos < followEnd[1] ? -0.25 : 0.25]);
					}
					
					note.followPath = follow;
					note.headTime = follow[0][0];
					if (!note.follows)
						throw `The first note cannot follow any note in command ${match[0]}`;
					else if (note.type == 3 || note.isSkill) 
						throw `A skill note or an Ensemble Note cannot follow any note in command ${match[0]}`;
					else if (note.follows.type > 2)
						throw `A note cannot follow an Ensemble Note in command ${match[0]}`;
					else if (note.follows.time >= note.time)
						throw `A note cannot follow a note from behind in command ${match[0]}`;
					else if (note.type >= 1) {
						notes.push(note);
						if (note.follows.type == 0)
							note.follows.isHoldHead = true;
						totalCombo++;
						totalCount += note.type / 2;
					}
				}
				else {
					if (note.type == -1)
						throw `A turn in the slide path must follow a note, a knot or a turn in command ${match[0]}`;
					notes.push(note);
					totalCombo++;
					totalCount += note.type == 3 ? 10 : 1;
					totalSkills += note.isSkill;
					if (totalSkills > 5)
						throw `Only 5 skill notes can exist in command ${match[0]}`;
					if (note.type == 3) {
						if (ensembleNote > -1)
							throw `Only one Ensemble note can exist in command ${match[0]}`;
						ensembleNote = time;
					}
				}

				if (note.type >= 0)
					follow = [[note.time, note.pos]];
			}
		}
	}

	if (notes.length == 0)
		throw "Empty chart";
	if (ensembleStart > ensembleNote || ensembleNote > ensembleEnd)
		throw "Malformed Ensemble time";

	notes.forEach(function(note) {
		note.scrollTime = note.time;
		note.headScrollTime = note.headTime;
		let track = tracks[note.group];
		for (let j = 0; j < track.length; j++) {
			if (note.time >= track[j].start) {
				let length = Math.min(note.time, j < track.length - 1 ? track[j + 1].start : Infinity) - track[j].start;
				note.scrollTime += length * (track[j].speed - 1);
			}
			if (note.headTime >= track[j].start) {
				let length = Math.min(note.headTime, j < track.length - 1 ? track[j + 1].start : Infinity) - track[j].start;
				note.headScrollTime += length * (track[j].speed - 1);
			}
		}
		
		for (let k = 0; k < note.followPath.length; k++) {
			let fTime = note.followPath[k][0];
			for (let j = 0; j < track.length; j++) {
				if (note.followPath[k][0] >= track[j].start) {
					let length = Math.min(note.followPath[k][0], j < track.length - 1 ? track[j + 1].start : Infinity) - track[j].start;
					fTime += length * (track[j].speed - 1);
				}
			}
			note.followPath[k][0] = fTime;
		}
	});

	console.log('tracks', tracks, '; notes', notes);

	let lastTimeslot = -9999, nowTimeslot = -9999;
	notes.sort((a, b) => a.time - b.time || a.group - b.group).map(function (_, i) {
		if (nowTimeslot != notes[i].time) {
			lastTimeslot = nowTimeslot;
			nowTimeslot = notes[i].time;
		}
		if (notes[i].type == 2) notes[i].flickClear = lastTimeslot;

		if (i > 0 && notes[i].time == notes[i - 1].time && notes[i].type != 1 && notes[i - 1].type != 1 && notes[i].group == notes[i - 1].group) {
			if (!notes[i - 1].simul)
				notes[i - 1].simul = [notes[i - 1], notes[i]];
			else 
				notes[i - 1].simul.push(notes[i]);
			notes[i].simul = notes[i - 1].simul;
		}
	});
	notes.sort((a, b) => a.headScrollTime - b.headScrollTime);
	for (let note of notes) {
		if (note.time >= ensembleNote && note.time < ensembleEnd && note.type != 3)
			throw "No note can appear during the Ensemble appeal";
		else if (note.time >= ensembleStart && note.time < ensembleNote) {
			note.addEnsemble = true;
			totalEnsemble += [1, 0.5, 1, 0][note.type];
		}
	}
}

$("#close_menu").on("click", function() {
	// 进 Live / 关设置前先停掉延迟校准，避免节拍音串进对局
	try {
		if (window.OffsetCalibrate && typeof window.OffsetCalibrate.close === "function")
			window.OffsetCalibrate.close();
	} catch (e0) {}
	// 大厅里提前调设置：只保存并返回，不开始 Live
	if (window.__lobbySettingsOnly) {
		window.__lobbySettingsOnly = false;
		$("#menu").hide();
		document.body.classList.remove("lobby-settings-open");
		document.body.classList.add("lobby-open");
		const lobby = document.getElementById("lobby");
		if (lobby) lobby.classList.remove("hidden");
		const btn = document.getElementById("close_menu");
		if (btn && btn.dataset.playLabel) {
			btn.textContent = btn.dataset.playLabel;
			delete btn.dataset.playLabel;
		}
		const menuBack = document.getElementById("btn_menu_back");
		if (menuBack) menuBack.textContent = "← 返回选歌";
		return;
	}
	try {
		isChallenge = +chartDiffSelect.val() == 4;
 		aaScore = 0;
		_scoreUiReady = false;
		_scoreUiOverS = false;
		_scoreUiDiff = -1;
		_lastScoreText = "";
		_lastScoreWidth = -1;
		_lastVolWidth = -1;
		_lastEnsWidth = -1;
		_comboDigitsCache = { str: "", kind: "" };
		comboColorAlive = true;
		showScore(score = 0, +chartDiffSelect.val());
		showVoltage(vol = 0.2);
		showEnsembleGauge(ensemble = -Infinity);
		combo = 0;
		maxCombo = 0;
		judgeCounts = { amazing: 0, perfect: 0, great: 0, good: 0, bad: 0, miss: 0 };
		try {
			const fx = document.getElementById("hit_fx_layer");
			if (fx) fx.innerHTML = "";
			document.querySelectorAll("#judgment_line .lane-pad.pad-flash").forEach(function (p) {
				p.classList.remove("pad-flash");
			});
		} catch (eFx) {}
		liveResultShown = false;
		hideLiveResult();
		setComboVisible(false);
		resumeSeCtx();
		loadSeBuffers(sePackId || (document.getElementById("se_pack") || {}).value || "se1");
		setHitSEVolume(+$("#volume").val());
		precacheComboArt();
		notePassed = 0;
		skills = [];
		headCursor = -1;
		tailCursor = -1;
		for (let i = 0; i < 5; i++)
			skills.push([+$(`#lsk${i}_length`).val(), +$(`#lsk${i}_effect`).val(), 0]);
		const startLive = function () {
			readChart();
			fps.fill(0);
			fpsCursor = 0;

			// Still not sure the effects, only know that 1*V3 = -50% / 11 per miss & 2*V3 = -50% / 12 per miss
			volSP = (~~$("#ssk0").val().split`V`[1] + ~~$("#ssk1").val().split`V`[1]) / 3;
			ensSP = (~~$("#ssk0").val().split`E`[1] + ~~$("#ssk1").val().split`E`[1]) / 3;
			perfectSP = ~~$("#ssk0").val().split`P`[1] + ~~$("#ssk1").val().split`P`[1];
			comboSP1Lv = ~~$("#ssk0").val().split`C`[1];
			comboSP2Lv = ~~$("#ssk1").val().split`C`[1];
			comboSP1 = (comboSP1Lv >= 1) + (comboSP1Lv >= 4);
			comboSP2 = (comboSP2Lv >= 1) + (comboSP2Lv >= 4);

			$("#voltage_sp")[["show", "hide"][+!volSP]]();
			$("#ensemble_sp, #ens_gauge").hide().prop("hidden", true);
			$("#ens_marker").removeClass("ensemble-time");
			$("#judgment_sp").hide();
			_lastEnsWidth = -1;
			showEnsembleGauge(0);
			$("#menu").hide();
			document.body.classList.remove("lobby-open", "lobby-settings-open");
			syncLivePerfClass();
			if (typeof window.tryLockLandscape === "function") window.tryLockLandscape();
			if (typeof window.syncLandscapeGate === "function") window.syncLandscapeGate();
			if (typeof window.onresize === "function") window.onresize();
			refreshJudgmentLineLayout();
			// iPad 横屏/全屏切换后尺寸会晚一拍，再钉两次判定线
			requestAnimationFrame(function () {
				refreshJudgmentLineLayout();
				setTimeout(refreshJudgmentLineLayout, 200);
				setTimeout(refreshJudgmentLineLayout, 600);
			});
			renderComboDigits(0, "normal");
			setComboVisible(false);
			syncStopTimeWithMedia();
			const vs = activeVideoSource();
			if (vs && vs.player) {
				if (typeof vs.player.seekTo === "function") vs.player.seekTo(0);
				try {
					if (typeof vs.player.setVolume === "function") vs.player.setVolume(+$("#volume").val());
				} catch (e) {}
				if (typeof vs.player.playVideo === "function") vs.player.playVideo();
				setTimeout(syncStopTimeWithMedia, 300);
				setTimeout(syncStopTimeWithMedia, 1200);
			}
		};
		preloadJudgeLineAssets(judgeLineId).then(startLive, startLive);
	}
	catch (e) {
		{
			const msg = (Globals.getTranslation("CHART_ERROR", document.documentElement.lang || "zh-Hans") || "谱面载入失败：") + e;
			if (String(msg).trim()) alert(msg);
		}
	}
})

let livePaused = false;
let resumeCountdownTimer = 0;

function clearLivePauseUi() {
	livePaused = false;
	if (resumeCountdownTimer) {
		clearInterval(resumeCountdownTimer);
		resumeCountdownTimer = 0;
	}
	const pm = document.getElementById("live_pause_modal");
	if (pm) pm.classList.add("hidden");
	const cd = document.getElementById("live_resume_countdown");
	if (cd) cd.classList.add("hidden");
}

function pauseLiveNow() {
	if (livePaused) return;
	livePaused = true;
	clearTimeout(asTimeout);
	asTimeout = null;
	if (asRaf) {
		cancelAnimationFrame(asRaf);
		asRaf = 0;
	}
	holdSEPlaying = false;
	stopHoldSeWa();
	holdSE.each(function () { try { this.pause(); } catch (e) {} });
	for (let k of Object.keys(touches)) delete touches[k];
	const vs = activeVideoSource();
	try {
		if (vs && vs.player) {
			if (typeof vs.player.pauseVideo === "function") vs.player.pauseVideo();
			else if (typeof vs.player.stopVideo === "function") vs.player.stopVideo();
		}
	} catch (e) {}
	try {
		const bgv = document.getElementById("live_bg_video");
		if (bgv && !bgv.hidden) bgv.pause();
	} catch (e) {}
	const pm = document.getElementById("live_pause_modal");
	if (pm) pm.classList.remove("hidden");
}

function resumeLiveWithCountdown() {
	const pm = document.getElementById("live_pause_modal");
	if (pm) pm.classList.add("hidden");
	const cd = document.getElementById("live_resume_countdown");
	const numEl = document.getElementById("live_resume_num");
	if (!cd || !numEl) {
		livePaused = false;
		const vs = activeVideoSource();
		try { if (vs && vs.player && typeof vs.player.playVideo === "function") vs.player.playVideo(); } catch (e) {}
		try { const bgv = document.getElementById("live_bg_video"); if (bgv && !bgv.hidden) bgv.play().catch(() => {}); } catch (e) {}
		mainLoop();
		return;
	}
	let left = 3;
	numEl.textContent = String(left);
	cd.classList.remove("hidden");
	if (resumeCountdownTimer) clearInterval(resumeCountdownTimer);
	resumeCountdownTimer = setInterval(function () {
		left--;
		if (left > 0) {
			numEl.textContent = String(left);
			return;
		}
		clearInterval(resumeCountdownTimer);
		resumeCountdownTimer = 0;
		cd.classList.add("hidden");
		livePaused = false;
		const vs = activeVideoSource();
		try { if (vs && vs.player && typeof vs.player.playVideo === "function") vs.player.playVideo(); } catch (e) {}
		try { const bgv = document.getElementById("live_bg_video"); if (bgv && !bgv.hidden) bgv.play().catch(() => {}); } catch (e) {}
		if (!asRaf) mainLoop();
	}, 1000);
}

$("#menu_btn").on("click", function() {
	try {
		const modal = document.getElementById("live_chart_end_modal");
		if (modal) modal.classList.add("hidden");
	} catch (e) {}
	hideLiveResult();
	pauseLiveNow();
});

$("#live_pause_resume").on("click", function() {
	resumeLiveWithCountdown();
});

$("#live_pause_restart").on("click", function() {
	clearLivePauseUi();
	stopLoop(true);
	setComboVisible(false);
	scoreUp.removeClass("in-effect");
	endEnsembleTime(true);
	$("#close_menu").trigger("click");
});

$("#live_pause_exit").on("click", function() {
	clearLivePauseUi();
	stopLoop(true);
	setComboVisible(false);
	scoreUp.removeClass("in-effect");
	endEnsembleTime(true);
	try {
		const bgv = document.getElementById("live_bg_video");
		if (bgv) bgv.pause();
	} catch (e) {}
	if (typeof window.backToLobby === "function") window.backToLobby();
	else $("#menu").show();
});
// 本地工具默认进大厅；不要像原版播放器那样启动就弹出播放设置（会闪一帧）
stopLoop(true);
setComboVisible(false);
$("#menu").hide();

$("#setting_yt").on("submit", function(e) {
	e.preventDefault();
	e.stopPropagation();
	if (e.target.checkValidity()) {
		VideoSource = YouTubeVideoSource;
		VideoSource.loadSource($("#yt_videoid").val());
		
		$(".external-source").hide();
		$("#yt").show();
		document.body.classList.add("has-video-bg");
	}
	return false;
});

$("#setting_local_video").on("submit", function(e) {
	e.preventDefault();
	e.stopPropagation();
	if (e.target.checkValidity()) {
		VideoSource = LocalVideoSource;
		VideoSource.loadSource(URL.createObjectURL($("#local_video_path")[0].files[0]));
		
		$(".external-source").hide();
		$("#local_video").show();
		document.body.classList.add("has-video-bg");
	}
	return false;
});

$("#setting_local_audio").on("submit", function(e) {
	e.preventDefault();
	e.stopPropagation();
	if (e.target.checkValidity()) {
		VideoSource = LocalAudioSource;
		VideoSource.loadSource(URL.createObjectURL($("#local_audio_path")[0].files[0]));
		
		$(".external-source").hide();
		$("#local_audio").show();
		document.body.classList.remove("has-video-bg");
	}
	return false;
});

$("#brightness").on("input", function() {
	$("#brightness_mask").css({"opacity": 0.5 - this.value / 200});
});

$("#note_size").on("input", function() {
	// 需求：原来的 70% 对应游戏里的 100% 大小
	const scaled = (+this.value / 100) * 0.7;
	document.documentElement.style.setProperty("--note-size", noteSize = scaled);
});

$("#note_skin").on("change", function () {
	applyNoteSkin(this.value);
	if (numLanes) loadJudgmentLine(numLanes);
});

$("#judge_line").on("change", function () {
	applyJudgeLineStyle(this.value);
});

buildNoteSkinGallery();
updateNoteSkinPreview((document.getElementById("note_skin") || {}).value || "a");
updateJudgeLinePreview((document.getElementById("judge_line") || {}).value || "a");
applyJudgeLineStyle((document.getElementById("judge_line") || {}).value || "a");

$("#se_pack").on("change", function () {
	applySePack(this.value);
});

$("#se_pack_preview").on("click", function () {
	resumeSeCtx();
	loadSeBuffers(sePackId || "se1").then(function () {
		if (playSeBuffer("tap")) return;
		const p = tapSE && tapSE[0];
		if (!p) return;
		try {
			p.currentTime = 0;
		} catch (e) {}
		const play = p.play();
		if (play && play.catch) play.catch(function () {});
	});
});

$("#volume").on("input", function() {
	setHitSEVolume(this.value);
	try {
		if (VideoSource && VideoSource.player && typeof VideoSource.player.setVolume === "function")
			VideoSource.player.setVolume(this.value);
	} catch (e) {}
});

$(document).on("pointerdown keydown", function () {
	resumeSeCtx();
	loadSeBuffers(sePackId || "se1");
});

$("#total_str").on("input", function() {
	stats = +this.value;
});

$("#offset").on("input", function() {
	offset = +this.value;
});

$("#offset_reset").on("click", function () {
	const el = document.getElementById("offset");
	if (!el) return;
	el.value = "0";
	offset = 0;
	window.localStorage.setItem("offset", "0");
	$(el).trigger("input");
});

$("#hi_speed").on("input", function() {
	hiSpeed = +this.value;
});

$("#chart_lvl").on("input", function(e) {
	if (+e.target.value < 26)
		e.target.value = Math.floor(e.target.value);
});

$("input[type=range]").on("input", function(e) {
	let a = $(`.range-value[data-value=${e.target.id}]`)[0];
	if (!a) return;
	let separator = a.dataset.separator || "";
	let value = a.dataset.fixed 
				? (+e.target.value).toFixed(a.dataset.fixed).replace(/\d+?(?=(\d{3})+[^\d])/g, `$&${separator}`)
				: e.target.value.replace(/(\d)(\d{2})(?=\d(\d{3})*(\.|$))/g, `$1${separator}$2`);
	a.innerHTML = a.dataset.format.replace(/_([+]?)/, function(_, formatCode) {
		if (formatCode == "+")
			if (value % 1) return Math.floor(value) + "+";
		return value;
	});
});

$("#fs").on("click", function() {
	if (!document.fullscreenEnabled && !document.webkitFullscreenEnabled)
		return;
	if (document.fullscreenElement || document.mozFullScreenElement 
		|| document.webkitFullscreenElement || document.msFullscreenElement)
		(document.exitFullscreen || document.webkitExitFullscreen).call(document);
	else {
		const req = (document.body.requestFullscreen || document.body.webkitRequestFullscreen).call(document.body);
		if (req && req.then)
			req.then(function () {
				if (typeof window.tryLockLandscape === "function") window.tryLockLandscape();
			}).catch(function () {});
		else if (typeof window.tryLockLandscape === "function")
			window.tryLockLandscape();
	}
});


chartDiffSelect.on("change", function() {
	loadJudgmentLine(numLanes = this.value < 2 ? 7 : 9);
});

let enableFS = false;
$("#fast_slow").on("change", function() {
	enableFS = this.value == "1";
});


$("#playmode").on("click", function() {
	playMode = !playMode;
	let s = playMode ? "ENABLED" : "DISABLED";
	this.dataset.translate = s;
	this.innerHTML = Globals.getTranslation(s, document.documentElement.lang);
});
// 默认开启游玩模式（可点按），不要再 trigger 一次把状态翻反
{
	const btn = document.getElementById("playmode");
	if (btn) {
		btn.dataset.translate = "ENABLED";
		btn.innerHTML = Globals.getTranslation("ENABLED", "zh-Hans");
	}
}

let lang = "zh-Hans";
let searchLang = /[?&]lang=(zh-Hans|en|ja)/.exec(location.href);
if (searchLang)
	lang = searchLang[1];
else if (window.localStorage.getItem("lang") === "zh-Hant")
	window.localStorage.setItem("lang", "zh-Hans");
$("#lang").on("change", function() {
	let v = this.value === "zh-Hant" ? "zh-Hans" : this.value;
	this.value = v;
	Globals.setTranslation(document.documentElement.lang = v);
	let href = location.href.replace(/([?&]lang)=(zh-Han[st]|en|ja)/, `$1=${v}`);
	if (!/([?&]lang)=(zh-Han[st]|en|ja)/.test(location.href))
		href += `${href.indexOf("?") == -1 ? "?" : "&"}lang=${v}`;
	window.history.replaceState("", document.title, href);
	document.title = Globals.getTranslation("TITLE", document.documentElement.lang);
}).val(lang);
$("#combo_pos").on("change", function() {
	$("#combo").removeClass("top-center bottom-center top-right none").addClass(this.value);
});
$("#judge_pos").on("change", function() {
	$("#judgment").removeClass("top center bottom none").addClass(this.value);
});

$("#chart").on("change", function() {
	let file = this.value;

	let levelDefinition = levelRegex.exec(file);
	if (levelDefinition) {
		chartDiffSelect.val(levelDefinition[2] ? 0 : levelDefinition[3] ? 1 : levelDefinition[4] ? 2 : levelDefinition[5] ? 3 : 4).trigger("change");
		var lvl = +levelDefinition[7];
		if (lvl >= 26 && levelDefinition[8]) lvl += 0.5;
		$("#chart_lvl").val(lvl).trigger("input");
	}

	let videoDefinition = videoRegex.exec(file);
	if (videoDefinition) {
		if (VideoSource === YouTubeVideoSource) {
			$("#yt_videoid").val(videoDefinition[1]).trigger("change");
			if (VideoSource) 
				$("#setting_" + $("#setting_src_type").val()).trigger("submit");
		}
	}

	let laneDefinition = laneRegex.exec(file);
	if (laneDefinition)
		loadJudgmentLine(numLanes = laneDefinition[1]);
});

$("#setting_src_type").on("change", function() {
	$(".setting-src-types").hide();
	$("#setting_" + this.value).show();
});

$("*[data-storable]").each(function() {
	if (window.localStorage.getItem(this.id))
		this.value = window.localStorage.getItem(this.id);
	// 偏移曾仅 ±0.5，旧值可能离谱；超出新范围则归零
	if (this.id === "offset") {
		const v = +this.value;
		if (!Number.isFinite(v) || v < -3 || v > 3) {
			this.value = "0";
			window.localStorage.setItem("offset", "0");
		}
	}
}).each(function() {
	try { $(this).trigger("input"); } catch (e) {}
	try { $(this).trigger("change"); } catch (e) {}
}).on("change", function() {
	window.localStorage.setItem(this.id, this.value);
	if (this.id === "perf_mode") syncLivePerfClass();
});

syncLivePerfClass();

// 强制简体：覆盖 localStorage 里可能残留的繁体
(function forceHans() {
	const sel = document.getElementById("lang");
	if (sel && sel.value !== "zh-Hans" && sel.value !== "en" && sel.value !== "ja")
		sel.value = "zh-Hans";
	if (sel && (!sel.value || sel.value === "zh-Hant"))
		sel.value = "zh-Hans";
	if (sel) {
		document.documentElement.lang = sel.value;
		Globals.setTranslation(sel.value);
		document.title = Globals.getTranslation("TITLE", sel.value);
		window.localStorage.setItem("lang", sel.value);
	}
})();

if (/[?&]debug=1(?:&|$)/.test(location.search))
	document.body.classList.add("show-debug");

window.onresize();
