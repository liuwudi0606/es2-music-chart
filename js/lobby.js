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

	async function loadLibrary() {
		const res = await fetch("songs/library.json");
		library = await res.json();
		renderList();
		if (library.songs.length) selectSong(library.songs[0]);
	}

	function renderList() {
		const list = $("#song_list");
		list.innerHTML = "";
		library.songs.forEach((song) => {
			const item = document.createElement("div");
			item.className = "song-item" + (selectedSong && selectedSong.id === song.id ? " active" : "");
			item.innerHTML =
				`<img src="${song.jacket}" alt="">` +
				`<div><h3>${song.title}</h3><p>${song.unit || ""}</p></div>`;
			item.onclick = () => selectSong(song);
			list.appendChild(item);
		});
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
			`<img src="${selectedSong.jacket}" alt="">` +
			`<div>` +
			`<h2>${selectedSong.title}</h2>` +
			`<p class="meta">${selectedSong.titleEn || ""}<br>${selectedSong.unit || ""}<br>` +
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
			`<p class="detail-path">${chartPath || "（未指定谱面）"}</p>` +
			`<p class="meta" style="margin:0;font-size:12px;line-height:1.5">流程：可先「播放设置」→ 选难度 → 确定 → 设置里调速度/延迟 → 关闭并播放。</p>` +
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
		fillChartStats(chartPath);
	}

	async function fillChartStats(path) {
		const el = $("#detail_notes");
		if (!el || !path) return;
		const token = (fillChartStats._token = (fillChartStats._token || 0) + 1);
		try {
			const obj = await window.OfficialChart.fetchOfficialChart(path);
			if (token !== fillChartStats._token) return;
			const n = obj.Notes.length;
			const lanes = obj.LaneCount != null ? obj.LaneCount : "?";
			const maxT = n ? Math.max(...obj.Notes.map((x) => +x.Time || 0)) : 0;
			const sec = maxT ? (maxT / 1000).toFixed(1) + "s" : "-";
			const playLanes = window.OfficialChart.inferLanes(obj.Notes, lanes);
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

	function setLiveBackground(song) {
		const img = $("#live_bg_img");
		if (!img) return;
		const src = (song && song.jacket) || "assets/stage_bg.jpg";
		img.src = src;
		img.onerror = () => {
			img.onerror = null;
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
		setLiveBackground(selectedSong);
		hide($("#lobby"));
		show(loading);
		document.body.classList.remove("lobby-open");

		try {
			const chartObj =
				customOfficialChart || (await window.OfficialChart.fetchOfficialChart(selectedDiff.chart));
			const check = window.OfficialChart.validateOfficial(chartObj);
			if (!check.ok) throw new Error(check.errors.join("\n"));

			await new Promise((r) => setTimeout(r, 500));

			window.__activeOfficialChart = chartObj;
			applySongOffset(selectedSong);

			// 同步难度显示；textarea 仅作调试备份
			const esmPreview = window.OfficialChart.toEsmText(chartObj);
			window.jQuery("#chart").val(esmPreview);
			window.jQuery("#chart_diff").val(DIFF_INDEX[selectedDiff.diff] ?? 0).trigger("change");
			window.jQuery("#chart_lvl").val(selectedDiff.level).trigger("input");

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

	function bindChrome() {
		$("#btn_editor_close").onclick = leaveEditorToLobby;
		$("#btn_editor_back").onclick = leaveEditorToLobby;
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
	}

	document.addEventListener("DOMContentLoaded", function () {
		document.body.classList.add("lobby-open");
		bindChrome();
		window.ChartEditor.init({
			onPlay(chart) {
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
