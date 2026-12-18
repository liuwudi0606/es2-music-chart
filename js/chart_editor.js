/**
 * 官方 Chart JSON 可视化编辑器
 * 参考 ESM谱面编辑器：Undo/Redo、BGM 对齐、键数切换、官方皮肤、音效跟随、快捷键、QC
 */
(function () {
	/** 纵向缩放（px/ms）与轨距（列宽 px）：工具栏滑条 / 双指捏合可调 */
	let PX_PER_MS = 0.16;
	let COLW = 72;
	const PX_MIN = 0.04;
	const PX_MAX = 0.6;
	/** 长按多久进入音符拖动 */
	const HOLD_MS = 280;
	const TOOLS = [
		{ id: "tap", type: 1, flick: 0, label: "点击", key: "1" },
		{ id: "flickL", type: 3, flick: 1, label: "左滑", key: "2" },
		{ id: "flickR", type: 3, flick: 2, label: "右滑", key: "3" },
		{ id: "flickU", type: 8, flick: 1, label: "上滑", key: "4" },
		{ id: "flickD", type: 8, flick: 2, label: "下滑", key: "5" },
		{ id: "skill", type: 6, flick: 0, label: "技能", key: "6" },
		{ id: "long", type: 4, flick: 0, label: "长条", key: "7" },
		{ id: "ensemble", type: 5, flick: 0, label: "特殊演出", key: "9" },
		{ id: "erase", type: 0, flick: 0, label: "橡皮", key: "8" }
	];

	let chart = null;
	let tool = "tap";
	let snapMs = 120;
	let longHeadId = null;
	let selectedIds = new Set();
	let onPlay = null;
	let onSave = null;
	let baselineJson = "";
	let leaveCallback = null;
	let undoStack = [];
	let redoStack = [];
	let suppressHistory = false;
	let bgmUrl = null;
	let playheadRaf = 0;
	/** 音频 currentTime(ms) - audioOffsetMs = 谱面 Time */
	let audioOffsetMs = 0;
	let arcOn = true;
	let pvWindow = 1.8;
	/** 键数（6/7/9）：决定编辑网格列数与 chart.LaneCount */
	let forcedKeyCount = 9;
	/** 上一次播放头扫过的谱面时间(ms)；null=需重新定位（暂停/拖动/载入后不补发音效） */
	let lastSeCrossMs = null;
	/** A-B 循环（谱面 ms）；null=未设 */
	let loopA = null;
	let loopB = null;
	/** 播放中红线滑出视口底部时自动翻页；用户滚走后不强拉 */
	let phFollow = false;
	/** 长按拖音符状态 */
	let noteHold = null;
	/** 红线拖动中 */
	let phDrag = null;
	/** 拖动 / 捏合结束后吞掉随之而来的 click，避免误放键 */
	let suppressClickUntil = 0;
	let renderRaf = 0;
	let renderAnchor = null;

	const NOTE_SKIN_DIR = "assets/official_notes/";
	/** 官方皮肤 PNG：w/h 为原图尺寸，渲染时统一缩放到 SKIN_BASE 宽 */
	const NOTE_SKINS = {
		tap: { file: "notes_a_tap.png", w: 171, h: 170 },
		swipeLeft: { file: "notes_a_swipe_left.png", w: 162, h: 138 },
		swipeRight: { file: "notes_a_swipe_right.png", w: 161, h: 138 },
		swipeTop: { file: "notes_a_swipe_top.png", w: 158, h: 184 },
		swipeBottom: { file: "notes_a_swipe_bottom.png", w: 160, h: 186 },
		skill: { file: "notes_a_skill.png", w: 189, h: 188 },
		longtap: { file: "notes_a_longtap.png", w: 171, h: 170 },
		longtapSub: { file: "notes_a_longtap_sub.png", w: 105, h: 107 },
		dia: { file: "notes_a_dia.png", w: 194, h: 193 }
	};
	const SKIN_BASE = 40;

	/** 音符图标尺寸随轨距放大，便于触摸 */
	function noteSize() {
		return Math.round(Math.max(28, Math.min(60, Math.max(SKIN_BASE, COLW * 0.6))));
	}

	/** 左侧时间栏宽度（点击可定位播放头） */
	function gx() {
		return Math.round(COLW / 2 + 32);
	}

	const SE_POOL_SIZE = 6;
	/** HTMLAudio 池：Web Audio 不可用（如 file:// 拉不到 wav）时兜底 */
	const sePools = { tap: null, flick: null };
	const seCursor = { tap: 0, flick: 0 };
	let seCtx = null;
	const seBuffers = { tap: null, flick: null };

	const els = {};

	function $(sel, root) {
		return (root || document).querySelector(sel);
	}

	function bindDom() {
		els.panel = $("#editor_panel");
		els.grid = $("#editor_grid");
		els.gridWrap = $("#editor_grid_wrap");
		els.stage = $("#editor_stage");
		els.body = $("#editor_body");
		els.rail = $("#editor_rail");
		els.jsonSec = $("#editor_json_sec");
		els.jsonBadge = $("#editor_json_badge");
		els.colScale = $("#editor_col_scale");
		els.colScaleTxt = $("#editor_col_scale_txt");
		els.timeScale = $("#editor_time_scale");
		els.timeScaleTxt = $("#editor_time_scale_txt");
		els.status = $("#editor_status");
		els.json = $("#editor_json");
		els.toolRow = $("#editor_tools");
		els.snap = $("#editor_snap");
		els.meta = $("#editor_meta");
		els.leaveModal = $("#editor_leave_modal");
		els.qc = $("#editor_qc");
		els.bgmAudio = $("#editor_bgm_audio");
		els.bgmFile = $("#editor_bgm_file");
		els.bgmTime = $("#editor_bgm_time");
		els.audioOffset = $("#editor_audio_offset");
		els.keyCount = $("#editor_key_count");
		els.arcChk = $("#editor_arc_chk");
		els.previewBox = $("#editor_preview_box");
		els.ringCv = $("#editor_ring_cv");
		els.pvWin = $("#editor_pv_win");
		els.pvWinTxt = $("#editor_pv_win_txt");
		els.ensStart = $("#editor_ens_start");
		els.ensEnd = $("#editor_ens_end");
		els.ensSuccess = $("#editor_ens_success");
	}

	function arcYOff(colIdx, laneCount) {
		if (!arcOn) return 0;
		const half = (laneCount - 1) / 2;
		const d = colIdx - half;
		return 1.25 * (half * half - d * d);
	}

	function noteXY(n, lanes) {
		const li = lanes.indexOf(+n.Lane);
		if (li < 0) return null;
		return {
			x: gx() + li * COLW,
			y: n.Time * PX_PER_MS + arcYOff(li, lanes.length),
			li
		};
	}

	/** 某谱面时刻沿弧形横穿各列的折线 */
	function arcPathD(ms, lanes) {
		const base = Math.max(0, ms * PX_PER_MS);
		let d = "";
		lanes.forEach((_, i) => {
			const x = gx() + i * COLW;
			const y = base + arcYOff(i, lanes.length);
			d += (i ? " L " : "M ") + x + " " + y;
		});
		return d || "M 0 0";
	}

	/** 屏幕坐标 → 列序号与谱面 ms（未吸附） */
	function pointToLaneTime(svg, clientX, clientY, lanes) {
		const rect = svg.getBoundingClientRect();
		const x = clientX - rect.left;
		const y = clientY - rect.top;
		const rawLi = Math.round((x - gx()) / COLW);
		const li = Math.max(0, Math.min(lanes.length - 1, rawLi));
		return { rawLi, li, ms: (y - arcYOff(li, lanes.length)) / PX_PER_MS };
	}

	function snapshotJson() {
		return JSON.stringify(chart || {});
	}

	function cloneChart() {
		return JSON.parse(snapshotJson());
	}

	/** 历史条目带键数：7/9 键同为 LaneCount 15，无法仅靠 chart 还原 */
	function historyEntry() {
		return { json: snapshotJson(), keys: forcedKeyCount };
	}

	function pushHistory() {
		if (suppressHistory || !chart) return;
		undoStack.push(historyEntry());
		if (undoStack.length > 80) undoStack.shift();
		redoStack = [];
	}

	function restoreFrom(entry) {
		suppressHistory = true;
		cancelNoteHold();
		try {
			chart = JSON.parse(entry.json);
			forcedKeyCount = entry.keys;
			syncKeyCountSelect();
			longHeadId = null;
			selectedIds.clear();
			lastSeCrossMs = null;
			renderTools();
			renderGrid();
			renderQc();
		} finally {
			suppressHistory = false;
		}
	}

	function undo() {
		if (!undoStack.length) return;
		redoStack.push(historyEntry());
		restoreFrom(undoStack.pop());
		setStatus("已撤销", true);
	}

	function redo() {
		if (!redoStack.length) return;
		undoStack.push(historyEntry());
		restoreFrom(redoStack.pop());
		setStatus("已重做", true);
	}

	function markClean() {
		baselineJson = snapshotJson();
	}

	function isDirty() {
		if (!chart) return false;
		if (snapshotJson() !== baselineJson) return true;
		// 文本框是 pretty-print，不能和 compact 的 baseline 直接比；只看「未应用到 chart 的编辑」
		if (els.json && els.json.value.trim()) {
			try {
				const fromTa = JSON.stringify(JSON.parse(els.json.value));
				if (fromTa !== snapshotJson()) return true;
			} catch (e) {
				return true;
			}
		}
		return false;
	}

	function hideLeaveModal() {
		if (els.leaveModal) els.leaveModal.classList.add("hidden");
		leaveCallback = null;
	}

	function showLeaveModal(cb) {
		leaveCallback = cb;
		if (els.leaveModal) els.leaveModal.classList.remove("hidden");
	}

	function downloadCurrent() {
		if (els.json && els.json.value.trim()) {
			chart = window.OfficialChart.parseOfficialText(els.json.value);
		}
		const blob = new Blob([exportJson()], { type: "application/json;charset=utf-8" });
		const a = document.createElement("a");
		a.href = URL.createObjectURL(blob);
		a.download = "chart_official.json";
		a.click();
		URL.revokeObjectURL(a.href);
		markClean();
		if (typeof onSave === "function") onSave(chart);
		setStatus("已导出 JSON（视为已保存）", true);
	}

	function confirmLeave(onLeave) {
		try {
			if (els.json && els.json.value.trim() && els.json.value !== snapshotJson()) {
				chart = window.OfficialChart.parseOfficialText(els.json.value);
				syncJson();
			}
		} catch (e) {}
		if (!isDirty()) {
			onLeave();
			return;
		}
		showLeaveModal(onLeave);
	}

	function nextId() {
		let m = 0;
		for (const n of chart.Notes) m = Math.max(m, +n.Id || 0);
		return m + 1;
	}

	function playLanes() {
		return forcedKeyCount;
	}

	/** 键数 → LaneCount：6 键平铺 6 轨（0..5），7/9 键沿用 15 轨奇数间隔 */
	function laneCountForKeys(n) {
		return n === 6 ? 6 : 15;
	}

	/** 按当前 chart.LaneCount 与键数算出各列对应的 Lane */
	function lanesFor(keys, laneCount) {
		const lc = +laneCount || 15;
		const out = [];
		if (lc >= 15) {
			const c = Math.floor(lc / 2);
			const half = (keys - 1) / 2;
			for (let i = -half; i <= half; i++) out.push(c + i * 2);
		} else {
			const start = Math.max(0, Math.floor((lc - keys) / 2));
			for (let i = 0; i < keys; i++) out.push(start + i);
		}
		return out;
	}

	function laneIndices() {
		return lanesFor(forcedKeyCount, chart.LaneCount);
	}

	function syncKeyCountSelect() {
		if (!els.keyCount) return;
		const v = String(forcedKeyCount);
		if (!Array.from(els.keyCount.options).some((o) => o.value === v)) {
			const o = document.createElement("option");
			o.value = v;
			o.textContent = v + "键";
			els.keyCount.appendChild(o);
		}
		els.keyCount.value = v;
	}

	/** 从谱面推断键数（载入 / 应用 JSON 后）。空谱且 LaneCount≥15 时保持当前选择 */
	function inferKeyCount(c) {
		const lc = +c.LaneCount || 15;
		if (lc <= 6) return 6;
		if (lc < 15) return window.OfficialChart.inferLanes(c.Notes, lc);
		if (!c.Notes || !c.Notes.length) return forcedKeyCount === 6 ? 9 : forcedKeyCount;
		return window.OfficialChart.inferLanes(c.Notes, lc);
	}

	/** 切换键数：改 LaneCount、把已有音符按相对位置重映射，并重绘网格 */
	function setKeyCount(n, opts) {
		n = +n;
		if (!(n >= 2 && n <= 15)) return;
		opts = opts || {};
		if (!chart) {
			forcedKeyCount = n;
			syncKeyCountSelect();
			return;
		}
		const newLc = laneCountForKeys(n);
		if (n === forcedKeyCount && newLc === (+chart.LaneCount || 15)) {
			syncKeyCountSelect();
			return;
		}
		if (!opts.silent) pushHistory();
		const oldLanes = laneIndices();
		const newLanes = lanesFor(n, newLc);
		const nOld = oldLanes.length;
		const nNew = newLanes.length;
		for (const note of chart.Notes) {
			let idx = oldLanes.indexOf(+note.Lane);
			if (idx < 0) {
				let bd = Infinity;
				oldLanes.forEach((l, i) => {
					const d = Math.abs(l - +note.Lane);
					if (d < bd) {
						bd = d;
						idx = i;
					}
				});
			}
			const off = idx - (nOld - 1) / 2;
			let ni = Math.round(off + (nNew - 1) / 2);
			ni = Math.max(0, Math.min(nNew - 1, ni));
			note.Lane = newLanes[ni];
		}
		chart.LaneCount = newLc;
		forcedKeyCount = n;
		syncKeyCountSelect();
		longHeadId = null;
		renderGrid();
		renderQc();
		setStatus("已切换为 " + n + " 键（LaneCount " + newLc + "）", true);
	}

	function setStatus(msg, ok) {
		if (!els.status) return;
		els.status.className = ok === true ? "ok" : ok === false ? "err" : "";
		els.status.textContent = msg;
	}

	function fmtAudioTime(sec) {
		const s = Math.max(0, +sec || 0);
		const m = Math.floor(s / 60);
		const r = s - m * 60;
		return String(m).padStart(2, "0") + ":" + r.toFixed(3).padStart(6, "0");
	}

	function chartTimeMsFromAudio() {
		if (!els.bgmAudio) return 0;
		return Math.round(els.bgmAudio.currentTime * 1000 - audioOffsetMs);
	}

	function renderTools() {
		els.toolRow.innerHTML = "";
		TOOLS.forEach((t) => {
			const b = document.createElement("button");
			b.type = "button";
			b.className = "editor-tool" + (tool === t.id ? " active" : "");
			b.textContent = t.label + (t.key ? " " + t.key : "");
			b.onclick = () => {
				tool = t.id;
				longHeadId = null;
				renderTools();
				if (t.id === "long") setStatus("长条：先点头，再点子点", true);
				else if (t.id === "ensemble")
					setStatus("特殊演出：点放 Type5；下方可改 Start/End/SuccessEnd（毫秒）", true);
				else setStatus("工具：" + t.label, true);
			};
			els.toolRow.appendChild(b);
		});
	}

	/** 音符类型 → 官方皮肤 */
	function skinForNote(n) {
		const t = +n.Type;
		const fd = +n.FlickDirection;
		if (t === 6) return NOTE_SKINS.skill;
		if (t === 3) return fd === 2 ? NOTE_SKINS.swipeRight : NOTE_SKINS.swipeLeft;
		if (t === 8) return fd === 2 ? NOTE_SKINS.swipeBottom : NOTE_SKINS.swipeTop;
		if (t === 4) return NOTE_SKINS.longtap;
		if (t === 7 || t === 2) return NOTE_SKINS.longtapSub;
		if (t === 5) return NOTE_SKINS.dia;
		return NOTE_SKINS.tap;
	}

	function ensureSePools() {
		if (sePools.tap) return;
		["tap", "flick"].forEach((k) => {
			const pool = [];
			for (let i = 0; i < SE_POOL_SIZE; i++) {
				const a = new Audio("se/" + k + ".wav");
				a.preload = "auto";
				pool.push(a);
			}
			sePools[k] = pool;
		});
	}

	/** 需在用户手势里调用一次才能 resume；首次创建时拉取并解码 SE */
	function ensureSeCtx() {
		if (!seCtx) {
			const AC = window.AudioContext || window.webkitAudioContext;
			if (!AC) return null;
			try {
				seCtx = new AC({ latencyHint: "interactive" });
			} catch (e) {
				try {
					seCtx = new AC();
				} catch (e2) {
					return null;
				}
			}
			["tap", "flick"].forEach((k) => {
				fetch("se/" + k + ".wav")
					.then((r) => {
						if (!r.ok) throw new Error(String(r.status));
						return r.arrayBuffer();
					})
					.then((ab) => new Promise((res, rej) => seCtx.decodeAudioData(ab, res, rej)))
					.then((buf) => {
						seBuffers[k] = buf;
					})
					.catch(() => ensureSePools());
			});
		}
		if (seCtx.state === "suspended") seCtx.resume().catch(() => {});
		return seCtx;
	}

	function playSe(kind) {
		const ctx = ensureSeCtx();
		const buf = seBuffers[kind];
		if (ctx && buf && ctx.state === "running") {
			try {
				const src = ctx.createBufferSource();
				src.buffer = buf;
				src.connect(ctx.destination);
				src.start(0);
				return;
			} catch (e) {}
		}
		ensureSePools();
		const pool = sePools[kind];
		if (!pool) return;
		const a = pool[seCursor[kind] % pool.length];
		seCursor[kind]++;
		try {
			a.currentTime = 0;
			const p = a.play();
			if (p && p.catch) p.catch(() => {});
		} catch (e) {}
	}

	/** BGM 播放时，播放头扫过音符 Time 则触发一次音效；同一帧同类只响一次 */
	function fireNoteSe(curMs) {
		if (!chart || !els.bgmAudio || els.bgmAudio.paused) {
			lastSeCrossMs = null;
			return;
		}
		if (lastSeCrossMs == null || curMs < lastSeCrossMs || curMs - lastSeCrossMs > 400) {
			lastSeCrossMs = curMs;
			return;
		}
		const prev = lastSeCrossMs;
		let tap = false;
		let flick = false;
		for (const n of chart.Notes) {
			const t = +n.Time;
			if (t <= prev || t > curMs) continue;
			const typ = +n.Type;
			if (typ === 5) continue;
			if (typ === 3 || typ === 8) flick = true;
			else tap = true;
		}
		lastSeCrossMs = curMs;
		if (tap) playSe("tap");
		if (flick) playSe("flick");
	}

	function maxTime() {
		let m = 8000;
		for (const n of chart.Notes) m = Math.max(m, +n.Time || 0);
		if (els.bgmAudio && els.bgmAudio.duration) m = Math.max(m, Math.ceil(els.bgmAudio.duration * 1000 - audioOffsetMs));
		return m + 4000;
	}

	function renderGrid() {
		const lanes = laneIndices();
		const arcPad = arcOn ? arcYOff(Math.floor(lanes.length / 2), lanes.length) + 8 : 0;
		const h = Math.max(480, maxTime() * PX_PER_MS + arcPad + 40);
		const w = Math.max(320, gx() + lanes.length * COLW);
		els.grid.style.height = h + "px";
		els.grid.style.width = w + "px";
		els.grid.innerHTML = "";

		const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
		svg.setAttribute("width", w);
		svg.setAttribute("height", h);
		svg.classList.add("editor-svg");

		const gutter = document.createElementNS("http://www.w3.org/2000/svg", "rect");
		gutter.setAttribute("x", 0);
		gutter.setAttribute("y", 0);
		gutter.setAttribute("width", Math.max(0, gx() - COLW / 2));
		gutter.setAttribute("height", h);
		gutter.setAttribute("class", "time-gutter");
		svg.appendChild(gutter);
		const secStep = PX_PER_MS * 1000 >= 40 ? 1000 : PX_PER_MS * 2000 >= 40 ? 2000 : 5000;
		for (let t = 0; t <= maxTime(); t += secStep) {
			const lab = document.createElementNS("http://www.w3.org/2000/svg", "text");
			lab.setAttribute("x", 4);
			lab.setAttribute("y", t * PX_PER_MS + 4);
			lab.setAttribute("class", "time-lab");
			lab.textContent = t / 1000 + "s";
			svg.appendChild(lab);
		}

		lanes.forEach((lane, i) => {
			const x = gx() + i * COLW;
			const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
			line.setAttribute("x1", x);
			line.setAttribute("x2", x);
			line.setAttribute("y1", 0);
			line.setAttribute("y2", h);
			line.setAttribute("class", "lane-line");
			svg.appendChild(line);
			const lab = document.createElementNS("http://www.w3.org/2000/svg", "text");
			lab.setAttribute("x", x);
			lab.setAttribute("y", 14);
			lab.setAttribute("text-anchor", "middle");
			lab.setAttribute("class", "lane-lab");
			lab.textContent = String(lane);
			svg.appendChild(lab);
		});

		for (let t = 0; t <= maxTime(); t += snapMs) {
			const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
			path.setAttribute("d", arcPathD(t, lanes));
			path.setAttribute("fill", "none");
			path.setAttribute("class", t % (snapMs * 4) === 0 ? "beat-line major" : "beat-line");
			svg.appendChild(path);
		}

		const byParent = new Map();
		for (const n of chart.Notes) {
			if (n.ParentId) {
				if (!byParent.has(n.ParentId)) byParent.set(n.ParentId, []);
				byParent.get(n.ParentId).push(n);
			}
		}
		for (const [pid, kids] of byParent) {
			const head = chart.Notes.find((x) => x.Id === pid);
			if (!head) continue;
			const chain = [head].concat(kids.sort((a, b) => a.Time - b.Time));
			for (let i = 0; i < chain.length - 1; i++) {
				const pa = noteXY(chain[i], lanes);
				const pb = noteXY(chain[i + 1], lanes);
				if (!pa || !pb) continue;
				const path = document.createElementNS("http://www.w3.org/2000/svg", "line");
				path.setAttribute("x1", pa.x);
				path.setAttribute("y1", pa.y);
				path.setAttribute("x2", pb.x);
				path.setAttribute("y2", pb.y);
				path.setAttribute("class", "hold-link");
				svg.appendChild(path);
			}
		}

		for (const n of chart.Notes) {
			const p = noteXY(n, lanes);
			if (!p) continue;
			const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
			g.setAttribute("transform", `translate(${p.x}, ${p.y})`);
			g.classList.add("note-node");
			if (selectedIds.has(n.Id)) g.classList.add("selected");
			// 选中描边 / 点击热区
			const ns = noteSize();
			const hit = document.createElementNS("http://www.w3.org/2000/svg", "circle");
			hit.setAttribute("r", ns / 2 + 2);
			hit.setAttribute("class", "note-hit");
			g.appendChild(hit);
			const skin = skinForNote(n);
			const img = document.createElementNS("http://www.w3.org/2000/svg", "image");
			const w = ns;
			const h = Math.round((ns * skin.h) / skin.w);
			img.setAttribute("href", NOTE_SKIN_DIR + skin.file);
			img.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", NOTE_SKIN_DIR + skin.file);
			img.setAttribute("x", -w / 2);
			img.setAttribute("y", -h / 2);
			img.setAttribute("width", w);
			img.setAttribute("height", h);
			img.setAttribute("class", "note-skin");
			img.setAttribute("preserveAspectRatio", "xMidYMid meet");
			g.appendChild(img);
			g.addEventListener("click", (e) => {
				e.stopPropagation();
				if (performance.now() < suppressClickUntil) return;
				onNoteClick(n, e);
			});
			g.addEventListener("pointerdown", (e) => onNotePointerDown(n, g, e));
			svg.appendChild(g);
		}

		[
			["A", loopA],
			["B", loopB]
		].forEach(([tag, ms]) => {
			if (ms == null) return;
			const lp = document.createElementNS("http://www.w3.org/2000/svg", "path");
			lp.setAttribute("d", arcPathD(ms, lanes));
			lp.setAttribute("class", "loop-line");
			svg.appendChild(lp);
			const lab = document.createElementNS("http://www.w3.org/2000/svg", "text");
			lab.setAttribute("x", 4);
			lab.setAttribute("y", ms * PX_PER_MS - 3);
			lab.setAttribute("class", "loop-lab");
			lab.textContent = tag;
			svg.appendChild(lab);
		});

		const ph = document.createElementNS("http://www.w3.org/2000/svg", "path");
		ph.setAttribute("id", "editor_playhead");
		ph.setAttribute("fill", "none");
		ph.setAttribute("class", "playhead-line");
		svg.appendChild(ph);
		const phHit = document.createElementNS("http://www.w3.org/2000/svg", "path");
		phHit.setAttribute("id", "editor_playhead_hit");
		phHit.setAttribute("class", "playhead-hit");
		phHit.addEventListener("pointerdown", onPlayheadPointerDown);
		phHit.addEventListener("click", (e) => e.stopPropagation());
		svg.appendChild(phHit);

		svg.addEventListener("click", onGridClick);
		els.grid.appendChild(svg);
		syncJson();
		els.meta.textContent =
			`${playLanes()} 键 · ${chart.Notes.length} 音 · LaneCount ${chart.LaneCount}` + (arcOn ? " · 弧形" : "");
		updatePlayhead();
		drawPreview();
	}

	function updatePlayhead() {
		const line = els.grid && els.grid.querySelector("#editor_playhead");
		const lanes = laneIndices();
		if (!line) return;
		let ms = chartTimeMsFromAudio();
		const playing = els.bgmAudio && !els.bgmAudio.paused;
		if (playing && loopA != null && loopB != null && loopB > loopA && ms >= loopB) {
			setAudioToChartMs(loopA);
			ms = chartTimeMsFromAudio();
			phFollow = true;
			ensurePlayheadVisible();
		}
		const d = arcPathD(ms, lanes);
		line.setAttribute("d", d);
		const hit = els.grid.querySelector("#editor_playhead_hit");
		if (hit) hit.setAttribute("d", d);
		if (els.bgmTime && els.bgmAudio)
			els.bgmTime.textContent = fmtAudioTime(els.bgmAudio.currentTime) + " / 谱面 " + ms + "ms";
		fireNoteSe(ms);
		drawPreview();
	}

	/** 红线在滚动容器内容坐标中的 y（取中间列） */
	function playheadContentY() {
		const lanes = laneIndices();
		const mid = Math.floor(lanes.length / 2);
		return els.grid.offsetTop + Math.max(0, chartTimeMsFromAudio() * PX_PER_MS) + arcYOff(mid, lanes.length);
	}

	function ensurePlayheadVisible() {
		const w = els.gridWrap;
		if (!w || !els.grid) return;
		const y = playheadContentY();
		if (y < w.scrollTop + 20 || y > w.scrollTop + w.clientHeight - 20) {
			w.scrollTop = Math.max(0, y - w.clientHeight * 0.3);
		}
	}

	/** 播放中：红线滑出底部则翻页；用户手动滚走后（红线不在视口）不强拉回 */
	function followPlayhead() {
		const w = els.gridWrap;
		if (!w || !els.grid || noteHold || phDrag) return;
		const y = playheadContentY();
		if (phFollow && y > w.scrollTop + w.clientHeight - 24) w.scrollTop = Math.max(0, y - w.clientHeight * 0.25);
		phFollow = y >= w.scrollTop && y <= w.scrollTop + w.clientHeight;
	}

	function audioNearEnd() {
		if (!els.bgmAudio) return false;
		if (els.bgmAudio.ended) return true;
		const dur = els.bgmAudio.duration;
		if (!Number.isFinite(dur) || dur <= 0) return false;
		return els.bgmAudio.currentTime >= dur - 0.08;
	}

	function setAudioToChartMs(ms) {
		if (!els.bgmAudio) return;
		let sec = (Math.max(0, ms) + audioOffsetMs) / 1000;
		const dur = els.bgmAudio.duration;
		if (Number.isFinite(dur) && dur > 0) sec = Math.min(sec, Math.max(0, dur - 0.05));
		sec = Math.max(0, sec);
		// 播放中直接改 currentTime 常被忽略（录屏：红线回 0，音频仍 7.x 秒）
		const wasPlaying = !els.bgmAudio.paused && !els.bgmAudio.ended;
		try {
			els.bgmAudio.pause();
		} catch (e0) {}
		const applySec = function () {
			try {
				els.bgmAudio.currentTime = sec;
			} catch (e1) {}
		};
		applySec();
		// 曲尾 / ended 态：load 后再定位
		if (els.bgmAudio.ended || (Number.isFinite(dur) && Math.abs(els.bgmAudio.currentTime - sec) > 0.25)) {
			try {
				els.bgmAudio.load();
			} catch (e2) {}
			const onReady = function () {
				els.bgmAudio.removeEventListener("loadeddata", onReady);
				els.bgmAudio.removeEventListener("canplay", onReady);
				applySec();
				if (wasPlaying) {
					const p = els.bgmAudio.play();
					if (p && p.catch) p.catch(function () {});
					loopPlayhead();
				}
				updatePlayhead();
			};
			els.bgmAudio.addEventListener("loadeddata", onReady);
			els.bgmAudio.addEventListener("canplay", onReady);
			// 同步兜底（部分浏览器 load 后立即可 seek）
			applySec();
		} else if (wasPlaying) {
			const p = els.bgmAudio.play();
			if (p && p.catch) p.catch(function () {});
			loopPlayhead();
		}
		// 下一帧再校验一次
		requestAnimationFrame(function () {
			if (Math.abs(els.bgmAudio.currentTime - sec) > 0.3) applySec();
			updatePlayhead();
		});
		lastSeCrossMs = null;
	}

	function seekChartMs(ms) {
		if (!els.bgmAudio || !els.bgmAudio.src) {
			setStatus("请先加载 BGM 再定位播放头", false);
			return;
		}
		const target = Math.max(0, Math.round(ms));
		setAudioToChartMs(target);
		updatePlayhead();
		ensurePlayheadVisible();
		const got = chartTimeMsFromAudio();
		if (Math.abs(got - target) > 80) {
			setStatus("定位目标 " + target + "ms，音频仍在 " + got + "ms（已重试）", false);
		}
	}

	/** 红线+音频一并回到谱面 0（首拍） */
	function seekToFirstBeat() {
		if (!els.bgmAudio || !els.bgmAudio.src) {
			setStatus("请先加载 BGM", false);
			return;
		}
		seekChartMs(0);
		setStatus("已回首拍：谱面 0ms / 音频 " + fmtAudioTime(els.bgmAudio.currentTime), true);
	}

	function onPlayheadPointerDown(e) {
		if (e.button) return;
		e.preventDefault();
		e.stopPropagation();
		const svg = e.currentTarget.ownerSVGElement;
		phDrag = { id: e.pointerId, svg };
		try {
			e.currentTarget.setPointerCapture(e.pointerId);
		} catch (err) {}
		const move = (ev) => {
			if (!phDrag || ev.pointerId !== phDrag.id) return;
			ev.preventDefault();
			const p = pointToLaneTime(phDrag.svg, ev.clientX, ev.clientY, laneIndices());
			seekChartMs(Math.round(p.ms));
		};
		const up = (ev) => {
			if (!phDrag || ev.pointerId !== phDrag.id) return;
			phDrag = null;
			suppressClickUntil = performance.now() + 400;
			document.removeEventListener("pointermove", move, true);
			document.removeEventListener("pointerup", up, true);
			document.removeEventListener("pointercancel", up, true);
			setStatus("播放头 → 谱面 " + chartTimeMsFromAudio() + "ms", true);
		};
		document.addEventListener("pointermove", move, true);
		document.addEventListener("pointerup", up, true);
		document.addEventListener("pointercancel", up, true);
	}

	function setLoopPoint(which) {
		if (!els.bgmAudio || !els.bgmAudio.src) {
			setStatus("请先加载 BGM 再设循环点", false);
			return;
		}
		const ms = Math.max(0, chartTimeMsFromAudio());
		if (which === "A") loopA = ms;
		else loopB = ms;
		if (loopA != null && loopB != null && loopB < loopA) {
			const t = loopA;
			loopA = loopB;
			loopB = t;
		}
		syncLoopButtons();
		renderGrid();
		if (loopA != null && loopB != null) setStatus(`A-B 循环：${loopA}ms → ${loopB}ms`, true);
		else setStatus(`已设循环${which} = ${ms}ms，再设另一端即可循环`, true);
	}

	function clearLoop() {
		loopA = loopB = null;
		syncLoopButtons();
		renderGrid();
		setStatus("已清除 A-B 循环", true);
	}

	function syncLoopButtons() {
		const a = $("#btn_editor_loop_a");
		const b = $("#btn_editor_loop_b");
		if (a) {
			a.textContent = loopA != null ? "循环A " + (loopA / 1000).toFixed(2) + "s" : "循环A";
			a.classList.toggle("on", loopA != null);
		}
		if (b) {
			b.textContent = loopB != null ? "循环B " + (loopB / 1000).toFixed(2) + "s" : "循环B";
			b.classList.toggle("on", loopB != null);
		}
	}

	function snapTime(ms) {
		return Math.max(0, Math.round(ms / snapMs) * snapMs);
	}

	function onGridClick(e) {
		if (performance.now() < suppressClickUntil) return;
		const lanes = laneIndices();
		const p = pointToLaneTime(e.currentTarget, e.clientX, e.clientY, lanes);
		// 左侧时间栏 / Shift+点空白：只定位播放头，不放键
		if (p.rawLi < 0 || e.shiftKey) {
			seekChartMs(Math.round(p.ms));
			return;
		}
		if (p.rawLi >= lanes.length) return;
		placeAt(lanes[p.li], snapTime(p.ms));
	}

	function cancelNoteHold() {
		const h = noteHold;
		if (!h) return;
		clearTimeout(h.timer);
		document.removeEventListener("pointermove", onHoldMove, true);
		document.removeEventListener("pointerup", onHoldUp, true);
		document.removeEventListener("pointercancel", onHoldUp, true);
		noteHold = null;
		return h;
	}

	function onNotePointerDown(n, g, e) {
		if (e.button) return;
		if (tool === "erase") return;
		cancelNoteHold();
		const h = { n, g, id: e.pointerId, x0: e.clientX, y0: e.clientY, active: false, moved: false, snap: null };
		h.timer = setTimeout(() => {
			if (noteHold !== h) return;
			h.active = true;
			h.snap = historyEntry();
			selectedIds = new Set([n.Id]);
			g.classList.add("selected", "dragging");
			if (navigator.vibrate) {
				try {
					navigator.vibrate(15);
				} catch (err) {}
			}
			setStatus("拖动音符中：松手放下（吸附 " + snapMs + "ms）", true);
		}, HOLD_MS);
		noteHold = h;
		document.addEventListener("pointermove", onHoldMove, true);
		document.addEventListener("pointerup", onHoldUp, true);
		document.addEventListener("pointercancel", onHoldUp, true);
	}

	function onHoldMove(e) {
		const h = noteHold;
		if (!h || e.pointerId !== h.id) return;
		if (!h.active) {
			if (Math.hypot(e.clientX - h.x0, e.clientY - h.y0) > 8) cancelNoteHold();
			return;
		}
		e.preventDefault();
		const svg = h.g.ownerSVGElement;
		if (!svg) return;
		const wrap = els.gridWrap;
		const wr = wrap.getBoundingClientRect();
		if (e.clientY > wr.bottom - 36) wrap.scrollTop += 14;
		else if (e.clientY < wr.top + 36) wrap.scrollTop -= 14;
		const lanes = laneIndices();
		const p = pointToLaneTime(svg, e.clientX, e.clientY, lanes);
		const lane = lanes[p.li];
		const t = snapTime(p.ms);
		if (lane === +h.n.Lane && t === +h.n.Time) return;
		h.n.Lane = lane;
		h.n.Time = t;
		h.moved = true;
		const xy = noteXY(h.n, lanes);
		if (xy) h.g.setAttribute("transform", `translate(${xy.x}, ${xy.y})`);
		setStatus(`拖动音符 → ${t}ms · Lane ${lane}`, true);
	}

	function onHoldUp(e) {
		const h = noteHold;
		if (!h || e.pointerId !== h.id) return;
		cancelNoteHold();
		if (!h.active) return;
		suppressClickUntil = performance.now() + 400;
		if (h.moved && !suppressHistory) {
			undoStack.push(h.snap);
			if (undoStack.length > 80) undoStack.shift();
			redoStack = [];
			setStatus(`已移动音符 Id ${h.n.Id} → ${h.n.Time}ms · Lane ${h.n.Lane}`, true);
		} else {
			setStatus("已选中音符（未移动）", true);
		}
		renderGrid();
		renderQc();
	}

	/** 合并同一帧内多次缩放重绘；anchor={time,y} 让该谱面时刻保持在视口同一高度 */
	function scheduleRender(anchor) {
		if (anchor) renderAnchor = anchor;
		if (renderRaf) return;
		renderRaf = requestAnimationFrame(() => {
			renderRaf = 0;
			if (!chart) return;
			renderGrid();
			const a = renderAnchor;
			renderAnchor = null;
			if (a && els.gridWrap) els.gridWrap.scrollTop = Math.max(0, els.grid.offsetTop + a.time * PX_PER_MS - a.y);
		});
	}

	function viewCenterAnchor() {
		const w = els.gridWrap;
		const y = w.clientHeight / 2;
		return { time: Math.max(0, (w.scrollTop + y - els.grid.offsetTop) / PX_PER_MS), y };
	}

	function setTimeScale(v, anchor) {
		v = Math.max(PX_MIN, Math.min(PX_MAX, +v || 0.16));
		if (!anchor && els.gridWrap && els.grid) anchor = viewCenterAnchor();
		PX_PER_MS = Math.round(v * 1000) / 1000;
		if (els.timeScale) els.timeScale.value = String(Math.round(PX_PER_MS * 100));
		if (els.timeScaleTxt) els.timeScaleTxt.textContent = PX_PER_MS.toFixed(2);
		scheduleRender(anchor);
	}

	function setColScale(v) {
		COLW = Math.max(44, Math.min(140, Math.round(+v || 72)));
		if (els.colScale) els.colScale.value = String(COLW);
		if (els.colScaleTxt) els.colScaleTxt.textContent = String(COLW);
		scheduleRender();
	}

	/** 编辑区双指捏合 / Ctrl+滚轮缩放纵向；拖音符 / 拖红线时禁止原生滚动 */
	function bindGridGestures() {
		const wrap = els.gridWrap;
		if (!wrap) return;
		let pinch = null;
		const dist = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
		wrap.addEventListener(
			"touchstart",
			(e) => {
				if (e.touches.length !== 2) return;
				cancelNoteHold();
				const a = e.touches[0];
				const b = e.touches[1];
				const y = (a.clientY + b.clientY) / 2 - wrap.getBoundingClientRect().top;
				pinch = {
					d0: Math.max(10, dist(a, b)),
					px0: PX_PER_MS,
					anchor: { time: Math.max(0, (wrap.scrollTop + y - els.grid.offsetTop) / PX_PER_MS), y }
				};
				suppressClickUntil = performance.now() + 600;
			},
			{ passive: true }
		);
		wrap.addEventListener(
			"touchmove",
			(e) => {
				if (pinch && e.touches.length === 2) {
					e.preventDefault();
					const d = dist(e.touches[0], e.touches[1]);
					setTimeScale((pinch.px0 * d) / pinch.d0, pinch.anchor);
					return;
				}
				if ((noteHold && noteHold.active) || phDrag) e.preventDefault();
			},
			{ passive: false }
		);
		const endPinch = (e) => {
			if (pinch && e.touches.length < 2) {
				pinch = null;
				suppressClickUntil = performance.now() + 400;
				setStatus("纵向缩放 " + PX_PER_MS.toFixed(2), true);
			}
		};
		wrap.addEventListener("touchend", endPinch);
		wrap.addEventListener("touchcancel", endPinch);
		wrap.addEventListener(
			"wheel",
			(e) => {
				if (!e.ctrlKey) return;
				e.preventDefault();
				const y = e.clientY - wrap.getBoundingClientRect().top;
				const anchor = { time: Math.max(0, (wrap.scrollTop + y - els.grid.offsetTop) / PX_PER_MS), y };
				setTimeScale(PX_PER_MS * (e.deltaY < 0 ? 1.1 : 1 / 1.1), anchor);
			},
			{ passive: false }
		);
		wrap.addEventListener("contextmenu", (e) => {
			if (e.target.closest && e.target.closest(".editor-svg")) e.preventDefault();
		});
		wrap.addEventListener("pointerdown", () => ensureSeCtx(), { passive: true });
	}

	function updateLongDoneBtn() {
		const b = document.getElementById("btn_editor_long_done");
		if (b) b.hidden = !longHeadId;
	}

	function finishLongChain(silent) {
		longHeadId = null;
		updateLongDoneBtn();
		if (!silent) setStatus("长条已结束", true);
	}

	function onNoteClick(n, e) {
		if (tool === "erase") {
			removeNotes([n.Id]);
			return;
		}
		if (tool === "long" && longHeadId && longHeadId !== n.Id) {
			pushHistory();
			n.ParentId = longHeadId;
			n.Type = 7;
			// 允许继续串接多个转折点，点「完成当前长条」或按 Esc 结束
			longHeadId = n.Id;
			updateLongDoneBtn();
			renderGrid();
			renderQc();
			setStatus("已连接转折点，可继续点下一转折点或按 Esc 结束", true);
			return;
		}
		if (e && e.shiftKey) {
			if (selectedIds.has(n.Id)) selectedIds.delete(n.Id);
			else selectedIds.add(n.Id);
		} else {
			selectedIds = new Set([n.Id]);
		}
		renderGrid();
	}

	function placeAt(lane, time) {
		if (tool === "erase") {
			const hit = chart.Notes.find((n) => +n.Lane === lane && Math.abs(n.Time - time) < snapMs);
			if (hit) removeNotes([hit.Id]);
			return;
		}
		const def = TOOLS.find((t) => t.id === tool) || TOOLS[0];
		if (!def.type) return;
		const use = def;

		pushHistory();
		if (use.id === "long") {
			if (!longHeadId) {
				const id = nextId();
				chart.Notes.push(makeNote(id, 4, time, lane, 0, 0));
				longHeadId = id;
				updateLongDoneBtn();
				setStatus("已放长条头，连续点击可添加多个拐弯转折点，按 Esc 完成", true);
			} else {
				const id = nextId();
				chart.Notes.push(makeNote(id, 7, time, lane, 0, longHeadId));
				longHeadId = id;
				updateLongDoneBtn();
				setStatus("已续接转折点，可继续点下一段或按 Esc 完成当前长条", true);
			}
		} else if (use.id === "ensemble") {
			const existing = chart.Notes.find((n) => +n.Type === 5);
			if (existing) {
				existing.Time = time;
				existing.Lane = lane;
				setStatus("已移动特殊演出键 → " + time + "ms（全谱仅一颗）", true);
			} else {
				// 官方 Type5 落在中心轨观感更好；仍尊重点击列
				chart.Notes.push(makeNote(nextId(), 5, time, lane, 0, 0));
				setStatus("已放特殊演出键；请设置 Start/End 毫秒窗", true);
			}
			ensureEnsembleDefaults(time);
			syncEnsembleFields();
		} else {
			chart.Notes.push(makeNote(nextId(), use.type, time, lane, use.flick, 0));
		}
		renderGrid();
		renderQc();
	}

	/** 官方窗口在 LiveSceneInformation；本地 Chart 用同名字段存毫秒 */
	function ensureEnsembleDefaults(noteMs) {
		const t = +noteMs;
		if (chart.EnsembleTimeStartTime == null) chart.EnsembleTimeStartTime = Math.max(0, t - 8000);
		if (chart.EnsembleTimeEndTime == null) {
			let next = null;
			for (const n of chart.Notes) {
				if (+n.Type === 5) continue;
				const mt = +n.Time;
				if (mt > t && (next == null || mt < next)) next = mt;
			}
			chart.EnsembleTimeEndTime = next != null ? next : t + 5000;
		}
		if (chart.EnsembleTimeSuccessEndTime == null)
			chart.EnsembleTimeSuccessEndTime = chart.EnsembleTimeEndTime;
	}

	function syncEnsembleFields() {
		const n5 = chart && chart.Notes && chart.Notes.find((n) => +n.Type === 5);
		if (els.ensStart) els.ensStart.value = chart.EnsembleTimeStartTime != null ? chart.EnsembleTimeStartTime : "";
		if (els.ensEnd) els.ensEnd.value = chart.EnsembleTimeEndTime != null ? chart.EnsembleTimeEndTime : "";
		if (els.ensSuccess)
			els.ensSuccess.value = chart.EnsembleTimeSuccessEndTime != null ? chart.EnsembleTimeSuccessEndTime : "";
		if (n5 && els.meta) {
			const s = +chart.EnsembleTimeStartTime;
			const e = +chart.EnsembleTimeEndTime;
			if (!Number.isNaN(s) && !Number.isNaN(e) && e > s) {
				const cnt = chart.Notes.filter((n) => {
					const t = +n.Time;
					return t >= s && t < +n5.Time && +n.Type !== 5;
				}).length;
				setStatus(
					`特殊演出窗 ${s}→${e}ms（成功至 ${chart.EnsembleTimeSuccessEndTime}）；灌槽键约 ${cnt} 个`,
					true
				);
			}
		}
	}

	function applyEnsembleFieldsFromInputs() {
		if (!chart) return;
		const read = (el) => {
			if (!el || el.value === "") return null;
			const v = +el.value;
			return Number.isFinite(v) ? Math.round(v) : null;
		};
		pushHistory();
		const s = read(els.ensStart);
		const e = read(els.ensEnd);
		const u = read(els.ensSuccess);
		if (s != null) chart.EnsembleTimeStartTime = s;
		else delete chart.EnsembleTimeStartTime;
		if (e != null) chart.EnsembleTimeEndTime = e;
		else delete chart.EnsembleTimeEndTime;
		if (u != null) chart.EnsembleTimeSuccessEndTime = u;
		else delete chart.EnsembleTimeSuccessEndTime;
		syncJson();
		renderQc();
		syncEnsembleFields();
	}

	function makeNote(id, type, time, lane, flick, parent) {
		return {
			Id: id,
			Type: type,
			Time: time,
			Lane: lane,
			FlickDirection: flick,
			ParentId: parent || 0,
			group_id: 0,
			volume: 100
		};
	}

	function removeNotes(ids) {
		if (!ids.length) return;
		pushHistory();
		const kill = new Set(ids);
		chart.Notes = chart.Notes.filter((n) => !kill.has(n.Id) && !kill.has(n.ParentId));
		ids.forEach((id) => {
			if (longHeadId === id) longHeadId = null;
			selectedIds.delete(id);
		});
		renderGrid();
		renderQc();
	}

	function deleteSelected() {
		if (!selectedIds.size) return;
		removeNotes(Array.from(selectedIds));
		setStatus("已删除选中", true);
	}

	function syncJson() {
		if (els.json) els.json.value = JSON.stringify(chart, null, 2);
	}

	function renderQc() {
		if (!els.qc || !window.OfficialChart) return;
		const r = window.OfficialChart.validateOfficial(chart);
		const extra = [];
		const byTime = new Map();
		for (const n of chart.Notes) {
			const k = n.Time + "|" + n.Lane;
			if (byTime.has(k)) extra.push("叠键 Id " + byTime.get(k) + " / " + n.Id);
			else byTime.set(k, n.Id);
		}
		const skills = chart.Notes.filter((n) => +n.Type === 6);
		if (skills.length > 5) extra.push("技能键 " + skills.length + " > 5");
		const orphans = chart.Notes.filter(
			(n) => n.ParentId && !chart.Notes.some((x) => x.Id === n.ParentId)
		);
		orphans.forEach((n) => extra.push("孤儿 ParentId Id=" + n.Id));

		const ensNotes = chart.Notes.filter((n) => +n.Type === 5);
		if (ensNotes.length > 1) extra.push("特殊演出键 " + ensNotes.length + " > 1");
		if (ensNotes.length === 1) {
			const t5 = +ensNotes[0].Time;
			const s = chart.EnsembleTimeStartTime != null ? +chart.EnsembleTimeStartTime : null;
			const e = chart.EnsembleTimeEndTime != null ? +chart.EnsembleTimeEndTime : null;
			const u = chart.EnsembleTimeSuccessEndTime != null ? +chart.EnsembleTimeSuccessEndTime : null;
			if (s == null || e == null) extra.push("特殊演出已放键，但未设 EnsembleTimeStart/End（毫秒）");
			else if (!(s < t5 && t5 <= e)) extra.push("需满足 Start < Type5 ≤ End（当前 " + s + "/" + t5 + "/" + e + "）");
			if (u != null && e != null && u < e) extra.push("SuccessEnd 应 ≥ End");
			if (s != null && e != null) {
				const mid = chart.Notes.filter((n) => +n.Time > t5 && +n.Time < e && +n.Type !== 5);
				if (mid.length) extra.push("Type5 与 End 之间不应有普通键（" + mid.length + "）");
			}
		}

		const items = (r.errors || []).concat(extra);
		if (els.jsonBadge) {
			if (items.length) {
				els.jsonBadge.hidden = false;
				els.jsonBadge.textContent = "⚠" + items.length;
			} else {
				els.jsonBadge.hidden = true;
				els.jsonBadge.textContent = "";
			}
		}
		const jsonBtn = $("#btn_editor_json");
		if (jsonBtn) {
			jsonBtn.textContent = items.length ? "展开 JSON ⚠" + items.length : "收起 JSON";
			jsonBtn.title = items.length ? "检查发现 " + items.length + " 个问题" : "收起 JSON 栏";
		}
		if (items.length && els.jsonSec) {
			els.jsonSec.open = true;
			showEditorRail(true);
		}
		if (!items.length) {
			els.qc.innerHTML = `<div class="qc-ok">检查通过 · ${r.noteCount} 音 · 技能 ${r.skillCount}/5</div>`;
			return;
		}
		els.qc.innerHTML =
			`<div class="qc-bad">发现问题 ${items.length}</div>` +
			items.map((x) => `<div class="qc-item">${x}</div>`).join("");
	}

	function showEditorRail(on) {
		if (!els.body) return;
		els.body.classList.toggle("rail-hidden", !on);
		els.body.classList.remove("json-hidden");
		const railBtn = $("#btn_editor_rail");
		if (railBtn) railBtn.classList.toggle("on", !!on);
	}

	/** opts.keyCount：强制键数（如大厅新建原创谱），否则按 LaneCount / 音符推断 */
	function loadChart(obj, opts) {
		opts = opts || {};
		chart = obj;
		if (!Array.isArray(chart.Notes)) chart.Notes = [];
		if (!chart.LaneCount) chart.LaneCount = 15;
		if (!chart.SpeedChanges) chart.SpeedChanges = [];
		if (opts.keyCount && !chart.Notes.length) chart.LaneCount = laneCountForKeys(+opts.keyCount);
		forcedKeyCount = opts.keyCount ? +opts.keyCount : inferKeyCount(chart);
		syncKeyCountSelect();
		lastSeCrossMs = null;
		longHeadId = null;
		cancelNoteHold();
		loopA = loopB = null;
		syncLoopButtons();
		selectedIds.clear();
		undoStack = [];
		redoStack = [];
		hideLeaveModal();
		renderTools();
		renderGrid();
		renderQc();
		syncEnsembleFields();
		syncMetaAndBpmUI();
		updateLongDoneBtn();
		markClean();
		setStatus("已载入谱面 · " + (chart.Notes.length || 0) + " 音 · " + forcedKeyCount + " 键", true);
	}

	const DIFF_TYPE_MAP = { EASY: 1, NORMAL: 2, HARD: 3, EXPERT: 4, SPECIAL: 5 };

	function syncMetaAndBpmUI() {
		const song = window.LobbyMeta && window.LobbyMeta.getCurrentSong ? window.LobbyMeta.getCurrentSong() : null;
		const curDiff = window.LobbyMeta && window.LobbyMeta.getCurrentDiff ? window.LobbyMeta.getCurrentDiff() : null;
		const diffName = String((chart && chart.Difficulty) || (curDiff && curDiff.diff) || "EASY").toUpperCase();
		const lvl = +(chart && chart.Level) || +(curDiff && curDiff.level) || 8;

		document.querySelectorAll("#editor_diff_group .diff-btn").forEach((b) => {
			b.classList.toggle("active", b.dataset.diff === diffName);
		});
		const lvlEl = $("#editor_level");
		if (lvlEl) lvlEl.value = String(lvl);

		const setVal = (id, v) => { const el = $(id); if (el) el.value = v || ""; };
		const c = (song && song.credits) || {};
		setVal("#editor_song_title", song ? song.title : "");
		setVal("#editor_song_romaji", song ? song.titleEn : "");
		setVal("#editor_credit_lyric", c.lyric || "");
		setVal("#editor_credit_compose", c.compose || "");
		setVal("#editor_credit_arrange", c.arrange || "");
		setVal("#editor_credit_vocal", c.vocal || c.singer || (song ? song.unit : ""));

		const bgLab = $("#editor_bg_label");
		if (bgLab) {
			if (song && song.bgVideo) bgLab.textContent = "已设背景视频";
			else if (song && song.poster && song.poster !== "assets/song_posters/live_stage_sample.png") bgLab.textContent = "已设自定义背景图";
			else bgLab.textContent = "默认背景";
		}
		renderBpmAndSpeedLists();
	}

	function pushMetaInputsToSong() {
		if (!chart) return;
		const activeBtn = document.querySelector("#editor_diff_group .diff-btn.active");
		const diffName = activeBtn ? activeBtn.dataset.diff : (chart.Difficulty || "EASY").toUpperCase();
		const lvl = Math.max(1, Math.min(99, +($("#editor_level") && $("#editor_level").value) || 8));
		chart.Difficulty = diffName.charAt(0) + diffName.slice(1).toLowerCase();
		chart.DifficultyType = DIFF_TYPE_MAP[diffName] || 1;
		chart.Level = lvl;
		if (els.json) els.json.value = exportJson();
		if (window.LobbyMeta && typeof window.LobbyMeta.updateSongMeta === "function") {
			window.LobbyMeta.updateSongMeta({
				title: $("#editor_song_title") ? $("#editor_song_title").value : undefined,
				titleEn: $("#editor_song_romaji") ? $("#editor_song_romaji").value : undefined,
				credits: {
					lyric: $("#editor_credit_lyric") ? $("#editor_credit_lyric").value : "",
					compose: $("#editor_credit_compose") ? $("#editor_credit_compose").value : "",
					arrange: $("#editor_credit_arrange") ? $("#editor_credit_arrange").value : "",
					vocal: $("#editor_credit_vocal") ? $("#editor_credit_vocal").value : ""
				},
				diff: diffName,
				level: lvl
			});
		}
	}

	function ensureBpmSections() {
		if (!chart) return [];
		if (!Array.isArray(chart.BpmSections) || !chart.BpmSections.length) {
			chart.BpmSections = [{ startBar: 1, startMs: 0, crots: 4, bpm: 120 }];
		}
		return chart.BpmSections;
	}

	function ensureSpeedEvents() {
		if (!chart) return [];
		if (!Array.isArray(chart.SpeedEvents)) chart.SpeedEvents = [];
		return chart.SpeedEvents;
	}

	function renderBpmAndSpeedLists() {
		const bpmBox = $("#editor_bpm_list");
		if (bpmBox && chart) {
			const secs = ensureBpmSections();
			bpmBox.innerHTML = "";
			secs.forEach((s, idx) => {
				const row = document.createElement("div");
				row.className = "editor-kv-row";
				row.innerHTML =
					`<span>#${idx + 1}</span>` +
					`<input type="number" step="1" title="起始ms" value="${+s.startMs || 0}" data-k="startMs">` +
					`<input type="number" step="0.5" min="10" max="600" title="BPM" value="${+s.bpm || 120}" data-k="bpm">` +
					`<input type="number" step="1" min="1" max="16" style="width:42px" title="拍/小节" value="${+s.crots || 4}" data-k="crots">` +
					(secs.length > 1 ? `<button type="button" class="ghost">删</button>` : "");
				row.querySelectorAll("input").forEach((inp) => {
					inp.onchange = () => {
						const k = inp.dataset.k;
						s[k] = +inp.value || (k === "bpm" ? 120 : k === "crots" ? 4 : 0);
						if (els.json) els.json.value = exportJson();
					};
				});
				const del = row.querySelector("button");
				if (del) del.onclick = () => { secs.splice(idx, 1); renderBpmAndSpeedLists(); if (els.json) els.json.value = exportJson(); };
				bpmBox.appendChild(row);
			});
		}
		const spdBox = $("#editor_spd_list");
		if (spdBox && chart) {
			const spds = ensureSpeedEvents();
			spdBox.innerHTML = "";
			spds.forEach((sp, idx) => {
				const row = document.createElement("div");
				row.className = "editor-kv-row";
				row.innerHTML =
					`<span>ms</span><input type="number" step="10" value="${+sp.timeMs || 0}" data-k="timeMs">` +
					`<span>×</span><input type="number" step="0.1" value="${+sp.speed || 1}" data-k="speed">` +
					`<button type="button" class="ghost">删</button>`;
				row.querySelectorAll("input").forEach((inp) => {
					inp.onchange = () => {
						sp[inp.dataset.k] = +inp.value || (inp.dataset.k === "speed" ? 1 : 0);
						if (els.json) els.json.value = exportJson();
					};
				});
				row.querySelector("button").onclick = () => { spds.splice(idx, 1); renderBpmAndSpeedLists(); if (els.json) els.json.value = exportJson(); };
				spdBox.appendChild(row);
			});
		}
	}

	async function urlToDataUrl(url) {
		if (!url) return "";
		if (url.startsWith("data:")) return url;
		try {
			const res = await fetch(url);
			const blob = await res.blob();
			return await new Promise((resolve) => {
				const fr = new FileReader();
				fr.onload = () => resolve(typeof fr.result === "string" ? fr.result : "");
				fr.onerror = () => resolve("");
				fr.readAsDataURL(blob);
			});
		} catch (e) {
			return "";
		}
	}

	function parseOfficialOrEsmText(raw) {
		const t = String(raw || "").trim();
		if (!t) throw new Error("谱面内容为空");
		if (t.startsWith("{")) return window.OfficialChart.parseOfficialText(t);
		if (window.OfficialChart && typeof window.OfficialChart.fromEsmText === "function") {
			return window.OfficialChart.fromEsmText(t);
		}
		return window.OfficialChart.parseOfficialText(t);
	}

	function loadFromText(text) {
		loadChart(parseOfficialOrEsmText(text));
	}

	function exportJson() {
		return JSON.stringify(chart, null, 2);
	}

	function getChart() {
		return chart;
	}

	function loadBgmFromUrl(url, label) {
		if (!els.bgmAudio || !url) return false;
		if (bgmUrl) {
			URL.revokeObjectURL(bgmUrl);
			bgmUrl = null;
		}
		// 曲库相对路径 / blob 均可；勿再要求本地选文件
		els.bgmAudio.src = url;
		els.bgmAudio.load();
		lastSeCrossMs = null;
		audioOffsetMs = 0;
		if (els.audioOffset) els.audioOffset.value = "0";
		setStatus("已挂载曲库 BGM：" + (label || url), true);
		updatePlayhead();
		return true;
	}

	function toggleBgm() {
		if (!els.bgmAudio || !els.bgmAudio.src) {
			setStatus("请先加载 BGM（曲库有音源时会自动挂载）", false);
			return;
		}
		if (els.bgmAudio.paused) {
			ensureSeCtx();
			lastSeCrossMs = null;
			// 播完再按播放：从循环 A 或谱面 0 重开，不要接着曲尾往后空转
			if (audioNearEnd()) {
				setAudioToChartMs(loopA != null ? loopA : 0);
			}
			updatePlayhead();
			ensurePlayheadVisible();
			phFollow = true;
			const p = els.bgmAudio.play();
			if (p && p.catch) p.catch(() => {});
			loopPlayhead();
			const b = $("#btn_editor_bgm_play");
			if (b) b.textContent = "❚❚";
		} else {
			els.bgmAudio.pause();
			const b = $("#btn_editor_bgm_play");
			if (b) b.textContent = "▶";
		}
	}

	function loopPlayhead() {
		if (playheadRaf) cancelAnimationFrame(playheadRaf);
		const tick = () => {
			updatePlayhead();
			followPlayhead();
			if (els.bgmAudio && !els.bgmAudio.paused) playheadRaf = requestAnimationFrame(tick);
		};
		playheadRaf = requestAnimationFrame(tick);
	}

	function markFirstBeat() {
		if (!els.bgmAudio || !els.bgmAudio.src) {
			setStatus("请先加载并播放 BGM，再按 T", false);
			return;
		}
		if (audioNearEnd()) {
			setStatus("已在曲尾，请先把红线拖到要当「首拍」的位置，再点钉首拍", false);
			return;
		}
		audioOffsetMs = Math.round(els.bgmAudio.currentTime * 1000);
		if (els.audioOffset) els.audioOffset.value = String(audioOffsetMs);
		lastSeCrossMs = null;
		setStatus("已把当前音频 " + fmtAudioTime(els.bgmAudio.currentTime) + " 标为谱面 0ms（首拍偏移 " + audioOffsetMs + "ms）", true);
		// 钉完后红线应对准谱面 0，并停在该音频位置（不要继续往曲尾走）
		try {
			els.bgmAudio.pause();
		} catch (e) {}
		updatePlayhead();
		ensurePlayheadVisible();
	}

	function bindButtons() {
		$("#btn_editor_check").onclick = () => {
			try {
				if (els.json && els.json.value.trim()) chart = window.OfficialChart.parseOfficialText(els.json.value);
				renderGrid();
				renderQc();
				const r = window.OfficialChart.validateOfficial(chart);
				setStatus(r.ok ? `检查通过：${r.noteCount} 音` : "检查失败：" + r.errors.join("；"), r.ok);
			} catch (e) {
				setStatus(String(e.message || e), false);
			}
		};
		$("#btn_editor_download").onclick = () => {
			try {
				downloadCurrent();
			} catch (e) {
				setStatus(String(e.message || e), false);
			}
		};
		$("#btn_editor_play").onclick = () => {
			try {
				if (els.json && els.json.value.trim()) chart = window.OfficialChart.parseOfficialText(els.json.value);
				const r = window.OfficialChart.validateOfficial(chart);
				if (!r.ok) {
					setStatus("检查失败：" + r.errors.join("；"), false);
					return;
				}
				if (typeof onPlay === "function") onPlay(chart);
			} catch (e) {
				setStatus(String(e.message || e), false);
			}
		};
		$("#btn_editor_undo").onclick = undo;
		$("#btn_editor_redo").onclick = redo;
		$("#btn_editor_bgm").onclick = () => els.bgmFile && els.bgmFile.click();
		$("#btn_editor_bgm_play").onclick = toggleBgm;
		$("#btn_editor_mark_t").onclick = markFirstBeat;
		const btnToFirst = $("#btn_editor_to_first");
		if (btnToFirst) btnToFirst.onclick = seekToFirstBeat;
		const loopABtn = $("#btn_editor_loop_a");
		const loopBBtn = $("#btn_editor_loop_b");
		const loopClrBtn = $("#btn_editor_loop_clear");
		if (loopABtn) loopABtn.onclick = () => setLoopPoint("A");
		if (loopBBtn) loopBBtn.onclick = () => setLoopPoint("B");
		if (loopClrBtn) loopClrBtn.onclick = clearLoop;
		const railBtn = $("#btn_editor_rail");
		if (railBtn && els.body) {
			railBtn.classList.toggle("on", !els.body.classList.contains("rail-hidden"));
			railBtn.onclick = () => {
				const show = els.body.classList.contains("rail-hidden");
				showEditorRail(show);
			};
		}
		const longDoneBtn = $("#btn_editor_long_done");
		if (longDoneBtn) longDoneBtn.onclick = () => finishLongChain(false);

		document.querySelectorAll("#editor_diff_group .diff-btn").forEach((b) => {
			b.onclick = () => {
				document.querySelectorAll("#editor_diff_group .diff-btn").forEach((x) => x.classList.remove("active"));
				b.classList.add("active");
				pushMetaInputsToSong();
			};
		});
		["#editor_level", "#editor_song_title", "#editor_song_romaji", "#editor_credit_lyric", "#editor_credit_compose", "#editor_credit_arrange", "#editor_credit_vocal"].forEach((sel) => {
			const el = $(sel);
			if (el) el.onchange = pushMetaInputsToSong;
		});

		const bgUploadBtn = $("#btn_editor_bg_upload");
		const bgFileInp = $("#editor_bg_file");
		const bgClearBtn = $("#btn_editor_bg_clear");
		if (bgUploadBtn && bgFileInp) {
			bgUploadBtn.onclick = () => bgFileInp.click();
			bgFileInp.onchange = async () => {
				const f = bgFileInp.files && bgFileInp.files[0];
				if (!f) return;
				if (f.type && f.type.startsWith("video/")) {
					if (window.LobbyMeta && typeof window.LobbyMeta.saveSongMedia === "function") {
						await window.LobbyMeta.saveSongMedia("video", f);
					} else if (window.LobbyMeta) {
						window.LobbyMeta.updateSongMeta({ bgVideo: URL.createObjectURL(f) });
					}
					const lab = $("#editor_bg_label");
					if (lab) lab.textContent = "视频：" + f.name;
					setStatus("已保存背景视频到本地：" + f.name, true);
				} else {
					if (window.LobbyMeta && typeof window.LobbyMeta.saveSongMedia === "function") {
						await window.LobbyMeta.saveSongMedia("video", null);
						await window.LobbyMeta.saveSongMedia("poster", f);
					}
					const lab = $("#editor_bg_label");
					if (lab) lab.textContent = "图片：" + f.name;
					setStatus("已保存背景图片到本地：" + f.name, true);
				}
				bgFileInp.value = "";
			};
		}
		if (bgClearBtn) {
			bgClearBtn.onclick = async () => {
				if (window.LobbyMeta && typeof window.LobbyMeta.saveSongMedia === "function") {
					await window.LobbyMeta.saveSongMedia("poster", null);
					await window.LobbyMeta.saveSongMedia("video", null);
				} else if (window.LobbyMeta) {
					window.LobbyMeta.updateSongMeta({ poster: "", bgVideo: "" });
				}
				const lab = $("#editor_bg_label");
				if (lab) lab.textContent = "默认背景";
				setStatus("已恢复默认背景", true);
			};
		}

		const addBpmBtn = $("#btn_editor_add_bpm");
		if (addBpmBtn) {
			addBpmBtn.onclick = () => {
				const secs = ensureBpmSections();
				const last = secs[secs.length - 1] || { startMs: 0, bpm: 120, crots: 4 };
				secs.push({ startBar: secs.length + 1, startMs: Math.max(0, chartTimeMsFromAudio()), bpm: +last.bpm || 120, crots: +last.crots || 4 });
				renderBpmAndSpeedLists();
				if (els.json) els.json.value = exportJson();
			};
		}
		const bpmSnapBtn = $("#btn_editor_bpm_snap");
		if (bpmSnapBtn) {
			bpmSnapBtn.onclick = () => {
				const secs = ensureBpmSections();
				const bpm = +(secs[0] && secs[0].bpm) || 120;
				const q = Math.max(20, Math.round(60000 / bpm / 4));
				snapMs = q;
				if (els.snap) {
					let opt = Array.from(els.snap.options).find((o) => +o.value === q);
					if (!opt) {
						opt = document.createElement("option");
						opt.value = String(q);
						opt.textContent = q + "ms (1/4拍)";
						els.snap.appendChild(opt);
					}
					els.snap.value = String(q);
				}
				renderGrid();
				setStatus(`已按 BPM ${bpm} 设 1/4 拍吸附为 ${q}ms`, true);
			};
		}
		const addSpdBtn = $("#btn_editor_add_spd");
		if (addSpdBtn) {
			addSpdBtn.onclick = () => {
				const spds = ensureSpeedEvents();
				spds.push({ timeMs: Math.max(0, chartTimeMsFromAudio()), speed: 1.5 });
				renderBpmAndSpeedLists();
				if (els.json) els.json.value = exportJson();
			};
		}

		const importBtn = $("#btn_editor_import");
		const importFile = $("#editor_import_file");
		if (importBtn && importFile) {
			importBtn.onclick = () => importFile.click();
			importFile.onchange = () => {
				const f = importFile.files && importFile.files[0];
				if (!f) return;
				const fr = new FileReader();
				fr.onload = () => {
					try {
						const raw = String(fr.result || "");
						if (raw.trim().startsWith("{")) {
							const parsed = JSON.parse(raw);
							if (parsed && parsed.format === "es2_pack_v1" && parsed.chart) {
								if (window.LobbyMeta && typeof window.LobbyMeta.importPackSong === "function") {
									const song = window.LobbyMeta.importPackSong(parsed);
									loadChart(parsed.chart, { keyCount: parsed.keyCount });
									if (song && song.audio) loadBgmFromUrl(song.audio, song.title);
									setStatus("已导入整包：" + (parsed.title || f.name), true);
									return;
								}
							}
							loadChart(window.OfficialChart.parseOfficialText(raw));
							setStatus("已导入官方 JSON：" + f.name, true);
						} else {
							const obj = parseOfficialOrEsmText(raw);
							loadChart(obj);
							setStatus("已导入同人谱面：" + f.name, true);
						}
					} catch (e) {
						setStatus("导入失败：" + (e.message || e), false);
					}
				};
				fr.readAsText(f);
				importFile.value = "";
			};
		}

		const dlEsmBtn = $("#btn_editor_download_esm");
		if (dlEsmBtn) {
			dlEsmBtn.onclick = () => {
				try {
					const esmText = window.OfficialChart.toEsmText(chart);
					const blob = new Blob([esmText], { type: "text/plain;charset=utf-8" });
					const a = document.createElement("a");
					a.href = URL.createObjectURL(blob);
					a.download = `chart_${(chart.Difficulty || "Easy")}_lv${chart.Level || 1}_esm.txt`;
					a.click();
					URL.revokeObjectURL(a.href);
					setStatus("已导出同人网页格式 (.txt)", true);
				} catch (e) {
					setStatus(String(e.message || e), false);
				}
			};
		}

		const copyJsonBtn = $("#btn_editor_copy_json");
		if (copyJsonBtn) {
			copyJsonBtn.onclick = async () => {
				try {
					await navigator.clipboard.writeText(exportJson());
					setStatus("已复制官方 JSON 到剪贴板", true);
				} catch (e) {
					if (els.json) { els.json.select(); document.execCommand("copy"); }
					setStatus("已复制官方 JSON", true);
				}
			};
		}

		const packBtn = $("#btn_editor_pack");
		if (packBtn) {
			packBtn.onclick = async () => {
				try {
					setStatus("正在打包曲目、谱面与音频…", true);
					const song = window.LobbyMeta && window.LobbyMeta.getCurrentSong ? window.LobbyMeta.getCurrentSong() : null;
					const audioSrc = (els.bgmAudio && els.bgmAudio.src) || (song && song.audio) || "";
					const audioData = await urlToDataUrl(audioSrc);
					const posterData = song && song.poster ? await urlToDataUrl(song.poster) : "";
					const videoData = song && song.bgVideo ? await urlToDataUrl(song.bgVideo) : "";
					const pack = {
						format: "es2_pack_v1",
						title: (song && song.title) || "原创谱面",
						titleEn: (song && song.titleEn) || "",
						unit: (song && song.unit) || "",
						credits: (song && song.credits) || { lyric: "", compose: "", arrange: "", vocal: "" },
						diff: String(chart.Difficulty || "EASY").toUpperCase(),
						level: +chart.Level || 8,
						keyCount: forcedKeyCount,
						chartOffset: +(song && song.chartOffset) || 0,
						audio: audioData,
						poster: posterData,
						bgVideo: videoData,
						chart: chart
					};
					const blob = new Blob([JSON.stringify(pack)], { type: "application/json;charset=utf-8" });
					const a = document.createElement("a");
					a.href = URL.createObjectURL(blob);
					a.download = `${(pack.title || "es2_chart").replace(/[\\/:*?"<>|]/g, "_")}.es2pack.json`;
					a.click();
					URL.revokeObjectURL(a.href);
					markClean();
					setStatus("已导出整包 (.es2pack.json)，发给朋友直接导入即可游玩", true);
				} catch (e) {
					setStatus("打包失败：" + (e.message || e), false);
				}
			};
		}
		const jsonBtn = $("#btn_editor_json");
		if (jsonBtn) {
			jsonBtn.onclick = () => {
				showEditorRail(true);
				if (els.jsonSec) {
					els.jsonSec.open = !els.jsonSec.open;
					jsonBtn.textContent = els.jsonSec.open ? "收起 JSON" : "展开 JSON";
				}
				setStatus(els.jsonSec && els.jsonSec.open ? "已展开 JSON 栏" : "已收起 JSON 栏", true);
			};
		}
		if (els.colScale) els.colScale.oninput = () => setColScale(+els.colScale.value);
		if (els.timeScale) els.timeScale.oninput = () => setTimeScale(+els.timeScale.value / 100);
		setColScale(COLW);
		setTimeScale(PX_PER_MS);
		bindGridGestures();
		const ensApply = () => applyEnsembleFieldsFromInputs();
		if (els.ensStart) els.ensStart.onchange = ensApply;
		if (els.ensEnd) els.ensEnd.onchange = ensApply;
		if (els.ensSuccess) els.ensSuccess.onchange = ensApply;
		const ensBtn = $("#btn_editor_ens_apply");
		if (ensBtn) ensBtn.onclick = ensApply;
		if (els.arcChk)
			els.arcChk.onchange = () => {
				arcOn = !!els.arcChk.checked;
				renderGrid();
			};
		if (els.keyCount) {
			syncKeyCountSelect();
			els.keyCount.onchange = () => setKeyCount(+els.keyCount.value);
		}
		bindPreviewUi();
		setPvWindow(1.8);

		if (els.bgmFile) {
			els.bgmFile.onchange = async () => {
				const f = els.bgmFile.files && els.bgmFile.files[0];
				if (!f) return;
				let useUrl = "";
				if (window.LobbyMeta && typeof window.LobbyMeta.saveSongMedia === "function") {
					useUrl = await window.LobbyMeta.saveSongMedia("audio", f);
				}
				if (!useUrl) {
					if (bgmUrl) URL.revokeObjectURL(bgmUrl);
					bgmUrl = URL.createObjectURL(f);
					useUrl = bgmUrl;
				} else {
					bgmUrl = null;
				}
				els.bgmAudio.src = useUrl;
				els.bgmAudio.load();
				lastSeCrossMs = null;
				audioOffsetMs = 0;
				if (els.audioOffset) els.audioOffset.value = "0";
				setStatus("已加载并保存 BGM 到本地：" + f.name, true);
				updatePlayhead();
			};
		}
		if (els.audioOffset) {
			els.audioOffset.onchange = () => {
				audioOffsetMs = +els.audioOffset.value || 0;
				lastSeCrossMs = null;
				updatePlayhead();
			};
		}
		if (els.bgmAudio) {
			els.bgmAudio.addEventListener("timeupdate", updatePlayhead);
			["seeking", "seeked", "play", "playing", "pause"].forEach((ev) => {
				els.bgmAudio.addEventListener(ev, () => {
					lastSeCrossMs = null;
				});
			});
			els.bgmAudio.addEventListener("pause", () => {
				const b = $("#btn_editor_bgm_play");
				if (b) b.textContent = "▶";
			});
			els.bgmAudio.addEventListener("ended", () => {
				lastSeCrossMs = null;
				const b = $("#btn_editor_bgm_play");
				if (b) b.textContent = "▶";
				updatePlayhead();
				setStatus("BGM 已播完；再按 ▶ 会从" + (loopA != null ? "循环 A" : "开头") + "重播", true);
			});
		}

		if (els.snap) {
			els.snap.onchange = () => {
				snapMs = +els.snap.value || 120;
				renderGrid();
			};
		}
		if (els.json) {
			els.json.addEventListener("change", () => {
				try {
					pushHistory();
					const obj = parseOfficialOrEsmText(els.json.value);
					const prevLc = chart ? +chart.LaneCount || 15 : 0;
					chart = obj;
					if (!Array.isArray(chart.Notes)) chart.Notes = [];
					if (!chart.LaneCount) chart.LaneCount = 15;
					// LaneCount 没变时保留当前键数（仅在音符超出时放宽），避免 9 键谱被误判成 7 键
					if (prevLc === +chart.LaneCount && prevLc >= 15) {
						forcedKeyCount = Math.max(forcedKeyCount, inferKeyCount(chart));
					} else {
						forcedKeyCount = inferKeyCount(chart);
					}
					syncKeyCountSelect();
					lastSeCrossMs = null;
					longHeadId = null;
					selectedIds.clear();
					renderTools();
					renderGrid();
					renderQc();
					setStatus("已从 JSON 应用改动", true);
				} catch (e) {
					setStatus(String(e.message || e), false);
				}
			});
		}

		const saveBtn = $("#editor_leave_save");
		const discardBtn = $("#editor_leave_discard");
		const cancelBtn = $("#editor_leave_cancel");
		if (saveBtn)
			saveBtn.onclick = () => {
				const cb = leaveCallback;
				try {
					downloadCurrent();
				} catch (e) {
					setStatus(String(e.message || e), false);
					return;
				}
				hideLeaveModal();
				if (typeof cb === "function") cb();
			};
		if (discardBtn)
			discardBtn.onclick = () => {
				const cb = leaveCallback;
				hideLeaveModal();
				markClean();
				if (typeof cb === "function") cb();
			};
		if (cancelBtn) cancelBtn.onclick = () => hideLeaveModal();

		document.addEventListener("keydown", onKeyDown, true);
	}

	function editorOpen() {
		return els.panel && !els.panel.classList.contains("hidden");
	}

	function onKeyDown(e) {
		if (!editorOpen()) return;
		if (els.leaveModal && !els.leaveModal.classList.contains("hidden")) return;
		const tag = (e.target.tagName || "").toLowerCase();
		const typing =
			tag === "textarea" ||
			(tag === "input" && /^(text|search|url|tel|email|password|number)$/.test(e.target.type || "text"));

		if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ") {
			e.preventDefault();
			if (e.shiftKey) redo();
			else undo();
			return;
		}
		if ((e.ctrlKey || e.metaKey) && e.code === "KeyY") {
			e.preventDefault();
			redo();
			return;
		}
		if (typing) return;

		if (e.code === "Space") {
			e.preventDefault();
			toggleBgm();
			return;
		}
		if (e.code === "KeyT") {
			e.preventDefault();
			markFirstBeat();
			return;
		}
		if (e.code === "Delete" || e.code === "Backspace") {
			e.preventDefault();
			deleteSelected();
			return;
		}
		if (e.code === "Escape") {
			if (longHeadId) {
				e.preventDefault();
				finishLongChain(false);
				return;
			}
		}
		for (const t of TOOLS) {
			if (e.key === t.key) {
				e.preventDefault();
				tool = t.id;
				longHeadId = null;
				updateLongDoneBtn();
				renderTools();
				return;
			}
		}
	}

	function notePreviewPos(n) {
		const lc = +chart.LaneCount || 15;
		return window.OfficialChart.toPos(n.Lane, lc);
	}

	function drawPreview() {
		const cv = els.ringCv;
		if (!cv || !chart) return;
		if (els.previewBox && els.previewBox.classList.contains("hide")) return;
		const ctx = cv.getContext("2d");
		const W = cv.width;
		const H = cv.height;
		ctx.clearRect(0, 0, W, H);
		const cx = W / 2;
		const cy = H / 2;
		const L = playLanes();
		const R = Math.min(W, H) / 2 - 12;
		const rIn = R * 0.18;
		const rOut = R * 0.96;
		const laneAngle = (p) => ((90 - (60 * p) / Math.max(1, L - 1)) * Math.PI) / 180;
		ctx.strokeStyle = "rgba(255,255,255,.85)";
		ctx.lineWidth = Math.max(2, R * 0.03);
		ctx.beginPath();
		ctx.arc(cx, cy, R, laneAngle((L - 1) / 2), laneAngle(-(L - 1) / 2));
		ctx.stroke();
		ctx.strokeStyle = "rgba(255,255,255,.25)";
		ctx.lineWidth = 1;
		for (let p = -(L - 1) / 2; p <= (L - 1) / 2 + 1e-9; p += 0.5) {
			const a = laneAngle(p);
			ctx.beginPath();
			ctx.moveTo(cx + (R - 4) * Math.cos(a), cy + (R - 4) * Math.sin(a));
			ctx.lineTo(cx + (R + 4) * Math.cos(a), cy + (R + 4) * Math.sin(a));
			ctx.stroke();
		}
		const now = Math.max(0, chartTimeMsFromAudio()) / 1000;
		const t1 = now + pvWindow;
		const vis = chart.Notes.filter((n) => {
			const t = n.Time / 1000;
			return t >= now - 0.01 && t <= t1;
		});
		const byId = new Map(chart.Notes.map((x) => [x.Id, x]));
		const groups = new Map();
		for (const n of vis) {
			let head = n;
			let guard = 0;
			while (head.ParentId && byId.has(head.ParentId) && guard++ < 9999) head = byId.get(head.ParentId);
			if (!groups.has(head.Id)) groups.set(head.Id, []);
			groups.get(head.Id).push(n);
		}
		ctx.lineWidth = Math.max(3, R * 0.07);
		ctx.strokeStyle = "rgba(255,255,255,.28)";
		for (const c of groups.values()) {
			c.sort((a, b) => a.Time - b.Time || a.Id - b.Id);
			if (c.length < 2) continue;
			ctx.beginPath();
			c.forEach((n, i) => {
				const p = 1 - (n.Time / 1000 - now) / pvWindow;
				const r = rIn + (rOut - rIn) * Math.max(0, Math.min(1, p));
				const a = laneAngle(notePreviewPos(n));
				const x = cx + r * Math.cos(a);
				const y = cy + r * Math.sin(a);
				if (i === 0) ctx.moveTo(x, y);
				else ctx.lineTo(x, y);
			});
			ctx.stroke();
		}
		for (const n of vis) {
			const t = n.Time / 1000;
			const p = Math.max(0, Math.min(1, 1 - (t - now) / pvWindow));
			const r = rIn + (rOut - rIn) * p;
			const a = laneAngle(+n.Type === 5 ? 0 : notePreviewPos(n));
			const x = cx + r * Math.cos(a);
			const y = cy + r * Math.sin(a);
			let color = "#3fd0c9";
			const typ = +n.Type;
			if (typ === 6) color = "#c78bff";
			else if (typ === 3 || typ === 8) color = "#ffb347";
			else if (typ === 4 || typ === 7) color = "#6ef0b0";
			else if (typ === 5) color = "#ffd54a";
			ctx.fillStyle = color;
			ctx.beginPath();
			ctx.arc(x, y, typ === 5 ? Math.max(4, R * 0.075) : Math.max(3.5, R * 0.065), 0, 7);
			ctx.fill();
		}
		ctx.fillStyle = "#fff";
		ctx.beginPath();
		ctx.arc(cx, cy, Math.max(1.5, R * 0.02), 0, 7);
		ctx.fill();
	}

	function setPvWindow(v) {
		pvWindow = Math.max(0.3, Math.min(12, v));
		if (els.pvWin) els.pvWin.value = String(Math.round(pvWindow * 10));
		if (els.pvWinTxt) els.pvWinTxt.textContent = pvWindow.toFixed(1) + "s";
		drawPreview();
	}

	function bindPreviewUi() {
		const btn = $("#btn_editor_preview");
		const box = els.previewBox;
		const stage = els.stage || els.gridWrap;
		const syncBtn = () => {
			if (btn && box) btn.classList.toggle("on", !box.classList.contains("hide"));
		};
		/** 窗口变小 / 首次打开时：被拖到外面就退回右下角 */
		const clampBox = () => {
			if (!box || !stage || box.classList.contains("hide") || box.style.left === "") return;
			const s = stage.getBoundingClientRect();
			const x = parseFloat(box.style.left) || 0;
			const y = parseFloat(box.style.top) || 0;
			if (x + box.offsetWidth > s.width || y + box.offsetHeight > s.height) {
				box.style.left = box.style.top = "";
				box.style.right = box.style.bottom = "";
			}
		};
		if (btn)
			btn.onclick = () => {
				if (!box) return;
				box.classList.toggle("hide");
				syncBtn();
				clampBox();
				drawPreview();
			};
		const hide = $("#editor_pv_hide");
		if (hide)
			hide.onclick = () => {
				if (box) box.classList.add("hide");
				syncBtn();
			};
		syncBtn();
		if (els.pvWin) els.pvWin.oninput = () => setPvWindow(+els.pvWin.value / 10);
		const head = $("#editor_pv_head");
		if (head && box && stage) {
			let drag = null;
			head.addEventListener("pointerdown", (e) => {
				if (e.button || (e.target.closest && e.target.closest("button"))) return;
				e.preventDefault();
				const r = box.getBoundingClientRect();
				drag = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top };
				try {
					head.setPointerCapture(e.pointerId);
				} catch (err) {}
			});
			head.addEventListener("pointermove", (e) => {
				if (!drag || e.pointerId !== drag.id) return;
				const s = stage.getBoundingClientRect();
				let x = e.clientX - s.left - drag.dx;
				let y = e.clientY - s.top - drag.dy;
				x = Math.max(0, Math.min(x, s.width - box.offsetWidth));
				y = Math.max(0, Math.min(y, s.height - box.offsetHeight));
				box.style.left = x + "px";
				box.style.top = y + "px";
				box.style.right = "auto";
				box.style.bottom = "auto";
			});
			const end = (e) => {
				if (drag && e.pointerId === drag.id) drag = null;
			};
			head.addEventListener("pointerup", end);
			head.addEventListener("pointercancel", end);
		}
		const rs = $("#editor_pv_resize");
		if (rs && els.ringCv) {
			let st = null;
			rs.addEventListener("pointerdown", (e) => {
				if (e.button) return;
				e.preventDefault();
				e.stopPropagation();
				st = { id: e.pointerId, x: e.clientX, y: e.clientY, size: els.ringCv.width };
				try {
					rs.setPointerCapture(e.pointerId);
				} catch (err) {}
			});
			rs.addEventListener("pointermove", (e) => {
				if (!st || e.pointerId !== st.id) return;
				const delta = Math.max(e.clientX - st.x, e.clientY - st.y);
				let maxS = 520;
				if (stage) {
					const s = stage.getBoundingClientRect();
					const b = box.getBoundingClientRect();
					maxS = Math.min(maxS, s.right - b.left - 24, s.bottom - b.top - 70);
				}
				const ns = Math.round(Math.max(140, Math.min(Math.max(140, maxS), st.size + delta)));
				if (ns === els.ringCv.width) return;
				els.ringCv.width = els.ringCv.height = ns;
				els.ringCv.style.width = els.ringCv.style.height = ns + "px";
				drawPreview();
			});
			const end = (e) => {
				if (st && e.pointerId === st.id) st = null;
			};
			rs.addEventListener("pointerup", end);
			rs.addEventListener("pointercancel", end);
		}
		window.addEventListener("resize", clampBox);
	}

	window.ChartEditor = {
		init(opts) {
			opts = opts || {};
			onPlay = opts.onPlay || null;
			onSave = opts.onSave || null;
			bindDom();
			bindButtons();
			if (els.arcChk) arcOn = !!els.arcChk.checked;
			loadChart(window.OfficialChart.emptyChart({ LaneCount: 15, Difficulty: "Easy", Level: 1 }), { keyCount: 9 });
		},
		loadChart,
		setKeyCount,
		getKeyCount() {
			return forcedKeyCount;
		},
		loadFromText,
		loadBgmFromUrl,
		getChart,
		exportJson,
		setStatus,
		isDirty,
		confirmLeave,
		markClean
	};
})();
