(function () {
	const DIFF_ORDER = ["EASY", "NORMAL", "HARD", "EXPERT", "SPECIAL"];
	const DIFF_INDEX = { EASY: 0, NORMAL: 1, HARD: 2, EXPERT: 3, SPECIAL: 4 };

	let library = { songs: [] };
	let selectedSong = null;
	let selectedDiff = null;
	let customChartText = null;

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
			"<p>选歌 → 可选「播放设置」→ 确定 →「关闭并播放」。无带音频的歌可直接玩；只有谱面的歌请在设置里选本地音频/YouTube。编辑器、判定、连击均可在浏览器使用，无需安装。</p>";
		list.appendChild(tip);
	}

	function selectSong(song) {
		selectedSong = song;
		selectedDiff = song.diffs[song.diffs.length - 1];
		customChartText = null;
		renderList();
		renderDetail();
	}

	function chartFormatLabel(path) {
		if (!path) return "未知";
		if (/\.json$/i.test(path)) return "官方 JSON";
		return "esm 文本";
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
		const isOfficial = /\.json$/i.test(chartPath);
		const diffs = selectedSong.diffs
			.map((d) => {
				const active = selectedDiff && selectedDiff.diff === d.diff && selectedDiff.chart === d.chart ? " active" : "";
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
			`<span class="tag-pill${isOfficial ? " official" : ""}">${chartFormatLabel(chartPath)}</span>` +
			`<span class="tag-pill">${sourceLabel(selectedSong)}</span>` +
			`</div>` +
			`</div></div>` +
			`<div class="diff-row">${diffs}</div>` +
			`<div class="detail-stats">` +
			`<div class="stat"><span class="k">难度</span><span class="v">${selectedDiff ? selectedDiff.diff : "-"}</span></div>` +
			`<div class="stat"><span class="k">键数 / 音符</span><span class="v" id="detail_notes">读取中…</span></div>` +
			`<div class="stat"><span class="k">音源</span><span class="v">${sourceLabel(selectedSong)}</span></div>` +
			`<div class="stat"><span class="k">谱面格式</span><span class="v">${chartFormatLabel(chartPath)}</span></div>` +
			`</div>` +
			`<p class="detail-path">${chartPath || "（未指定谱面）"}</p>` +
			`<p class="meta" style="margin:0;font-size:12px;line-height:1.5">流程：可先「播放设置」→ 选难度 → 确定 → 设置页调速度/延迟 → 关闭并播放。也可「编辑谱面」。</p>` +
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
				customChartText = null;
				renderDetail();
			};
		});
		$("#btn_confirm_play").onclick = startPlayFlow;
		$("#btn_edit_chart").onclick = openEditorForSelected;
		fillChartStats(chartPath);
	}

	async function fillChartStats(path) {
		const el = $("#detail_notes");
		if (!el || !path) return;
		const token = (fillChartStats._token = (fillChartStats._token || 0) + 1);
		try {
			if (/\.json$/i.test(path)) {
				const res = await fetch(encodeURI(path));
				if (!res.ok) throw new Error("读取失败");
				const obj = await res.json();
				if (token !== fillChartStats._token) return;
				const n = Array.isArray(obj.Notes) ? obj.Notes.length : 0;
				const lanes = obj.LaneCount != null ? obj.LaneCount : "?";
				const maxT = n ? Math.max(...obj.Notes.map((x) => +x.Time || 0)) : 0;
				const sec = maxT ? (maxT / 1000).toFixed(1) + "s" : "-";
				const playLanes = window.OfficialChart ? window.OfficialChart.inferLanes(obj.Notes, lanes) : "?";
				el.textContent = `${playLanes} 键(${lanes}) · ${n} · ${sec}`;
				return;
			}
			const text = await fetchChartText(path);
			if (token !== fillChartStats._token) return;
			const check = compileCheck(text);
			const laneM = /lane=(5|7|9|11)/.exec(text);
			const lane = laneM ? laneM[1] : "默认";
			el.textContent = `${lane} 键 · 约 ${check.noteCount} 音`;
		} catch (e) {
			if (token !== fillChartStats._token) return;
			el.textContent = "—";
		}
	}

	async function fetchChartText(path) {
		if (window.OfficialChart && /\.json$/i.test(path)) {
			const packed = await window.OfficialChart.fetchOfficialOrText(path);
			return packed.text;
		}
		const res = await fetch(encodeURI(path));
		if (!res.ok) throw new Error("无法读取谱面: " + path);
		const text = await res.text();
		if (window.OfficialChart && window.OfficialChart.looksLikeOfficialJsonText(text)) {
			return window.OfficialChart.toEsmText(window.OfficialChart.parseOfficialText(text));
		}
		return text;
	}

	function openEditorForSelected() {
		const editor = $("#editor_panel");
		const ta = $("#editor_textarea");
		const status = $("#editor_status");
		hide($("#lobby"));
		document.body.classList.remove("lobby-open");
		show(editor);
		status.className = "";
		status.textContent = "加载谱面中…";
		const path = selectedDiff ? selectedDiff.chart : "charts/user/tutorial_template.txt";
		fetchChartText(path)
			.then((text) => {
				ta.value = text;
				status.className = "ok";
				const official = /\.json$/i.test(path);
				status.textContent = official
					? "已从官方 JSON 转换为可编辑 esm：" + path + "  —  改完可编译/试玩（导出的是 esm 文本）"
					: "已载入：" + path + "  —  改完点「编译检查」或「保存并试玩」";
			})
			.catch((e) => {
				ta.value = "";
				status.className = "err";
				status.textContent = String(e.message || e);
			});
	}

	function compileCheck(text) {
		const errors = [];
		if (!/((EASY)|(NORMAL)|(HARD)|(EXPERT)|(SPECIAL))_LEVEL_/i.test(text))
			errors.push("缺少难度行，例如 EXPERT_LEVEL_28");
		if (!/\d+#\d+(\.\d+)?:\d+(\.\d+)?:\d+(\.\d+)?/.test(text))
			errors.push("缺少 BPM 段，例如 1#0.000:4:120");
		if (!/@[OSLRUD]?-?\d/.test(text) && !/[!?]/.test(text))
			errors.push("没有检测到音符（@O/@S/@L/@R 等）");
		const noteCount = (text.match(/@[OSLRUD]-?\d+(\.\d+)?/gi) || []).length;
		const skillCount = (text.match(/@S-?\d+/gi) || []).length;
		if (skillCount > 5) errors.push("技能键不能超过 5 个（当前 " + skillCount + "）");
		return { ok: errors.length === 0, errors, noteCount, skillCount };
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

	async function startPlayFlow() {
		if (!selectedSong || !selectedDiff) return;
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
			const chartText = customChartText || (await fetchChartText(selectedDiff.chart));
			const check = compileCheck(chartText);
			if (!check.ok) throw new Error(check.errors.join("\n"));

			await new Promise((r) => setTimeout(r, 900));

			window.jQuery("#chart").val(chartText).trigger("change");
			window.jQuery("#chart_diff").val(DIFF_INDEX[selectedDiff.diff] ?? 3).trigger("change");
			window.jQuery("#chart_lvl").val(selectedDiff.level).trigger("input");

			await setupAudioSource(selectedSong, chartText);

			hide(loading);
			// 不再自动开打：先出设置页，调完再点「关闭并播放」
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
		// classic script 顶层 let 不在 window 上，优先词法全局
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

	async function setupAudioSource(song, chartText) {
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
			let vid = song.youtube;
			const m = /v=([A-Za-z0-9_-]{11})/.exec(chartText);
			if (m) vid = m[1];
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
		// chart_only: leave menu for user to attach media
	}

	function returnToLobby() {
		try {
			const vs = window.VideoSource || (typeof VideoSource !== "undefined" ? VideoSource : null);
			if (vs && vs.player) vs.player.stopVideo();
		} catch (e) {}
		window.__lobbySettingsOnly = false;
		window.__lobbyAutoStart = false;
		window.jQuery("#menu").hide();
		document.body.classList.remove("lobby-settings-open");
		hide($("#guide_panel"));
		hide($("#editor_panel"));
		hide($("#loading_screen"));
		show($("#lobby"));
		document.body.classList.add("lobby-open");
		const closeBtn = document.getElementById("close_menu");
		if (closeBtn && closeBtn.dataset.playLabel) {
			closeBtn.textContent = closeBtn.dataset.playLabel;
			delete closeBtn.dataset.playLabel;
		}
	}

	function bindEditor() {
		$("#btn_editor_close").onclick = () => {
			hide($("#editor_panel"));
			show($("#lobby"));
			document.body.classList.add("lobby-open");
		};
		$("#btn_editor_back").onclick = () => {
			hide($("#editor_panel"));
			show($("#lobby"));
			document.body.classList.add("lobby-open");
		};
		$("#btn_editor_check").onclick = () => {
			const r = compileCheck($("#editor_textarea").value);
			const status = $("#editor_status");
			if (r.ok) {
				status.className = "ok";
				status.textContent = `编译通过：约 ${r.noteCount} 个音符，技能键 ${r.skillCount}/5`;
			} else {
				status.className = "err";
				status.textContent = "编译失败：\n" + r.errors.join("；");
			}
		};
		$("#btn_editor_download").onclick = () => {
			const blob = new Blob([$("#editor_textarea").value], { type: "text/plain;charset=utf-8" });
			const a = document.createElement("a");
			a.href = URL.createObjectURL(blob);
			a.download = (selectedSong ? selectedSong.id : "chart") + ".txt";
			a.click();
			URL.revokeObjectURL(a.href);
		};
		$("#btn_editor_play").onclick = () => {
			customChartText = $("#editor_textarea").value;
			const r = compileCheck(customChartText);
			if (!r.ok) {
				$("#editor_status").className = "err";
				$("#editor_status").textContent = "编译失败：\n" + r.errors.join("；");
				return;
			}
			hide($("#editor_panel"));
			// infer diff/level from text
			const m = /((EASY)|(NORMAL)|(HARD)|(EXPERT)|(SPECIAL))_LEVEL_(\d+)(\+)?/i.exec(customChartText);
			if (m) {
				selectedDiff = {
					diff: (m[2] || m[3] || m[4] || m[5] || m[6] || "EXPERT").toUpperCase(),
					level: +m[7] + (m[8] ? 0.5 : 0),
					chart: selectedDiff ? selectedDiff.chart : "charts/user/custom.txt"
				};
			}
			startPlayFlow();
		};
		$("#btn_open_editor").onclick = () => {
			if (!selectedSong) {
				selectedSong = library.songs[0];
				selectedDiff = selectedSong.diffs[0];
			}
			document.body.classList.remove("lobby-open");
			openEditorForSelected();
		};
		$("#btn_open_guide").onclick = () => {
			hide($("#editor_panel"));
			hide($("#lobby"));
			document.body.classList.remove("lobby-open");
			show($("#guide_panel"));
		};
		$("#btn_guide_close").onclick = () => {
			hide($("#guide_panel"));
			show($("#lobby"));
			document.body.classList.add("lobby-open");
		};
		$("#btn_guide_back").onclick = () => {
			hide($("#guide_panel"));
			show($("#lobby"));
			document.body.classList.add("lobby-open");
		};
		$("#btn_open_settings").onclick = () => {
			window.__lobbySettingsOnly = true;
			window.__lobbyAutoStart = false;
			// 保持大厅可见，设置以弹窗叠在主页上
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
	}

	document.addEventListener("DOMContentLoaded", function () {
		document.body.classList.add("lobby-open");
		bindEditor();
		loadLibrary().catch((e) => alert("曲库加载失败：" + e));
	});
})();
