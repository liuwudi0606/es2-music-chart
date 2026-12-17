/**
 * 官方 Chart JSON 可视化编辑器
 * 参考 ESM谱面编辑器：Undo/Redo、BGM 对齐、鼓点 onset、快捷键、QC
 */
(function () {
	const PX_PER_MS = 0.12;
	const COLW = 56;
	const TOOLS = [
		{ id: "tap", type: 1, flick: 0, label: "点击", key: "1" },
		{ id: "flickL", type: 3, flick: 1, label: "左滑", key: "2" },
		{ id: "flickR", type: 3, flick: 2, label: "右滑", key: "3" },
		{ id: "flickU", type: 8, flick: 1, label: "上滑", key: "4" },
		{ id: "flickD", type: 8, flick: 2, label: "下滑", key: "5" },
		{ id: "skill", type: 6, flick: 0, label: "技能", key: "6" },
		{ id: "long", type: 4, flick: 0, label: "长条", key: "7" },
		{ id: "erase", type: 0, flick: 0, label: "橡皮", key: "8" }
	];

	let chart = null;
	let tool = "tap";
	let snapMs = 120;
	let longHeadId = null;
	let selectedIds = new Set();
	let onPlay = null;
	let baselineJson = "";
	let leaveCallback = null;
	let undoStack = [];
	let redoStack = [];
	let suppressHistory = false;
	let hintTimes = []; // seconds
	let bgmUrl = null;
	let playheadRaf = 0;
	/** 音频 currentTime(ms) - audioOffsetMs = 谱面 Time */
	let audioOffsetMs = 0;
	let arcOn = true;
	let pvWindow = 1.8;
	let recOn = false;
	let recCompMs = 0;

	const REC_KEYS = {
		4: ["KeyD", "KeyF", "KeyJ", "KeyK"],
		7: ["KeyS", "KeyD", "KeyF", "KeyJ", "KeyK", "KeyL", "Semicolon"],
		9: ["KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL"]
	};

	const els = {};

	function $(sel, root) {
		return (root || document).querySelector(sel);
	}

	function bindDom() {
		els.panel = $("#editor_panel");
		els.grid = $("#editor_grid");
		els.gridWrap = $("#editor_grid_wrap");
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
		els.hintChk = $("#editor_hint_chk");
		els.onsetSens = $("#editor_onset_sens");
		els.arcChk = $("#editor_arc_chk");
		els.previewBox = $("#editor_preview_box");
		els.ringCv = $("#editor_ring_cv");
		els.pvWin = $("#editor_pv_win");
		els.pvWinTxt = $("#editor_pv_win_txt");
		els.recBtn = $("#btn_editor_rec");
		els.recComp = $("#editor_rec_comp");
		els.recKeymap = $("#editor_rec_keymap");
		els.recToast = $("#editor_rec_toast");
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
			x: 40 + li * COLW,
			y: n.Time * PX_PER_MS + arcYOff(li, lanes.length),
			li
		};
	}

	function lanePosIndex(lane) {
		const lanes = laneIndices();
		return lanes.indexOf(+lane);
	}

	function keyCodeToLane(code) {
		const n = playLanes();
		const mode = (els.recKeymap && els.recKeymap.value) || String(n >= 9 ? 9 : n >= 7 ? 7 : 4);
		const keys = REC_KEYS[mode] || REC_KEYS[9];
		const idx = keys.indexOf(code);
		if (idx < 0) return null;
		const lanes = laneIndices();
		if (keys.length >= lanes.length) {
			const t = idx / Math.max(1, keys.length - 1);
			return lanes[Math.round(t * (lanes.length - 1))];
		}
		const start = Math.floor((lanes.length - keys.length) / 2);
		return lanes[start + idx];
	}

	function showRecToast(text) {
		if (!els.recToast) return;
		els.recToast.hidden = false;
		els.recToast.textContent = text;
		clearTimeout(showRecToast._h);
		showRecToast._h = setTimeout(() => {
			els.recToast.hidden = true;
		}, 400);
	}

	function snapshotJson() {
		return JSON.stringify(chart || {});
	}

	function cloneChart() {
		return JSON.parse(snapshotJson());
	}

	function pushHistory() {
		if (suppressHistory || !chart) return;
		undoStack.push(snapshotJson());
		if (undoStack.length > 80) undoStack.shift();
		redoStack = [];
	}

	function restoreFrom(json) {
		suppressHistory = true;
		try {
			chart = JSON.parse(json);
			longHeadId = null;
			selectedIds.clear();
			renderTools();
			renderGrid();
			renderQc();
		} finally {
			suppressHistory = false;
		}
	}

	function undo() {
		if (!undoStack.length) return;
		redoStack.push(snapshotJson());
		restoreFrom(undoStack.pop());
		setStatus("已撤销", true);
	}

	function redo() {
		if (!redoStack.length) return;
		undoStack.push(snapshotJson());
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
		return window.OfficialChart.inferLanes(chart.Notes, chart.LaneCount);
	}

	function laneIndices() {
		const n = playLanes();
		const lc = +chart.LaneCount || 15;
		const c = Math.floor(lc / 2);
		const out = [];
		if (lc >= 15) {
			const half = (n - 1) / 2;
			for (let i = -half; i <= half; i++) out.push(c + i * 2);
		} else {
			const half = (n - 1) / 2;
			for (let i = -half; i <= half; i++) out.push(c + i);
		}
		return out;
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
				setStatus(t.id === "long" ? "长条：先点头，再点子点" : "工具：" + t.label, true);
			};
			els.toolRow.appendChild(b);
		});
	}

	function noteLabel(n) {
		const t = +n.Type;
		if (t === 6) return "S";
		if (t === 3) return +n.FlickDirection === 2 ? "R" : "L";
		if (t === 8) return +n.FlickDirection === 2 ? "D" : "U";
		if (t === 4) return "H";
		if (t === 7 || t === 2) return "·";
		if (t === 5) return "!";
		return "O";
	}

	function maxTime() {
		let m = 8000;
		for (const n of chart.Notes) m = Math.max(m, +n.Time || 0);
		if (hintTimes.length) m = Math.max(m, Math.ceil(hintTimes[hintTimes.length - 1] * 1000));
		if (els.bgmAudio && els.bgmAudio.duration) m = Math.max(m, Math.ceil(els.bgmAudio.duration * 1000 - audioOffsetMs));
		return m + 4000;
	}

	function nearestHintMs(ms) {
		if (!hintTimes.length) return null;
		const t = ms / 1000;
		let best = hintTimes[0];
		let bd = Math.abs(best - t);
		for (let i = 1; i < hintTimes.length; i++) {
			const d = Math.abs(hintTimes[i] - t);
			if (d < bd) {
				bd = d;
				best = hintTimes[i];
			}
		}
		const tol = Math.max(0.04, snapMs / 1000);
		return bd <= tol ? Math.round(best * 1000) : null;
	}

	function renderGrid() {
		const lanes = laneIndices();
		const arcPad = arcOn ? arcYOff(Math.floor(lanes.length / 2), lanes.length) + 8 : 0;
		const h = Math.max(480, maxTime() * PX_PER_MS + arcPad + 40);
		const w = Math.max(320, lanes.length * COLW + 48);
		els.grid.style.height = h + "px";
		els.grid.style.width = w + "px";
		els.grid.innerHTML = "";

		const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
		svg.setAttribute("width", w);
		svg.setAttribute("height", h);
		svg.classList.add("editor-svg");

		lanes.forEach((lane, i) => {
			const x = 40 + i * COLW;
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
			const base = t * PX_PER_MS;
			const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
			let d = "";
			lanes.forEach((_, i) => {
				const x = 40 + i * COLW;
				const y = base + arcYOff(i, lanes.length);
				d += (i ? " L " : "M ") + x + " " + y;
			});
			path.setAttribute("d", d);
			path.setAttribute("fill", "none");
			path.setAttribute("class", t % (snapMs * 4) === 0 ? "beat-line major" : "beat-line");
			svg.appendChild(path);
		}

		if (els.hintChk && els.hintChk.checked) {
			hintTimes.forEach((sec) => {
				const y = sec * 1000 * PX_PER_MS + arcYOff(Math.floor(lanes.length / 2), lanes.length);
				const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
				c.setAttribute("cx", 20);
				c.setAttribute("cy", y);
				c.setAttribute("r", 5);
				c.setAttribute("class", "hint-dot");
				c.addEventListener("click", (e) => {
					e.stopPropagation();
					placeAt(lanes[Math.floor(lanes.length / 2)], Math.round(sec * 1000), true);
				});
				svg.appendChild(c);
			});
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
			const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
			c.setAttribute("r", 14);
			c.setAttribute("class", "note-dot type-" + n.Type);
			const tx = document.createElementNS("http://www.w3.org/2000/svg", "text");
			tx.setAttribute("text-anchor", "middle");
			tx.setAttribute("dominant-baseline", "central");
			tx.setAttribute("class", "note-lab");
			tx.textContent = noteLabel(n);
			g.appendChild(c);
			g.appendChild(tx);
			g.addEventListener("click", (e) => {
				e.stopPropagation();
				onNoteClick(n, e);
			});
			svg.appendChild(g);
		}

		const ph = document.createElementNS("http://www.w3.org/2000/svg", "path");
		ph.setAttribute("id", "editor_playhead");
		ph.setAttribute("fill", "none");
		ph.setAttribute("class", "playhead-line");
		svg.appendChild(ph);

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
		const ms = chartTimeMsFromAudio();
		const base = Math.max(0, ms * PX_PER_MS);
		let d = "";
		lanes.forEach((_, i) => {
			const x = 40 + i * COLW;
			const y = base + arcYOff(i, lanes.length);
			d += (i ? " L " : "M ") + x + " " + y;
		});
		line.setAttribute("d", d || "M 0 0");
		if (els.bgmTime && els.bgmAudio)
			els.bgmTime.textContent = fmtAudioTime(els.bgmAudio.currentTime) + " / 谱面 " + ms + "ms";
		drawPreview();
	}

	function snapTime(ms) {
		const hinted = nearestHintMs(ms);
		if (hinted != null) return hinted;
		return Math.max(0, Math.round(ms / snapMs) * snapMs);
	}

	function onGridClick(e) {
		const svg = e.currentTarget;
		const rect = svg.getBoundingClientRect();
		const x = e.clientX - rect.left;
		const y = e.clientY - rect.top;
		const lanes = laneIndices();
		const li = Math.round((x - 40) / COLW);
		if (li < 0 || li >= lanes.length) return;
		const timeMs = snapTime((y - arcYOff(li, lanes.length)) / PX_PER_MS);
		placeAt(lanes[li], timeMs);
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
			longHeadId = null;
			renderGrid();
			renderQc();
			setStatus("已连接长条子点", true);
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

	function placeAt(lane, time, fromHint) {
		if (tool === "erase") {
			const hit = chart.Notes.find((n) => +n.Lane === lane && Math.abs(n.Time - time) < snapMs);
			if (hit) removeNotes([hit.Id]);
			return;
		}
		const def = TOOLS.find((t) => t.id === tool) || TOOLS[0];
		if (!def.type && !fromHint) return;
		const use = fromHint ? TOOLS[0] : def;

		pushHistory();
		if (use.id === "long") {
			if (!longHeadId) {
				const id = nextId();
				chart.Notes.push(makeNote(id, 4, time, lane, 0, 0));
				longHeadId = id;
				setStatus("已放长条头，再点子点或空白处", true);
			} else {
				chart.Notes.push(makeNote(nextId(), 7, time, lane, 0, longHeadId));
				longHeadId = null;
				setStatus("长条完成", true);
			}
		} else {
			chart.Notes.push(makeNote(nextId(), use.type, time, lane, use.flick, 0));
		}
		renderGrid();
		renderQc();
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

		const items = (r.errors || []).concat(extra);
		if (!items.length) {
			els.qc.innerHTML = `<div class="qc-ok">检查通过 · ${r.noteCount} 音 · 技能 ${r.skillCount}/5</div>`;
			return;
		}
		els.qc.innerHTML =
			`<div class="qc-bad">发现问题 ${items.length}</div>` +
			items.map((x) => `<div class="qc-item">${x}</div>`).join("");
	}

	function loadChart(obj) {
		chart = obj;
		if (!Array.isArray(chart.Notes)) chart.Notes = [];
		if (!chart.LaneCount) chart.LaneCount = 15;
		if (!chart.SpeedChanges) chart.SpeedChanges = [];
		longHeadId = null;
		selectedIds.clear();
		undoStack = [];
		redoStack = [];
		hideLeaveModal();
		renderTools();
		renderGrid();
		renderQc();
		markClean();
		setStatus("已载入官方谱 · " + (chart.Notes.length || 0) + " 音", true);
	}

	function loadFromText(text) {
		loadChart(window.OfficialChart.parseOfficialText(text));
	}

	function exportJson() {
		return JSON.stringify(chart, null, 2);
	}

	function getChart() {
		return chart;
	}

	function getBgmArrayBuffer() {
		const file = els.bgmFile && els.bgmFile.files && els.bgmFile.files[0];
		if (file) return file.arrayBuffer();
		const src = els.bgmAudio && (els.bgmAudio.currentSrc || els.bgmAudio.src);
		if (!src) return Promise.reject(new Error("请先加载 BGM（曲库音源或本地文件）"));
		return fetch(src).then((r) => {
			if (!r.ok) throw new Error("无法读取 BGM：" + src);
			return r.arrayBuffer();
		});
	}

	function analyzeOnsets() {
		const btn = $("#btn_editor_onset");
		if (btn) {
			btn.disabled = true;
			btn.textContent = "分析中…";
		}
		const sens = 1.7 - (+(els.onsetSens && els.onsetSens.value) || 6) * 0.1;
		getBgmArrayBuffer()
			.then((buf) => {
				const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
				const ctx = new Offline(1, 1, 44100);
				return ctx.decodeAudioData(buf);
			})
			.then((audioBuf) => {
				const data = audioBuf.getChannelData(0);
				const sr = audioBuf.sampleRate;
				const hop = 512;
				const win = 1024;
				const nFrames = Math.floor((data.length - win) / hop);
				const hann = new Float32Array(win);
				for (let i = 0; i < win; i++) hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (win - 1));
				const flux = new Float32Array(nFrames);
				let prevMag = null;
				for (let f = 0; f < nFrames; f++) {
					const off = f * hop;
					const mag = new Float32Array(win / 2);
					for (let i = 0; i < win; i++) {
						const s = data[off + i] * hann[i];
						mag[i >> 1] += s * s;
					}
					let sum = 0;
					if (prevMag) {
						for (let i = 0; i < win / 2; i++) {
							const d = mag[i] - prevMag[i];
							if (d > 0) sum += d;
						}
					}
					flux[f] = sum;
					prevMag = mag;
				}
				const winAvg = 8;
				const rawTimes = [];
				for (let f = 1; f < nFrames - 1; f++) {
					if (flux[f] <= flux[f - 1] || flux[f] <= flux[f + 1]) continue;
					let avg = 0;
					let cnt = 0;
					for (let k = -winAvg; k <= winAvg; k++) {
						const j = f + k;
						if (j >= 0 && j < nFrames) {
							avg += flux[j];
							cnt++;
						}
					}
					avg /= cnt;
					if (flux[f] > avg * sens) {
						const t = (f * hop + win / 2) / sr;
						if (!rawTimes.length || t - rawTimes[rawTimes.length - 1] > 0.06) rawTimes.push(t);
					}
				}
				hintTimes = rawTimes;
				if (els.hintChk) els.hintChk.checked = true;
				renderGrid();
				setStatus("检测到 " + hintTimes.length + " 个鼓点；点击紫点可放 Tap，落键会吸附", true);
			})
			.catch((e) => setStatus("音频分析失败：" + (e.message || e), false))
			.finally(() => {
				if (btn) {
					btn.disabled = false;
					btn.textContent = "分析鼓点";
				}
			});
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
		hintTimes = [];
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
			els.bgmAudio.play().catch(() => {});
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
			if (els.bgmAudio && !els.bgmAudio.paused) playheadRaf = requestAnimationFrame(tick);
		};
		playheadRaf = requestAnimationFrame(tick);
	}

	function markFirstBeat() {
		if (!els.bgmAudio || !els.bgmAudio.src) {
			setStatus("请先加载并播放 BGM，再按 T", false);
			return;
		}
		audioOffsetMs = Math.round(els.bgmAudio.currentTime * 1000);
		if (els.audioOffset) els.audioOffset.value = String(audioOffsetMs);
		setStatus("已把当前音频 " + fmtAudioTime(els.bgmAudio.currentTime) + " 标为谱面 0ms（首拍偏移 " + audioOffsetMs + "ms）", true);
		updatePlayhead();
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
		$("#btn_editor_onset").onclick = analyzeOnsets;
		if (els.arcChk)
			els.arcChk.onchange = () => {
				arcOn = !!els.arcChk.checked;
				renderGrid();
			};
		if (els.recBtn) els.recBtn.onclick = toggleRec;
		if (els.recComp)
			els.recComp.onchange = () => {
				recCompMs = +els.recComp.value || 0;
			};
		bindPreviewUi();
		setPvWindow(1.8);

		if (els.bgmFile) {
			els.bgmFile.onchange = () => {
				const f = els.bgmFile.files && els.bgmFile.files[0];
				if (!f) return;
				if (bgmUrl) URL.revokeObjectURL(bgmUrl);
				bgmUrl = URL.createObjectURL(f);
				els.bgmAudio.src = bgmUrl;
				els.bgmAudio.load();
				hintTimes = [];
				setStatus("已加载 BGM：" + f.name, true);
			};
		}
		if (els.audioOffset) {
			els.audioOffset.onchange = () => {
				audioOffsetMs = +els.audioOffset.value || 0;
				updatePlayhead();
			};
		}
		if (els.hintChk) els.hintChk.onchange = () => renderGrid();
		if (els.bgmAudio) {
			els.bgmAudio.addEventListener("timeupdate", updatePlayhead);
			els.bgmAudio.addEventListener("pause", () => {
				const b = $("#btn_editor_bgm_play");
				if (b) b.textContent = "▶";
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
					const obj = window.OfficialChart.parseOfficialText(els.json.value);
					chart = obj;
					if (!Array.isArray(chart.Notes)) chart.Notes = [];
					if (!chart.LaneCount) chart.LaneCount = 15;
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

		if (recOn && recordPlace(e.code)) {
			e.preventDefault();
			return;
		}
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
		for (const t of TOOLS) {
			if (e.key === t.key) {
				e.preventDefault();
				tool = t.id;
				longHeadId = null;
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

	function toggleRec() {
		if (recOn) stopRec();
		else startRec();
	}

	function startRec() {
		if (!els.bgmAudio || !els.bgmAudio.src) {
			setStatus("请先加载 BGM 再录制", false);
			return;
		}
		if (els.bgmAudio.paused) {
			els.bgmAudio.play().catch(function () {});
			loopPlayhead();
			const b = $("#btn_editor_bgm_play");
			if (b) b.textContent = "❚❚";
		}
		recOn = true;
		if (els.recBtn) {
			els.recBtn.classList.add("rec-on");
			els.recBtn.textContent = "⏹ 停止录制";
		}
		setStatus("录制中：按键位落谱（当前工具决定音符类型）", true);
	}

	function stopRec() {
		if (!recOn) return;
		recOn = false;
		if (els.recBtn) {
			els.recBtn.classList.remove("rec-on");
			els.recBtn.textContent = "🎙 录制";
		}
		setStatus("录制已停止", true);
	}

	function recordPlace(code) {
		if (!recOn) return false;
		const lane = keyCodeToLane(code);
		if (lane == null) return false;
		if (!els.bgmAudio || els.bgmAudio.paused) {
			setStatus("BGM 未播放，无法录制", false);
			return true;
		}
		const comp = +(els.recComp && els.recComp.value) || 0;
		const ms = snapTime(Math.round(els.bgmAudio.currentTime * 1000 - audioOffsetMs + comp));
		const prev = tool;
		if (tool === "erase" || tool === "long") tool = "tap";
		placeAt(lane, ms);
		tool = prev;
		showRecToast((code.replace("Key", "").replace("Semicolon", ";")) + " → Lane " + lane);
		return true;
	}

	function bindPreviewUi() {
		const btn = $("#btn_editor_preview");
		if (btn)
			btn.onclick = () => {
				if (els.previewBox) els.previewBox.classList.toggle("hide");
			};
		const hide = $("#editor_pv_hide");
		if (hide)
			hide.onclick = () => {
				if (els.previewBox) els.previewBox.classList.add("hide");
			};
		if (els.pvWin) els.pvWin.oninput = () => setPvWindow(+els.pvWin.value / 10);
		const head = $("#editor_pv_head");
		const box = els.previewBox;
		const wrap = els.gridWrap;
		if (head && box && wrap) {
			let drag = null;
			head.addEventListener("mousedown", (e) => {
				if (e.target.id === "editor_pv_hide") return;
				e.preventDefault();
				const r = box.getBoundingClientRect();
				const w = wrap.getBoundingClientRect();
				drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, w: w };
				const onMove = (ev) => {
					if (!drag) return;
					let x = ev.clientX - drag.w.left - drag.dx;
					let y = ev.clientY - drag.w.top - drag.dy;
					x = Math.max(0, Math.min(x, drag.w.width - box.offsetWidth));
					y = Math.max(0, Math.min(y, drag.w.height - box.offsetHeight));
					box.style.left = x + "px";
					box.style.top = y + "px";
					box.style.right = "auto";
					box.style.bottom = "auto";
				};
				const onUp = () => {
					drag = null;
					document.removeEventListener("mousemove", onMove);
				};
				document.addEventListener("mousemove", onMove);
				document.addEventListener("mouseup", onUp, { once: true });
			});
		}
		const rs = $("#editor_pv_resize");
		if (rs && els.ringCv) {
			let st = null;
			rs.addEventListener("mousedown", (e) => {
				e.preventDefault();
				e.stopPropagation();
				st = { x: e.clientX, size: els.ringCv.width };
				const onMove = (ev) => {
					if (!st) return;
					const ns = Math.max(160, Math.min(420, st.size + (ev.clientX - st.x)));
					els.ringCv.width = els.ringCv.height = ns;
					els.ringCv.style.width = els.ringCv.style.height = ns + "px";
					drawPreview();
				};
				const onUp = () => {
					st = null;
					document.removeEventListener("mousemove", onMove);
				};
				document.addEventListener("mousemove", onMove);
				document.addEventListener("mouseup", onUp, { once: true });
			});
		}
	}

	window.ChartEditor = {
		init(opts) {
			opts = opts || {};
			onPlay = opts.onPlay || null;
			bindDom();
			bindButtons();
			if (els.arcChk) arcOn = !!els.arcChk.checked;
			loadChart(window.OfficialChart.emptyChart({ LaneCount: 15, Difficulty: "Easy", Level: 1 }));
		},
		loadChart,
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
