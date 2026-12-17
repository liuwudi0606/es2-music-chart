/**
 * Official BOYS2 Chart JSON → esm text (for local esm.js Live).
 * Time: official integer → seconds (/1000, ms).
 * Lane: LaneCount 15 arc uses odd indices; center lane → esm pos 0.
 */
(function (global) {
	const DIFF_NAME = {
		1: "EASY",
		2: "NORMAL",
		3: "HARD",
		4: "EXPERT",
		5: "SPECIAL",
		10: "NORMAL"
	};

	function isOfficialChartObject(obj) {
		return obj && Array.isArray(obj.Notes) && (obj.LaneCount != null || obj.SongId != null || obj.chartId != null);
	}

	function looksLikeOfficialJsonText(text) {
		const t = (text || "").trim();
		return t.startsWith("{") && /"Notes"\s*:/.test(t);
	}

	function centerLane(laneCount) {
		const n = +laneCount || 15;
		return Math.floor(n / 2);
	}

	function toPos(lane, laneCount) {
		const c = centerLane(laneCount);
		const raw = (+lane - c) / 2;
		// keep .5 if present; otherwise trim trailing .0 in emitter
		return Math.round(raw * 4) / 4;
	}

	function formatPos(pos) {
		if (Number.isInteger(pos)) return String(pos);
		return String(pos);
	}

	function formatSec(ms) {
		const s = Math.round((+ms) / 1000 * 1000) / 1000;
		let t = s.toFixed(3);
		if (t.indexOf(".") >= 0) t = t.replace(/0+$/, "").replace(/\.$/, "");
		return t || "0";
	}

	function inferLanes(notes, laneCount) {
		const c = centerLane(laneCount);
		let maxAbs = 0;
		for (const n of notes) {
			maxAbs = Math.max(maxAbs, Math.abs((n.Lane - c) / 2));
		}
		if (maxAbs <= 3) return 7;
		if (maxAbs <= 4) return 9;
		return 11;
	}

	function flickLetter(type, flickDir) {
		// FlickDirection: 0 None, 1 LeftUp, 2 RightDown
		if (type === 8) {
			return flickDir === 2 ? "D" : "U";
		}
		return flickDir === 2 ? "R" : "L";
	}

	function noteToken(type, pos, flickDir) {
		const p = formatPos(pos);
		switch (+type) {
			case 5:
				return "!";
			case 6:
				return "@S" + p;
			case 3:
				return "@" + flickLetter(3, flickDir) + p;
			case 8:
				return "@" + flickLetter(8, flickDir) + p;
			case 100:
				return "@O" + p; // bomb → tap placeholder
			case 1:
			case 4:
			case 7:
			default:
				return "@O" + p;
		}
	}

	/**
	 * @param {object} chart official JSON
	 * @returns {string} esm chart text
	 */
	function toEsmText(chart) {
		if (!isOfficialChartObject(chart)) {
			throw new Error("不是官方 Chart JSON（需要 Notes 数组）");
		}
		const notes = chart.Notes.slice().sort((a, b) => a.Id - b.Id || a.Time - b.Time);
		const laneCount = +chart.LaneCount || 15;
		const numLanes = inferLanes(notes, laneCount);
		const diffType = +chart.DifficultyType || 1;
		const diff =
			(chart.Difficulty && String(chart.Difficulty).toUpperCase()) ||
			DIFF_NAME[diffType] ||
			"EASY";
		const level = +chart.Level || 1;

		const children = new Map();
		for (const n of notes) {
			if (n.ParentId) {
				if (!children.has(n.ParentId)) children.set(n.ParentId, []);
				children.get(n.ParentId).push(n);
			}
		}
		for (const arr of children.values()) {
			arr.sort((a, b) => a.Time - b.Time || a.Id - b.Id);
		}

		const ens = notes.filter((n) => +n.Type === 5);
		const lines = [];
		lines.push(`${diff}_LEVEL_${level}`);
		lines.push(`lane=${numLanes}`);
		lines.push(`1#0.000:4:120`);

		const emittedChild = new Set();
		let lastTime = 0;

		function emitAbsolute(ms, token, asFollow) {
			const sec = formatSec(ms);
			lastTime = +ms;
			if (asFollow) lines.push(`=${sec}${token}`);
			else lines.push(`${sec}${token}`);
		}

		for (const n of notes) {
			if (emittedChild.has(n.Id)) continue;
			if (n.ParentId && +n.Type === 2) continue; // emitted with parent hold chain

			const pos = toPos(n.Lane, laneCount);
			const typ = +n.Type;

			if (typ === 5) {
				const t = +n.Time;
				// ? 需早于集合键，且中间要有音符，否则 totalEnsemble=0 会算出 Infinity
				const lead = Math.max(0, t - 8000);
				lines.push(`${formatSec(lead)}?`);
				emitAbsolute(t, "!");
				lines.push(`${formatSec(t + 500)}~`);
				continue;
			}

			if (typ === 4 || children.has(n.Id)) {
				emitAbsolute(n.Time, noteToken(typ === 4 ? 4 : 1, pos, n.FlickDirection), false);
				const kids = children.get(n.Id) || [];
				for (const k of kids) {
					emittedChild.add(k.Id);
					const kp = toPos(k.Lane, laneCount);
					const kt = +k.Type;
					const token =
						kt === 3 || kt === 8
							? noteToken(kt, kp, k.FlickDirection)
							: noteToken(1, kp, 0);
					emitAbsolute(k.Time, token, true);
				}
				continue;
			}

			emitAbsolute(n.Time, noteToken(typ, pos, n.FlickDirection), false);
		}

		const stopSec = Math.ceil(lastTime / 1000 + 4);
		lines.push(`stop=${stopSec}`);
		return lines.join("\n") + "\n";
	}

	function parseOfficialText(text) {
		const obj = JSON.parse(text);
		if (!isOfficialChartObject(obj)) throw new Error("JSON 缺少 Notes");
		return obj;
	}

	async function fetchOfficialOrText(path) {
		const res = await fetch(encodeURI(path));
		if (!res.ok) throw new Error("无法读取谱面: " + path);
		const text = await res.text();
		if (path.toLowerCase().endsWith(".json") || looksLikeOfficialJsonText(text)) {
			return { kind: "official", text: toEsmText(parseOfficialText(text)), raw: text };
		}
		return { kind: "esm", text, raw: text };
	}

	global.OfficialChart = {
		isOfficialChartObject,
		looksLikeOfficialJsonText,
		toEsmText,
		parseOfficialText,
		fetchOfficialOrText,
		toPos,
		inferLanes
	};
})(window);
