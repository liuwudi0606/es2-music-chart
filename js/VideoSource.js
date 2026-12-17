function _local(tag) {
	let loading = false, wasPlaying = false, suppressAlert = false;
	let loadedFile = "";
	let playerDOM = document.getElementById(tag);
	let player = {
		getCurrentTime() {
			return playerDOM.currentTime || 0;
		},
		setVolume(v) {
			playerDOM.volume = Math.max(0, Math.min(1, v / 100));
		},
		stopVideo() {
			playerDOM.pause();
		},
		seekTo(time) {
			try {
				playerDOM.currentTime = Math.max(0, +time || 0);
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
			if (!suppressAlert)
				alert(Globals.getTranslation("LOAD_SUCCESS", document.documentElement.lang));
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
		if (!suppressAlert)
			alert(Globals.getTranslation("LOAD_FAILED", document.documentElement.lang));
		loading = false;
		suppressAlert = false;
	};
	playerDOM.onended = playerDOM.onpause = function () {
		if (playerDOM.paused && !playerDOM.ended) return;
		stopLoop(false);
	};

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
							if (!suppressAlert)
								alert(Globals.getTranslation("LOAD_SUCCESS", document.documentElement.lang));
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
					if (initialized && !suppressAlert)
						alert(Globals.getTranslation("LOAD_FAILED", document.documentElement.lang));
					loading = false;
					suppressAlert = false;
				}
			},
			playerVars: {
				autoplay: 0,
				controls: 0,
				disablekb: 1,
				rel: 0,
				playsinline: 1,
				listType: "playlist",
				playlist: ""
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
