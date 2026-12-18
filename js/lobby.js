(function () {
	const DIFF_INDEX = { EASY: 0, NORMAL: 1, HARD: 2, EXPERT: 3, SPECIAL: 4 };

	let library = { songs: [] };
	let selectedSong = null;
	let selectedDiff = null;
	let customOfficialChart = null;

	function $(sel, root) {
		return (root || document).querySelector(sel);
	}

	function show(el) {
		el.classList.remove("hidden");
	}

	function hide(el) {
		el.classList.add("hidden");
	}

	const CUSTOM_CHART_PATH = "__custom__";
	const CUSTOM_STORAGE_KEY = "customSongs_v1";
	const DEFAULT_JACKET = "assets/jacket_red_garden.png";

	function esc(s) {
		return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => {
			return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
		});
	}

	function cloneJson(o) {
		return JSON.parse(JSON.stringify(o));
	}

	/** IndexedDB 本地媒体后台存储：持久化原创谱面的 BGM / 背景图 / 背景视频，删谱时同步删除 */
	const LocalMediaDB = (() => {
		const DB_NAME = "es2_local_media_v1";
		const STORE = "blobs";
		let dbPromise = null;
		function open() {
			if (dbPromise) return dbPromise;
			dbPromise = new Promise((resolve) => {
				try {
					const req = indexedDB.open(DB_NAME, 1);
					req.onupgradeneeded = () => {
						const db = req.result;
						if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
					};
					req.onsuccess = () => resolve(req.result);
					req.onerror = () => resolve(null);
				} catch (e) {
					resolve(null);
				}
			});
			return dbPromise;
		}
		async function put(key, blob) {
			const db = await open();
			if (!db || !blob) return false;
			return new Promise((resolve) => {
				try {
					const tx = db.transaction(STORE, "readwrite");
					tx.objectStore(STORE).put(blob, key);
					tx.oncomplete = () => resolve(true);
					tx.onerror = () => resolve(false);
				} catch (e) {
					resolve(false);
				}
			});
		}
		async function get(key) {
			const db = await open();
			if (!db) return null;
			return new Promise((resolve) => {
				try {
					const tx = db.transaction(STORE, "readonly");
					const req = tx.objectStore(STORE).get(key);
					req.onsuccess = () => resolve(req.result || null);
					req.onerror = () => resolve(null);
				} catch (e) {
					resolve(null);
				}
			});
		}
		async function del(key) {
			const db = await open();
			if (!db) return;
			return new Promise((resolve) => {
				try {
					const tx = db.transaction(STORE, "readwrite");
					tx.objectStore(STORE).delete(key);
					tx.oncomplete = () => resolve();
					tx.onerror = () => resolve();
				} catch (e) {
					resolve();
				}
			});
		}
		async function delSong(songId) {
			if (!songId) return;
			await Promise.all([
				del("audio:" + songId),
				del("poster:" + songId),
				del("video:" + songId)
			]);
		}
		return { put, get, del, delSong };
	})();

	async function restoreSongMedia(song) {
		if (!song || !song.id) return song;
		if (song._hasStoredAudio && (!song.audio || !/^blob:/.test(song.audio))) {
			const blob = await LocalMediaDB.get("audio:" + song.id);
			if (blob) {
				song.audio = URL.createObjectURL(blob);
				song.sourceType = "local_audio";
			} else {
				song._hasStoredAudio = false;
				if (!song.audio) song.sourceType = "chart_only";
			}
		}
		if (song._hasStoredPoster && (!song.poster || /^blob:/.test(song.poster) === false)) {
			const blob = await LocalMediaDB.get("poster:" + song.id);
			if (blob) song.poster = URL.createObjectURL(blob);
		}
		if (song._hasStoredBgVideo && (!song.bgVideo || !/^blob:/.test(song.bgVideo))) {
			const blob = await LocalMediaDB.get("video:" + song.id);
			if (blob) song.bgVideo = URL.createObjectURL(blob);
		}
		return song;
	}

	/** 存元数据 + 谱面 + 小封面；音频与背景大文件走 IndexedDB 持久化，保存时留标记 */
	function saveCustomSongs() {
		try {
			const list = library.songs
				.filter((s) => s._custom)
				.map((s) => {
					const o = Object.assign({}, s);
					if (o.audio && /^blob:/.test(o.audio)) delete o.audio;
					if (o.poster && /^blob:/.test(o.poster)) delete o.poster;
					if (o.bgVideo && /^blob:/.test(o.bgVideo)) delete o.bgVideo;
					o.sourceType = o._hasStoredAudio || o.audio ? "local_audio" : "chart_only";
					return o;
				});
			window.localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(list));
		} catch (e) {}
	}

	function loadCustomSongs() {
		try {
			const raw = window.localStorage.getItem(CUSTOM_STORAGE_KEY);
			if (!raw) return [];
			const arr = JSON.parse(raw);
			if (!Array.isArray(arr)) return [];
			return arr.filter((s) => s && s._custom && s._customChart && Array.isArray(s.diffs) && s.diffs.length);
		} catch (e) {
			return [];
		}
	}

	async function loadLibrary() {
		const res = await fetch("songs/library.json");
		library = await res.json();
		const customs = loadCustomSongs();
		await Promise.all(customs.map(restoreSongMedia));
		customs.forEach((s) => library.songs.push(s));
		renderList();
		if (library.songs.length) selectSong(library.songs[0]);
	}

	function deleteCustomSong(song) {
		if (!song || !song._custom) return;
		if (!window.confirm("删除原创谱面「" + song.title + "」（本地保存的 BGM 与背景也将一并删除）？")) return;
		[song.audio, song.poster, song.bgVideo].forEach((u) => {
			if (u && /^blob:/.test(u)) {
				try { URL.revokeObjectURL(u); } catch (e) {}
			}
		});
		LocalMediaDB.delSong(song.id);
		library.songs = library.songs.filter((s) => s !== song);
		saveCustomSongs();
		if (selectedSong === song) {
			selectedSong = null;
			selectedDiff = null;
			if (library.songs.length) {
				selectSong(library.songs[0]);
				return;
			}
		}
		renderList();
		renderDetail();
	}

	function renderList() {
		const list = $("#song_list");
		list.innerHTML = "";
		library.songs.forEach((song) => {
			const item = document.createElement("div");
			item.className = "song-item" + (selectedSong && selectedSong.id === song.id ? " active" : "");
			item.innerHTML =
				`<img src="${esc(song.jacket)}" alt="">` +
				`<div><h3>${esc(song.title)}</h3><p>${esc(song.unit || "")}</p></div>`;
			if (song._custom) {
				const del = document.createElement("button");
				del.type = "button";
				del.className = "song-del";
				del.title = "删除原创谱面";
				del.textContent = "×";
				del.onclick = (e) => {
					e.stopPropagation();
					deleteCustomSong(song);
				};
				item.appendChild(del);
			}
			item.onclick = () => selectSong(song);
			list.appendChild(item);
		});
		const add = document.createElement("div");
		add.className = "song-item add-song";
		add.innerHTML = `<div class="add-plus">+</div><div><h3>+ 原创谱面</h3><p>新建空谱，直接进编辑器</p></div>`;
		add.onclick = openCreateModal;
		list.appendChild(add);
	}

	function selectSong(song) {
		selectedSong = song;
		selectedDiff = song.diffs[song.diffs.length - 1];
		customOfficialChart = null;
		renderList();
		renderDetail();
	}

	function sourceLabel(song) {
		const t = song.sourceType || "";
		if (t === "local_audio") return "本地音频";
		if (t === "local_video") return "本地视频";
		if (t === "yt") return "YouTube";
		if (t === "chart_only") return "仅谱面";
		return t || "未设置";
	}

	const META_OVERRIDE_KEY = "es2_song_meta_overrides_v1";
	function loadMetaOverrides() {
		try {
			return JSON.parse(window.localStorage.getItem(META_OVERRIDE_KEY) || "{}") || {};
		} catch (e) {
			return {};
		}
	}
	function saveSongMetaOverride(song) {
		if (!song || !song.id) return;
		try {
			const map = loadMetaOverrides();
			map[song.id] = {
				title: song.title || "",
				titleEn: song.titleEn || "",
				unit: song.unit || "",
				credits: song.credits || {},
				poster: song.poster && song.poster.length < 3500000 ? song.poster : undefined,
				bgVideo: undefined
			};
			window.localStorage.setItem(META_OVERRIDE_KEY, JSON.stringify(map));
		} catch (e) {}
		if (song._custom) saveCustomSongs();
	}
	function applyMetaOverride(song) {
		if (!song || !song.id) return song;
		const ov = loadMetaOverrides()[song.id];
		if (!ov) return song;
		if (ov.title) song.title = ov.title;
		if (ov.titleEn != null) song.titleEn = ov.titleEn;
		if (ov.unit != null) song.unit = ov.unit;
		if (ov.credits) song.credits = Object.assign({}, song.credits || {}, ov.credits);
		if (ov.poster) song.poster = ov.poster;
		return song;
	}

	function diffColorClass(diff) {
		const d = String(diff || "").toUpperCase();
		if (d === "EASY") return "diff-easy";
		if (d === "NORMAL") return "diff-normal";
		if (d === "HARD") return "diff-hard";
		if (d === "EXPERT") return "diff-expert";
		if (d === "SPECIAL") return "diff-special";
		return "diff-easy";
	}

	function renderDetail() {
		const box = $("#song_detail");
		if (!selectedSong) {
			box.innerHTML = "<p class='meta'>请选择歌曲</p>";
			return;
		}
		applyMetaOverride(selectedSong);
		const c = selectedSong.credits || {};
		const creditLine = (label, val) =>
			`<div class="credit-row"><span class="k">${label}</span><span class="v">${esc(val && String(val).trim() ? val : "—")}</span></div>`;
		const diffs = selectedSong.diffs
			.map((d) => {
				const active =
					selectedDiff && selectedDiff.diff === d.diff && selectedDiff.chart === d.chart ? " active" : "";
				return `<button class="diff-btn ${diffColorClass(d.diff)}${active}" data-diff="${d.diff}" data-chart="${d.chart}" data-level="${d.level}">${d.diff} · Lv.${d.level}</button>`;
			})
			.join("");

		box.innerHTML =
			`<div class="detail-head">` +
			`<img src="${esc(selectedSong.jacket)}" alt="">` +
			`<div>` +
			`<h2>${esc(selectedSong.title)}</h2>` +
			`<p class="meta">${esc(selectedSong.titleEn || "")}${selectedSong.unit ? "<br>" + esc(selectedSong.unit) : ""}</p>` +
			`<div class="detail-tags">` +
			`<span class="level-pill ${diffColorClass(selectedDiff ? selectedDiff.diff : "")}">${selectedDiff ? selectedDiff.diff : "-"} · Lv.${selectedDiff ? selectedDiff.level : "-"}</span>` +
			`<span class="tag-pill">${sourceLabel(selectedSong)}</span>` +
			`</div>` +
			`</div></div>` +
			`<div class="diff-row">${diffs}</div>` +
			`<div class="detail-credits" aria-label="曲目信息">` +
			creditLine("罗马音", selectedSong.titleEn) +
			creditLine("作词", c.lyric) +
			creditLine("作曲", c.compose) +
			creditLine("编曲", c.arrange) +
			creditLine("演唱", c.vocal || c.singer || selectedSong.unit) +
			`</div>` +
			`<div class="detail-actions">` +
			`<button type="button" id="btn_edit_chart" class="ghost">编辑谱面</button>` +
			`<button type="button" id="btn_confirm_play">确定</button>` +
			`</div>`;

		box.querySelectorAll(".diff-btn").forEach((btn) => {
			btn.onclick = () => {
				selectedDiff = {
					diff: btn.dataset.diff,
					level: +btn.dataset.level,
					chart: btn.dataset.chart
				};
				customOfficialChart = null;
				renderDetail();
			};
		});
		applySongOffset(selectedSong);
		$("#btn_confirm_play").onclick = startPlayFlow;
		$("#btn_edit_chart").onclick = openEditorForSelected;
	}

	async function fillChartStats(path) {
		const el = $("#detail_notes");
		if (!el || !path) return;
		const token = (fillChartStats._token = (fillChartStats._token || 0) + 1);
		try {
			const obj =
				path === CUSTOM_CHART_PATH && selectedSong && selectedSong._customChart
					? selectedSong._customChart
					: await window.OfficialChart.fetchOfficialChart(path);
			if (token !== fillChartStats._token) return;
			const n = obj.Notes.length;
			const lanes = obj.LaneCount != null ? obj.LaneCount : "?";
			const maxT = n ? Math.max(...obj.Notes.map((x) => +x.Time || 0)) : 0;
			const sec = maxT ? (maxT / 1000).toFixed(1) + "s" : "-";
			const playLanes =
				path === CUSTOM_CHART_PATH && selectedSong && selectedSong.keyCount
					? selectedSong.keyCount
					: window.OfficialChart.inferLanes(obj.Notes, lanes);
			el.textContent = `${playLanes} 键(${lanes}) · ${n} · ${sec}`;
		} catch (e) {
			if (token !== fillChartStats._token) return;
			el.textContent = "—";
		}
	}

	function attachEditorBgm(song) {
		if (!window.ChartEditor || typeof window.ChartEditor.loadBgmFromUrl !== "function") return;
		if (!song) return;
		const url = song.audio || song.video || null;
		if (!url) {
			window.ChartEditor.setStatus("当前曲目无内置音源，请点「加载 BGM」自选文件", false);
			return;
		}
		window.ChartEditor.loadBgmFromUrl(url, song.title || url);
	}

	function openEditorForSelected() {
		const editor = $("#editor_panel");
		hide($("#lobby"));
		// 进编辑器会去掉 lobby-open；若不关菜单，启动时 trigger 出来的播放设置会重新露出来
		document.body.classList.remove("lobby-open", "lobby-settings-open");
		try {
			window.jQuery("#menu").hide();
		} catch (e) {}
		show(editor);
		const path = selectedDiff ? selectedDiff.chart : null;
		if (!path) {
			window.ChartEditor.loadChart(
				window.OfficialChart.emptyChart({ LaneCount: 15, Difficulty: "Easy", Level: 1 })
			);
			attachEditorBgm(selectedSong);
			return;
		}
		if (path === CUSTOM_CHART_PATH && selectedSong && selectedSong._customChart) {
			// 克隆一份，放弃修改时不污染已保存的原创谱
			window.ChartEditor.loadChart(cloneJson(selectedSong._customChart), {
				keyCount: selectedSong.keyCount
			});
			attachEditorBgm(selectedSong);
			return;
		}
		window.ChartEditor.setStatus("加载谱面中…");
		window.OfficialChart.fetchOfficialChart(path)
			.then((obj) => {
				window.ChartEditor.loadChart(obj);
				attachEditorBgm(selectedSong);
			})
			.catch((e) => {
				window.ChartEditor.setStatus(String(e.message || e), false);
			});
	}

	/** Live 背景：优先海报宣传图，其次封面，再舞台默认底 */
	function songLiveBg(song) {
		if (!song) return "assets/stage_bg.jpg";
		return song.poster || song.jacket || "assets/stage_bg.jpg";
	}

	function setLiveBackground(song) {
		const img = $("#live_bg_img");
		const vid = $("#live_bg_video");
		if (vid) {
			if (song && song.bgVideo) {
				vid.src = song.bgVideo;
				vid.hidden = false;
				vid.play().catch(() => {});
				if (img) img.style.opacity = "0";
				document.body.classList.add("live-bg-art");
				return;
			} else {
				try { vid.pause(); } catch (e) {}
				vid.removeAttribute("src");
				vid.hidden = true;
				if (img) img.style.opacity = "";
			}
		}
		if (!img) return;
		const src = songLiveBg(song);
		const hasArt = !!(song && (song.poster || song.jacket));
		document.body.classList.toggle("live-bg-art", hasArt);
		img.src = src;
		img.onerror = () => {
			img.onerror = null;
			document.body.classList.remove("live-bg-art");
			img.src = "assets/stage_bg.jpg";
		};
	}

	function songOffsetStorageKey(song) {
		return "chartOffset:" + ((song && song.id) || "unknown");
	}

	function libraryChartOffset(song) {
		return song && song.chartOffset != null ? +song.chartOffset : 0;
	}

	/** 本机覆盖优先，否则用 library.json */
	function effectiveChartOffset(song) {
		if (!song) return 0;
		try {
			const raw = window.localStorage.getItem(songOffsetStorageKey(song));
			if (raw != null && raw !== "" && isFinite(+raw)) return +raw;
		} catch (e) {}
		return libraryChartOffset(song);
	}

	function saveChartOffset(song, sec) {
		if (!song) return;
		const v = Math.max(-3, Math.min(3, +sec || 0));
		try {
			window.localStorage.setItem(songOffsetStorageKey(song), String(v));
		} catch (e) {}
		song._chartOffsetLocal = v;
		if (typeof window.setSongChartOffset === "function") window.setSongChartOffset(v);
		return v;
	}

	function applySongOffset(song) {
		const base = effectiveChartOffset(song);
		if (typeof window.setSongChartOffset === "function") window.setSongChartOffset(base);
	}

	function lobbyJlPreviewSrc(id) {
		const map = {
			a: "assets/official_notes/line_preview_A.png",
			b: "assets/official_notes/line_preview_B.png",
			b_bright: "assets/official_notes/line_preview_B.png",
			april2020: "assets/official_notes/line_preview_April2020.png",
			april2022: "assets/official_notes/line_preview_April2022.png"
		};
		return map[id] || map.a;
	}

	function lobbyNsPreviewSrc(id) {
		return "assets/official_notes/notes_preview_" + (id || "a") + ".png";
	}

	function syncLobbyAppearFromMenu() {
		const jl = document.getElementById("judge_line");
		const ns = document.getElementById("note_skin");
		const lj = document.getElementById("lobby_judge_line");
		const ln = document.getElementById("lobby_note_skin");
		if (jl && lj) lj.value = jl.value || "a";
		if (ns && ln) ln.value = ns.value || "a";
		const pj = document.getElementById("lobby_jl_preview");
		const pn = document.getElementById("lobby_ns_preview");
		if (pj && lj) pj.src = lobbyJlPreviewSrc(lj.value);
		if (pn && ln) pn.src = lobbyNsPreviewSrc(ln.value);
	}

	function applyLobbyAppearToMenu() {
		const jl = document.getElementById("judge_line");
		const ns = document.getElementById("note_skin");
		const lj = document.getElementById("lobby_judge_line");
		const ln = document.getElementById("lobby_note_skin");
		if (jl && lj && lj.value && jl.value !== lj.value) {
			jl.value = lj.value;
			try { window.jQuery(jl).trigger("change"); } catch (e) {}
		}
		if (ns && ln && ln.value && ns.value !== ln.value) {
			ns.value = ln.value;
			try { window.jQuery(ns).trigger("change"); } catch (e) {}
		}
		const ljl = document.getElementById("loading_judge_line");
		const lns = document.getElementById("loading_note_skin");
		if (ljl && lj) ljl.value = lj.value || "a";
		if (lns && ln) lns.value = ln.value || "a";
	}

	function syncLoadingAppearFromMenu() {
		const jl = document.getElementById("judge_line");
		const ns = document.getElementById("note_skin");
		const ljl = document.getElementById("loading_judge_line");
		const lns = document.getElementById("loading_note_skin");
		const lj = document.getElementById("lobby_judge_line");
		const ln = document.getElementById("lobby_note_skin");
		const srcJl = (lj && lj.value) || (jl && jl.value) || "a";
		const srcNs = (ln && ln.value) || (ns && ns.value) || "a";
		if (ljl) ljl.value = srcJl;
		if (lns) lns.value = srcNs;
		if (jl) jl.value = srcJl;
		if (ns) ns.value = srcNs;
	}

	function applyLoadingAppearToMenu() {
		applyLobbyAppearToMenu();
		const jl = document.getElementById("judge_line");
		const ns = document.getElementById("note_skin");
		const ljl = document.getElementById("loading_judge_line");
		const lns = document.getElementById("loading_note_skin");
		if (jl && ljl && ljl.value && jl.value !== ljl.value) {
			jl.value = ljl.value;
			try { window.jQuery(jl).trigger("change"); } catch (e) {}
		}
		if (ns && lns && lns.value && ns.value !== lns.value) {
			ns.value = lns.value;
			try { window.jQuery(ns).trigger("change"); } catch (e) {}
		}
	}

	async function startPlayFlow() {
		if (!selectedSong || !selectedDiff) return;
		try {
			if (window.OffsetCalibrate && typeof window.OffsetCalibrate.close === "function")
				window.OffsetCalibrate.close();
		} catch (e) {}
		const loading = $("#loading_screen");
		$("#loading_jacket").src = selectedSong.jacket;
		$("#loading_title").textContent = selectedSong.title;
		$("#loading_diff").textContent = selectedDiff.diff;
		const c = selectedSong.credits || {};
		const parts = [];
		if (c.lyric) parts.push("作词：" + c.lyric);
		if (c.compose) parts.push("作曲：" + c.compose);
		if (c.arrange) parts.push("编曲：" + c.arrange);
		const vocal = c.vocal || c.singer;
		if (vocal) parts.push("演唱：" + vocal);
		$("#loading_credits").textContent = parts.length ? parts.join("　") : (selectedSong.unit || "");
		// 先同步外观选项，再加载背景+判定线/音符，避免「先加载通用再选」导致重载
		syncLoadingAppearFromMenu();
		setLiveBackground(selectedSong);
		hide($("#lobby"));
		show(loading);
		document.body.classList.remove("lobby-open");

		try {
			const chartObj =
				customOfficialChart ||
				(selectedDiff.chart === CUSTOM_CHART_PATH && selectedSong._customChart
					? selectedSong._customChart
					: await window.OfficialChart.fetchOfficialChart(selectedDiff.chart));
			const check = window.OfficialChart.validateOfficial(chartObj);
			if (!check.ok) throw new Error(check.errors.join("\n"));

			await new Promise((r) => setTimeout(r, 400));
			applyLoadingAppearToMenu();

			window.__activeOfficialChart = chartObj;
			applySongOffset(selectedSong);

			// 同步难度显示；textarea 仅作调试备份
			const esmPreview = window.OfficialChart.toEsmText(chartObj);
			window.jQuery("#chart").val(esmPreview);
			window.jQuery("#chart_diff").val(DIFF_INDEX[selectedDiff.diff] ?? 0).trigger("change");
			window.jQuery("#chart_lvl").val(selectedDiff.level).trigger("input");

			// 按加载页已选外观预热判定线/键位，与背景一次到位
			try {
				applyLoadingAppearToMenu();
				const styleId = (document.getElementById("judge_line") || {}).value || "a";
				const skinId = (document.getElementById("note_skin") || {}).value || "a";
				if (typeof window.applyNoteSkin === "function") window.applyNoteSkin(skinId);
				else if (typeof window.updateNoteSkinPreview === "function") window.updateNoteSkinPreview(skinId);
				if (typeof window.preloadJudgeLineAssets === "function")
					await window.preloadJudgeLineAssets(styleId);
				if (typeof window.applyJudgeLineStyle === "function")
					window.applyJudgeLineStyle(styleId);
				const playLanes =
					window.OfficialChart && typeof window.OfficialChart.inferLanes === "function"
						? window.OfficialChart.inferLanes(chartObj.Notes, chartObj.LaneCount || 15)
						: chartObj.LaneCount >= 15
							? 9
							: 7;
				if (typeof window.loadJudgmentLine === "function")
					window.loadJudgmentLine(playLanes);
				else if (typeof window.refreshJudgmentLineLayout === "function")
					window.refreshJudgmentLineLayout();
			} catch (ePre) {}

			await restoreSongMedia(selectedSong);
			await setupAudioSource(selectedSong);

			hide(loading);
			window.__lobbyAutoStart = false;
			window.__lobbySettingsOnly = false;
			const closeBtn = document.getElementById("close_menu");
			if (closeBtn) {
				if (!closeBtn.dataset.playLabel) closeBtn.dataset.playLabel = closeBtn.textContent;
				closeBtn.textContent = "关闭并播放";
			}
			window.jQuery("#menu").show();
			if (selectedSong.sourceType === "chart_only") {
				alert("请在菜单里选择本地音频/视频或 YouTube，然后点「关闭并播放」。");
			}
		} catch (e) {
			hide(loading);
			show($("#lobby"));
			document.body.classList.add("lobby-open");
			alert("进入 Live 失败：\n" + (e.message || e));
		}
	}

	function waitForYouTube(timeoutMs) {
		return new Promise((resolve, reject) => {
			const t0 = Date.now();
			(function tick() {
				if (resolveMediaSource("YouTubeVideoSource")) return resolve();
				if (Date.now() - t0 > timeoutMs) return reject(new Error("YouTube API 未就绪（可改用本地音频）"));
				setTimeout(tick, 100);
			})();
		});
	}

	function resolveMediaSource(name) {
		try {
			if (name === "LocalAudioSource" && typeof LocalAudioSource !== "undefined") return LocalAudioSource;
			if (name === "LocalVideoSource" && typeof LocalVideoSource !== "undefined") return LocalVideoSource;
			if (name === "YouTubeVideoSource" && typeof YouTubeVideoSource !== "undefined") return YouTubeVideoSource;
		} catch (e) {}
		return window[name] || null;
	}

	function setActiveVideoSource(src) {
		try {
			VideoSource = src;
		} catch (e) {}
		window.VideoSource = src;
	}

	async function setupAudioSource(song) {
		const $ = window.jQuery;
		document.body.classList.remove("has-video-bg");
		if (song.sourceType === "local_audio" && song.audio) {
			const src = resolveMediaSource("LocalAudioSource");
			if (!src) throw new Error("LocalAudioSource 未就绪");
			setActiveVideoSource(src);
			$(".external-source").hide();
			$("#local_audio").show();
			$("#setting_src_type").val("local_audio");
			src.loadSource(song.audio, { silent: true });
			const audioEl = document.getElementById("local_audio");
			if (audioEl) {
				const bump = () => {
					try {
						if (typeof syncStopTimeWithMedia === "function") syncStopTimeWithMedia();
					} catch (e) {}
				};
				audioEl.addEventListener("loadedmetadata", bump, { once: true });
				audioEl.addEventListener("durationchange", bump, { once: true });
			}
			return;
		}
		if (song.sourceType === "local_video" && song.video) {
			const src = resolveMediaSource("LocalVideoSource");
			if (!src) throw new Error("LocalVideoSource 未就绪");
			setActiveVideoSource(src);
			$(".external-source").hide();
			$("#local_video").show();
			$("#setting_src_type").val("local_video");
			document.body.classList.add("has-video-bg");
			src.loadSource(song.video, { silent: true });
			return;
		}
		if (song.sourceType === "yt") {
			const vid = song.youtube;
			if (!vid) throw new Error("没有 YouTube 视频 ID");
			await waitForYouTube(8000);
			const src = resolveMediaSource("YouTubeVideoSource");
			if (!src) throw new Error("YouTubeVideoSource 未就绪");
			setActiveVideoSource(src);
			$(".external-source").hide();
			$("#yt").show();
			$("#setting_src_type").val("yt");
			$("#yt_videoid").val(vid);
			document.body.classList.add("has-video-bg");
			src.loadSource(vid, { silent: true });
			return;
		}
	}

	function returnToLobby() {
		try {
			const vs = window.VideoSource || (typeof VideoSource !== "undefined" ? VideoSource : null);
			if (vs && vs.player) vs.player.stopVideo();
		} catch (e) {}
		window.__lobbySettingsOnly = false;
		window.__lobbyAutoStart = false;
		window.__activeOfficialChart = null;
		if (typeof window.setSongChartOffset === "function") window.setSongChartOffset(0);
		window.jQuery("#menu").hide();
		document.body.classList.remove("lobby-settings-open");
		hide($("#guide_panel"));
		hide($("#editor_panel"));
		hide($("#loading_screen"));
		const endModal = $("#live_chart_end_modal");
		if (endModal) endModal.classList.add("hidden");
		const resultModal = $("#live_result_modal");
		if (resultModal) resultModal.classList.add("hidden");
		show($("#lobby"));
		document.body.classList.add("lobby-open");
		const closeBtn = document.getElementById("close_menu");
		if (closeBtn && closeBtn.dataset.playLabel) {
			closeBtn.textContent = closeBtn.dataset.playLabel;
			delete closeBtn.dataset.playLabel;
		}
	}

	function leaveEditorToLobby() {
		if (window.ChartEditor && typeof window.ChartEditor.confirmLeave === "function") {
			window.ChartEditor.confirmLeave(returnToLobby);
			return;
		}
		returnToLobby();
	}

	/** 编辑器保存/试玩时，把当前原创谱写回歌曲对象并落盘 */
	function persistCustomChart(chart) {
		const song = selectedSong;
		if (!song || !song._custom || !chart) return;
		song._customChart = cloneJson(chart);
		if (window.ChartEditor && typeof window.ChartEditor.getKeyCount === "function")
			song.keyCount = window.ChartEditor.getKeyCount();
		const d = song.diffs && song.diffs[0];
		if (d) {
			d.diff = String(chart.Difficulty || d.diff || "EASY").toUpperCase();
			d.level = +chart.Level || d.level || 1;
		}
		saveCustomSongs();
	}

	/** 封面缩成 128×128 JPEG dataURL（居中裁切），避免 localStorage 过大 */
	function resizeJacket(file) {
		return new Promise((resolve) => {
			if (!file) return resolve(DEFAULT_JACKET);
			const url = URL.createObjectURL(file);
			const img = new Image();
			img.onload = () => {
				try {
					const S = 128;
					const cv = document.createElement("canvas");
					cv.width = cv.height = S;
					const ctx = cv.getContext("2d");
					const side = Math.min(img.naturalWidth, img.naturalHeight);
					const sx = (img.naturalWidth - side) / 2;
					const sy = (img.naturalHeight - side) / 2;
					ctx.drawImage(img, sx, sy, side, side, 0, 0, S, S);
					resolve(cv.toDataURL("image/jpeg", 0.82));
				} catch (e) {
					resolve(DEFAULT_JACKET);
				} finally {
					URL.revokeObjectURL(url);
				}
			};
			img.onerror = () => {
				URL.revokeObjectURL(url);
				resolve(DEFAULT_JACKET);
			};
			img.src = url;
		});
	}

	function openCreateModal() {
		const modal = $("#create_chart_modal");
		if (!modal) return;
		$("#create_title").value = "";
		$("#create_jacket").value = "";
		$("#create_bgm").value = "";
		$("#create_diff").value = "EASY";
		$("#create_level").value = "1";
		$("#create_key_count").value = "9";
		show(modal);
		setTimeout(() => $("#create_title").focus(), 0);
	}

	function closeCreateModal() {
		const modal = $("#create_chart_modal");
		if (modal) hide(modal);
	}

	async function confirmCreateChart() {
		const btn = $("#create_confirm");
		if (btn) btn.disabled = true;
		try {
			const title = ($("#create_title").value || "").trim() || "原创谱面";
			const diff = $("#create_diff").value || "EASY";
			const level = Math.max(1, Math.min(99, parseInt($("#create_level").value, 10) || 1));
			const keyCount = +$("#create_key_count").value || 9;
			const jacketFile = $("#create_jacket").files && $("#create_jacket").files[0];
			const bgmFile = $("#create_bgm").files && $("#create_bgm").files[0];

			const jacket = await resizeJacket(jacketFile);
			const poster = jacketFile ? URL.createObjectURL(jacketFile) : null;
			const audio = bgmFile ? URL.createObjectURL(bgmFile) : null;
			const chart = window.OfficialChart.emptyChart({
				LaneCount: keyCount === 6 ? 6 : 15,
				Difficulty: diff.charAt(0) + diff.slice(1).toLowerCase(),
				DifficultyType: (DIFF_INDEX[diff] != null ? DIFF_INDEX[diff] : 0) + 1,
				Level: level
			});
			const song = {
				id: "custom_" + Date.now().toString(36),
				title,
				titleEn: "",
				unit: "原创谱面",
				jacket,
				sourceType: audio ? "local_audio" : "chart_only",
				chartOffset: 0,
				credits: {
					lyric: "",
					compose: "",
					arrange: "",
					vocal: ""
				},
				diffs: [{ diff, level, chart: CUSTOM_CHART_PATH }],
				keyCount,
				_custom: true,
				_customChart: chart
			};
			if (poster) {
				song.poster = poster;
				if (jacketFile) {
					song._hasStoredPoster = true;
					await LocalMediaDB.put("poster:" + song.id, jacketFile);
				}
			}
			if (audio) {
				song.audio = audio;
				if (bgmFile) {
					song._hasStoredAudio = true;
					await LocalMediaDB.put("audio:" + song.id, bgmFile);
				}
			}
			library.songs.push(song);
			saveCustomSongs();
			closeCreateModal();
			selectSong(song);
			openEditorForSelected();
		} catch (e) {
			alert("创建失败：" + (e.message || e));
		} finally {
			if (btn) btn.disabled = false;
		}
	}

	function bindChrome() {
		const cc = $("#create_confirm");
		const cx = $("#create_cancel");
		if (cc) cc.onclick = confirmCreateChart;
		if (cx) cx.onclick = closeCreateModal;
		const ct = $("#create_title");
		if (ct)
			ct.onkeydown = (e) => {
				if (e.key === "Enter") {
					e.preventDefault();
					confirmCreateChart();
				} else if (e.key === "Escape") closeCreateModal();
			};
		$("#btn_editor_close").onclick = leaveEditorToLobby;
		$("#btn_editor_back").onclick = leaveEditorToLobby;
		const addBtn = $("#btn_add_chart");
		if (addBtn) addBtn.onclick = openCreateModal;
		const createModal = $("#create_chart_modal");
		if (createModal) {
			createModal.addEventListener("click", function (ev) {
				if (ev.target === createModal) closeCreateModal();
			});
		}
		$("#btn_open_editor").onclick = () => {
			if (!selectedSong) {
				selectedSong = library.songs[0];
				selectedDiff = selectedSong.diffs[0];
			}
			openEditorForSelected();
		};
		$("#btn_open_guide").onclick = () => {
			hide($("#editor_panel"));
			hide($("#lobby"));
			document.body.classList.remove("lobby-open", "lobby-settings-open");
			try {
				window.jQuery("#menu").hide();
			} catch (e) {}
			show($("#guide_panel"));
		};
		$("#btn_guide_close").onclick = returnToLobby;
		$("#btn_guide_back").onclick = returnToLobby;
		$("#btn_open_settings").onclick = () => {
			window.__lobbySettingsOnly = true;
			window.__lobbyAutoStart = false;
			document.body.classList.add("lobby-open");
			document.body.classList.add("lobby-settings-open");
			show($("#lobby"));
			const closeBtn = document.getElementById("close_menu");
			if (closeBtn) {
				if (!closeBtn.dataset.playLabel) closeBtn.dataset.playLabel = closeBtn.textContent || "关闭并播放";
				closeBtn.textContent = "保存并返回";
			}
			const menuBack = document.getElementById("btn_menu_back");
			if (menuBack) menuBack.textContent = "← 关闭";
			window.jQuery("#menu").show();
		};
		window.backToLobby = returnToLobby;
		window.LobbyMeta = {
			getCurrentSong() { return selectedSong; },
			getCurrentDiff() { return selectedDiff; },
			updateSongMeta(patch) {
				if (!selectedSong || !patch) return;
				if (patch.title != null && patch.title.trim()) selectedSong.title = patch.title.trim();
				if (patch.titleEn != null) selectedSong.titleEn = patch.titleEn.trim();
				if (patch.unit != null) selectedSong.unit = patch.unit.trim();
				selectedSong.credits = Object.assign({}, selectedSong.credits || {}, patch.credits || {});
				if (patch.poster !== undefined) selectedSong.poster = patch.poster || selectedSong.jacket;
				if (patch.bgVideo !== undefined) selectedSong.bgVideo = patch.bgVideo || "";
				if (selectedDiff) {
					if (patch.diff) selectedDiff.diff = String(patch.diff).toUpperCase();
					if (patch.level != null && +patch.level > 0) selectedDiff.level = +patch.level;
				}
				saveSongMetaOverride(selectedSong);
				renderList();
				renderDetail();
			},
			async saveSongMedia(kind, blobOrFile) {
				if (!selectedSong || !selectedSong.id) return "";
				const id = selectedSong.id;
				if (kind === "audio") {
					if (selectedSong.audio && /^blob:/.test(selectedSong.audio)) {
						try { URL.revokeObjectURL(selectedSong.audio); } catch (e) {}
					}
					if (!blobOrFile) {
						selectedSong.audio = "";
						selectedSong._hasStoredAudio = false;
						selectedSong.sourceType = "chart_only";
						await LocalMediaDB.del("audio:" + id);
					} else {
						await LocalMediaDB.put("audio:" + id, blobOrFile);
						selectedSong.audio = URL.createObjectURL(blobOrFile);
						selectedSong._hasStoredAudio = true;
						selectedSong.sourceType = "local_audio";
					}
					saveCustomSongs();
					renderDetail();
					return selectedSong.audio || "";
				}
				if (kind === "poster") {
					if (selectedSong.poster && /^blob:/.test(selectedSong.poster)) {
						try { URL.revokeObjectURL(selectedSong.poster); } catch (e) {}
					}
					if (!blobOrFile) {
						selectedSong.poster = selectedSong.jacket || "";
						selectedSong._hasStoredPoster = false;
						await LocalMediaDB.del("poster:" + id);
					} else {
						await LocalMediaDB.put("poster:" + id, blobOrFile);
						selectedSong.poster = URL.createObjectURL(blobOrFile);
						selectedSong._hasStoredPoster = true;
					}
					saveSongMetaOverride(selectedSong);
					renderDetail();
					return selectedSong.poster || "";
				}
				if (kind === "video") {
					if (selectedSong.bgVideo && /^blob:/.test(selectedSong.bgVideo)) {
						try { URL.revokeObjectURL(selectedSong.bgVideo); } catch (e) {}
					}
					if (!blobOrFile) {
						selectedSong.bgVideo = "";
						selectedSong._hasStoredBgVideo = false;
						await LocalMediaDB.del("video:" + id);
					} else {
						await LocalMediaDB.put("video:" + id, blobOrFile);
						selectedSong.bgVideo = URL.createObjectURL(blobOrFile);
						selectedSong._hasStoredBgVideo = true;
					}
					saveCustomSongs();
					return selectedSong.bgVideo || "";
				}
				return "";
			},
			importPackSong(pack) {
				if (!pack || !pack.chart) return null;
				const diffName = String(pack.diff || pack.chart.Difficulty || "EXPERT").toUpperCase();
				const levelNum = +(pack.level || pack.chart.Level || 15) || 15;
				const id = "pack_" + Date.now();
				const song = {
					id,
					title: pack.title || "导入谱面",
					titleEn: pack.titleEn || "",
					unit: pack.unit || "",
					jacket: pack.poster || "assets/jacket_red_garden.png",
					poster: pack.poster || "assets/song_posters/live_stage_sample.png",
					bgVideo: pack.bgVideo || "",
					audio: pack.audio || "",
					sourceType: pack.audio ? "local_audio" : "chart_only",
					chartOffset: +(pack.chartOffset || 0) || 0,
					credits: pack.credits || { lyric: "", compose: "", arrange: "", vocal: "" },
					keyCount: +(pack.keyCount || 9) || 9,
					_custom: true,
					_customChart: pack.chart,
					diffs: [{ diff: diffName, level: levelNum, chart: CUSTOM_CHART_PATH }]
				};
				library.songs.push(song);
				if (pack.audio && pack.audio.startsWith("data:")) {
					fetch(pack.audio).then((r) => r.blob()).then((b) => {
						song._hasStoredAudio = true;
						LocalMediaDB.put("audio:" + id, b).then(() => saveCustomSongs());
					}).catch(() => {});
				}
				if (pack.bgVideo && pack.bgVideo.startsWith("data:")) {
					fetch(pack.bgVideo).then((r) => r.blob()).then((b) => {
						song._hasStoredBgVideo = true;
						LocalMediaDB.put("video:" + id, b).then(() => saveCustomSongs());
					}).catch(() => {});
				}
				saveCustomSongs();
				selectSong(song);
				return song;
			}
		};
		const backLobbyBtn = $("#btn_back_lobby");
		if (backLobbyBtn) backLobbyBtn.onclick = returnToLobby;
		$("#btn_menu_back").onclick = returnToLobby;
		$("#btn_loading_back").onclick = returnToLobby;
		const loadingJudge = $("#loading_judge_line");
		const loadingSkin = $("#loading_note_skin");
		if (loadingJudge) {
			loadingJudge.onchange = function () {
				const jl = document.getElementById("judge_line");
				if (jl) {
					jl.value = loadingJudge.value;
					try { window.jQuery(jl).trigger("change"); } catch (e) {}
				}
			};
		}
		if (loadingSkin) {
			loadingSkin.onchange = function () {
				const ns = document.getElementById("note_skin");
				if (ns) {
					ns.value = loadingSkin.value;
					try { window.jQuery(ns).trigger("change"); } catch (e) {}
				}
			};
		}
		const endModal = $("#live_chart_end_modal");
		const endListen = $("#live_chart_end_listen");
		const endLobby = $("#live_chart_end_lobby");
		if (endListen) {
			endListen.onclick = function () {
				if (endModal) endModal.classList.add("hidden");
			};
		}
		if (endLobby) {
			endLobby.onclick = function () {
				if (endModal) endModal.classList.add("hidden");
				returnToLobby();
			};
		}
		const resultModal = $("#live_result_modal");
		const resultLobby = $("#live_result_lobby");
		const resultRetry = $("#live_result_retry");
		if (resultLobby) {
			resultLobby.onclick = function () {
				if (resultModal) resultModal.classList.add("hidden");
				returnToLobby();
			};
		}
		if (resultRetry) {
			resultRetry.onclick = function () {
				if (resultModal) resultModal.classList.add("hidden");
				const closeBtn = document.getElementById("close_menu");
				if (closeBtn) closeBtn.click();
			};
		}
	}

	document.addEventListener("DOMContentLoaded", function () {
		document.body.classList.add("lobby-open");
		bindChrome();
		window.ChartEditor.init({
			onSave: persistCustomChart,
			onPlay(chart) {
				persistCustomChart(chart);
				customOfficialChart = chart;
				if (!selectedSong) selectedSong = library.songs[0];
				selectedDiff = {
					diff: (chart.Difficulty || "EASY").toUpperCase(),
					level: +chart.Level || 1,
					chart: selectedDiff ? selectedDiff.chart : "charts/user/custom.json"
				};
				hide($("#editor_panel"));
				startPlayFlow();
			}
		});
		loadLibrary().catch((e) => alert("曲库加载失败：" + e));
	});
})();
