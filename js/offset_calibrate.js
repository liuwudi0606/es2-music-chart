/**
 * 打击延迟校准（对齐 ESM 谱面编辑器流程）：
 * 可调 BPM、预备拍、圆点进度、中位偏差 → 写入 #offset。
 * 引擎：nowTime = audio + offset；听感偏晚时写入负 offset。
 */
(function (global) {
	const LEAD = 3;
	const TOTAL = 8;
	const ACCEPT = 0.3;

	let ctx = null;
	let open = false;
	let running = false;
	let expected = [];
	let taps = [];
	let raf = 0;
	let endTimer = 0;

	const ui = {};

	function $(id) {
		return document.getElementById(id);
	}

	function ensureUi() {
		ui.modal = $("offset_cal_modal");
		ui.hint = $("offset_cal_hint");
		ui.phase = $("offset_cal_phase");
		ui.bpm = $("offset_cal_bpm");
		ui.dots = $("offset_cal_dots");
		ui.tap = $("offset_cal_tap");
		ui.result = $("offset_cal_result");
		ui.start = $("offset_cal_start");
		ui.apply = $("offset_cal_apply");
		ui.close = $("offset_cal_close");
		ui.openBtn = $("offset_calibrate");
	}

	function getCtx() {
		const AC = window.AudioContext || window.webkitAudioContext;
		if (!AC) throw new Error("不支持 AudioContext");
		if (!ctx) ctx = new AC();
		return ctx;
	}

	function beep(when) {
		const ac = getCtx();
		const osc = ac.createOscillator();
		const g = ac.createGain();
		osc.type = "square";
		osc.frequency.value = 880;
		g.gain.setValueAtTime(0.0001, when);
		g.gain.exponentialRampToValueAtTime(0.22, when + 0.005);
		g.gain.exponentialRampToValueAtTime(0.0001, when + 0.06);
		osc.connect(g);
		g.connect(ac.destination);
		osc.start(when);
		osc.stop(when + 0.07);
	}

	function median(a) {
		const s = a.slice().sort((x, y) => x - y);
		const m = s.length >> 1;
		return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
	}

	function paintDots() {
		if (!ui.dots) return;
		ui.dots.innerHTML = "";
		for (let i = 0; i < TOTAL; i++) {
			const d = document.createElement("i");
			if (taps.some((t) => t.idx === i)) d.className = "on";
			ui.dots.appendChild(d);
		}
	}

	function stop() {
		running = false;
		if (raf) cancelAnimationFrame(raf);
		raf = 0;
		if (endTimer) clearTimeout(endTimer);
		endTimer = 0;
		if (ui.tap) ui.tap.classList.remove("hot", "flash");
		if (ui.start) {
			ui.start.disabled = false;
			ui.start.textContent = "▶ 重新开始";
		}
	}

	function openModal() {
		ensureUi();
		open = true;
		if (ui.modal) ui.modal.classList.remove("hidden");
		if (ui.result) ui.result.textContent = "";
		if (ui.phase) ui.phase.textContent = "";
		if (ui.apply) {
			ui.apply.disabled = true;
			ui.apply.removeAttribute("data-ms");
		}
		if (ui.hint)
			ui.hint.textContent = "点开始后听节拍；预备拍过后，跟着响声敲空格或点下方区域。";
		taps = [];
		paintDots();
		stop();
	}

	function closeModal() {
		stop();
		open = false;
		if (ui.modal) ui.modal.classList.add("hidden");
	}

	async function start() {
		ensureUi();
		try {
			const ac = getCtx();
			if (ac.state === "suspended") await ac.resume();
		} catch (e) {
			if (ui.result) ui.result.textContent = String(e.message || e);
			return;
		}
		stop();
		const bpm = Math.max(40, Math.min(240, +(ui.bpm && ui.bpm.value) || 120));
		const period = 60 / bpm;
		const t0 = getCtx().currentTime + 0.8;
		taps = [];
		expected = [];
		for (let i = 0; i < LEAD + TOTAL; i++) {
			const when = t0 + i * period;
			expected.push({ when, scored: i >= LEAD, idx: i - LEAD });
			beep(when);
		}
		running = true;
		paintDots();
		if (ui.tap) ui.tap.classList.add("hot");
		if (ui.start) {
			ui.start.disabled = true;
			ui.start.textContent = "校准中…";
		}
		const loop = () => {
			if (!running) return;
			const now = getCtx().currentTime;
			const first = expected[LEAD];
			if (ui.phase) {
				ui.phase.textContent =
					first && now < first.when - 0.05
						? "预备… 听到节拍后开始敲"
						: "跟着节拍敲（已记录 " + taps.length + "/" + TOTAL + "）";
			}
			let near = false;
			for (const e of expected) if (Math.abs(now - e.when) < 0.055) near = true;
			if (ui.tap) ui.tap.classList.toggle("flash", near);
			raf = requestAnimationFrame(loop);
		};
		raf = requestAnimationFrame(loop);
		endTimer = setTimeout(() => {
			if (!running) return;
			if (taps.length < 4) {
				if (ui.result) ui.result.textContent = "敲击次数不足（" + taps.length + "/" + TOTAL + "），请重试";
				stop();
			} else finish();
		}, (LEAD + TOTAL) * period * 1000 + 2000);
	}

	function tapNow() {
		if (!running) return;
		const now = getCtx().currentTime;
		let best = null;
		let bd = 1e9;
		for (const e of expected) {
			if (!e.scored) continue;
			const d = Math.abs(now - e.when);
			if (d < bd) {
				bd = d;
				best = e;
			}
		}
		if (!best || bd > ACCEPT) return;
		if (taps.some((t) => t.idx === best.idx)) return;
		taps.push({ idx: best.idx, delta: (now - best.when) * 1000 });
		paintDots();
		if (taps.length >= TOTAL) finish();
	}

	function finish() {
		if (!running) return;
		stop();
		const ds = taps.map((t) => t.delta).filter((d) => Math.abs(d) <= 250);
		if (ds.length < 3) {
			if (ui.result) ui.result.textContent = "有效数据太少，请重试";
			return;
		}
		const med = Math.round(median(ds));
		const spread = Math.round(Math.max.apply(null, ds) - Math.min.apply(null, ds));
		if (ui.result)
			ui.result.textContent =
				"测得偏差 " + (med > 0 ? "+" : "") + med + " ms（" + ds.length + " 次，波动 " + spread + " ms）";
		// 听感偏晚(正 delta) → 谱面延迟用负值补偿
		const applyMs = Math.max(-3000, Math.min(3000, -med));
		if (ui.apply) {
			ui.apply.disabled = false;
			ui.apply.setAttribute("data-ms", String(applyMs));
			ui.apply.textContent = "应用建议 " + (applyMs / 1000).toFixed(2) + "s";
		}
		if (ui.hint) ui.hint.textContent = "可应用建议值，进 Live 后再微调滑条。";
		if (spread > 120 && ui.phase) ui.phase.textContent = "波动偏大，建议再测一次";
	}

	function applySuggested() {
		const raw = parseInt((ui.apply && ui.apply.getAttribute("data-ms")) || "0", 10) || 0;
		const sec = Math.max(-3, Math.min(3, Math.round(raw) / 1000));
		const el = $("offset");
		if (!el) return;
		el.value = String(sec);
		window.localStorage.setItem("offset", el.value);
		if (window.jQuery) window.jQuery(el).trigger("input");
		else el.dispatchEvent(new Event("input", { bubbles: true }));
		closeModal();
	}

	function bind() {
		ensureUi();
		if (ui.openBtn) ui.openBtn.addEventListener("click", openModal);
		if (ui.close) ui.close.addEventListener("click", closeModal);
		if (ui.start) ui.start.addEventListener("click", () => start());
		if (ui.apply) ui.apply.addEventListener("click", applySuggested);
		if (ui.tap) {
			ui.tap.addEventListener("pointerdown", (e) => {
				e.preventDefault();
				if (!running) start();
				else tapNow();
			});
		}
		if (ui.modal) {
			ui.modal.addEventListener("click", (e) => {
				if (e.target === ui.modal) closeModal();
			});
		}
		document.addEventListener(
			"keydown",
			(e) => {
				if (!open) return;
				if (e.code === "Escape") {
					e.preventDefault();
					closeModal();
					return;
				}
				if (e.code === "Space" || e.code === "KeyJ" || e.code === "KeyF") {
					e.preventDefault();
					if (!running) start();
					else tapNow();
				}
			},
			true
		);
	}

	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
	else bind();

	global.OffsetCalibrate = { open: openModal, close: closeModal };
})(window);
