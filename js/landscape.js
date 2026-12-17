/**
 * 手机/平板强制横屏：竖屏时全屏遮罩；有 Orientation API 时尝试 lock。
 * 桌面宽屏不拦截。
 */
(function () {
	function isMobileLike() {
		try {
			if (window.matchMedia("(pointer: coarse)").matches) return true;
			if (navigator.maxTouchPoints > 1) return true;
			if (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "")) return true;
		} catch (e) {}
		return false;
	}

	function isPortrait() {
		try {
			if (window.matchMedia("(orientation: portrait)").matches) return true;
		} catch (e) {}
		return window.innerHeight > window.innerWidth;
	}

	function shouldBlock() {
		return isMobileLike() && isPortrait();
	}

	function syncGate() {
		const gate = document.getElementById("rotate_gate");
		const block = shouldBlock();
		document.body.classList.toggle("portrait-blocked", block);
		if (gate) {
			gate.hidden = !block;
			gate.setAttribute("aria-hidden", block ? "false" : "true");
		}
		if (!block) tryLockLandscape();
	}

	function tryLockLandscape() {
		if (!isMobileLike()) return Promise.resolve(false);
		try {
			const o = screen.orientation || screen.mozOrientation || screen.msOrientation;
			if (o && typeof o.lock === "function") {
				return o.lock("landscape").then(
					function () {
						return true;
					},
					function () {
						return false;
					}
				);
			}
		} catch (e) {}
		return Promise.resolve(false);
	}

	window.tryLockLandscape = tryLockLandscape;
	window.syncLandscapeGate = syncGate;

	function bind() {
		syncGate();
		window.addEventListener("resize", syncGate, { passive: true });
		window.addEventListener("orientationchange", function () {
			setTimeout(syncGate, 50);
			setTimeout(syncGate, 300);
		});
		document.addEventListener(
			"fullscreenchange",
			function () {
				if (document.fullscreenElement) tryLockLandscape();
				syncGate();
			},
			false
		);
		document.addEventListener(
			"webkitfullscreenchange",
			function () {
				tryLockLandscape();
				syncGate();
			},
			false
		);
		// 手势后更容易锁方向（部分浏览器要求）
		document.addEventListener(
			"pointerdown",
			function () {
				tryLockLandscape();
			},
			{ passive: true, once: false }
		);
	}

	if (document.readyState === "loading")
		document.addEventListener("DOMContentLoaded", bind);
	else bind();
})();
