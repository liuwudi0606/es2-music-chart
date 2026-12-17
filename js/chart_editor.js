/**
 * Visual editor for official Chart JSON (Type A note skin).
 */
(function () {
	const PX_PER_MS = 0.12;
	const TOOLS = [
		{ id: "tap", type: 1, flick: 0, label: "点击" },
		{ id: "flickL", type: 3, flick: 1, label: "左滑" },
		{ id: "flickR", type: 3, flick: 2, label: "右滑" },
		{ id: "flickU", type: 8, flick: 1, label: "上滑" },
		{ id: "flickD", type: 8, flick: 2, label: "下滑" },
		{ id: "skill", type: 6, flick: 0, label: "技能" },
		{ id: "long", type: 4, flick: 0, label: "长条" },
		{ id: "erase", type: 0, flick: 0, label: "橡皮" }
	];

	let chart = null;
	let tool = "tap";
	let snapMs = 120;
	let longHeadId = null;
	let selectedId = null;
	let onPlay = null;

	const els = {};

	function $(sel, root) {
		return (root || document).querySelector(sel);
	}

	function bindDom() {
		els.panel = $("#editor_panel");
		els.grid = $("#editor_grid");
		els.status = $("#editor_status");
		els.json = $("#editor_json");
		els.toolRow = $("#editor_tools");
		els.snap = $("#editor_snap");
		els.meta = $("#editor_meta");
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

	function renderTools() {
		els.toolRow.innerHTML = "";
		TOOLS.forEach((t) => {
			const b = document.createElement("button");
			b.type = "button";
			b.className = "editor-tool" + (tool === t.id ? " active" : "");
			b.textContent = t.label;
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
		return m + 4000;
	}

	function renderGrid() {
		const lanes = laneIndices();
		const h = Math.max(480, maxTime() * PX_PER_MS);
		const w = Math.max(320, lanes.length * 56 + 48);
		els.grid.style.height = h + "px";
		els.grid.style.width = w + "px";
		els.grid.innerHTML = "";

		const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
		svg.setAttribute("width", w);
		svg.setAttribute("height", h);
		svg.classList.add("editor-svg");

		lanes.forEach((lane, i) => {
			const x = 40 + i * 56;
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
			const y = t * PX_PER_MS;
			const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
			line.setAttribute("x1", 24);
			line.setAttribute("x2", w);
			line.setAttribute("y1", y);
			line.setAttribute("y2", y);
			line.setAttribute("class", t % (snapMs * 4) === 0 ? "beat-line major" : "beat-line");
			svg.appendChild(line);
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
				const a = chain[i];
				const b = chain[i + 1];
				const ia = lanes.indexOf(+a.Lane);
				const ib = lanes.indexOf(+b.Lane);
				if (ia < 0 || ib < 0) continue;
				const path = document.createElementNS("http://www.w3.org/2000/svg", "line");
				path.setAttribute("x1", 40 + ia * 56);
				path.setAttribute("y1", a.Time * PX_PER_MS);
				path.setAttribute("x2", 40 + ib * 56);
				path.setAttribute("y2", b.Time * PX_PER_MS);
				path.setAttribute("class", "hold-link");
				svg.appendChild(path);
			}
		}

		for (const n of chart.Notes) {
			const li = lanes.indexOf(+n.Lane);
			if (li < 0) continue;
			const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
			g.setAttribute("transform", `translate(${40 + li * 56}, ${n.Time * PX_PER_MS})`);
			g.classList.add("note-node");
			if (selectedId === n.Id) g.classList.add("selected");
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
				onNoteClick(n);
			});
			svg.appendChild(g);
		}

		svg.addEventListener("click", onGridClick);
		els.grid.appendChild(svg);
		syncJson();
		els.meta.textContent = `${playLanes()} 键 · ${chart.Notes.length} 音 · LaneCount ${chart.LaneCount}`;
	}

	function snapTime(ms) {
		return Math.max(0, Math.round(ms / snapMs) * snapMs);
	}

	function onGridClick(e) {
		const svg = e.currentTarget;
		const rect = svg.getBoundingClientRect();
		const x = e.clientX - rect.left;
		const y = e.clientY - rect.top;
		const lanes = laneIndices();
		const li = Math.round((x - 40) / 56);
		if (li < 0 || li >= lanes.length) return;
		const lane = lanes[li];
		const time = snapTime(y / PX_PER_MS);
		placeAt(lane, time);
	}

	function onNoteClick(n) {
		if (tool === "erase") {
			removeNote(n.Id);
			return;
		}
		if (tool === "long" && longHeadId && longHeadId !== n.Id) {
			n.ParentId = longHeadId;
			n.Type = 7;
			longHeadId = null;
			renderGrid();
			setStatus("已连接长条子点", true);
			return;
		}
		selectedId = n.Id;
		renderGrid();
	}

	function placeAt(lane, time) {
		if (tool === "erase") {
			const hit = chart.Notes.find((n) => +n.Lane === lane && Math.abs(n.Time - time) < snapMs);
			if (hit) removeNote(hit.Id);
			return;
		}
		const def = TOOLS.find((t) => t.id === tool);
		if (!def || !def.type) return;

		if (tool === "long") {
			if (!longHeadId) {
				const id = nextId();
				chart.Notes.push({
					Id: id,
					Type: 4,
					Time: time,
					Lane: lane,
					FlickDirection: 0,
					ParentId: 0,
					group_id: 0,
					volume: 100
				});
				longHeadId = id;
				setStatus("已放长条头，再点子点或空白处", true);
			} else {
				const id = nextId();
				chart.Notes.push({
					Id: id,
					Type: 7,
					Time: time,
					Lane: lane,
					FlickDirection: 0,
					ParentId: longHeadId,
					group_id: 0,
					volume: 100
				});
				longHeadId = null;
				setStatus("长条完成", true);
			}
			renderGrid();
			return;
		}

		chart.Notes.push({
			Id: nextId(),
			Type: def.type,
			Time: time,
			Lane: lane,
			FlickDirection: def.flick,
			ParentId: 0,
			group_id: 0,
			volume: 100
		});
		renderGrid();
	}

	function removeNote(id) {
		chart.Notes = chart.Notes.filter((n) => n.Id !== id && n.ParentId !== id);
		if (longHeadId === id) longHeadId = null;
		if (selectedId === id) selectedId = null;
		renderGrid();
	}

	function syncJson() {
		if (els.json) els.json.value = JSON.stringify(chart, null, 2);
	}

	function loadChart(obj) {
		chart = obj;
		if (!Array.isArray(chart.Notes)) chart.Notes = [];
		if (!chart.LaneCount) chart.LaneCount = 15;
		if (!chart.SpeedChanges) chart.SpeedChanges = [];
		longHeadId = null;
		selectedId = null;
		renderTools();
		renderGrid();
		setStatus("已载入官方谱 · " + (chart.Notes.length || 0) + " 音", true);
	}

	function loadFromText(text) {
		const obj = window.OfficialChart.parseOfficialText(text);
		loadChart(obj);
	}

	function exportJson() {
		return JSON.stringify(chart, null, 2);
	}

	function getChart() {
		return chart;
	}

	function bindButtons() {
		$("#btn_editor_check").onclick = () => {
			try {
				if (els.json && els.json.value.trim()) {
					chart = window.OfficialChart.parseOfficialText(els.json.value);
				}
				const r = window.OfficialChart.validateOfficial(chart);
				if (r.ok) {
					renderGrid();
					setStatus(`检查通过：${r.noteCount} 音，技能 ${r.skillCount}/5`, true);
				} else setStatus("检查失败：" + r.errors.join("；"), false);
			} catch (e) {
				setStatus(String(e.message || e), false);
			}
		};
		$("#btn_editor_download").onclick = () => {
			try {
				if (els.json && els.json.value.trim()) chart = window.OfficialChart.parseOfficialText(els.json.value);
			} catch (e) {
				setStatus(String(e.message || e), false);
				return;
			}
			const blob = new Blob([exportJson()], { type: "application/json;charset=utf-8" });
			const a = document.createElement("a");
			a.href = URL.createObjectURL(blob);
			a.download = "chart_official.json";
			a.click();
			URL.revokeObjectURL(a.href);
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
		if (els.snap) {
			els.snap.onchange = () => {
				snapMs = +els.snap.value || 120;
				renderGrid();
			};
		}
		if (els.json) {
			els.json.addEventListener("change", () => {
				try {
					loadFromText(els.json.value);
				} catch (e) {
					setStatus(String(e.message || e), false);
				}
			});
		}
	}

	window.ChartEditor = {
		init(opts) {
			opts = opts || {};
			onPlay = opts.onPlay || null;
			bindDom();
			bindButtons();
			loadChart(window.OfficialChart.emptyChart({ LaneCount: 15, Difficulty: "Easy", Level: 1 }));
		},
		loadChart,
		loadFromText,
		getChart,
		exportJson,
		setStatus
	};
})();
