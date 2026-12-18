/**
 * Official BOYS2 Chart JSON helpers for Live + editor.
 * Time: official integer milliseconds → seconds (/1000).
 * Lane: LaneCount 15 arc uses odd indices; center → pos 0.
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
	const DIFF_INDEX = { EASY: 0, NORMAL: 1, HARD: 2, EXPERT: 3, SPECIAL: 4 };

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

	function usesArcLanes(laneCount) {
		return (+laneCount || 15) >= 15;
	}

	/** 6 键平铺：Lane 0..5，中心 2.5（pos -2.5..2.5） */
	function flatCenter(laneCount) {
		return +laneCount === 6 ? 2.5 : centerLane(laneCount);
	}

	function toPos(lane, laneCount) {
		const c = centerLane(laneCount);
		if (!usesArcLanes(laneCount)) {
			return Math.round((+lane - flatCenter(laneCount)) * 4) / 4;
		}
		const raw = (+lane - c) / 2;
		return Math.round(raw * 4) / 4;
	}

	function fromPos(pos, laneCount) {
		const c = centerLane(laneCount);
		if (!usesArcLanes(laneCount)) return Math.round(flatCenter(laneCount) + (+pos));
		return Math.round(c + (+pos) * 2);
	}

	function inferLanes(notes, laneCount) {
		const lc = +laneCount || 15;
		if (lc === 6) return 6;
		if (lc <= 9) return lc === 9 ? 9 : 7;
		const c = centerLane(lc);
		let maxAbs = 0;
		for (const n of notes || []) {
			maxAbs = Math.max(maxAbs, Math.abs((n.Lane - c) / 2));
		}
		if (maxAbs <= 3) return 7;
		if (maxAbs <= 4) return 9;
		return 11;
	}

	function msToSec(ms) {
		return Math.round((+ms) / 1000 * 1000) / 1000;
	}

	function secToMs(sec) {
		return Math.round((+sec) * 1000);
	}

	/**
	 * Build engine-ready chart state (same shape as esm.js readChart output fields).
	 */
	function toPlayerState(chart) {
		if (!isOfficialChartObject(chart)) throw new Error("不是官方 Chart JSON（需要 Notes 数组）");
		const laneCount = +chart.LaneCount || 15;
		const notesIn = chart.Notes.slice().sort((a, b) => a.Id - b.Id || a.Time - b.Time);
		const playLanes = inferLanes(notesIn, laneCount);
		const diffType = +chart.DifficultyType || 1;
		const diff =
			(chart.Difficulty && String(chart.Difficulty).toUpperCase()) ||
			DIFF_NAME[diffType] ||
			"EASY";
		const level = +chart.Level || 1;

		const children = new Map();
		for (const n of notesIn) {
			if (n.ParentId) {
				if (!children.has(n.ParentId)) children.set(n.ParentId, []);
				children.get(n.ParentId).push(n);
			}
		}
		for (const arr of children.values()) {
			arr.sort((a, b) => a.Time - b.Time || a.Id - b.Id);
		}

		const notes = [];
		let ensembleStart = -1;
		let ensembleNote = -1;
		let ensembleEnd = -1;
		let totalCombo = 0;
		let totalCount = 0;
		let totalSkills = 0;
		let totalEnsemble = 0;
		let hasEnsembleNote = false;
		let lastTime = 0;

		function pushNote(partial) {
			const note = Object.assign(
				{
					headTime: partial.time,
					isHoldHead: false,
					follows: null,
					followPath: [],
					group: 0,
					addEnsemble: false,
					processed: false,
					simul: null,
					simulHint: null,
					flickClear: -9999,
					scrollTime: partial.time,
					headScrollTime: partial.headTime != null ? partial.headTime : partial.time
				},
				partial
			);
			notes.push(note);
			totalCombo++;
			totalCount += note.type === 3 ? 10 : note.type === 2 ? 0.5 : 1;
			if (note.isSkill) totalSkills++;
			lastTime = Math.max(lastTime, note.time);
			return note;
		}

		const emittedChild = new Set();

		for (const n of notesIn) {
			if (emittedChild.has(n.Id)) continue;
			if (n.ParentId && +n.ParentId !== 0) continue;

			const typ = +n.Type;
			const time = msToSec(n.Time);
			const pos = toPos(n.Lane, laneCount);
			const group = +n.group_id || 0;
			const flickDir = +n.FlickDirection === 2 ? 1 : +n.FlickDirection === 1 ? -1 : 0;

			if (typ === 5) {
				const t = time;
				// 官方窗口在 LiveSceneInformation（毫秒），不在 Note 上；见 官方谱面逻辑参考.md
				const startMs = chart.EnsembleTimeStartTime != null ? +chart.EnsembleTimeStartTime : null;
				const endMs = chart.EnsembleTimeEndTime != null ? +chart.EnsembleTimeEndTime : null;
				const successMs =
					chart.EnsembleTimeSuccessEndTime != null ? +chart.EnsembleTimeSuccessEndTime : null;
				let inferredEndMs = null;
				for (const m of notesIn) {
					const mt = +m.Time;
					if (mt > +n.Time && +m.Type !== 5) {
						if (inferredEndMs == null || mt < inferredEndMs) inferredEndMs = mt;
					}
				}
				ensembleNote = t;
				ensembleStart = Math.max(
					0,
					startMs != null && !Number.isNaN(startMs) ? msToSec(startMs) : t - 8
				);
				const endSec =
					endMs != null && !Number.isNaN(endMs)
						? msToSec(endMs)
						: inferredEndMs != null
							? msToSec(inferredEndMs)
							: t + 5;
				const successSec =
					successMs != null && !Number.isNaN(successMs) ? msToSec(successMs) : endSec;
				// Live 演出段用成功终点（更长）；灌槽仍只用 [start, note)
				ensembleEnd = Math.max(endSec, successSec, t + 0.05);
				hasEnsembleNote = true;
				pushNote({
					time: t,
					headTime: t,
					type: 3,
					pos: 0,
					group,
					isSkill: false,
					isUDFlick: 0,
					flickDir: 0
				});
				continue;
			}

			const kids = children.get(n.Id) || [];
			const isLong = typ === 4 || kids.length > 0;

			if (isLong) {
				const head = pushNote({
					time,
					headTime: time,
					type: 0,
					pos,
					group,
					isSkill: typ === 6,
					isHoldHead: true,
					isUDFlick: 0,
					flickDir: 0
				});
				let follow = [[time, pos]];
				let prevAnchor = head;
				for (let ki = 0; ki < kids.length; ki++) {
					const k = kids[ki];
					emittedChild.add(k.Id);
					const kt = +k.Type;
					const kTime = msToSec(k.Time);
					const kPos = toPos(k.Lane, laneCount);
					const kGroup = +k.group_id || group;
					const isFlick = kt === 3 || kt === 8;
					const kFlick = +k.FlickDirection === 2 ? 1 : +k.FlickDirection === 1 ? -1 : 0;

					const followEnd = follow[follow.length - 1];
					if (followEnd[1] === kPos) follow.push([kTime, kPos]);
					else {
						const count = Math.max(1, Math.round(Math.abs(kPos - followEnd[1]) * 4));
						for (let i = 1; i <= count; i++) {
							follow.push([
								followEnd[0] + ((kTime - followEnd[0]) * i) / count,
								followEnd[1] + ((kPos - followEnd[1]) * i) / count
							]);
						}
					}

					// Type=7 (Node) 为官方长条纯弯曲拐点，不计入 Combo；仅当它是最后一个节点时才兜底收尾
					const isPureNode = kt === 7 && ki < kids.length - 1;
					if (isPureNode) continue;

					const segHeadTime = follow[0][0];
					const child = pushNote({
						time: kTime,
						headTime: segHeadTime,
						type: isFlick ? 2 : 1,
						pos: kPos,
						group: kGroup,
						isSkill: false,
						isHoldHead: false,
						follows: prevAnchor,
						followPath: follow.slice(),
						flickDir: isFlick ? kFlick : 0,
						isUDFlick: kt === 8 ? 1 : 0
					});
					child.headScrollTime = segHeadTime;
					prevAnchor = child;
					follow = [[kTime, kPos]];
				}
				continue;
			}

			const isFlick = typ === 3 || typ === 8;
			pushNote({
				time,
				headTime: time,
				type: isFlick ? 2 : 0,
				pos,
				group,
				isSkill: typ === 6,
				isUDFlick: typ === 8 ? 1 : 0,
				flickDir: isFlick ? flickDir : 0
			});
		}

		if (!notes.length) throw new Error("Empty chart");

		// simul links
		notes.sort((a, b) => a.time - b.time || a.group - b.group);
		let lastTimeslot = -9999;
		let nowTimeslot = -9999;
		for (let i = 0; i < notes.length; i++) {
			if (nowTimeslot !== notes[i].time) {
				lastTimeslot = nowTimeslot;
				nowTimeslot = notes[i].time;
			}
			if (notes[i].type === 2) notes[i].flickClear = lastTimeslot;
			if (
				i > 0 &&
				notes[i].time === notes[i - 1].time &&
				notes[i].type !== 1 &&
				notes[i - 1].type !== 1 &&
				notes[i].group === notes[i - 1].group
			) {
				if (!notes[i - 1].simul) notes[i - 1].simul = [notes[i - 1], notes[i]];
				else notes[i - 1].simul.push(notes[i]);
				notes[i].simul = notes[i - 1].simul;
			}
		}

		if (hasEnsembleNote) {
			for (const note of notes) {
				if (note.time >= ensembleNote && note.time < ensembleEnd && note.type !== 3)
					continue;
				if (note.time >= ensembleStart && note.time < ensembleNote) {
					note.addEnsemble = true;
					totalEnsemble += [1, 0.5, 1, 0][note.type] || 0;
				}
			}
		}

		// 支持官方 SpeedChanges ([{BeganAt, Speed, GroupId}]) 与编辑器 SpeedEvents ([{timeMs, speed}])
		const tracks = { "0": [] };
		for (const note of notes) {
			const gKey = String(note.group || 0);
			if (!tracks[gKey]) tracks[gKey] = [];
		}
		if (Array.isArray(chart.SpeedChanges) && chart.SpeedChanges.length) {
			for (const sc of chart.SpeedChanges) {
				if (!sc || !Number.isFinite(+sc.BeganAt) || !Number.isFinite(+sc.Speed)) continue;
				const gKey = String(+sc.GroupId || 0);
				if (!tracks[gKey]) tracks[gKey] = [];
				tracks[gKey].push({ start: (+sc.BeganAt) / 1000, speed: (+sc.Speed) / 100 });
			}
		} else if (Array.isArray(chart.SpeedEvents) && chart.SpeedEvents.length) {
			for (const s of chart.SpeedEvents) {
				if (!s || !Number.isFinite(+s.timeMs) || !Number.isFinite(+s.speed)) continue;
				tracks["0"].push({ start: (+s.timeMs) / 1000, speed: +s.speed });
			}
		}
		for (const gKey of Object.keys(tracks)) {
			tracks[gKey].sort((a, b) => a.start - b.start);
		}

		const warpTime = (t, track) => {
			if (!track || !track.length) return t;
			let res = t;
			for (let j = 0; j < track.length; j++) {
				const segStart = track[j].start;
				if (segStart >= t) break;
				const segEnd = j + 1 < track.length ? Math.min(t, track[j + 1].start) : t;
				res += (segEnd - segStart) * (track[j].speed - 1);
			}
			return res;
		};
		for (const note of notes) {
			const tr = tracks[String(note.group || 0)];
			if (!tr || !tr.length) continue;
			note.scrollTime = warpTime(note.time, tr);
			note.headScrollTime = warpTime(note.headTime, tr);
			if (Array.isArray(note.followPath)) {
				note.followPath = note.followPath.map(([ft, fp]) => [warpTime(ft, tr), fp]);
			}
		}

		notes.sort((a, b) => a.headScrollTime - b.headScrollTime);

		return {
			notes,
			tracks,
			numLanes: playLanes,
			stopTime: Math.ceil(lastTime + 4),
			ensembleStart,
			ensembleNote,
			ensembleEnd,
			totalCombo,
			totalCount,
			totalSkills,
			totalEnsemble,
			hasEnsembleNote,
			diff,
			diffIndex: DIFF_INDEX[diff] != null ? DIFF_INDEX[diff] : 0,
			level,
			laneCount
		};
	}

	function emptyChart(opts) {
		opts = opts || {};
		return {
			SongId: opts.SongId || 0,
			chartId: opts.chartId || 0,
			DifficultyType: opts.DifficultyType || 1,
			Difficulty: opts.Difficulty || "Easy",
			Level: opts.Level || 1,
			LaneCount: opts.LaneCount || 15,
			Notes: [],
			SpeedChanges: []
		};
	}

	function validateOfficial(chart) {
		const errors = [];
		if (!isOfficialChartObject(chart)) {
			errors.push("缺少 Notes 或 LaneCount");
			return { ok: false, errors, noteCount: 0, skillCount: 0 };
		}
		const notes = chart.Notes || [];
		if (!notes.length) errors.push("Notes 为空");
		const skills = notes.filter((n) => +n.Type === 6).length;
		if (skills > 5) errors.push("技能键不能超过 5 个（当前 " + skills + "）");
		const ids = new Set();
		for (const n of notes) {
			if (ids.has(n.Id)) errors.push("重复 Id: " + n.Id);
			ids.add(n.Id);
			if (n.ParentId && !notes.some((x) => x.Id === n.ParentId) && +n.ParentId !== 0)
				errors.push("ParentId 无效: " + n.Id + " → " + n.ParentId);
		}
		return { ok: errors.length === 0, errors, noteCount: notes.length, skillCount: skills };
	}

	function parseOfficialText(text) {
		const obj = JSON.parse(text);
		if (!isOfficialChartObject(obj)) throw new Error("JSON 缺少 Notes");
		return obj;
	}

	async function fetchOfficialChart(path) {
		const res = await fetch(encodeURI(path));
		if (!res.ok) throw new Error("无法读取谱面: " + path);
		const text = await res.text();
		return parseOfficialText(text);
	}

	// --- legacy esm bridge (kept only for debugging; Live uses toPlayerState) ---
	function formatPos(pos) {
		if (Number.isInteger(pos)) return String(pos);
		return String(pos);
	}
	function formatSec(ms) {
		const s = msToSec(ms);
		let t = s.toFixed(3);
		if (t.indexOf(".") >= 0) t = t.replace(/0+$/, "").replace(/\.$/, "");
		return t || "0";
	}
	function flickLetter(type, flickDir) {
		if (type === 8) return flickDir === 2 ? "D" : "U";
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
			case 1:
			case 4:
			case 7:
			default:
				return "@O" + p;
		}
	}
	function toEsmText(chart) {
		const stateAware = toPlayerState(chart);
		const lines = [];
		lines.push(`${stateAware.diff}_LEVEL_${stateAware.level}`);
		lines.push(`lane=${stateAware.numLanes}`);
		if (Array.isArray(chart.BpmSections) && chart.BpmSections.length) {
			chart.BpmSections.forEach((sec, idx) => {
				const st = ((+sec.startMs || 0) / 1000).toFixed(3);
				const cr = +sec.crots || 4;
				const bp = +sec.bpm || 120;
				lines.push(`${idx + 1}#${st}:${cr}:${bp}`);
			});
		} else {
			lines.push(`1#0.000:4:120`);
		}
		if (Array.isArray(chart.SpeedEvents) && chart.SpeedEvents.length) {
			const sortedSpd = chart.SpeedEvents.slice().sort((a, b) => (+a.timeMs || 0) - (+b.timeMs || 0));
			sortedSpd.forEach((sp, idx) => {
				const tSec = ((+sp.timeMs || 0) / 1000).toFixed(3);
				lines.push(`${idx === 0 ? "G0" : ""}>${tSec}@${+sp.speed || 1}`);
			});
		}
		const laneCount = +chart.LaneCount || 15;
		const notes = chart.Notes.slice().sort((a, b) => a.Id - b.Id || a.Time - b.Time);
		const children = new Map();
		for (const n of notes) {
			if (n.ParentId) {
				if (!children.has(n.ParentId)) children.set(n.ParentId, []);
				children.get(n.ParentId).push(n);
			}
		}
		for (const arr of children.values()) arr.sort((a, b) => a.Time - b.Time || a.Id - b.Id);
		const emittedChild = new Set();
		let lastTime = 0;
		function emitAbsolute(ms, token, asFollow) {
			lastTime = Math.max(lastTime, +ms || 0);
			if (asFollow) lines.push(`=${formatSec(ms)}${token}`);
			else lines.push(`${formatSec(ms)}${token}`);
		}
		function collectChain(headId, out) {
			const kids = children.get(headId) || [];
			for (const k of kids) {
				if (emittedChild.has(k.Id)) continue;
				emittedChild.add(k.Id);
				out.push(k);
				collectChain(k.Id, out);
			}
		}
		for (const n of notes) {
			if (emittedChild.has(n.Id)) continue;
			if (n.ParentId && +n.Type === 2) continue;
			const pos = toPos(n.Lane, laneCount);
			const typ = +n.Type;
			if (typ === 5) {
				const t = +n.Time;
				const es = chart.EnsembleTimeStartTime != null ? +chart.EnsembleTimeStartTime : Math.max(0, t - 8000);
				const ee = chart.EnsembleTimeEndTime != null ? +chart.EnsembleTimeEndTime : t + 500;
				lines.push(`${formatSec(es)}?`);
				emitAbsolute(t, "!");
				lines.push(`${formatSec(ee)}~`);
				continue;
			}
			if (typ === 4 || children.has(n.Id)) {
				emitAbsolute(n.Time, noteToken(typ === 4 ? 4 : 1, pos, n.FlickDirection), false);
				const chain = [];
				collectChain(n.Id, chain);
				chain.sort((a, b) => a.Time - b.Time || a.Id - b.Id);
				for (const k of chain) {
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
		lines.push(`stop=${Math.ceil(lastTime / 1000 + 4)}`);
		return lines.join("\n") + "\n";
	}

	/** 解析同人网页（esmchartplayer / ESM谱面编辑器）谱面文本为官方 Chart JSON */
	function fromEsmText(rawText) {
		const text = String(rawText || "").replace(/^\uFEFF/, "");
		const diffM = /\b(EASY|NORMAL|HARD|EXPERT|SPECIAL)_LEVEL_(\d+(?:\.5)?)/i.exec(text);
		const diff = diffM ? diffM[1].toUpperCase() : "EXPERT";
		const level = diffM ? Math.round(+diffM[2]) : 15;
		const laneM = /\blane\s*=\s*(\d+)/i.exec(text);
		const playLanes = laneM ? +laneM[1] : 9;
		const laneCount = playLanes <= 6 ? 6 : 15;

		const secMap = new Map();
		const bpmSections = [];
		const speedEvents = [];
		const notes = [];
		let ensStart = null, ensEnd = null;
		let nid = 1;
		let curSec = 1;
		let curBar = 0;
		let curBeat = 0;
		let lastTimeSec = 0;
		let lastNoteId = 0;

		const tokenRe = /(?:(\d+)#(-?\d+(?:\.\d+)?):(\d+(?:\.\d+)?):(\d+(?:\.\d+)?))|(?:G\d+)?([>=])?(?:(?:(\d+)#)?(?:(\d+)_)?(\d+(?:\.\d+)?)(?:\+(\d+)\/(\d+))?)?(?:(@)([OSLRUD])(-?\d+(?:\.\d+)?)|([!?~])|@(-?\d+(?:\.\d+)?))/gi;

		function calcSecTime(secNo, bar, beat, num, den) {
			const s = secMap.get(secNo) || { start: 0, crots: 4, bpm: 120 };
			const frac = den ? (num / den) : 0;
			return s.start + (bar * s.crots + beat + frac) * 60 / s.bpm;
		}

		// 逐行去注释并扫描
		const clean = text.replace(/\/\/[^\n]*/g, "");
		let m;
		while ((m = tokenRe.exec(clean)) !== null) {
			if (m[1]) {
				const no = +m[1], st = +m[2], cr = +m[3], bp = +m[4];
				if (bp > 0) {
					secMap.set(no, { start: st, crots: cr, bpm: bp });
					bpmSections.push({ startBar: bpmSections.length ? 1 : 1, startMs: Math.round(st * 1000), crots: cr, bpm: bp });
					curSec = no;
					curBar = 0;
					curBeat = 0;
				}
				continue;
			}
			const prefix = m[5] || "";
			const hasTime = m[6] != null || m[7] != null || m[8] != null;
			if (hasTime) {
				if (m[6] != null) curSec = +m[6];
				if (m[7] != null) curBar = +m[7];
				if (m[8] != null) curBeat = +m[8];
				const num = m[9] != null ? +m[9] : 0;
				const den = m[10] != null ? +m[10] : 0;
				// 如果只有数字且 secMap 为空或带小数超过 100ms 像绝对秒，检查是否 secMap 存在
				if (secMap.has(curSec)) {
					lastTimeSec = calcSecTime(curSec, curBar, curBeat, num, den);
				} else {
					lastTimeSec = curBeat;
				}
			}
			const ms = Math.max(0, Math.round(lastTimeSec * 1000));
			if (prefix === ">" && m[15] != null) {
				speedEvents.push({ timeMs: ms, speed: +m[15] || 1 });
				continue;
			}
			if (m[14]) {
				const sym = m[14];
				if (sym === "?") ensStart = ms;
				else if (sym === "~") ensEnd = ms;
				else if (sym === "!") {
					const id = nid++;
					notes.push({ Id: id, Type: 5, Time: ms, Lane: centerLane(laneCount), FlickDirection: 0, ParentId: 0, group_id: 0, volume: 100 });
					lastNoteId = id;
				}
				continue;
			}
			if (m[11] === "@" && m[12]) {
				const kind = m[12].toUpperCase();
				const pos = +m[13];
				const lane = fromPos(pos, laneCount);
				const isFollow = prefix === "=" && lastNoteId > 0;
				let type = 1, flick = 0;
				if (kind === "S") type = 6;
				else if (kind === "L") { type = isFollow ? 3 : 3; flick = 1; }
				else if (kind === "R") { type = 3; flick = 2; }
				else if (kind === "U") { type = 3; flick = 3; }
				else if (kind === "D") { type = 3; flick = 4; }
				else if (isFollow) { type = 7; }
				if (isFollow) {
					const prev = notes.find((x) => x.Id === lastNoteId);
					if (prev && prev.Type === 1 && !prev.ParentId) prev.Type = 4;
				}
				const id = nid++;
				notes.push({
					Id: id,
					Type: type,
					Time: ms,
					Lane: lane,
					FlickDirection: flick,
					ParentId: isFollow ? lastNoteId : 0,
					group_id: 0,
					volume: 100
				});
				lastNoteId = id;
			}
		}

		const out = emptyChart({
			Difficulty: diff.charAt(0) + diff.slice(1).toLowerCase(),
			DifficultyType: (DIFF_INDEX[diff] != null ? DIFF_INDEX[diff] : 3) + 1,
			Level: level,
			LaneCount: laneCount
		});
		out.Notes = notes;
		if (ensStart != null) out.EnsembleTimeStartTime = ensStart;
		if (ensEnd != null) out.EnsembleTimeEndTime = ensEnd;
		if (bpmSections.length) out.BpmSections = bpmSections;
		if (speedEvents.length) out.SpeedEvents = speedEvents;
		return out;
	}

	async function fetchOfficialOrText(path) {
		const res = await fetch(encodeURI(path));
		if (!res.ok) throw new Error("无法读取谱面: " + path);
		const text = await res.text();
		if (path.toLowerCase().endsWith(".json") || looksLikeOfficialJsonText(text)) {
			const obj = parseOfficialText(text);
			return { kind: "official", chart: obj, text: toEsmText(obj), raw: text };
		}
		return { kind: "esm", text, raw: text };
	}

	global.OfficialChart = {
		isOfficialChartObject,
		looksLikeOfficialJsonText,
		toEsmText,
		fromEsmText,
		toPlayerState,
		parseOfficialText,
		fetchOfficialChart,
		fetchOfficialOrText,
		toPos,
		fromPos,
		inferLanes,
		msToSec,
		secToMs,
		emptyChart,
		validateOfficial,
		DIFF_NAME,
		DIFF_INDEX
	};
})(window);
