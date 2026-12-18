/**
 * 官方对齐的判定窗口（秒，半窗）。
 *
 * Amazing ±33ms：Happy Elements 工程文公开值（约 60fps×4 帧）。
 * Perfect/Great/Good/Bad：在 esmchartplayer 成套窗口上插入 Amazing 后保留外沿，
 * 官方 DefaultNoteJudgeTime* 静态 float 未落盘前以此为可玩近似。
 * AutoJudgeOffset = 1/120s（Il2Cpp Continuous/Flick NoteObject 常量）。
 *
 * NoteResultType（官方）：Miss=1 Bad=2 Good=3 Great=4 Perfect=5 Amazing=6
 * 本播放器 addScore 码：0=Miss 1=Bad 2=Good 3=Great 4=Perfect 5=Amazing
 */
(function (global) {
	const AUTO_JUDGE_OFFSET = 0.008333334;

	const TAP = {
		amazing: 0.033,
		perfect: 0.05,
		great: 0.085,
		good: 0.12,
		bad: 0.17
	};

	/** Flick：早判外沿对齐 TAP.bad（±170ms），避免高难 16 分连续滑键跨拍提前吃成 FAST BAD 断连 */
	const FLICK = {
		amazing: 0.033,
		perfectEarly: 0.075,
		perfectLate: 0.075,
		greatEarly: 0.11,
		greatLate: 0.11,
		goodEarly: 0.14,
		goodLate: 0.155,
		badEarly: 0.17
	};

	function fsOf(timeDiff) {
		if (timeDiff === 0) return "";
		return timeDiff > 0 ? "SLOW" : "FAST";
	}

	/**
	 * @param {number} timeDiff
	 * @param {{ allowAmazing?: boolean }} [opts] Amazing 仅 Special/极难；其它难度封顶 Perfect
	 * @returns {{ judgment: number, fs: string } | null} null = 窗外未命中
	 */
	function gradeTap(timeDiff, opts) {
		const allowAmazing = !!(opts && opts.allowAmazing);
		const a = Math.abs(timeDiff);
		if (allowAmazing && a <= TAP.amazing) return { judgment: 5, fs: "" };
		if (a <= TAP.perfect) return { judgment: 4, fs: "" };
		if (a <= TAP.great) return { judgment: 3, fs: fsOf(timeDiff) };
		if (a <= TAP.good) return { judgment: 2, fs: fsOf(timeDiff) };
		if (a <= TAP.bad) return { judgment: 1, fs: fsOf(timeDiff) };
		return null;
	}

	function gradeFlick(timeDiff, opts) {
		const allowAmazing = !!(opts && opts.allowAmazing);
		if (timeDiff < -FLICK.badEarly) return null;
		if (timeDiff < -FLICK.goodEarly) return { judgment: 1, fs: "FAST" };
		if (timeDiff < -FLICK.greatEarly) return { judgment: 2, fs: "FAST" };
		if (timeDiff < -FLICK.perfectEarly) return { judgment: 3, fs: "FAST" };
		if (timeDiff < -FLICK.amazing) return { judgment: 4, fs: "" };
		if (timeDiff <= FLICK.amazing)
			return allowAmazing ? { judgment: 5, fs: "" } : { judgment: 4, fs: "" };
		if (timeDiff <= FLICK.perfectLate) return { judgment: 4, fs: "" };
		if (timeDiff <= FLICK.greatLate) return { judgment: 3, fs: "SLOW" };
		if (timeDiff <= FLICK.goodLate) return { judgment: 2, fs: "SLOW" };
		if (timeDiff <= FLICK.goodLate + 0.045) return { judgment: 1, fs: "SLOW" };
		return null;
	}

	function missAfterSec() {
		return TAP.bad;
	}

	function chartNow(audioSec, userOffset, songOffset) {
		return (+audioSec || 0) + (+userOffset || 0) + (+songOffset || 0);
	}

	global.OfficialJudge = {
		AUTO_JUDGE_OFFSET,
		TAP,
		FLICK,
		gradeTap,
		gradeFlick,
		missAfterSec,
		chartNow
	};
})(window);
