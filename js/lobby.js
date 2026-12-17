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

	/** 只存元数据 + 谱面 + 小封面；音频/大海报 blob 重开页面后失效，不落盘 */
	function saveCustomSongs() {
		try {
			const list = library.songs
				.filter((s) => s._custom)
				.map((s) => {
					const o = Object.assign({}, s);
					delete o.audio;
					if (o.poster && /^blob:/.test(o.poster)) delete o.poster;
					o.sourceType = "chart_only";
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
		loadCustomSongs().forEach((s) => library.songs.push(s));
		renderList();
		if (library.songs.length) selectSong(library.songs[0]);
	}

	function deleteCustomSong(song) {
		if (!song || !song._custom) return;
		if (!window.confirm("删除原创谱面「" + song.title + "」？")) return;
		if (song.audio && /^blob:/.test(song.audio)) {
			try {
				URL.revokeObjectURL(song.audio);
			} catch (e) {}
		}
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
		const tip = document.createElement("div");
		tip.className = "song-list-tip";
		tip.innerHTML =
			"<strong>网页版怎么玩</strong>" +
			"<p>选歌 → 可选「播放设置」调速度/延迟 → 确定 →「关闭并播放」。谱面为官方 JSON；写谱用可视化编辑器。</p>";
		list.appendChild(tip);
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

	function renderDetail() {
		const box = $("#song_detail");
		if (!selectedSong) {
			box.innerHTML = "<p class='meta'>请选择歌曲</p>";
			return;
		}
		const c = selectedSong.credits || {};
		const chartPath = selectedDiff ? selectedDiff.chart : "";
		const diffs = selectedSong.diffs
			.map((d) => {
				const active =
					selectedDiff && selectedDiff.diff === d.diff && selectedDiff.chart === d.chart ? " active" : "";
				return `<button class="diff-btn${active}" data-diff="${d.diff}" data-chart="${d.chart}" data-level="${d.level}">${d.diff} · ${d.level}</button>`;
			})
			.join("");

		box.innerHTML =
			`<div class="detail-head">` +
			`<img src="${esc(selectedSong.jacket)}" alt="">` +
			`<div>` +
			`<h2>${esc(selectedSong.title)}</h2>` +
			`<p class="meta">${esc(selectedSong.titleEn || "")}<br>${esc(selectedSong.unit || "")}<br>` +
			`作词：${c.lyric || "-"}<br>作曲/编曲：${c.compose || "-"}</p>` +
			`<div class="detail-tags">` +
			`<span class="level-pill">Lv. ${selectedDiff ? selectedDiff.level : "-"}</span>` +
			`<span class="tag-pill official">官方 JSON</span>` +
			`<span class="tag-pill">${sourceLabel(selectedSong)}</span>` +
			`</div>` +
			`</div></div>` +
			`<div class="diff-row">${diffs}</div>` +
			`<div class="detail-stats">` +
			`<div class="stat"><span class="k">难度</span><span class="v">${selectedDiff ? selectedDiff.diff : "-"}</span></div>` +
			`<div class="stat"><span class="k">键数 / 音符</span><span class="v" id="detail_notes">读取中…</span></div>` +
			`<div class="stat"><span class="k">音源</span><span class="v">${sourceLabel(selectedSong)}</span></div>` +
			`</div>` +
			`<div class="detail-offset">` +
			`<label class="k" for="detail_chart_offset">曲目偏移（秒）</label>` +
			`<div class="detail-offset-row">` +
			`<button type="button" id="btn_offset_minus" class="ghost" title="-10ms">−</button>` +
			`<input type="number" id="detail_chart_offset" step="0.01" min="-3" max="3" value="${effectiveChartOffset(selectedSong)}">` +
			`<button type="button" id="btn_offset_plus" class="ghost" title="+10ms">+</button>` +
			`<button type="button" id="btn_offset_reset_song" class="ghost">恢复默认</button>` +
			`</div>` +
			`<p class="detail-offset-hint">正值=谱面更早；仅保存在本机，不写回 library.json（默认 ${libraryChartOffset(selectedSong)}s）</p>` +
			`</div>` +
			`<div class="detail-appear" id="detail_appear">` +
			`<p class="detail-appear-hint">进 Live 前先选外观（带预览）</p>` +
			`<div class="detail-appear-row">` +
			`<label>判定线<select id="lobby_judge_line" aria-label="判定线样式">` +
			`<option value="a">TYPE A</option><option value="b">TYPE B</option><option value="b_bright">TYPE B 亮</option>` +
			`<option value="april2020">April 2020</option><option value="april2022">April 2022</option>` +
			`</select></label>` +
			`<img id="lobby_jl_preview" class="detail-appear-preview" alt="判定线预览" draggable="false">` +
			`</div>` +
			`<div class="detail-appear-row">` +
			`<label>音符<select id="lobby_note_skin" aria-label="音符样式">` +
			`<option value="a">TYPE A</option><option value="b">TYPE B</option><option value="c">TYPE C</option>` +
			`<option value="d">TYPE D</option><option value="e">TYPE E</option><option value="f">TYPE F</option>` +
			`<option value="g">TYPE G</option><option value="h">TYPE H</option>` +
			`<option value="bebeduck">小鸭</option><option value="anipop">Anipop</option><option value="azuki">Azuki</option>` +
			`<option value="cyber">Cyber</option><option value="feirenzai">非人哉</option><option value="luoxiaohei">罗小黑</option>` +
			`<option value="pengsoo">Pengsoo</option><option value="wadada">Wadada</option>` +
			`<option value="springfes_2023">SpringFes 2023</option><option value="springfes_2025_cyber">SpringFes 2025 Cyber</option>` +
			`<option value="springfes_2026">SpringFes 2026</option>` +
			`</select></label>` +
			`<img id="lobby_ns_preview" class="detail-appear-preview" alt="音符预览" draggable="false">` +
			`</div>` +
			`</div>` +
			`<p class="detail-path">${chartPath === CUSTOM_CHART_PATH ? "（本机原创谱面）" : esc(chartPath) || "（未指定谱面）"}</p>` +
			`<p class="meta" style="margin:0;font-size:12px;line-height:1.5">流程：选外观 → 可选「播放设置」→ 确定 → 关闭并播放。</p>` +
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
		const offsetInput = $("#detail_chart_offset");
		const commitOffset = () => {
			if (!offsetInput || !selectedSong) return;
			const v = saveChartOffset(selectedSong, offsetInput.value);
			offsetInput.value = String(v);
		};
		if (offsetInput) {
			offsetInput.onchange = commitOffset;
			offsetInput.onkeydown = (e) => {
				if (e.key === "Enter") {
					e.preventDefault();
					commitOffset();
					offsetInput.blur();
				}
			};
		}
		const minus = $("#btn_offset_minus");
		const plus = $("#btn_offset_plus");
		if (minus) {
			minus.onclick = () => {
				if (!offsetInput) return;
				offsetInput.value = String(Math.round((+offsetInput.value - 0.01) * 1000) / 1000);
				commitOffset();
			};
		}
		if (plus) {
			plus.onclick = () => {
				if (!offsetInput) return;
				offsetInput.value = String(Math.round((+offsetInput.value + 0.01) * 1000) / 1000);
				commitOffset();
			};
		}
		const resetSong = $("#btn_offset_reset_song");
		if (resetSong) {
			resetSong.onclick = () => {
				if (!selectedSong) return;
				try {
					window.localStorage.removeItem(songOffsetStorageKey(selectedSong));
				} catch (e) {}
				delete selectedSong._chartOffsetLocal;
				if (offsetInput) offsetInput.value = String(libraryChartOffset(selectedSong));
				applySongOffset(selectedSong);
			};
		}
		$("#btn_confirm_play").onclick = startPlayFlow;
		$("#btn_edit_chart").onclick = openEditorForSelected;
		const lobbyJl = $("#lobby_judge_line");
		const lobbyNs = $("#lobby_note_skin");
		if (lobbyJl) {
			lobbyJl.onchange = () => {
				applyLobbyAppearToMenu();
				const pj = $("#lobby_jl_preview");
				if (pj) pj.src = lobbyJlPreviewSrc(lobbyJl.value);
			};
		}
		if (lobbyNs) {
			lobbyNs.onchange = () => {
				applyLobbyAppearToMenu();
				const pn = $("#lobby_ns_preview");
				if (pn) pn.src = lobbyNsPreviewSrc(lobbyNs.value);
			};
		}
		syncLobbyAppearFromMenu();
		fillChartStats(chartPath);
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
		$("#loading_credits").textContent = `作词：${c.lyric || "-"}　作曲/编曲：${c.compose || "-"}`;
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
				credits: { lyric: "-", compose: bgmFile ? bgmFile.name : "未加载 BGM" },
				diffs: [{ diff, level, chart: CUSTOM_CHART_PATH }],
				keyCount,
				_custom: true,
				_customChart: chart
			};
			if (poster) song.poster = poster;
			if (audio) song.audio = audio;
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
		$("#btn_back_lobby").onclick = returnToLobby;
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
