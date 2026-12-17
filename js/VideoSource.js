function _local(tag) {
	let loading = false, wasPlaying = false, suppressAlert = false;
	let loadedFile = "";
	let playerDOM = document.getElementById(tag);
	let player = {
		getCurrentTime() {
			return playerDOM.currentTime || 0;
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
			try {
				playerDOM.pause();
			} catch (e) {}
		},
		seekTo(time) {
			try {
				const t = Math.max(0, +time || 0);
				playerDOM.currentTime = t;
				// 部分浏览器 seek 异步，下一帧再钉一次减少起播偏移
				requestAnimationFrame(function () {
					try {
						if (Math.abs((playerDOM.currentTime || 0) - t) > 0.05)
							playerDOM.currentTime = t;
					} catch (e2) {}
				});
			} catch (e) {}
		},
		playVideo() {
			const p = playerDOM.play();
			if (p && p.catch) p.catch(function () {});
			wasPlaying = true;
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
	// 缓冲等待时画面可能冻住；恢复后确保主循环还在（否则音符会按已走过的音频时间「飞」）
	playerDOM.addEventListener("playing", function () {
		wasPlaying = true;
		if (typeof mainLoop === "function") {
			try { mainLoop(); } catch (e) {}
		}
	});
	playerDOM.addEventListener("waiting", function () {
		// 仅标记；主循环仍用 currentTime，音频停则谱面停，不会脱同步
	});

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
