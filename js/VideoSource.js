/** HTMLMediaElement.currentTime 通常超前于扬声器实际发声；官服用 DSP 时钟，网页必须补偿 */
function estimateAudioOutputLatencySec() {
	if (typeof window.__audioOutputLatency === "number" && isFinite(window.__audioOutputLatency))
		return Math.max(0, Math.min(0.2, window.__audioOutputLatency));
	try {
		const AC = window.AudioContext || window.webkitAudioContext;
		if (!AC) return 0.04;
		if (!estimateAudioOutputLatencySec._ctx) estimateAudioOutputLatencySec._ctx = new AC();
		const ctx = estimateAudioOutputLatencySec._ctx;
		const sum = (ctx.baseLatency || 0) + (ctx.outputLatency || 0);
		if (sum >= 0.008) return Math.min(0.12, sum);
	} catch (e) {}
	return 0.04;
}
window.estimateAudioOutputLatencySec = estimateAudioOutputLatencySec;

function _local(tag) {
	let loading = false, wasPlaying = false, suppressAlert = false;
	let loadedFile = "";
	let playerDOM = document.getElementById(tag);
	/** 软时钟：用 performance.now 在 currentTime 采样之间外推，减轻步进抖动 */
	let anchorMedia = 0;
	let anchorPerf = 0;
	let anchorValid = false;

	function reanchor() {
		anchorMedia = playerDOM.currentTime || 0;
		anchorPerf = performance.now() / 1000;
		anchorValid = true;
	}

	function heardTime() {
		const raw = playerDOM.currentTime || 0;
		const perf = performance.now() / 1000;
		let media = raw;
		if (!playerDOM.paused && anchorValid) {
			const extrapolated = anchorMedia + (perf - anchorPerf);
			// 漂移过大则重新锚定
			if (Math.abs(extrapolated - raw) > 0.08) reanchor();
			else media = extrapolated;
		} else {
			media = raw;
		}
		const lat = estimateAudioOutputLatencySec();
		return Math.max(0, media - lat);
	}

	playerDOM.addEventListener("playing", reanchor);
	playerDOM.addEventListener("seeked", reanchor);
	playerDOM.addEventListener("timeupdate", function () {
		if (!playerDOM.paused) reanchor();
	});

	let player = {
		getCurrentTime() {
			return heardTime();
		},
		/** 未补偿的原始 playhead，调试用 */
		getRawCurrentTime() {
			return playerDOM.currentTime || 0;
		},
		getOutputLatency() {
			return estimateAudioOutputLatencySec();
		},
		getDuration() {
			const d = playerDOM.duration;
			return d && isFinite(d) ? d : 0;
		},
		setVolume(v) {
			playerDOM.volume = Math.max(0, Math.min(1, v / 100));
		},
		stopVideo() {
			wasPlaying = false;
			anchorValid = false;
			try {
				playerDOM.pause();
			} catch (e) {}
		},
		seekTo(time) {
			try {
				const t = Math.max(0, +time || 0);
				playerDOM.currentTime = t;
				reanchor();
				// 部分浏览器 seek 异步，下一帧再钉一次减少起播偏移
				requestAnimationFrame(function () {
					try {
						if (Math.abs((playerDOM.currentTime || 0) - t) > 0.05)
							playerDOM.currentTime = t;
						reanchor();
					} catch (e2) {}
				});
			} catch (e) {}
		},
		playVideo() {
			const p = playerDOM.play();
			if (p && p.catch) p.catch(function () {});
			wasPlaying = true;
			reanchor();
			if (typeof mainLoop === "function") mainLoop();
		}
	};

	playerDOM.oncanplaythrough = function () {
		if (loading) {
			notifyLoad(suppressAlert ? "" : "LOAD_SUCCESS");
			loading = false;
			suppressAlert = false;
			if (window.__lobbyAutoStart) {
				window.__lobbyAutoStart = false;
				$("#close_menu").trigger("click");
			}
		} else if (wasPlaying) {
			playerDOM.play();
			mainLoop();
		}
	};
	playerDOM.onerror = function () {
		notifyLoad(suppressAlert ? "" : "LOAD_FAILED");
		loading = false;
		suppressAlert = false;
	};
	playerDOM.onended = function () {
		stopLoop(false);
	};
	// 不在 onpause 停主循环：校准 AudioContext / 浏览器卡顿都可能误触发 pause，导致「突然没音乐」

	return {
		get player() {
			return player;
		},
		loadSource(src, opts) {
			opts = opts || {};
			suppressAlert = !!opts.silent;
			if (loadedFile && loadedFile.indexOf("blob:") === 0 && src !== loadedFile)
				URL.revokeObjectURL(loadedFile);
			loading = true;
			wasPlaying = false;
			playerDOM.pause();
			$("source", playerDOM).attr("src", (loadedFile = src));
			playerDOM.load();
		}
	};
}

function notifyLoad(key) {
	if (!key) return;
	try {
		const lang = document.documentElement.lang || "zh-Hans";
		const msg = (window.Globals && Globals.getTranslation(key, lang)) || "";
		if (msg) alert(msg);
	} catch (e) {}
}

let VideoSource = null;
let YouTubeVideoSource = null;
let LocalVideoSource = _local("local_video");
let LocalAudioSource = _local("local_audio");
// expose for lobby.js (top-level let is not on window.*)
window.LocalVideoSource = LocalVideoSource;
window.LocalAudioSource = LocalAudioSource;
window.VideoSource = VideoSource;

function onYouTubeIframeAPIReady() {
	YouTubeVideoSource = window.YouTubeVideoSource = (function () {
		let initialized = false, loading = false, wasPlaying = false, suppressAlert = false;
		let ytPlayer = new YT.Player("yt", {
			height: "1024",
			width: "576",
			videoId: "",
			events: {
				onReady(e) {
					initialized = true;
					ytPlayer.setVolume(100);
				},
				onStateChange(e) {
					if (e.data == 5) {
						if (loading) {
							notifyLoad(suppressAlert ? "" : "LOAD_SUCCESS");
							loading = false;
							suppressAlert = false;
							if (window.__lobbyAutoStart) {
								window.__lobbyAutoStart = false;
								$("#close_menu").trigger("click");
							}
						} else if (wasPlaying)
							stopLoop(false);

						wasPlaying = false;
					} else if (e.data == 1) {
						wasPlaying = true;
						mainLoop();
					} else if (e.data == 0)
						stopLoop(false);
				},
				onError(e) {
					// 初始化空播放器也会报错，未真正 loadSource 时不要弹窗
					if (initialized && loading && !suppressAlert)
						notifyLoad("LOAD_FAILED");
					loading = false;
					suppressAlert = false;
				}
			},
			playerVars: {
				autoplay: 0,
				controls: 0,
				disablekb: 1,
				rel: 0,
				playsinline: 1
			}
		});

		return {
			get player() {
				return ytPlayer;
			},
			loadSource(videoId, opts) {
				opts = opts || {};
				suppressAlert = !!opts.silent;
				wasPlaying = false;
				loading = true;
				ytPlayer.cueVideoById(videoId, 0);
			}
		};
	})();
	if (VideoSource == null)
		VideoSource = window.VideoSource = YouTubeVideoSource;
}
