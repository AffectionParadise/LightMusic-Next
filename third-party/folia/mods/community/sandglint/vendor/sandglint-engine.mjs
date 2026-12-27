// \0rolldown/runtime.js
var __defProp = Object.defineProperty;
var __esmMin = (fn, res, err) => () => {
	if (err) throw err[0];
	try {
		return fn && (res = fn(fn = 0)), res;
	} catch (e) {
		throw err = [e], e;
	}
};
var __exportAll = (all, flags) => {
	let target = Object.setPrototypeOf({}, null);
	for (var name in all) __defProp(target, name, {
		get: all[name],
		enumerable: true
	});
	if (!(flags & 1)) __defProp(target, Symbol.toStringTag, { value: "Module" });
	return flags & 2 ? target : Object.preventExtensions(target);
};
// src/ui/sandglint/settings.ts
function read() {
	return { ...defaults };
}
function colors(s, cover) {
	const auto = s.followCover && cover ? [.../* @__PURE__ */ new Set([cover.dominant, ...cover.palette])].filter((x) => /^#[a-f\d]{6}$/i.test(x)) : [];
	const swatches = auto.length ? auto : palettes[s.palette].slice(1);
	const result = /* @__PURE__ */ new Float32Array(15);
	for (let i = 0; i < 5; i++) {
		const n = parseInt(swatches[i % swatches.length].slice(1), 16);
		const rgb = [
			n >> 16,
			n >> 8 & 255,
			n & 255
		];
		const hi = Math.max(...rgb);
		result.set(rgb.map((c) => auto.length ? 1 - (hi - c) / Math.max(hi, 42) : c / 255), 3 * i);
	}
	const toRgb = (hex) => {
		const n = parseInt(hex.slice(1), 16);
		return [
			n >> 16,
			n >> 8 & 255,
			n & 255
		];
	};
	const mix = (a, b, t) => {
		const [ar, ag, ab] = toRgb(a), [br, bg, bb] = toRgb(b);
		return new Float32Array([
			(ar + (br - ar) * t) / 255,
			(ag + (bg - ag) * t) / 255,
			(ab + (bb - ab) * t) / 255
		]);
	};
	return {
		rgb: result,
		ink: mix(swatches[0], "#ffffff", .6),
		accent: mix(swatches[1 % swatches.length], swatches[1 % swatches.length], 0),
		tint: auto.length || s.palette ? s.sceneTint * .01 : 0
	};
}
var storageKey, palettes, choices, sliders, fields, defaults;
var init_settings = __esmMin((() => {
	storageKey = "zilux2.sandglint.settings";
	palettes = [
		[
			"原彩",
			"#ff7511",
			"#1c40ff",
			"#ff2113",
			"#0eff8e",
			"#7513ff"
		],
		[
			"琥珀",
			"#ff9b35",
			"#ffd983",
			"#ff6740",
			"#fff3b0",
			"#ffb441"
		],
		[
			"冰川",
			"#7ddaff",
			"#809aff",
			"#77ffe1",
			"#3aa2ff",
			"#bac5ff"
		],
		[
			"霞光",
			"#ff719b",
			"#ffb577",
			"#f192ff",
			"#fd7890",
			"#ff985b"
		],
		[
			"青瓷",
			"#63f9c3",
			"#42bfc7",
			"#91f099",
			"#72effa",
			"#4bae8a"
		],
		[
			"月白",
			"#f1f6ff",
			"#f1f6ff",
			"#f1f6ff",
			"#f1f6ff",
			"#f1f6ff"
		]
	];
	choices = {
		entry: [
			"文字入场",
			0,
			[
				"逐字混合",
				"盖印",
				"侧滑",
				"上浮",
				"弹出",
				"折展",
				"摆入",
				"旋入"
			]
		],
		release: [
			"融化顺序",
			0,
			["逐词融化", "整句融化"]
		],
		sentence: [
			"整句入场",
			1,
			["关闭", "开启"]
		],
		showLyrics: [
			"显示歌词",
			1,
			["关闭", "开启"]
		],
		font: [
			"备用字体",
			0,
			[
				"黑体",
				"宋体",
				"圆体",
				"楷体"
			]
		],
		placement: [
			"排版位置",
			0,
			[
				"错落排列",
				"居中",
				"靠左",
				"靠右"
			]
		],
		followCover: [
			"配色方式",
			0,
			["固定配色", "跟随封面"]
		],
		palette: [
			"色板",
			0,
			palettes.map((p) => p[0])
		],
		flow: [
			"流动方向",
			0,
			[
				"循环变化",
				"上升",
				"横流",
				"下沉",
				"涡流"
			]
		],
		free: [
			"自由视角",
			1,
			["锁定", "开启"]
		],
		cameraMode: [
			"运镜方式",
			1,
			["原有视角", "跟随运镜"]
		],
		quality: [
			"画质",
			1,
			[
				"节能",
				"均衡",
				"精细"
			]
		]
	};
	sliders = {
		motion: [
			"逐字动态",
			100,
			0,
			150,
			5,
			"%"
		],
		fade: [
			"逐字渐显",
			500,
			0,
			800,
			20,
			" ms"
		],
		stretch: [
			"落定拉伸",
			150,
			0,
			150,
			5,
			"%"
		],
		elastic: [
			"弹性大小",
			150,
			0,
			200,
			5,
			"%"
		],
		elasticSoft: [
			"弹性柔和度",
			80,
			0,
			100,
			5,
			"%"
		],
		sentenceTilt: [
			"整句倾角",
			0,
			0,
			45,
			1,
			"°"
		],
		sentenceTime: [
			"整句时长",
			2200,
			800,
			4500,
			100,
			" ms"
		],
		hold: [
			"最短停留",
			1550,
			0,
			3200,
			50,
			" ms"
		],
		dissolve: [
			"融化时长",
			1600,
			400,
			3500,
			50,
			" ms"
		],
		fresh: [
			"融化亮度",
			100,
			0,
			180,
			5,
			"%"
		],
		swirl: [
			"词尾涡流",
			0,
			0,
			200,
			5,
			"%"
		],
		size: [
			"字号",
			94,
			45,
			155,
			1,
			"%"
		],
		weight: [
			"字重",
			700,
			300,
			900,
			100,
			""
		],
		tracking: [
			"字间距",
			4,
			0,
			14,
			1,
			"%"
		],
		spacing: [
			"词间距",
			100,
			30,
			220,
			5,
			"%"
		],
		rows: [
			"行距",
			99,
			85,
			160,
			1,
			"%"
		],
		width: [
			"每行宽度",
			79,
			40,
			93,
			1,
			"%"
		],
		height: [
			"纵向位置",
			46,
			18,
			78,
			1,
			"%"
		],
		shadow: [
			"文字阴影",
			18,
			0,
			100,
			2,
			"%"
		],
		bevel: [
			"笔画立体感",
			30,
			0,
			100,
			5,
			"%"
		],
		tint: [
			"文字色彩",
			34,
			0,
			100,
			2,
			"%"
		],
		sceneTint: [
			"背景染色",
			65,
			0,
			100,
			5,
			"%"
		],
		light: [
			"背景亮度",
			90,
			20,
			160,
			5,
			"%"
		],
		speed: [
			"流速",
			100,
			0,
			180,
			5,
			"%"
		],
		persistence: [
			"颜料留存",
			45,
			5,
			100,
			5,
			" 秒"
		],
		ink: [
			"底色补充",
			100,
			0,
			180,
			5,
			"%"
		],
		flakes: [
			"微片大小",
			85,
			40,
			170,
			5,
			"%"
		],
		sparkle: [
			"闪烁强度",
			35,
			-150,
			150,
			5,
			"%"
		],
		bloom: [
			"辉光",
			90,
			0,
			180,
			5,
			"%"
		],
		grain: [
			"胶片颗粒",
			55,
			0,
			150,
			5,
			"%"
		],
		yaw: [
			"水平旋转",
			-1,
			-180,
			180,
			1,
			"°"
		],
		tilt: [
			"俯视角度",
			88,
			27,
			88,
			1,
			"°"
		],
		zoom: [
			"缩放",
			100,
			50,
			260,
			1,
			"%"
		],
		panX: [
			"横向平移",
			0,
			-300,
			300,
			1,
			"%"
		],
		panY: [
			"纵向平移",
			0,
			-300,
			300,
			1,
			"%"
		],
		sensitivity: [
			"操作灵敏度",
			100,
			20,
			200,
			5,
			"%"
		],
		camFollow: [
			"跟随镜头",
			150,
			0,
			150,
			5,
			"%"
		],
		camSwing: [
			"环绕摆动",
			8,
			0,
			25,
			.5,
			"°"
		],
		camNod: [
			"俯仰呼吸",
			4,
			0,
			18,
			.5,
			"°"
		],
		camRoll: [
			"镜头倾斜",
			2.5,
			0,
			10,
			.5,
			"°"
		],
		camSwell: [
			"句内推近",
			7,
			0,
			15,
			.5,
			"%"
		],
		camRelax: [
			"间奏拉远",
			6,
			0,
			15,
			.5,
			"%"
		],
		camOverlap: [
			"镜头错帧",
			800,
			0,
			2e3,
			50,
			" ms"
		],
		camKick: [
			"换句冲击",
			45,
			0,
			120,
			5,
			"%"
		],
		camSoft: [
			"运镜柔和",
			56,
			10,
			150,
			2,
			"%"
		],
		camHandheld: [
			"手持呼吸",
			50,
			0,
			150,
			5,
			"%"
		],
		focus: [
			"对焦偏移",
			0,
			-100,
			100,
			1,
			"%"
		],
		aperture: [
			"景深虚化",
			80,
			0,
			180,
			5,
			"%"
		]
	};
	fields = {
		...sliders,
		...choices
	};
	defaults = Object.fromEntries(Object.entries(fields).map(([key, row]) => [key, row[1]]));
}));
// src/ui/sandglint/camera.ts
function camera(p) {
	const yaw = p.yaw * radians - .5787, tilt = p.tilt * radians;
	const sy = Math.sin(yaw), cy = Math.cos(yaw), st = Math.sin(tilt), ct = Math.cos(tilt);
	const distance = 212.9 / p.zoom;
	const center = [
		.24 + p.panX * .0083682 - p.panY * .0054686,
		.04,
		-.55 + p.panX * .0054745 + p.panY * .0083723
	];
	const forward = [
		ct * sy,
		-st,
		ct * cy
	], right = [
		cy,
		0,
		-sy
	], up = [
		st * sy,
		ct,
		st * cy
	];
	const roll = (p.roll ?? 0) * radians;
	if (roll) {
		const sr = Math.sin(roll), cr = Math.cos(roll);
		for (let i = 0; i < 3; i++) {
			const r = right[i], u = up[i];
			right[i] = r * cr + u * sr;
			up[i] = u * cr - r * sr;
		}
	}
	return {
		eye: center.map((v, i) => v - distance * forward[i]),
		forward,
		right,
		up,
		distance
	};
}
function sheet(view, x, y) {
	const d = view.forward.map((v, i) => v * 2.41421342 + view.right[i] * x + view.up[i] * y);
	const t = (.04 - view.eye[1]) / d[1];
	return [view.eye[0] + t * d[0], view.eye[2] + t * d[2]];
}
function glyphCamera(s) {
	return camera({
		yaw: s.yaw,
		tilt: s.tilt,
		zoom: s.zoom,
		panX: 0,
		panY: 0,
		roll: 0
	});
}
function createControls(canvas, s, onEdit, onManual, onAutoReset) {
	const goal = pose(s), current = pose(s);
	let moving = false, last = 0, pan = false;
	const pointers = /* @__PURE__ */ new Map();
	const controller = new AbortController();
	const options = { signal: controller.signal };
	function wake() {
		if (!moving) last = performance.now() - 16;
		moving = true;
	}
	function publish() {
		wake();
		if (!onEdit || s.cameraMode === 1) return;
		for (const k of keys) s[k] = Math.round(goal[k]);
		onEdit();
	}
	function point(x, y) {
		const r = canvas.getBoundingClientRect();
		const h = Math.max(1, r.height);
		return sheet(camera(goal), (2 * (x - r.left) - r.width) / h, clamp$2(1 - 2 * (y - r.top) / h, -1, 1));
	}
	function shift(from, to) {
		const x = from[0] - to[0], z = from[1] - to[1];
		goal.panX = clamp$2(goal.panX + 100 * (.83682 * x + .54745 * z), -300, 300);
		goal.panY = clamp$2(goal.panY + 100 * (-.54686 * x + .83723 * z), -300, 300);
	}
	function zoom(x, y, scale) {
		const before = point(x, y);
		goal.zoom = clamp$2(goal.zoom * scale, 50, 260);
		shift(before, point(x, y));
	}
	function cancel() {
		for (const id of pointers.keys()) if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
		pointers.clear();
		moving = false;
	}
	canvas.addEventListener("pointerdown", (e) => {
		if (!s.free || e.button > 2 || pointers.size >= 2) return;
		e.preventDefault();
		canvas.setPointerCapture(e.pointerId);
		if (!pointers.size) pan = e.button !== 0;
		pointers.set(e.pointerId, {
			x: e.clientX,
			y: e.clientY
		});
		onManual?.();
	}, options);
	canvas.addEventListener("pointermove", (e) => {
		const old = pointers.get(e.pointerId);
		if (!old || !s.free) return;
		const x = e.clientX, y = e.clientY, k = s.sensitivity * .01;
		const dx = (x - old.x) * k, dy = (y - old.y) * k;
		if (pointers.size === 2) {
			const other = [...pointers.values()].find((p) => p !== old);
			const dist = (a, b) => Math.max(1, Math.hypot(a - other.x, b - other.y));
			const mx = (x + other.x) / 2, my = (y + other.y) / 2;
			shift(point(mx - dx * .5, my - dy * .5), point(mx, my));
			zoom(mx, my, (dist(x, y) / dist(old.x, old.y)) ** k);
		} else if (pan) shift(point(x - dx, y - dy), point(x, y));
		else {
			goal.yaw = wrap(goal.yaw + dx * .29);
			goal.tilt = clamp$2(goal.tilt + dy * .18, 27, 88);
		}
		old.x = x;
		old.y = y;
		publish();
	}, options);
	for (const type of [
		"pointerup",
		"pointercancel",
		"lostpointercapture"
	]) canvas.addEventListener(type, (e) => pointers.delete(e.pointerId), options);
	canvas.addEventListener("contextmenu", (e) => {
		if (s.free) e.preventDefault();
	}, options);
	canvas.addEventListener("wheel", (e) => {
		if (!s.free || e.ctrlKey) return;
		e.preventDefault();
		onManual?.();
		const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
		zoom(e.clientX, e.clientY, Math.exp(-e.deltaY * unit * .00135 * s.sensitivity * .01));
		publish();
	}, {
		...options,
		passive: false
	});
	canvas.addEventListener("dblclick", (e) => {
		if (!s.free) return;
		e.preventDefault();
		e.stopPropagation();
		if (s.cameraMode === 1) {
			onAutoReset?.();
			return;
		}
		Object.assign(goal, pose(onEdit ? defaults : s));
		publish();
	}, options);
	return {
		needsFrame: () => moving,
		sync() {
			if (!s.free) cancel();
			if (s.cameraMode === 1) return;
			if (keys.some((k) => Math.round(goal[k]) !== s[k])) {
				Object.assign(goal, pose(s));
				wake();
			}
		},
		/** Seed the manual camera from the director's live pose before a gesture. */
		takeover(p) {
			Object.assign(goal, pose(p));
			Object.assign(current, pose(p));
			moving = false;
		},
		/** Pose currently on screen, for handing control back to the director. */
		snapshot() {
			return { ...current };
		},
		interacting: () => pointers.size > 0,
		view(now) {
			if (moving) {
				const k = 1 - Math.exp(-Math.max(0, now - last) * .021);
				last = now;
				moving = false;
				for (const key of channels) {
					const delta = key === "yaw" ? wrap(goal[key] - current[key]) : goal[key] - current[key];
					if (Math.abs(delta) < .004) current[key] = goal[key];
					else {
						current[key] += delta * k;
						moving = true;
					}
				}
			}
			return camera(current);
		},
		cancel,
		dispose() {
			controller.abort();
			cancel();
		}
	};
}
var keys, channels, pose, clamp$2, wrap, radians;
var init_camera = __esmMin((() => {
	init_settings();
	keys = [
		"yaw",
		"tilt",
		"zoom",
		"panX",
		"panY"
	];
	channels = [
		"yaw",
		"tilt",
		"zoom",
		"panX",
		"panY",
		"roll"
	];
	pose = (s) => ({
		yaw: s.yaw,
		tilt: s.tilt,
		zoom: s.zoom,
		panX: s.panX,
		panY: s.panY,
		roll: s.roll ?? 0
	});
	clamp$2 = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
	wrap = (deg) => ((deg + 180) % 360 + 360) % 360 - 180;
	radians = Math.PI / 180;
}));
// src/ui/sandglint/director.ts
init_camera();
var KEYS = [
	"yaw",
	"tilt",
	"zoom",
	"panX",
	"panY",
	"roll"
];
var GAP_SECONDS = 2.4;
var PAN_LIMIT = 170;
var ZOOM_MIN = 35;
var ZOOM_MAX = 300;
var clamp$1 = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
var smooth = (t) => {
	const x = clamp$1(t, 0, 1);
	return x * x * (3 - 2 * x);
};
var smoothDamp = (current, target, velocity, smoothTime, dt) => {
	const omega = 2 / Math.max(1e-4, smoothTime);
	const x = omega * dt;
	const decay = 1 / (1 + x + .48 * x * x + .235 * x * x * x);
	const change = current - target;
	const temp = (velocity + omega * change) * dt;
	return {
		value: target + (change + temp) * decay,
		velocity: (velocity - omega * temp) * decay
	};
};
function blend(a, b, t) {
	const out = {};
	for (const key of KEYS) out[key] = a[key] + (b[key] - a[key]) * t;
	return out;
}
/** Channels for one cue at the lyric clock. */
function aim(focus, clock, s, base, rest) {
	const [wx, wz] = sheet(base, focus.x, focus.y);
	const [cx, cz] = sheet(base, 0, 0);
	const dx = wx - cx;
	const dz = wz - cz;
	const gain = s.camFollow * .01;
	const panX = clamp$1(100 * (.83682 * dx + .54745 * dz), -170, PAN_LIMIT) * gain;
	const panY = clamp$1(100 * (-.54686 * dx + .83723 * dz), -170, PAN_LIMIT) * gain;
	const tail = clamp$1((clock - focus.last) / GAP_SECONDS, 0, 1);
	const relaxed = tail * tail * (3 - 2 * tail);
	const bell = Math.pow(Math.sin(Math.PI * focus.progress), 2);
	const breath = 1 + s.camSwell * .01 * bell - s.camRelax * .01 * relaxed;
	const age = clock - focus.start;
	const env = age >= 0 && age < 2.4 ? Math.exp(-age * 4.2) * Math.sin(age * 13) : 0;
	const kick = s.camKick * .01;
	const dir = focus.index % 2 ? 1 : -1;
	const phase = clock * .42 + (focus.index + 1) * 12.9898;
	const swing = s.camSwing * (.62 * Math.sin(phase + .7) + .38 * Math.sin(phase * .53 + 2.1));
	const nod = s.camNod * (.6 * Math.sin(phase * .87 + 1.9) + .4 * Math.sin(phase * .47 + .4));
	const lean = s.camRoll * (.7 * Math.sin(phase * .71 + 1.2) + .3 * Math.sin(phase * .37 + 2.8));
	return {
		panX: rest.panX + panX,
		panY: rest.panY + panY,
		zoom: clamp$1(rest.zoom * breath * (1 + .055 * kick * env), ZOOM_MIN, ZOOM_MAX),
		yaw: rest.yaw + swing + 1.8 * kick * env * dir,
		tilt: clamp$1(rest.tilt + nod * .6 + .5 * kick * env * dir, 24, 88),
		roll: lean + .8 * kick * env * dir
	};
}
function createDirector() {
	const state = {
		yaw: 0,
		tilt: 0,
		zoom: 0,
		panX: 0,
		panY: 0,
		roll: 0
	};
	const velocity = {
		yaw: 0,
		tilt: 0,
		zoom: 0,
		panX: 0,
		panY: 0,
		roll: 0
	};
	let started = false;
	let moving = false;
	let lastNow = 0;
	let lastPose = null;
	return {
		reset() {
			started = false;
			moving = false;
			lastNow = 0;
			lastPose = null;
		},
		needsFrame: () => moving,
		/** The pose actually on screen, so a manual gesture can start from it without a jump. */
		pose: () => lastPose,
		/**
		* Hand the camera over from a manual gesture: continue smoothly from the
		* pose the user left it in, then glide back to the automatic target.
		*/
		adopt(p, now) {
			state.yaw = p.yaw;
			state.tilt = p.tilt;
			state.zoom = p.zoom;
			state.panX = p.panX;
			state.panY = p.panY;
			state.roll = p.roll ?? 0;
			for (const key of KEYS) velocity[key] = 0;
			started = true;
			moving = false;
			lastNow = now;
			lastPose = {
				...p,
				roll: p.roll ?? 0
			};
		},
		view(now, clock, s, focus, seek) {
			const rest = {
				yaw: s.yaw,
				tilt: s.tilt,
				zoom: s.zoom,
				panX: 0,
				panY: 0,
				roll: 0
			};
			let target;
			if (focus && (focus.current || focus.next)) {
				const base = camera(rest);
				const cur = focus.current ? aim(focus.current, clock, s, base, rest) : null;
				const nxt = focus.next ? aim(focus.next, clock, s, base, rest) : null;
				if (cur && nxt) {
					const overlap = s.camOverlap * .001;
					target = blend(cur, nxt, overlap > 0 ? smooth((clock - (focus.next.start - overlap)) / overlap) : 0);
				} else target = cur ?? nxt;
			} else {
				const phase = clock * .42 + 4.2;
				target = {
					...rest,
					yaw: rest.yaw + s.camSwing * .5 * Math.sin(phase + .7),
					tilt: clamp$1(rest.tilt + s.camNod * .3 * Math.sin(phase * .87 + 1.9), 24, 88),
					roll: s.camRoll * .5 * Math.sin(phase * .71 + 1.2)
				};
			}
			const dt = Math.max(0, Math.min(.1, (now - lastNow) / 1e3));
			lastNow = now;
			if (seek || !started) {
				for (const key of KEYS) {
					state[key] = target[key];
					velocity[key] = 0;
				}
				started = true;
				moving = false;
			} else if (dt > 0) {
				const soft = Math.max(.08, s.camSoft * .01);
				moving = false;
				for (const key of KEYS) {
					const scale = key === "zoom" ? .85 : key === "roll" ? 1.4 : key === "yaw" || key === "tilt" ? 1.15 : 1;
					const result = smoothDamp(state[key], target[key], velocity[key], soft * scale, dt);
					state[key] = result.value;
					velocity[key] = result.velocity;
					const eps = key === "zoom" ? .02 : key === "panX" || key === "panY" ? .2 : .01;
					if (Math.abs(state[key] - target[key]) < eps && Math.abs(velocity[key]) < eps * 4) {
						state[key] = target[key];
						velocity[key] = 0;
					} else moving = true;
				}
			}
			const h = s.camHandheld * .01 * (1 - clamp$1(Math.hypot(velocity.panX, velocity.panY) / 150, 0, 1));
			const pose = {
				yaw: state.yaw + .22 * h * Math.sin(clock * .83),
				tilt: clamp$1(state.tilt + .12 * h * Math.sin(clock * 1.07 + 1.7), 22, 89),
				roll: state.roll + .18 * h * Math.sin(clock * .71 + .6),
				zoom: clamp$1(state.zoom + .35 * h * Math.sin(clock * .61 + .4), 30, 320),
				panX: state.panX + 3.2 * h * Math.sin(clock * .53 + 2.2),
				panY: state.panY + 2.6 * h * Math.sin(clock * .47 + .9)
			};
			lastPose = { ...pose };
			return camera(pose);
		}
	};
}
// src/ui/lyricFont.ts
var listeners = /* @__PURE__ */ new Set();
var hostStack = "";
var normalizeStack = (stack) => String(stack ?? "").trim();
/** 宿主字体栈变化时调用；同一个栈不会重复通知。 */
function setFoliaFontStack(stack) {
	const next = normalizeStack(stack);
	if (next === hostStack) return;
	hostStack = next;
	for (const listener of [...listeners]) try {
		listener(hostStack, {});
	} catch (error) {
		console.warn("[sandglint] lyric font listener failed", error);
	}
}
/**
* 把宿主字体栈放在上游后备字族之前。宿主栈为空时原样返回后备字族。
* 旧签名的 text / mode 参数保留只为让上游调用点不必改动；Folia 不为单个效果或语言另设字体。
*/
function lyricFontStack(fallback, _text, _mode) {
	return hostStack || fallback;
}
/** 订阅字体变化（sandglintStage 用它清空字模并重排）。返回退订函数。 */
function onLyricFont(listener) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}
// src/ui/letterStage/inkMath.ts
var clamp01 = (t) => Math.min(1, Math.max(0, t));
function sample(seed, index, salt = 0) {
	const address = seed + 97 + index * 97 ^ salt;
	return (Math.imul(0x9e3779b1, address) >>> 0) * 2 ** -32;
}
// src/ui/letterStage/motion.ts
var LETTER_ENTRIES = [
	"stamp",
	"slide",
	"lift",
	"pop",
	"fold",
	"swing",
	"spiral"
];
function letterPose(g, phase, strength, extrapolate = false) {
	if (strength === 0 || phase >= 1 && !extrapolate) return {
		x: 0,
		y: 0,
		rotation: 0,
		scaleX: 1,
		scaleY: 1
	};
	const t = extrapolate ? Math.max(0, phase) : clamp01(phase);
	const r = 1 - t;
	const side = g.enterX < 0 ? -1 : 1;
	const size = g.fontSize;
	const arc = 4 * t * r;
	const kick = Math.sin(Math.PI * 2 * t) * r;
	let x = g.enterX * r, y = g.enterY * r;
	let angle = g.enterRotation * r;
	let sx = 1 - (1 - g.enterScale) * r, sy = sx;
	switch (g.enterStyle) {
		case "stamp":
			y *= -.64;
			sx = 1 + .54 * r - .23 * arc;
			sy = 1 + .82 * r - .46 * arc;
			break;
		case "slide":
			x = side * size * (1.08 * r - .32 * arc);
			y *= .18;
			sx = 1 + .45 * r;
			sy = 1 - .25 * r;
			break;
		case "lift":
			y = size * (.92 * r - .34 * arc);
			x *= .4;
			sy = 1 + .34 * r - .14 * arc;
			break;
		case "pop":
			x *= .22;
			y *= .25;
			sx = sy = 1 - .68 * r + .52 * arc;
			break;
		case "fold":
			x *= .35;
			y *= .38;
			sx = 1 - .8 * r + .24 * arc;
			sy = 1 + .46 * r - .23 * arc;
			angle += side * .35 * kick;
			break;
		case "swing":
			angle += side * (1.05 * r - .52 * arc);
			x = side * size * (.74 * r - .36 * arc);
			y = -size * (.65 * r * r + .16 * kick);
			break;
		case "spiral": {
			const turn = side * 2.2 * r;
			const radius = size * .84 * r;
			x = radius * Math.sin(turn);
			y = radius * Math.cos(turn);
			angle += turn;
			sx = sy = 1 - .52 * r + .19 * arc;
			break;
		}
	}
	return {
		x: strength * x,
		y: strength * y,
		rotation: strength * angle,
		scaleX: Math.max(.09, 1 + strength * (sx - 1)),
		scaleY: Math.max(.09, 1 + strength * (sy - 1))
	};
}
// src/ui/letterStage/layout.ts
var glyphEntranceSalt = (line, index) => line * 997 + index * 37 + 7;
var randomGlyphEntryAngle = (seed, salt, magnitude) => (sample(seed, salt, 167) - .5) * 2 * magnitude;
var resolveFlowEntrance = (fontSize, seed, salt, extraRotation = 0, lineRotation = 0) => {
	const baseAngle = Math.PI / 2;
	const baseMagnitude = fontSize * .6;
	const spread = (sample(seed, salt, 149) - .5) * 1.7;
	const magnitude = baseMagnitude * (.55 + sample(seed, salt, 151) * 1.05);
	const angle = baseAngle + spread;
	return {
		enterX: Math.cos(angle) * magnitude,
		enterY: Math.sin(angle) * magnitude,
		enterRotation: (sample(seed, salt, 157) - .5) * .7 + randomGlyphEntryAngle(seed, salt, extraRotation) + lineRotation,
		lineRotation,
		enterScale: .6 + sample(seed, salt, 163) * .3,
		enterStyle: LETTER_ENTRIES[Math.floor(sample(seed, salt, 193) * LETTER_ENTRIES.length) % LETTER_ENTRIES.length]
	};
};
// src/ui/sandglint/arrival.ts
var glyphs = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(void 0, { granularity: "grapheme" }) : null;
function phraseSeed(text, start) {
	let seed = Math.round(start * 1e3);
	for (let i = 0; i < text.length; i++) seed = Math.imul(seed ^ text.charCodeAt(i), 16777619);
	return seed;
}
function phraseUnit(seed, salt) {
	let x = (seed ^ Math.imul(salt, 0x9e3779b1)) >>> 0;
	x ^= x >>> 16;
	x = Math.imul(x, 0x7feb352d);
	x ^= x >>> 15;
	x = Math.imul(x, 0x846ca68b);
	x ^= x >>> 16;
	return (x >>> 0) / 4294967296;
}
function planPhrase(seed, tiltDegrees) {
	const maxAngle = Math.abs(tiltDegrees) * Math.PI / 180;
	const turn = phraseUnit(seed, 1) < .5 ? -1 : 1;
	const angle = maxAngle ? turn * maxAngle * (.55 + .45 * phraseUnit(seed, 2)) : 0;
	const kick = angle ? Math.sign(angle) * Math.min(.42, Math.abs(angle) * (.42 + .22 * phraseUnit(seed, 6))) : 0;
	const side = phraseUnit(seed, 3) < .5 ? 1 : -1;
	const travel = 1.36 + .36 * phraseUnit(seed, 4);
	const drift = (phraseUnit(seed, 5) - .5) * .36;
	const slant = angle * .82 + drift;
	return {
		angle,
		kick,
		dx: -side * travel * Math.cos(slant),
		dy: -side * travel * Math.sin(slant)
	};
}
function phraseAt(plan, elapsed, duration, pivotX, pivotY) {
	if (duration <= 0) return {
		dx: 0,
		dy: 0,
		angle: plan.angle,
		pivotX,
		pivotY,
		scale: 1
	};
	if (elapsed < 0) return void 0;
	const t = Math.min(1, elapsed / duration);
	const damping = 4.8, frequency = 5.8;
	const tail = Math.exp(-4.8) * (Math.cos(frequency) + damping / frequency * Math.sin(frequency));
	const rest = 1 - (1 - Math.exp(-4.8 * t) * (Math.cos(frequency * t) + damping / frequency * Math.sin(frequency * t))) / (1 - tail);
	return {
		dx: plan.dx * rest,
		dy: plan.dy * rest,
		angle: plan.angle + plan.kick * rest,
		pivotX,
		pivotY,
		scale: 1
	};
}
function planArrival(ctx, text, extent, seed, saltStart, settings, timing) {
	const chars = !glyphs || /[\u0590-\u0dff]/u.test(text) ? [text] : Array.from(glyphs.segment(text), (g) => g.segment);
	const scale = extent / Math.max(1, ctx.measureText(text).width);
	const stretch = settings.stretch * .01;
	const pieces = [];
	const ink = [];
	let prefix = "";
	for (let i = 0; i < chars.length; i++) {
		prefix += chars[i];
		const full = ctx.measureText(prefix);
		const single = ctx.measureText(chars[i]);
		const origin = full.width - single.width;
		ink.push({
			left: (origin - single.actualBoundingBoxLeft) * scale,
			right: (origin + single.actualBoundingBoxRight) * scale
		});
	}
	let left = -.17;
	for (let i = 0; i < chars.length;) {
		let last = i;
		let groupRight = ink[i].right;
		while (last + 1 < chars.length && ink[last + 1].left < groupRight + .02) {
			last++;
			groupRight = Math.max(groupRight, ink[last].right);
		}
		const right = last === chars.length - 1 ? extent + .17 : (groupRight + ink[last + 1].left) * .5;
		const tick = timing.ticks?.[i];
		const start = tick?.start !== void 0 ? tick.start / 1e3 : timing.start + (timing.end - timing.start) * i / chars.length;
		const settle = Math.max(.5, Math.min(.82, .52 + stretch * .14));
		const fade = Math.max(0, settings.fade * .001);
		const base = resolveFlowEntrance(1, seed, saltStart + i * 37);
		const enterStyle = settings.entry === 0 ? base.enterStyle : LETTER_ENTRIES[(settings.entry - 1) % LETTER_ENTRIES.length];
		pieces.push({
			left,
			right,
			start,
			settle,
			fade,
			enterEnd: start + Math.max(settle, fade),
			pose: {
				...base,
				enterStyle,
				fontSize: 1,
				rotation: 0
			}
		});
		left = right;
		i = last + 1;
	}
	return pieces;
}
var MIN_LAUNCH_GAP = .06;
function relaxArrivalTiming(parts, after = -1e400) {
	let previous = after;
	for (const part of parts) {
		part.start = Math.max(part.start, previous + MIN_LAUNCH_GAP);
		part.enterEnd = part.start + Math.max(part.settle, part.fade);
		previous = part.start;
	}
	return previous;
}
function landingSpring(progress, elasticity = 1, softness = .5) {
	const u = Math.max(0, Math.min(1, progress));
	if (u <= 0) return 0;
	if (u >= 1) return 1;
	const amount = Math.max(0, Math.min(3, elasticity));
	const peakAt = .64 + .16 * Math.max(0, Math.min(1, softness));
	const wd = Math.PI / peakAt;
	const amountOvershoot = .014 * amount;
	let spring;
	if (amountOvershoot <= 1e-6) {
		const a = wd;
		spring = 1 - Math.exp(-a * u) * (1 + a * u);
	} else {
		const lnM = Math.log(amountOvershoot);
		const damping = -lnM / Math.sqrt(Math.PI * Math.PI + lnM * lnM);
		const a = damping * (wd / Math.sqrt(1 - damping * damping));
		spring = 1 - Math.exp(-a * u) * (Math.cos(wd * u) + a / wd * Math.sin(wd * u));
	}
	const tail = Math.min(.95, peakAt + .08);
	const t = Math.max(0, Math.min(1, (u - tail) / (1 - tail)));
	const window = 1 - t * t * t * (t * (t * 6 - 15) + 10);
	return 1 + (spring - 1) * window;
}
function createFlights() {
	const flights = {
		values: /* @__PURE__ */ new Float32Array(768),
		count: 0,
		mask: 0
	};
	function add(row, parts, word, clock, strength, elasticity, softness, phrase) {
		flights.mask |= 1 << row;
		for (const part of parts) {
			if (clock < part.start) continue;
			const age = clock - part.start;
			let x = 0, y = 0, rotation = 0, scaleX = 1, scaleY = 1;
			if (age < part.settle) {
				const progress = Math.min(1, age / part.settle);
				const pose = letterPose(part.pose, landingSpring(progress, elasticity, softness), strength, true);
				x = pose.x;
				y = pose.y;
				rotation = pose.rotation;
				scaleX = pose.scaleX;
				scaleY = pose.scaleY;
			}
			const fadeProgress = part.fade > 0 ? Math.min(1, age / part.fade) : 1;
			const alpha = fadeProgress * fadeProgress * (3 - 2 * fadeProgress);
			if (phrase) {
				const [left, baseline, size] = word.rect;
				const mid = .5 * (part.left + part.right);
				const baseX = left + size * (mid + x);
				const baseY = baseline + word.shift + size * (.28 + y);
				const px = baseX - phrase.pivotX, py = baseY - phrase.pivotY;
				const c = Math.cos(phrase.angle), s = Math.sin(phrase.angle);
				const movedX = phrase.pivotX + phrase.dx * size + phrase.scale * (c * px - s * py);
				const movedY = phrase.pivotY + phrase.dy * size + phrase.scale * (s * px + c * py);
				x = (movedX - left) / size - mid;
				y = (movedY - (baseline + word.shift)) / size - .28;
				rotation += phrase.angle;
				scaleX *= phrase.scale;
				scaleY *= phrase.scale;
			}
			const i = flights.count++ * 12;
			if (i >= flights.values.length) {
				const larger = new Float32Array(flights.values.length * 2);
				larger.set(flights.values);
				flights.values = larger;
			}
			const data = flights.values;
			data[i] = row;
			data[i + 1] = part.left;
			data[i + 2] = part.right;
			data[i + 3] = alpha;
			data[i + 4] = x;
			data[i + 5] = y;
			data[i + 6] = rotation;
			data[i + 7] = scaleX;
			data[i + 8] = scaleY;
			data[i + 9] = 0;
			data[i + 10] = 0;
			data[i + 11] = 0;
		}
	}
	return {
		flights,
		add
	};
}
// src/ui/sandglint/score.ts
init_camera();
var cell = 96;
var rowHeight = 256;
var atlasWidth = 1280;
var atlasPad = 64;
var atlasBaseline = 192;
var sdfRange = 64;
var capacity = 24;
var family = "\"Segoe UI Variable Display\",\"Zilux2 Sans SC\",\"PingFang SC\",\"Microsoft YaHei UI\",\"Noto Sans CJK SC\",sans-serif";
var segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter("zh", { granularity: "word" }) : void 0;
var units = (s) => Array.from(s).reduce((sum, c) => sum + (/^[\x00-\x7F]$/.test(c) ? .53 : 1), 0);
var SING_GROW = .06;
var SING_RISE = .28;
var SING_FALL = 1.05;
function singingScale(clock, start, end) {
	if (clock <= start) return 1;
	const up = 1 - Math.pow(1 - Math.min(1, (clock - start) / SING_RISE), 3);
	const downT = Math.min(1, Math.max(0, (clock - end) / SING_FALL));
	const down = 1 - downT * downT * (3 - 2 * downT);
	return 1 + SING_GROW * up * down;
}
function tokensOf(line, end) {
	const text = line.text.trim();
	const timed = line.words?.filter((w) => w.text.trim() && w.endMs > w.startMs) ?? [];
	const ticks = [];
	if (timed.map((w) => w.text).join("").replace(/\s/g, "") === text.replace(/\s/g, "")) {
		if (timed.length > 1 && timed.some((w) => Array.from(w.text.trim()).length > 1) && timed.every((w) => units(w.text.trim()) <= 9 && w.startMs >= line.timeMs && w.startMs < end)) {
			let cursor = 0;
			return timed.map((w) => {
				const token = w.text.trim();
				const at = text.indexOf(token, cursor);
				const gap = !!w.spaceBefore || at > cursor || /^\s/.test(w.text);
				if (at >= 0) cursor = at + token.length;
				return {
					text: token,
					gap,
					start: w.startMs / 1e3,
					end: w.endMs / 1e3
				};
			});
		}
		for (const w of timed) {
			const count = Array.from(w.text.replace(/\s/g, "")).length;
			for (let i = 0; i < count; i++) ticks.push({
				start: w.startMs + (w.endMs - w.startMs) * i / count,
				end: w.startMs + (w.endMs - w.startMs) * (i + 1) / count
			});
		}
	}
	const parts = [];
	let gap = false;
	for (const { segment, isWordLike } of segmenter?.segment(text) ?? Array.from(text, (segment) => ({
		segment,
		isWordLike: true
	}))) {
		if (!segment.trim()) {
			gap = true;
			continue;
		}
		const last = parts.at(-1);
		if (last && !gap && (!isWordLike || units(last.text) < 2 && units(last.text) + units(segment) <= 3) && units(last.text + segment) <= 10) last.text += segment;
		else {
			const chars = Array.from(segment);
			while (chars.length) parts.push({
				text: chars.splice(0, 12).join(""),
				gap
			});
		}
		gap = false;
	}
	const total = Array.from(text.replace(/\s/g, "")).length;
	let index = 0;
	return parts.map((part, i) => {
		const from = index;
		index += Array.from(part.text).length;
		const start = ticks[from]?.start ?? line.timeMs + (end - line.timeMs) * .78 * from / total;
		const stop = ticks[index - 1]?.end ?? (i === parts.length - 1 ? end : line.timeMs + (end - line.timeMs) * .78 * index / total);
		return {
			...part,
			start: Math.max(line.timeMs, start) / 1e3,
			end: Math.max(start, stop) / 1e3,
			ticks: ticks.slice(from, index)
		};
	});
}
/**
* Folia: split a token at keyword-range boundaries so a keyword inside a longer
* word gets its own token (and therefore its own host colour) without recolouring
* the rest of the word. Timing is distributed across the split by character count,
* and per-character ticks are sliced the same way.
*/
function splitKeywords(tokens, text, ranges) {
	if (!ranges?.length) return tokens;
	const colors = new Array(text.length).fill(null);
	for (const range of ranges) {
		const from = Math.max(0, Math.min(text.length, range.startOffset));
		const to = Math.max(from, Math.min(text.length, range.endOffset));
		for (let i = from; i < to; i++) colors[i] = range.color;
	}
	const compact = [];
	for (let i = 0; i < text.length; i++) if (!/\s/.test(text[i])) compact.push(colors[i]);
	let cursor = 0;
	const result = [];
	for (const token of tokens) {
		const chars = Array.from(token.text);
		const runs = [];
		for (const ch of chars) {
			if (/\s/.test(ch)) {
				if (runs.length) runs[runs.length - 1].text += ch;
				else runs.push({
					text: ch,
					color: null
				});
				continue;
			}
			const color = compact[cursor++] ?? null;
			const last = runs[runs.length - 1];
			if (last && last.color === color) last.text += ch;
			else runs.push({
				text: ch,
				color
			});
		}
		if (runs.length === 1) {
			const only = runs[0];
			result.push(only.color ? {
				...token,
				text: only.text.trim(),
				keyword: only.color
			} : token);
			continue;
		}
		const charsOf = (value) => Array.from(value.replace(/\s/g, "")).length;
		const total = Math.max(1, runs.reduce((sum, run) => sum + charsOf(run.text), 0));
		let before = 0;
		runs.forEach((run, i) => {
			const count = charsOf(run.text);
			const from = token.start + (token.end - token.start) * before / total;
			before += count;
			const to = token.start + (token.end - token.start) * before / total;
			const piece = {
				text: run.text.trim(),
				gap: i === 0 ? token.gap : false,
				start: from,
				end: Math.max(from, to)
			};
			if (token.ticks?.length) {
				const offset = runs.slice(0, i).reduce((sum, previous) => sum + charsOf(previous.text), 0);
				const ticks = token.ticks.slice(offset, offset + Math.max(0, count));
				if (ticks.length) piece.ticks = ticks;
			}
			if (run.color) piece.keyword = run.color;
			if (piece.text) result.push(piece);
		});
	}
	return result;
}
function hexRgb(value) {
	let hex = value.replace("#", "");
	if (hex.length === 3) hex = hex.split("").map((ch) => ch + ch).join("");
	const n = parseInt(hex, 16);
	return [
		(n >> 16 & 255) / 255,
		(n >> 8 & 255) / 255,
		(n & 255) / 255
	];
}
function compileScore(lines, first, title) {
	const cues = [];
	let color = 0;
	function push(tokens) {
		if (!tokens.length) return;
		const start = tokens[0].start, end = Math.max(...tokens.map((t) => t.end));
		cues.push({
			start,
			end,
			tokens,
			index: cues.length,
			color
		});
		color += tokens.length;
	}
	for (let i = first; i < lines.length; i++) {
		const line = lines[i];
		if (!line.text.trim()) continue;
		const end = Math.min(lines[i + 1]?.timeMs ?? 1e400, line.timeMs + (line.durationMs || (lines[i + 1]?.timeMs ?? line.timeMs + 5200) - line.timeMs));
		if (end <= line.timeMs) continue;
		const ranges = line.keywordRanges;
		let group = [];
		let span = 0;
		for (const t of splitKeywords(tokensOf(line, end), line.text.trim(), ranges)) {
			if (group.length >= 7 || span + units(t.text) > 20) {
				push(group);
				group = [];
				span = 0;
			}
			group.push(t);
			span += units(t.text);
		}
		push(group);
	}
	if (!cues.length && title) {
		const tokens = tokensOf({
			text: Array.from(title.trim()).slice(0, 26).join(""),
			timeMs: 0,
			durationMs: 0,
			words: [],
			translation: ""
		}, 1);
		for (const t of tokens) t.end = 1e7;
		push(tokens);
	}
	return cues;
}
function raster(ctx, text, extent, row) {
	const width = Math.min(atlasWidth, 4 * Math.ceil((extent * cell + 128) / 4));
	ctx.clearRect(0, 0, width, rowHeight);
	ctx.fillText(text, atlasPad, atlasBaseline, extent * cell);
	const pixels = ctx.getImageData(0, 0, width, rowHeight).data;
	const n = width * rowHeight;
	const dist = new Float32Array(n).fill(sdfRange);
	const mask = new Uint8Array(n);
	for (let i = 0; i < n; i++) {
		const a = pixels[i * 4 + 3] / 255;
		mask[i] = a > .5 ? 1 : 0;
		dist[i] = a > 0 && a < 1 ? Math.abs(.5 - a) : sdfRange;
	}
	for (const step of [1, -1]) for (let i = step > 0 ? width + 1 : n - width - 2; i >= width + 1 && i < n - width - 1; i += step) {
		const h = i - step, v = i - width * step;
		dist[i] = Math.min(dist[i], mask[i] === mask[h] ? dist[h] + 1 : .5, mask[i] === mask[v] ? dist[v] + 1 : .5, mask[i] === mask[v - 1] ? dist[v - 1] + 1.414 : .707, mask[i] === mask[v + 1] ? dist[v + 1] + 1.414 : .707);
	}
	for (let i = 0; i < n; i++) mask[i] = Math.max(0, Math.min(255, Math.round(127.5 + (mask[i] ? -1 : 1) * dist[i] * 255 / cell)));
	return {
		row,
		width,
		data: mask
	};
}
function vortex(camera, x, y, width, release, index) {
	const [a, b] = sheet(camera, x, y), [c, d] = sheet(camera, x + width, y);
	const u = (a + c) * .5 - .24, v = (b + d) * .5 + .55;
	return [
		u * .83682 + v * .54745,
		-u * .54686 + v * .83723,
		(.5 * Math.hypot(a - c, b - d) + .05) * (index % 2 ? -1 : 1),
		release + .6
	];
}
function layout(ctx, cue, aspect, s) {
	const { tokens, index, color } = cue;
	const text = tokens.map((t) => t.text).join("");
	const seed = phraseSeed(text, cue.start);
	const fallback = [
		family,
		"\"Songti SC\",SimSun,serif",
		"\"Arial Rounded MT Bold\",\"YouYuan\",sans-serif",
		"KaiTi,\"Kaiti SC\",serif"
	][s.font];
	const font = s.weight + " 69px " + lyricFontStack(fallback, text, "sandglint");
	ctx.letterSpacing = s.tracking * .69 + "px";
	ctx.font = font;
	const widths = tokens.map((t) => Math.min(10, ctx.measureText(t.text).width / cell));
	const gap = (i) => (tokens[i].gap ? .215 : .012) * s.spacing * .01;
	const length = (a, b) => {
		let sum = 0;
		for (let i = a; i < b; i++) sum += widths[i] + (i === a ? 0 : gap(i));
		return sum;
	};
	const maxWidth = s.width * .02 * aspect;
	const desired = s.size * .0036;
	let split = tokens.length;
	if (length(0, split) * desired > maxWidth) {
		let best = 1e400;
		for (let i = 1; i < tokens.length; i++) {
			const cost = Math.max(length(0, i), length(i, tokens.length));
			if (cost < best) {
				best = cost;
				split = i;
			}
		}
	}
	const top = length(0, split), bottom = length(split, tokens.length);
	const size = Math.min(desired, 1.42 / (.8 + (bottom ? s.rows * .01 : 0)), maxWidth / Math.max(top, bottom, .1));
	const row = s.rows * .01 * size;
	const boxH = (bottom ? row : 0) + size * .8;
	const xSlot = [
		0,
		-1,
		1,
		0,
		1,
		-1,
		1,
		-1,
		0
	][index % 9];
	const ySlot = [
		.22,
		-.45,
		.68,
		-.3,
		.32,
		.78,
		-.55,
		.2,
		.76
	][index % 9];
	const x = [
		xSlot,
		0,
		-1,
		1
	][s.placement] * Math.max(0, aspect * .89 - size * Math.max(top, bottom) * .5);
	const limit = .87 - boxH * .5;
	const y = Math.max(-limit, Math.min(limit, 1 - s.height * .02 + (s.placement === 0 ? ySlot * Math.max(.12, .68 - boxH * .5) : 0)));
	let left = x - .5 * top * size;
	let baseline = y + (bottom ? .5 * row : 0) - .28 * size;
	let glyphOrdinal = 0;
	const words = tokens.map((token, i) => {
		const rowIndex = i < split ? 0 : 1;
		const gapBefore = i === 0 || i === split ? 0 : gap(i) * size;
		if (i === split) {
			left = x - .5 * bottom * size;
			baseline -= row;
		} else if (i > 0) left += gap(i) * size;
		const rect = [
			left,
			baseline,
			size,
			widths[i]
		];
		const release = s.release ? cue.end : Math.max(token.end, Math.min(cue.end, token.start + s.hold * .001));
		const start = Math.max(0, token.start);
		const parts = planArrival(ctx, token.text, widths[i], seed, glyphEntranceSalt(cue.index, glyphOrdinal), s, {
			start: token.start,
			end: token.end,
			ticks: token.ticks
		});
		glyphOrdinal += parts.length;
		const enterEnd = Math.max(start, ...parts.map((part) => part.enterEnd));
		const times = [
			start,
			release,
			(color + i) % 5,
			enterEnd - start
		];
		left += widths[i] * size;
		return {
			token,
			parts,
			rect,
			drawRect: rect.slice(),
			times,
			turn: i,
			row: rowIndex,
			rowCenter: x,
			gapBefore,
			shift: 0,
			font,
			enterEnd,
			spanLeft: 0,
			spanInv: 1
		};
	});
	const rectLeft = Math.min(...words.map((word) => word.rect[0]));
	const rectRight = Math.max(...words.map((word) => word.rect[0] + word.rect[2] * word.rect[3]));
	const spanInv = 1 / Math.max(.001, rectRight - rectLeft);
	for (const word of words) {
		word.spanLeft = rectLeft;
		word.spanInv = spanInv;
	}
	let entranceCursor = -1e400;
	for (const word of words) {
		entranceCursor = relaxArrivalTiming(word.parts, entranceCursor);
		word.enterEnd = Math.max(word.times[0], ...word.parts.map((part) => part.enterEnd));
		word.times[3] = word.enterEnd - word.times[0];
	}
	const pivotX = (rectLeft + rectRight) * .5;
	const pivotY = (Math.min(...words.map((word) => word.rect[1] - word.rect[2] * .04)) + Math.max(...words.map((word) => word.rect[1] + word.rect[2] * 1.27))) * .5;
	return {
		words,
		plan: planPhrase(phraseSeed(text + ":sentence", cue.start), s.sentenceTilt),
		pivotX,
		pivotY
	};
}
function createLettering() {
	const canvas = document.createElement("canvas");
	canvas.width = atlasWidth;
	canvas.height = rowHeight;
	const ctx = canvas.getContext("2d", { willReadFrequently: true });
	const { flights, add } = createFlights();
	const frame = {
		flights,
		words: /* @__PURE__ */ new Float32Array(96),
		times: /* @__PURE__ */ new Float32Array(96),
		spans: /* @__PURE__ */ new Float32Array(48),
		vortices: /* @__PURE__ */ new Float32Array(384),
		vortexCount: 0,
		count: 0,
		uploads: [],
		keywordColors: /* @__PURE__ */ new Float32Array(96)
	};
	const rows = [];
	const cache = /* @__PURE__ */ new Map();
	function clear() {
		rows.length = 0;
		cache.clear();
	}
	function blockFor(cue, aspect, s) {
		let block = cache.get(cue);
		if (!block) {
			block = layout(ctx, cue, aspect, s);
			cache.set(cue, block);
		}
		return block;
	}
	function focus(score, clock, aspect, s) {
		if (!s.showLyrics || !score.length) return null;
		let current;
		let next;
		for (const cue of score) {
			if (cue.start > clock) {
				next = cue;
				break;
			}
			current = cue;
		}
		const describe = (cue) => {
			const words = blockFor(cue, aspect, s).words;
			let first = 1e400;
			let last = -1e400;
			let nearest = 1e400;
			for (const word of words) {
				const startTime = word.times[0];
				if (startTime < first) first = startTime;
				if (startTime > last) last = startTime;
				const distance = clock - startTime;
				const squared = distance * distance;
				if (squared < nearest) nearest = squared;
			}
			const sigma = Math.max(.55, (last - first) * .22);
			const falloff = 2 * sigma * sigma;
			let weight = 0;
			let x = 0;
			let y = 0;
			for (const word of words) {
				const distance = clock - word.times[0];
				const sample = Math.exp(-(distance * distance - nearest) / falloff);
				const [left, base, size, widthUnits] = word.rect;
				weight += sample;
				x += (left + (left + size * widthUnits)) * .5 * sample;
				y += (base + size * .28) * sample;
			}
			const span = last - first;
			const progress = span > .001 ? Math.min(1, Math.max(0, (clock - first) / span)) : clock >= last ? 1 : 0;
			return {
				index: cue.index,
				start: cue.start,
				end: cue.end,
				first,
				last,
				progress,
				x: x / weight,
				y: y / weight
			};
		};
		return {
			current: current ? describe(current) : null,
			next: next ? describe(next) : null
		};
	}
	function sample(score, clock, aspect, s, view, glyphView) {
		const visible = [];
		const swirls = [];
		const oldest = Math.floor(clock - 9 - 1.8);
		for (const cue of s.showLyrics ? score : []) {
			if (cue.start > clock) break;
			if (cue.end + .6 < oldest) {
				cache.delete(cue);
				continue;
			}
			const block = blockFor(cue, aspect, s);
			const words = block.words;
			for (let rowIndex = 0; rowIndex < 2; rowIndex++) {
				let total = 0;
				let present = 0;
				for (const word of words) {
					if (word.row !== rowIndex) continue;
					const scale = singingScale(clock, word.times[0], word.token.end);
					total += word.gapBefore + word.rect[3] * word.rect[2] * scale;
					present++;
				}
				if (!present) continue;
				let cursor = words.find((word) => word.row === rowIndex).rowCenter - total * .5;
				for (const word of words) {
					if (word.row !== rowIndex) continue;
					const scale = singingScale(clock, word.times[0], word.token.end);
					const [, baseTop, baseSize, widthUnits] = word.rect;
					cursor += word.gapBefore;
					const width = baseSize * widthUnits * scale;
					word.drawRect[0] = cursor;
					word.drawRect[1] = baseTop + baseSize * .75 * (1 - scale);
					word.drawRect[2] = baseSize * scale;
					word.drawRect[3] = widthUnits;
					cursor += width;
				}
			}
			const next = score[cue.index + 1];
			let shift = 0;
			if (s.placement && next) {
				const travel = Math.min(1.05, .9, (next.start - cue.start) * .5);
				const t = Math.min(1, Math.max(0, (clock - next.start + travel) / Math.max(.01, travel)));
				const height = words[0].rect[1] - words[words.length - 1].rect[1] + words[0].rect[2];
				shift = (s.height < 40 ? -1 : 1) * height * t * t * (6 - t * (8 - 3 * t));
			}
			const sentenceDuration = s.sentenceTime * .001;
			const elapsed = clock - cue.start;
			const phrase = s.sentence && elapsed >= 0 ? phraseAt(block.plan, elapsed, sentenceDuration, block.pivotX, block.pivotY + shift) : void 0;
			for (const word of words) {
				word.shift = shift;
				word.phrase = phrase;
				if (clock >= word.times[0] && clock < word.times[1] + s.dissolve * .001) visible.push(word);
				if (s.swirl && clock >= word.times[1] + .6 && word.times[1] + .6 >= oldest) {
					const [x, y, size, width] = word.drawRect;
					word.swirl ??= vortex(glyphView ?? view, x, Math.max(-1, Math.min(1, y + shift + size * .3)), width * size, word.times[1], word.turn);
					swirls.push(word.swirl);
				}
			}
		}
		swirls.sort((a, b) => a[3] - b[3]);
		frame.vortexCount = 0;
		let second = -1e400, inSecond = 0;
		for (const v of swirls) {
			if (Math.floor(v[3]) !== second) {
				second = Math.floor(v[3]);
				inSecond = 0;
			}
			if (inSecond++ < 8) frame.vortices.set(v, frame.vortexCount++ * 4);
		}
		flights.count = flights.mask = 0;
		frame.uploads.length = 0;
		frame.count = Math.min(visible.length, capacity);
		rows.length = frame.count;
		for (let i = 0; i < frame.count; i++) {
			const word = visible[visible.length - frame.count + i];
			frame.words.set(word.drawRect, i * 4);
			frame.words[i * 4 + 1] += word.shift;
			if (word.token.keyword) {
				const [r, g, b] = hexRgb(word.token.keyword);
				frame.keywordColors.set([
					r,
					g,
					b,
					1
				], i * 4);
			} else frame.keywordColors.set([
				0,
				0,
				0,
				0
			], i * 4);
			if (clock >= word.times[0] && (clock < word.enterEnd || word.phrase)) add(i, word.parts, {
				rect: word.drawRect,
				shift: word.shift
			}, clock, s.motion * .01, s.elastic * .01, s.elasticSoft * .01, word.phrase);
			if (rows[i] === word) continue;
			rows[i] = word;
			frame.times.set(word.times, i * 4);
			frame.spans[i * 2] = word.spanLeft;
			frame.spans[i * 2 + 1] = word.spanInv;
			ctx.font = word.font;
			word.ink ??= raster(ctx, word.token.text, word.rect[3], i);
			frame.uploads.push({
				...word.ink,
				row: i
			});
		}
		return frame;
	}
	return {
		sample,
		clear,
		focus
	};
}
// src/ui/sandglint/common.glsl?raw
var common_default;
var init_common = __esmMin((() => {
	common_default = "/*\r\nCreated by Tonny Espeset, 2026\r\nhttps://www.shadertoy.com/view/7Xy3WW\r\nDiamond Dust Mk II\r\nFeel free to use this code, but please keep this credit and link.\r\nhttps://www.shadertoy.com/user/Espeset\r\n\r\nZilux2 adaptation of Common, Buffers A–D and Image. Dynamic lyric cues,\r\nword distance fields and vortices replace the original English text loop.\r\n*/\r\nconst float FLOW_HOLD=10.,FLOW_MORPH=10.;\r\nuniform float FLOW_SPEED,COLOR_FADE,RELEASE,swirlAmount;\r\nuniform int flowMode;\r\nconst float SLOW=.018;\r\nconst float PI=3.14159265;\r\nconst float TAU=PI*2.;\r\n#define NO_UNROLL min(iFrame,0)\r\nfloat viewScale(sampler2D a){\r\n    float count=texelFetch(a,ivec2(0),0).a*1e5;\r\n    return count<30.||count>100.?1.:count<60.?.75:count<90.?.5:.35;\r\n}\r\nvec2 viewEdge(float s,vec2 res){return ceil(s*res*.5)*2.;}\r\nvec4 viewOf(sampler2D a,vec2 res){\r\n    float s=viewScale(a);\r\n    return vec4(s,s<1.?(viewEdge(s,res)-1.)/res:vec2(1e9),log2(s));\r\n}\r\nvec4 viewLod(sampler2D b,vec2 uv,float lod,vec4 view){return textureLod(b,min(uv*view.x,view.yz),lod+view.w);}\r\nuniform vec3 EYE;\r\nuniform mat3 basis;\r\n#define CAM_RIGHT basis[0]\r\n#define CAM_UP basis[1]\r\n#define CAM_FORWARD basis[2]\r\nconst float CAM_ZOOM=2.41421342;\r\nconst float SHEET_Y=.04;\r\nconst vec2 FLOW_RIGHT=vec2(.83682,.54745);\r\nconst vec2 FLOW_AWAY=vec2(-.54686,.83723);\r\nconst vec2 FLOW_CENTER=vec2(.24,-.55);\r\nconst float CAP_HEIGHT=.59375;\r\n// 3D lyric layer (follow camera): layout coordinates are laid onto the pigment\r\n// sheet through a fixed reference camera, then viewed by the live camera.\r\nuniform int glyph3D;\r\nuniform mat3 glyphBasis;\r\nuniform vec3 glyphEye;\r\n// World sheet point -> layout coordinate, inverse of laying layout onto the sheet.\r\nvec2 layoutPoint(vec2 q){\r\n    vec3 v=vec3(q.x,SHEET_Y,q.y)-glyphEye;\r\n    return vec2(dot(v,glyphBasis[0]),dot(v,glyphBasis[1]))*CAM_ZOOM/max(.0001,dot(v,glyphBasis[2]));\r\n}\r\nuniform vec3 WORD_COLORS[5];\r\nfloat quintic(float x){\r\n    x=clamp(x,0.,1.);\r\n    return x*x*x*(x*(x*6.-15.)+10.);\r\n}\r\nuint hashU(uint v){\r\n    v^=0xa3c59ac3u;v*=0x9e3779b9u;\r\n    v^=v>>16u;v*=0x9e3779b9u;\r\n    v^=v>>16u;v*=0x9e3779b9u;\r\n    return v;\r\n}\r\nfloat hash1(uint v){return float(hashU(v))*(1./4294967296.);}\r\nuint hashCell(ivec2 c,uint salt){return hashU(uint(c.x)*0x8da6b343u^uint(c.y)*0xd8163841u^salt);}\r\nvec2 screenPos(vec2 fragCoord,vec2 res){return (2.*fragCoord-res)/res.y;}\r\nvec2 screenUv(vec2 s,vec2 res){return (s*res.y+res)*.5/res;}\r\nvec3 viewRay(vec2 s){return normalize(CAM_RIGHT*s.x+CAM_UP*s.y+CAM_FORWARD*CAM_ZOOM);}\r\nvec2 sheetPoint(vec2 s){\r\n    vec3 d=viewRay(s);\r\n    return (EYE+d*((SHEET_Y-EYE.y)/d.y)).xz;\r\n}\r\nvec2 sheetScreen(vec2 q){\r\n    vec3 v=vec3(q.x,SHEET_Y,q.y)-EYE;\r\n    return vec2(dot(v,CAM_RIGHT),dot(v,CAM_UP))*CAM_ZOOM/dot(v,CAM_FORWARD);\r\n}\r\nfloat blurRadius(float lens){return clamp(abs(lens),.0001,.12)*.3;}\r\nfloat dofWeight(float centerBlur,float centerLens,float blur,float lens){\r\n    float weight=lens<centerLens?blur*41.:1.;\r\n    if(!(centerBlur>blur+.00627451))weight=1.;\r\n    return clamp(weight,0.,1.);\r\n}\r\n\r\n// Per-word origin, cell size and extent. Times carry onset, release, palette and reveal duration.\r\nuniform int wordCount;\r\nuniform vec4 words[24],wordTimes[24];\r\nuniform float lyricDelta;\r\nuniform vec4 KEYWORD_COLORS[24];\r\n// Folia: a token matched by a theme keyword carries the host colour (alpha 1); the\r\n// other tokens keep the Zilux2 palette index in wordTimes[w].z. Both the lettering\r\n// pass (ink.glsl) and the pigment/flake passes read the same colour for a word.\r\nvec3 wordColor(int w){vec4 key=KEYWORD_COLORS[w];return key.a>.5?key.rgb:WORD_COLORS[int(wordTimes[w].z)];}\r\nfloat wordInk(sampler2D font,int w,vec2 local){\r\n    vec2 pixel=vec2(64.+local.x*96.,192.-local.y*96.);\r\n    if(any(lessThan(pixel,vec2(.5)))||pixel.x>=words[w].w*96.+128.||pixel.y>=255.5)return 1.;\r\n    return textureLod(font,(pixel+vec2(0.,256.*float(w)))/vec2(textureSize(font,0)),0.).r;\r\n}\r\nfloat released(vec2 local,float progress){\r\n    vec2 uv=local*vec2(.133,.71);\r\n    float field=clamp(.5+.22*sin(uv.x*17.+uv.y*3.)+.18*sin(uv.x*47.-uv.y*11.)+.1*sin(uv.y*29.+uv.x*7.),0.,1.);\r\n    float threshold=.22+.56*field;\r\n    return smoothstep(threshold-.22,threshold+.22,progress);\r\n}\r\nvec2 wave(vec2 p,vec2 k,float a,float phase){return a*cos(dot(k,p)+phase)*vec2(k.y,-k.x);}\r\nconst vec2 PRESET_DRIFT[4]=vec2[4](vec2(0.,.13),vec2(.12,0.),vec2(0.,-.12),vec2(.03,.02));\r\nconst vec4 PRESET_WAVE[12]=vec4[12](vec4(2.1,.3,.045,.21),vec4(-.9,1.5,.05,-.17),vec4(.4,2.4,.05,.19),vec4(1.3,-.8,.04,-.23),vec4(1.9,-.4,.05,-.2),vec4(.8,1.6,.045,.16),vec4(1.2,.7,.09,.13),vec4(-.6,1.3,.085,-.11),vec4(1.5,-1.1,.06,.17),vec4(4.3,1.9,.009,.31),vec4(-2.2,4.1,.009,-.27),vec4(3.1,-3.6,.007,.23));\r\nconst float PRESET_PHASE[12]=float[12](0.,1.,2.,0.,3.,0.,0.,2.,4.,0.,1.3,2.7);\r\nvec2 flowCoordinates(vec2 q){return vec2(dot(q-FLOW_CENTER,FLOW_RIGHT),dot(q-FLOW_CENTER,FLOW_AWAY));}\r\nvec2 worldFlow(vec2 v){return FLOW_SPEED*(v.x*FLOW_RIGHT+v.y*FLOW_AWAY);}\r\nvec2 baseFlow(vec2 p,float t){\r\n    float span=FLOW_HOLD+FLOW_MORPH,c=mod(t,4.*span),i=floor(c/span),m=quintic((c-i*span-FLOW_HOLD)/FLOW_MORPH);\r\n    int now=int(i),next=(now+1)%4,a=now==3?3:2,waves=3+a+(m>0.?(next==3?3:2):0);\r\n    if(flowMode>0){now=flowMode-1;m=0.;a=now==3?3:2;waves=3+a;}\r\n    vec2 v=(1.-m)*PRESET_DRIFT[now]+m*PRESET_DRIFT[next];\r\n    for(int k=0;k<waves;k++){\r\n        int j=k<3?9+k:(k<3+a?2*now+k-3:2*next+k-3-a);\r\n        vec4 w=PRESET_WAVE[j];\r\n        v+=(k<3?1.:(k<3+a?1.-m:m))*wave(p,w.xy,w.z,PRESET_PHASE[j]+w.w*t);\r\n    }\r\n    return v;\r\n}\r\nvec2 swirlFlow(vec2 p,float t,vec4 swirl){\r\n    float u=(t-swirl.w)/1.8,r=abs(swirl.z);\r\n    if(u<=0.||u>=1.)return vec2(0.);\r\n    vec2 d=p-swirl.xy;\r\n    float rise=sin(PI*u);\r\n    return .16*swirlAmount*sign(swirl.z)*rise*rise*exp(-dot(d,d)/(r*r))*vec2(-d.y,d.x)/r;\r\n}\r\n// Backtracing runs from now to the oldest flake's birth. Walk the sorted\r\n// history backwards once, evaluating only vortices alive at each substep.\r\nuniform vec4 vortices[96];\r\nuniform int vortexCount;\r\nvec2 sheetFlow(vec2 q,float t,inout ivec2 rangeAtTime){\r\n    vec2 p=flowCoordinates(q),v=baseFlow(p,t);\r\n    while(rangeAtTime.x>0 && vortices[rangeAtTime.x-1].w>t-1.8)rangeAtTime.x--;\r\n    while(rangeAtTime.y>rangeAtTime.x && vortices[rangeAtTime.y-1].w>=t)rangeAtTime.y--;\r\n    for(int i=rangeAtTime.x;i<rangeAtTime.y;i++)v+=swirlFlow(p,t,vortices[i]);\r\n    return worldFlow(v);\r\n}\r\n";
}));
// src/ui/sandglint/fluid.glsl?raw
var fluid_default;
var init_fluid = __esmMin((() => {
	fluid_default = "// how strongly the ink wells keep feeding color into the flow\r\nuniform float WELL_INK;\r\nuniform mat3 prevBasis;\r\nuniform vec3 prevEye;\r\n// brightness fresh word pigment settles to after its first glow\r\nconst float WORD_GLOW=.3;\r\n\r\nconst vec3 DEEP=vec3(.025,.035,.06);\r\n// greens, teal, gold and a pale sheen\r\nconst vec3 PAINTS[6]=vec3[6](vec3(.12,.3,.1),vec3(.05,.24,.2),vec3(.26,.3,.1),vec3(.32,.2,.06),vec3(.1,.28,.14),vec3(.26,.32,.24));\r\nfloat lattice(ivec2 p){return float(hashCell(p+32768,0u))*(1./4294967296.);}\r\n// value noise with its slope\r\nvec3 noiseSlope(vec2 p){\r\n    ivec2 i=ivec2(floor(p));\r\n    vec2 f=fract(p),u=f*f*(3.-2.*f),du=6.*f*(1.-f);\r\n    float a=lattice(i),b=lattice(i+ivec2(1,0)),c=lattice(i+ivec2(0,1)),d=lattice(i+ivec2(1));\r\n    return vec3(a+(b-a)*u.x+(c-a)*u.y+(a-b-c+d)*u.x*u.y,du*(vec2(b-a,c-a)+(a-b-c+d)*u.yx));\r\n}\r\n// the multicolor whirlpool the pigment opens with: streams of paint wound along the level lines of a slow noise, softly marbled, with copper streaks, blue edges and a per-texel speckle\r\nvec3 opening(vec2 q){\r\n    vec2 p=q*.7;\r\n    for(int i=NO_UNROLL;i<8;i++){\r\n        vec3 n=noiseSlope(p+vec2(3.1,8.3));\r\n        p+=.2*vec2(n.z,-n.y)/max(.35,length(n.yz));\r\n    }\r\n    // six soft noises: paint hue, the two scales of the stream mask, the stripes, brightness and the copper streaks\r\n    const float NOISE_SCALE[6]=float[6](.9,.55,1.6,1.3,2.4,.8),NOISE_SHIFT[6]=float[6](23.1,11.7,2.9,4.7,7.7,31.7);\r\n    float n[6];\r\n    for(int i=NO_UNROLL;i<6;i++)n[i]=noiseSlope(p*NOISE_SCALE[i]+NOISE_SHIFT[i]).x;\r\n    float hue=n[0]*6.,stream=smoothstep(.56,.78,n[1]*.8+n[2]*.2);\r\n    float layer=p.y*7.+n[3]*4.,stripe=smoothstep(.15,.5,fract(layer))*smoothstep(1.,.65,fract(layer));\r\n    int k=int(floor(hue));\r\n    vec3 color=mix(PAINTS[k%6],PAINTS[(k+1)%6],smoothstep(.3,.7,fract(hue)))*(.6+.9*n[4]);\r\n    color=mix(color,vec3(.34,.11,.04),stripe*smoothstep(.6,.76,n[5]))*stream*(.65+.35*stripe);\r\n    color+=vec3(.02,.04,.18)*smoothstep(0.,.04,stream)*smoothstep(.1,.04,stream);\r\n    uint cell=hashCell(ivec2(floor(q*80.))+4096,0u);\r\n    return DEEP+color*(.75+.5*vec3(hash1(cell),hash1(cell^1u),hash1(cell^2u)));\r\n}\r\n// Catmull-Rom from nine bilinear taps, clamped to the nearest texels so it cannot ring; plain bilinear would smear the letters within a second\r\nvec4 sharpSample(vec2 uv,vec2 res){\r\n    vec2 p=uv*res-.5,f=fract(p),base=floor(p)+.5;\r\n    vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w12=w1+w2;\r\n    vec2 t0=(base-1.)/res,t3=(base+2.)/res,t12=(base+w2/w12)/res;\r\n    vec4 value=(texture(iChannel0,vec2(t0.x,t0.y))*w0.x+texture(iChannel0,vec2(t12.x,t0.y))*w12.x+texture(iChannel0,vec2(t3.x,t0.y))*w3.x)*w0.y;\r\n    value+=(texture(iChannel0,vec2(t0.x,t12.y))*w0.x+texture(iChannel0,vec2(t12.x,t12.y))*w12.x+texture(iChannel0,vec2(t3.x,t12.y))*w3.x)*w12.y;\r\n    value+=(texture(iChannel0,vec2(t0.x,t3.y))*w0.x+texture(iChannel0,vec2(t12.x,t3.y))*w12.x+texture(iChannel0,vec2(t3.x,t3.y))*w3.x)*w3.y;\r\n    ivec2 c=ivec2(floor(p));\r\n    vec4 a=texelFetch(iChannel0,c,0),b=texelFetch(iChannel0,c+ivec2(1,0),0),d=texelFetch(iChannel0,c+ivec2(0,1),0),e=texelFetch(iChannel0,c+ivec2(1),0);\r\n    return clamp(value,min(min(a,b),min(d,e)),max(max(a,b),max(d,e)));\r\n}\r\n// the corner texel's alpha: the net count of slow frames plus the frame time smoothed over about four frames\r\nfloat nextCount(float state){\r\n    float x=state*1e5,count=floor(x),frame=max(fract(x)-.25,0.)*.2;\r\n    if(x>100.){count=0.;frame=0.;}\r\n    // a stall counts as one slow frame\r\n    frame=mix(frame,min(iTimeDelta,.05),.25);\r\n    // a slow frame adds its length in 60ths of a second, a fast one takes one off; every 30 make the view smaller for good\r\n    count=iTime<.5?0.:min(max(count+(frame>SLOW?floor(60.*min(iTimeDelta,.05)+.5):-1.),30.*floor(count/30.)),90.);\r\n    return (count+.25+5.*frame)*1e-5;\r\n}\r\nvoid fluid(out vec4 fragColor,in vec2 fragCoord){\r\n    vec2 res=iResolution.xy,s=screenPos(fragCoord,res),q=sheetPoint(s);\r\n    float t=iTime,dt=clamp(iTimeDelta,0.,.05);\r\n    \r\n    ivec2 swirls=ivec2(vortexCount);\r\n    // one midpoint step back along the flow to where this texel's colour was a frame ago\r\n    vec2 from=q;\r\n    for(int k=NO_UNROLL;k<2;k++)from=q-(k==0?.5:1.)*dt*sheetFlow(from,t,swirls);\r\n    // Reproject the previous fluid surface when the camera moves.\r\n    vec3 v=vec3(from.x,SHEET_Y,from.y)-prevEye;\r\n    vec3 localRay=v*prevBasis;\r\n    vec2 uv=screenUv(localRay.xy*CAM_ZOOM/max(.001,localRay.z),res);\r\n    // Shadertoy clears the buffers on a resize, so an empty texel starts over from the opening, like the first frame\r\n    bool start=iFrame==0||texelFetch(iChannel0,ivec2(fragCoord),0)==vec4(0.);\r\n    vec4 last;\r\n    if(!start&&localRay.z>0.&&all(greaterThan(uv,vec2(0.)))&&all(lessThan(uv,vec2(1.))))last=sharpSample(uv,res);\r\n    // colour from outside the view is more of the opening, drifting in\r\n    else last=vec4(opening(start?q:from-vec2(.031,.019)*t),0.);\r\n    if(start){\r\n        fragColor=last;\r\n        return;\r\n    }\r\n    vec3 excess=last.rgb-DEEP;\r\n    float peak=max(excess.r,max(excess.g,excess.b));\r\n    if(peak>WORD_GLOW)excess*=max(exp(-dt/1.5),WORD_GLOW/peak);\r\n    vec3 color=DEEP+excess*exp(-3.*dt/COLOR_FADE);\r\n    float fresh=last.a*exp(-dt/1.2);\r\n    // ink wells on a 1.2 grid, three in five of them live, each pulsing and changing paint every 47 s\r\n    ivec2 home=ivec2(floor(q/1.2));\r\n    for(int k=NO_UNROLL;k<9;k++){\r\n        ivec2 c=home+ivec2(k%3-1,k/3-1);\r\n        uint h=hashCell(c+4096,0u);\r\n        if(hash1(h)>.6)continue;\r\n        vec2 well=(vec2(c)+.2+.6*vec2(hash1(h^1u),hash1(h^2u)))*1.2;\r\n        float radius=mix(.1,.22,hash1(h^3u)),d=distance(q,well);\r\n        if(d>radius)continue;\r\n        vec3 ink=.8*PAINTS[int(hashU(h^uint(floor(t/47.+hash1(h^4u))))%6u)];\r\n        float pulse=.6+.4*sin(.3*t+6.3*hash1(h^5u));\r\n        color=mix(color,ink,(1.-exp(-2.5*WELL_INK*pulse*dt))*smoothstep(radius,.3*radius,d));\r\n    }\r\n    // word pigment lands where the lettering dissolves this frame; alpha marks it as fresh\r\n    for(int i=NO_UNROLL;i<wordCount;i++){\r\n        int w=i;\r\n        float release=wordTimes[i].y;\r\n        float now=clamp((t-release)/RELEASE,0.,1.),before=clamp((t-lyricDelta-release)/RELEASE,0.,1.);\r\n        if(now<=before)continue;\r\n        // In 3D mode the pigment lands where the glyph is painted on the sheet.\r\n        vec2 local=((glyph3D!=0?layoutPoint(q):s)-words[i].xy)/words[i].z;\r\n        if(local.x<-.2||local.x>words[i].w+.2||local.y<-.32||local.y>.9)continue;\r\n        float ink=smoothstep(.535,.495,wordInk(iChannel1,w,local));\r\n        float amount=1.-exp(-2.4*max(0.,released(local,now)-released(local,before))*ink);\r\n        color=mix(color,.9*wordColor(w),amount);\r\n        fresh=1.-(1.-fresh)*(1.-amount);\r\n    }\r\n    fragColor=vec4(color,fresh);\r\n}\r\nvoid mainImage(out vec4 fragColor,in vec2 fragCoord){\r\n    fluid(fragColor,fragCoord);\r\n    // the corner keeps the frame-time count in place of fresh pigment\r\n    if(max(fragCoord.x,fragCoord.y)<1.)fragColor.a=nextCount(texelFetch(iChannel0,ivec2(0),0).a);\r\n}\r\n";
}));
// src/ui/sandglint/flakes.glsl?raw
var flakes_default;
var init_flakes = __esmMin((() => {
	flakes_default = "// glitter sparkle: positive is sharper, brighter glints that twinkle faster and catch the colors too;\r\n// negative calms the flakes: slower/frozen spin, matte faces, dimmer pigment tones and no hot glints\r\nuniform float SPARKLE;\r\n// glow and extra shine where word pigment has just been dropped in\r\nuniform float FRESH_SHINE;\r\n// distance in focus, in world units from the eye\r\nuniform float FOCUS;\r\n// lens opening, larger blurs the near and far glitter more\r\nuniform float APERTURE;\r\n\r\n// the glitter is scattered over a 10x10 floor in a 512x512 grid of cells, four flakes to a cell\r\nuniform float flakeSize;\r\nconst float CELL=10./512.;\r\n// a new generation of glitter is scattered every 3 s and rides the flow for 9 s; each flake shows for 6 of them, growing in and out over FADE seconds\r\nconst float GENERATION=3.;\r\nconst float FADE=.6;\r\n// GGX single-bounce energy by the cosine to the eye, at the lowest and highest roughness\r\nconst vec2 BRDF_ENERGY[32]=vec2[32](vec2(.963485579,.935543537),vec2(.927107471,.856176674),vec2(.900337964,.797831237),vec2(.883154088,.749926031),vec2(.874827313,.709445238),vec2(.872618822,.674226046),vec2(.874337569,.643178701),vec2(.878454942,.61544776),vec2(.884102723,.59042716),vec2(.890457196,.567594469),vec2(.897530086,.546785951),vec2(.904364995,.527685225),vec2(.911172523,.509999931),vec2(.917560591,.49359557),vec2(.92333964,.478318483),vec2(.928835802,.464052081),vec2(.933787648,.45069164),vec2(.93809043,.438145876),vec2(.942026013,.426344514),vec2(.945628572,.415208369),vec2(.94875777,.40469411),vec2(.951823748,.394740194),vec2(.954590956,.385292202),vec2(.956919742,.37631771),vec2(.959003824,.367791981),vec2(.960959041,.359659016),vec2(.962808697,.351913631),vec2(.964451634,.344512403),vec2(.965854815,.337443024),vec2(.967271737,.330670536),vec2(.968507921,.324181944),vec2(.969594822,.317962229));\r\n// the centre ray's nearest flake so far; a ray that meets none keeps its floor distance\r\nstruct Hit{\r\n    float t;\r\n    vec2 centre;\r\n    uint seed;\r\n    int layer;\r\n};\r\n// the same for the four corner rays of a pixel, a quarter pixel off its centre, side by side in vec4 lanes\r\nstruct Corners{\r\n    vec4 t,cx,cz,layer;\r\n    uvec4 seed;\r\n};\r\n// what shading needs of a flake apart from the ray: normal, paint, roughness squared, blend between the energy columns, shine\r\nstruct Look{\r\n    vec3 n,albedo;\r\n    float a2,blend,shine;\r\n};\r\n// two numbers in [0,1) from a flake's seed; the seed is already well mixed, so one multiply and shift per lane is enough\r\nvec2 rnd2(uint seed,uint lane){\r\n    uint h=(seed^lane*0x9e3779b9u)*0x85ebca6bu;\r\n    h^=h>>16;\r\n    return vec2(h&0xffffu,h>>16)/65536.;\r\n}\r\nmat3 rotation(float angle,vec3 axis){\r\n    float c=cos(angle),s=sin(angle),t=1.-c;\r\n    vec3 n=normalize(axis);\r\n    return mat3(t*n.x*n.x+c,t*n.x*n.y+s*n.z,t*n.x*n.z-s*n.y,t*n.x*n.y-s*n.z,t*n.y*n.y+c,t*n.y*n.z+s*n.x,t*n.x*n.z+s*n.y,t*n.y*n.z-s*n.x,t*n.z*n.z+c);\r\n}\r\n// layer 0 spins fast and glints, layer 1 carries the pigment color\r\nmat3 flakeRotation(uint seed,int layer){\r\n    vec2 rate=layer==0?vec2(.0392,.0196):vec2(.0118,.0039),a=rnd2(seed,3u);\r\n    // At the quiet end (-1.5) both layers hold still; at 0 they return to their normal drift.\r\n    float twinkle=SPARKLE>=0.?(layer==0?1.+.5*SPARKLE:1.):1.+SPARKLE/1.5;\r\n    float spin=(a.y*rate.y+rate.x)*15.*(rnd2(seed,2u).y<.5?-1.:1.)*max(0.,twinkle);\r\n    return rotation(mod((a.x*2.-1.)*2.*TAU+spin*iTime,TAU),vec3(rnd2(seed,4u),rnd2(seed,5u).x));\r\n}\r\nvec3 flakeOffset(uint seed,int layer,vec2 centre){return vec3(centre.x,(rnd2(seed,2u).x-.5)*.05+(layer==0?.0394:.0359),centre.y)-EYE;}\r\n// GGX from one light, with the energy single scattering loses added back\r\nvec3 light(vec3 l,float power,vec3 v,vec3 n,vec3 albedo,float a2,float energy){\r\n    vec3 h=normalize(l+v);\r\n    float NoL=clamp(dot(n,l),0.,1.),NoV=clamp(dot(n,v),0.,1.),NoH=dot(n,h);\r\n    vec3 f=albedo+(1.-albedo)*pow(max(1.-dot(h,v),0.),5.);\r\n    float d=NoH*NoH*(a2-1.)+1.;\r\n    float smith=.5/max(NoL*sqrt(NoV*NoV*(1.-a2)+a2)+NoV*sqrt(NoL*NoL*(1.-a2)+a2),.0001);\r\n    return f*(1.+albedo*(1.-energy)/energy)*a2/(PI*d*d)*smith*NoL*power;\r\n}\r\n// where sheet point q sat when each of the three living generations was scattered, traced back six midpoint steps per generation\r\nvoid generationOrigins(vec2 q,float t,float aspect,out vec2 newest,out vec2 middle,out vec2 oldest){\r\n    ivec2 swirls=ivec2(vortexCount);\r\n    float born=floor(t/GENERATION)*GENERATION,tau=t,h=(t-born)/6.;\r\n    vec2 mid=q;\r\n    newest=middle=q;\r\n    // the half step and the whole step take turns, so the flow is written out once\r\n    for(int i=NO_UNROLL;i<36;i++){\r\n        bool midway=(i&1)==0;\r\n        vec2 v=sheetFlow(midway?q:mid,midway?tau:tau-.5*h,swirls);\r\n        if(midway)mid=q-.5*h*v;\r\n        else{\r\n            q-=h*v;\r\n            tau-=h;\r\n            if(i==11){newest=q;tau=born;h=GENERATION/6.;}\r\n            else if(i==23){middle=q;tau=born-GENERATION;}\r\n        }\r\n    }\r\n    oldest=q;\r\n}\r\n// a flake is about a pixel wide, so its square projects to the screen as a parallelogram; the five sample points of the pixel at s keep it if they fall inside and it is the nearest yet\r\nvoid touch(vec3 oc,float dist,mat3 r,vec2 centre,float halfSize,uint seed,int layer,vec2 s,float quarter,inout Hit h0,inout Corners c){\r\n    float z=dot(oc,CAM_FORWARD);\r\n    vec2 sc=vec2(dot(oc,CAM_RIGHT),dot(oc,CAM_UP))*CAM_ZOOM/z;\r\n    vec3 jx=(CAM_RIGHT*CAM_ZOOM-sc.x*CAM_FORWARD)/z,jy=(CAM_UP*CAM_ZOOM-sc.y*CAM_FORWARD)/z;\r\n    vec2 a=vec2(dot(jx,r[0]),dot(jy,r[0]))*halfSize,b=vec2(dot(jx,r[1]),dot(jy,r[1]))*halfSize;\r\n    float det=a.x*b.y-a.y*b.x;\r\n    if(abs(det)<1e-20)return;\r\n    // the pixel centre in the square's own coordinates, then how they move towards the corners\r\n    vec2 d=(s-sc)/det,du=vec2(b.y,-b.x)*quarter/det,dv=vec2(-a.y,a.x)*quarter/det;\r\n    float u=b.y*d.x-b.x*d.y,v=a.x*d.y-a.y*d.x;\r\n    if(max(abs(u),abs(v))<=1.&&dist<h0.t)h0=Hit(dist,centre,seed,layer);\r\n    const vec4 SX=vec4(-1.,1.,-1.,1.),SY=vec4(-1.,-1.,1.,1.);\r\n    vec4 cu=u+SX*du.x+SY*du.y,cv=v+SX*dv.x+SY*dv.y;\r\n    bvec4 hit=bvec4(vec4(lessThanEqual(max(abs(cu),abs(cv)),vec4(1.)))*vec4(lessThan(vec4(dist),c.t)));\r\n    c.t=mix(c.t,vec4(dist),hit);\r\n    c.cx=mix(c.cx,vec4(centre.x),hit);\r\n    c.cz=mix(c.cz,vec4(centre.y),hit);\r\n    c.layer=mix(c.layer,vec4(layer),hit);\r\n    c.seed+=uvec4(hit)*(uvec4(seed)-c.seed);\r\n}\r\n// one flake, carried by the flow from its place at birth, tested against all five rays\r\nvoid flake(ivec2 cell,uint seed,int layer,float age,vec2 origin,mat2 toWorld,vec2 sheet,vec3 d0,vec2 s,float quarter,float spread,inout Hit h0,inout Corners corners){\r\n    vec2 r=rnd2(seed,0u);\r\n    float shown=r.x*GENERATION,grow=smoothstep(shown,shown+FADE,age)*(1.-smoothstep(shown+2.*GENERATION-FADE,shown+2.*GENERATION,age));\r\n    if(grow<=0.)return;\r\n    vec2 xz=sheet+toWorld*((vec2(cell)+rnd2(seed,1u))*CELL-5.-origin);\r\n    vec3 oc=flakeOffset(seed,layer,xz);\r\n    float halfSize=(r.y*.0157+.0314)*.1*grow*flakeSize;\r\n    // cheap reject before the rotation: the flake must pass within reach of the centre ray, spread covering the corners\r\n    vec3 miss=cross(oc,d0);\r\n    float dist=length(oc),reach=1.5*halfSize+spread*dist;\r\n    if(dot(miss,miss)>reach*reach)return;\r\n    touch(oc,dist,flakeRotation(seed,layer),xz,halfSize,seed,layer,s,quarter,h0,corners);\r\n}\r\n// walks the cells this generation's flakes were born in, along the centre ray's path through the glitter layer mapped back to birth\r\nvoid traceFlakes(vec3 d0,vec2 s,float quarter,float spread,int generation,float age,vec2 origin,mat2 toBirth,vec2 sheet,inout Hit h0,inout Corners corners){\r\n    float enter=(.07-EYE.y)/d0.y,leave=(.005-EYE.y)/d0.y;\r\n    mat2 toWorld=inverse(toBirth);\r\n    vec2 along=toBirth*d0.xz,p0=(origin+toBirth*(EYE.xz+d0.xz*enter-sheet)+5.)/CELL,direction=sign(along);\r\n    ivec2 cell=ivec2(floor(p0));\r\n    vec2 safeRay=vec2(abs(along.x)<1e-9?(along.x<0.?-1e-9:1e-9):along.x,abs(along.y)<1e-9?(along.y<0.?-1e-9:1e-9):along.y);\r\n    vec2 delta=abs(vec2(CELL)/safeRay),next=(vec2(cell)+max(direction,vec2(0.))-p0)*CELL/safeRay;\r\n    next=mix(next,vec2(1e30),equal(direction,vec2(0.)));\r\n    uint generationHash=hashU(uint(generation)*0x2c1b3c6du^0xcb1ab31fu);\r\n    for(int step=NO_UNROLL;step<48;step++){\r\n        // one full hash per cell; a multiply gives each of its four flakes its own seed\r\n        uint cellHash=hashCell(cell,generationHash);\r\n        for(int k=NO_UNROLL;k<4;k++)flake(cell,(cellHash^uint(k+1)*0x632be59bu)*0x7feb352du,k>>1,age,origin,toWorld,sheet,d0,s,quarter,spread,h0,corners);\r\n        float boundary=enter+min(next.x,next.y);\r\n        // done past the glitter layer, or once every ray has met a flake nearer than any cell still ahead\r\n        if(boundary>=leave||max(h0.t,max(max(corners.t.x,corners.t.y),max(corners.t.z,corners.t.w)))<=boundary)break;\r\n        if(next.x<next.y){next.x+=delta.x;cell.x+=int(direction.x);}\r\n        else{next.y+=delta.y;cell.y+=int(direction.y);}\r\n    }\r\n}\r\nLook flakeLook(Hit hit){\r\n    vec3 n=flakeRotation(hit.seed,hit.layer)[2];\r\n    n=dot(flakeOffset(hit.seed,hit.layer,hit.centre),n)>0.?-n:n;\r\n    vec4 pigment=textureLod(iChannel0,screenUv(sheetScreen(hit.centre),iResolution.xy),0.);\r\n    // each flake keeps its own slight tint of the pigment under it\r\n    vec3 albedo=2.49*pigment.rgb*(.75+.5*vec3(rnd2(hit.seed,6u),rnd2(hit.seed,7u).x));\r\n    float quiet=clamp(-SPARKLE/1.5,0.,1.);\r\n    float roughness=1.-.2*max(SPARKLE,0.);\r\n    if(hit.layer==0){\r\n        vec2 glint=rnd2(hit.seed,8u);\r\n        if(glint.y<.5)albedo=mix(albedo,.8*vec3(1.,.47,.27)*glint.x*glint.x*glint.x,1.-quiet);\r\n        albedo*=SPARKLE>=0.?1.+.8*SPARKLE:1.-.5*quiet;\r\n        roughness=.3-.08*max(SPARKLE,0.)+.27*quiet;\r\n    }\r\n    roughness*=roughness;\r\n    return Look(n,albedo,roughness*roughness,clamp((roughness-.1537870049980777)/.8462129950019223,0.,1.),1.+FRESH_SHINE*pigment.a);\r\n}\r\nvec3 shade(Look f,vec3 rd){\r\n    // the energy table depends on the eye, not the light, so both lights share one lookup\r\n    float x=clamp(clamp(dot(f.n,-rd),0.,1.)*32.-.5,0.,31.);\r\n    vec2 table=mix(BRDF_ENERGY[int(x)],BRDF_ENERGY[min(int(x)+1,31)],fract(x));\r\n    float energy=mix(table.x,table.y,f.blend);\r\n    vec3 lit=light(vec3(.50373936,.69598544,-.51169336),10.,-rd,f.n,f.albedo,f.a2,energy)+light(vec3(.04815805,-.39421037,-.91776264),4.5,-rd,f.n,f.albedo,f.a2,energy);\r\n    return lit*f.shine;\r\n}\r\nvoid mainImage(out vec4 fragColor,in vec2 fragCoord){\r\n    float scale=viewScale(iChannel0);\r\n    if(any(greaterThanEqual(fragCoord,viewEdge(scale,iResolution.xy))))discard;\r\n    vec2 res=iResolution.xy*scale;\r\n    vec2 s=screenPos(fragCoord,res),sheet=sheetPoint(s);\r\n    vec2 newest,middle,oldest;\r\n    generationOrigins(sheet,iTime,res.x/res.y,newest,middle,oldest);\r\n    // the flow is smooth across a pixel, so neighbouring pixels give the local map from the sheet to each generation's birth places\r\n    mat2 fromSheet=inverse(mat2(dFdx(sheet),dFdy(sheet)));\r\n    mat2 birth0=mat2(dFdx(newest),dFdy(newest))*fromSheet,birth1=mat2(dFdx(middle),dFdy(middle))*fromSheet,birth2=mat2(dFdx(oldest),dFdy(oldest))*fromSheet;\r\n    vec3 d0=viewRay(s);\r\n    const vec4 SX=vec4(-1.,1.,-1.,1.),SY=vec4(-1.,-1.,1.,1.);\r\n    float quarter=.5/res.y;\r\n    vec4 sx=s.x+SX*quarter,sy=s.y+SY*quarter;\r\n    vec4 dx=CAM_RIGHT.x*sx+CAM_UP.x*sy+CAM_FORWARD.x*CAM_ZOOM,dy=CAM_RIGHT.y*sx+CAM_UP.y*sy+CAM_FORWARD.y*CAM_ZOOM,dz=CAM_RIGHT.z*sx+CAM_UP.z*sy+CAM_FORWARD.z*CAM_ZOOM;\r\n    Hit h0=Hit(-EYE.y/d0.y,vec2(0.),0u,-1);\r\n    Corners corners=Corners(-EYE.y/(dy*inversesqrt(dx*dx+dy*dy+dz*dz)),vec4(0.),vec4(0.),vec4(-1.),uvec4(0u));\r\n    float born=floor(iTime/GENERATION),spread=1./(res.y*CAM_ZOOM);\r\n    for(int g=NO_UNROLL;g<3;g++)traceFlakes(d0,s,quarter,spread,int(born)-g,iTime-(born-float(g))*GENERATION,g==0?newest:(g==1?middle:oldest),g==0?birth0:(g==1?birth1:birth2),sheet,h0,corners);\r\n    // each ray shows the opaque flake it hits or the sheet beneath; the centre ray also sets the depth\r\n    vec4 pigment=textureLod(iChannel0,screenUv(sheetScreen(EYE.xz-EYE.y/d0.y*d0.xz),res),0.);\r\n    vec3 ground=pigment.rgb*(vec3(1.,.498,1.)+FRESH_SHINE*pigment.a),colour=vec3(0.);\r\n    Look look=Look(vec3(0.),vec3(0.),0.,0.,0.);\r\n    Hit last=Hit(0.,vec2(0.),0u,-1);\r\n    for(int k=NO_UNROLL;k<5;k++){\r\n        Hit hit=h0;\r\n        vec3 rd=d0;\r\n        if(k>0){\r\n            // lane k-1 of the corners, picked with a one-hot mask\r\n            vec4 e=vec4(equal(ivec4(1,2,3,4),ivec4(k)));\r\n            uvec4 u=uvec4(e);\r\n            rd=viewRay(s+quarter*vec2(dot(SX,e),dot(SY,e)));\r\n            hit=Hit(dot(corners.t,e),vec2(dot(corners.cx,e),dot(corners.cz,e)),corners.seed.x*u.x+corners.seed.y*u.y+corners.seed.z*u.z+corners.seed.w*u.w,int(dot(corners.layer,e)));\r\n        }\r\n        if(hit.layer<0){\r\n            colour+=.2*ground;\r\n            continue;\r\n        }\r\n        // neighbouring rays often meet the same flake, which only needs looking up once\r\n        if(hit.seed!=last.seed||hit.layer!=last.layer){\r\n            look=flakeLook(hit);\r\n            last=hit;\r\n        }\r\n        colour+=.2*shade(look,rd);\r\n    }\r\n    // the lens blur of the centre ray's depth, measured from one unit behind the eye\r\n    float away=1.+dot(d0*h0.t,CAM_FORWARD);\r\n    fragColor=vec4(colour,.2*(away-FOCUS)/away*(APERTURE/(FOCUS-APERTURE))/.024);\r\n}\r\n";
}));
// src/ui/sandglint/lens.glsl?raw
var lens_default;
var init_lens = __esmMin((() => {
	lens_default = "// Shirley's concentric map from the unit square to the lens disk\r\nvec2 disk(vec2 coordinate){\r\n    float x=2.*coordinate.x-1.,y=2.*coordinate.y-1.,radius=y,angle;\r\n    if(x*x>y*y){radius=x;angle=PI*.25*y/x;}\r\n    else angle=PI*.25*x/y+PI*.5;\r\n    return vec2(cos(angle)/(iResolution.x/iResolution.y),sin(angle))*radius;\r\n}\r\nvoid mainImage(out vec4 fragColor,in vec2 fragCoord){\r\n    vec2 res=iResolution.xy;\r\n    vec4 view=viewOf(iChannel1,res);\r\n    if(any(greaterThanEqual(fragCoord,viewEdge(view.x,res))))discard;\r\n    vec2 uv=fragCoord/(res*view.x);\r\n    float centerLens=viewLod(iChannel0,uv,0.,view).a,centerBlur=blurRadius(centerLens),totalWeight=0.;\r\n    vec4 total=vec4(0.);\r\n    // 8x8 lens samples; alpha carries the blur radius on to the refine pass\r\n    for(int row=0;row<8;row++)for(int column=0;column<8;column++){\r\n        vec2 coordinate=uv+disk((vec2(column,row)+.5)/8.)*centerBlur;\r\n        if(any(lessThan(coordinate,vec2(0.)))||any(greaterThan(coordinate,vec2(1.))))continue;\r\n        float lens=viewLod(iChannel0,coordinate,0.,view).a,blur=blurRadius(lens),weight=dofWeight(centerBlur,centerLens,blur,lens);\r\n        total+=vec4(viewLod(iChannel0,coordinate,.9,view).rgb,blur)*weight;\r\n        totalWeight+=weight;\r\n    }\r\n    fragColor=total/max(totalWeight,1e-8);\r\n}\r\n";
}));
// src/ui/sandglint/refine.glsl?raw
var refine_default;
var init_refine = __esmMin((() => {
	refine_default = "// the bokeh refine: a 3x3 gather sized by the blur radius, weighted against depth so edges stay clean\r\nvoid mainImage(out vec4 fragColor,in vec2 fragCoord){\r\n    vec2 res=iResolution.xy;\r\n    vec4 view=viewOf(iChannel2,res);\r\n    vec2 edge=viewEdge(view.x,res),uv=fragCoord/(res*view.x);\r\n    // past the drawn area the edge colour carries on, so the Image's wide bloom reads no stale texels\r\n    if(any(greaterThanEqual(fragCoord,edge))){\r\n        vec3 colour=viewLod(iChannel0,min(fragCoord,edge-.5)/(res*view.x),0.,view).rgb;\r\n        fragColor=vec4(colour,dot(colour*vec3(greaterThan(colour,vec3(.239))),vec3(.2126,.7152,.0722)));\r\n        return;\r\n    }\r\n    vec4 center=viewLod(iChannel0,uv,0.,view),total=vec4(0.);\r\n    float centerLens=viewLod(iChannel1,uv,0.,view).a,totalWeight=0.;\r\n    for(int k=NO_UNROLL;k<9;k++){\r\n        vec2 coordinate=uv+vec2(float(k%3-1)/(iResolution.x/iResolution.y),float(k/3-1))*.085*center.a;\r\n        vec4 neighbour=viewLod(iChannel0,coordinate,0.,view);\r\n        float weight=dofWeight(center.a,centerLens,neighbour.a,viewLod(iChannel1,coordinate,0.,view).a);\r\n        total+=neighbour*weight;\r\n        totalWeight+=weight;\r\n    }\r\n    vec3 colour=total.rgb/max(totalWeight,1e-8);\r\n    fragColor=vec4(colour,dot(colour*vec3(greaterThan(colour,vec3(.239))),vec3(.2126,.7152,.0722)));\r\n}\r\n";
}));
// src/ui/sandglint/image.glsl?raw
var image_default;
var init_image = __esmMin((() => {
	image_default = "uniform int flyingMask;\r\nuniform float bloomAmount,filmGrain,brightness,sceneTint;\r\n\r\n\r\n// chromatic aberration: red and blue smeared radially in opposite directions, 18 taps each\r\nvec4 chromatic(vec2 uv,vec4 view){\r\n    vec2 towardCenter=vec2(.5)-uv;\r\n    vec4 result=viewLod(iChannel0,uv,0.,view);\r\n    float red=0.,blue=0.;\r\n    // the taps are a fraction of a pixel apart, so each bilinear fetch between two of them stands for both\r\n    for(int index=NO_UNROLL;index<9;index++){\r\n        float displacement=(float(index)*2.+.5)*.000235294122;\r\n        red+=viewLod(iChannel0,uv-towardCenter*displacement,0.,view).r;\r\n        blue+=viewLod(iChannel0,uv+towardCenter*displacement,0.,view).b;\r\n    }\r\n    result.r=red/9.;\r\n    result.b=blue/9.;\r\n    return result;\r\n}\r\n// blooms only the light above the threshold, tinted by the colour around it: a 7x7 binomial blur of a small mip, the two outer taps on each side merged into one bilinear fetch\r\nvec3 bloom(vec2 uv,vec4 view){\r\n    vec2 stepUv=.02352941185*vec2(1.,iResolution.x/iResolution.y);\r\n    const float AT[5]=float[5](-15./7.,-1.,0.,1.,15./7.),WEIGHT[5]=float[5](7.,15.,20.,15.,7.);\r\n    vec4 total=vec4(0.);\r\n    for(int k=NO_UNROLL;k<25;k++)total+=viewLod(iChannel0,uv+vec2(AT[k%5],AT[k/5])*stepUv,5.,view)*WEIGHT[k%5]*WEIGHT[k/5];\r\n    return total.rgb/max(dot(total.rgb,vec3(.2126,.7152,.0722)),1e-6)*total.a/4096.;\r\n}\r\nvec3 aces(vec3 color){\r\n    color=max(color,vec3(0.));\r\n    vec3 a=vec3(dot(vec3(.59719,.35458,.04823),color),dot(vec3(.076,.90834,.01566),color),dot(vec3(.0284,.13383,.83777),color));\r\n    vec3 mapped=(a*(a+.0245786)-.000090537)/(a*(.983729*a+.432951)+.238081);\r\n    return clamp(vec3(dot(vec3(1.60475,-.53108,-.07367),mapped),dot(vec3(-.10208,1.10813,-.00605),mapped),dot(vec3(-.00327,-.07276,1.07602),mapped)),0.,1.);\r\n}\r\n// the grade, a fitted curve per channel\r\nvec3 gradeCurve(vec3 color){\r\n    vec3 value=vec3(28.2009178,-4.47737138,20.4365427);\r\n    value=value*color+vec3(-101.437163,13.6101229,-63.9569408);\r\n    value=value*color+vec3(136.645712,-16.442739,79.084147);\r\n    value=value*color+vec3(-88.0052381,9.97617983,-48.5028081);\r\n    value=value*color+vec3(29.3367147,-3.05535481,15.0955054);\r\n    value=value*color+vec3(-4.0966274,1.35431496,-1.50459414);\r\n    value=value*color+vec3(.351631336,.0282354678,.293262509);\r\n    return clamp(value*color+vec3(-.00198259751,.00569606752,.0057168624),0.,1.);\r\n}\r\nvec3 toSrgb(vec3 color){return mix(1.055*pow(color,vec3(1./2.4))-.055,color*12.92,lessThanEqual(color,vec3(.0031308)));}\r\nvec4 random4(vec2 coordinate){\r\n    float value=sin(dot(coordinate,vec2(12.9898,78.233)))*43758.5453;\r\n    return fract(value*vec4(1.,1.2154,1.3453,1.3647))*2.-1.;\r\n}\r\nfloat noise3(vec3 coordinate){\r\n    vec3 grid=floor(coordinate)/256.+.5/256.,local=fract(coordinate),u=vec3(quintic(local.x),quintic(local.y),quintic(local.z));\r\n    float total=0.;\r\n    for(int k=NO_UNROLL;k<8;k++){\r\n        vec3 corner=vec3(k>>2,(k>>1)&1,k&1),weight=mix(1.-u,u,corner);\r\n        vec3 gradient=random4(vec2(random4(grid.xy+corner.xy/256.).w,grid.z+corner.z/256.)).xyz*4.-1.;\r\n        total+=dot(gradient,local-corner)*weight.x*weight.y*weight.z;\r\n    }\r\n    return total;\r\n}\r\nvec2 rotateUv(vec2 coordinate,float angle){\r\n    float aspect=iResolution.x/iResolution.y,c=cos(angle),s=sin(angle);\r\n    coordinate.x*=aspect;\r\n    coordinate=vec2(c*coordinate.x-s*coordinate.y,s*coordinate.x+c*coordinate.y);\r\n    coordinate.x/=aspect;\r\n    return coordinate;\r\n}\r\n// film grain: still gradient noise under two pixels across, one rotated layer per channel, strongest in the mid tones\r\nvec3 grain(vec3 color,vec2 uv){\r\n    vec2 frequency=iResolution.xy/1.79019609,nativeUv=vec2(uv.x,1.-uv.y);\r\n    vec3 noise;\r\n    for(int c=NO_UNROLL;c<3;c++)noise[c]=noise3(vec3(rotateUv(nativeUv,c==0?1.425:(c==1?3.892:5.835))*frequency,float(c)));\r\n    noise=mix(vec3(noise.r),noise,.501960813999176);\r\n    float luminance=dot(color,vec3(.3,.587,.114))*.556862771511078,reverse=clamp((luminance-.2)/-.2,0.,1.);\r\n    reverse=reverse*reverse*(3.-2.*reverse);\r\n    return color+noise*(1.-pow(reverse+luminance,4.))*.0372549027204514*filmGrain;\r\n}\r\n// the readable word layer: plain letters from our side of the surface that cast a soft shadow on the glitter, then dissolve into the fluid with a few glints as they go\r\nvec4 lettering(vec2 s,float t){\r\n    vec4 layer=vec4(0.);\r\n    if(wordCount<=0)return layer;\r\n    // The sheet point this fragment sees, converted back to layout coordinates\r\n    // through the reference camera (so the letters live on the sheet in 3D mode).\r\n    vec2 plane=glyph3D!=0?layoutPoint(sheetPoint(s)):s;\r\n    for(int i=NO_UNROLL;i<wordCount;i++){\r\n        if((flyingMask & (1<<i))!=0)continue;\r\n        int w=i;\r\n        float age=t-wordTimes[i].x,release=clamp((t-wordTimes[i].y)/RELEASE,0.,1.);\r\n        if(age<0.||release>=1.)continue;\r\n        vec2 local=(plane-words[i].xy)/words[i].z;\r\n        // Glyph units per screen pixel, so anti-aliasing stays right under perspective.\r\n        float pixel=max(length(dFdx(local)),length(dFdy(local)));\r\n        if(local.x<-.58||local.x>words[i].w+.58||local.y<-.78||local.y>1.5)continue;\r\n        vec4 ink=paintInk(w,local,release,pixel,-100.,100.,0.);\r\n        layer=layer*(1.-ink.a)+ink;\r\n    }\r\n    return layer;\r\n}\r\nvoid mainImage(out vec4 fragColor,in vec2 fragCoord){\r\n    vec2 uv=fragCoord/iResolution.xy;\r\n    vec4 view=viewOf(iChannel2,iResolution.xy);\r\n    vec3 hdr=chromatic(uv,view).rgb+bloomAmount*bloom(uv,view);\r\n    if(sceneTint>0.){\r\n        float v=clamp(dot(hdr,vec3(.21,.72,.07)),0.,1.);\r\n        vec3 tint=mix(WORD_COLORS[0],WORD_COLORS[1],smoothstep(.0,.3,v));\r\n        tint=mix(tint,WORD_COLORS[2],smoothstep(.3,.95,v));\r\n        hdr=mix(hdr,(.16+tint)*max(hdr.r,max(hdr.g,hdr.b)),sceneTint);\r\n    }\r\n    vec3 color=toSrgb(gradeCurve(grain(aces(hdr*brightness),uv)));\r\n    vec4 words=lettering(screenPos(fragCoord,iResolution.xy),iTime);\r\n    fragColor=vec4(color*(1.-words.a)+words.rgb,1.);\r\n}\r\n";
}));
// src/ui/sandglint/ink.glsl?raw
var ink_default;
var init_ink = __esmMin((() => {
	ink_default = "// letter weight, higher is bolder\r\nconst float WORD_WEIGHT=.001;\r\n// flat ink-to-accent face with optional shadow/bevel, shared by resting words and entering glyphs\r\nuniform float WORD_SHADOW,bevel,letterTint;\r\n\r\n// Sample the word's SDF inside one glyph's cell. Decoration offsets may reach\r\n// past the cell; continue the distance field there so shadow tails taper\r\n// naturally instead of ending on a slice boundary.\r\nfloat cellField(int w,vec2 p,vec2 bounds){\r\n    float outside=max(max(bounds.x-p.x,p.x-bounds.y),0.);\r\n    vec2 q=vec2(clamp(p.x,bounds.x,bounds.y),p.y);\r\n    float edge=wordInk(iChannel1,w,q)-.5-WORD_WEIGHT;\r\n    if(outside<=0.)return edge;\r\n    // Outside the slice, distance is measured from the inked part of its edge.\r\n    // Adding a flat horizontal offset to a negative edge value would make the\r\n    // whole padded strip glow (a visible rectangle) wherever a cut crosses ink.\r\n    float gap=max(0.,edge);\r\n    return sqrt(outside*outside+gap*gap);\r\n}\r\n\r\n// Shared by the resting word atlas and the entering glyph quads.\r\n// clipLeft/clipRight delimit the glyph cell inside a flushed (padded) flight quad.\r\nvec4 paintInk(int w,vec2 local,float release,float pixel,float clipLeft,float clipRight,float unused){\r\n    // some cells of the strokes hold a glint that flashes as the dissolve passes it\r\n    ivec2 cell=ivec2(floor(local/.06));\r\n    uint glintHash=hashCell(cell,uint(1000.*max(0.,wordTimes[w].y)));\r\n    vec2 glint=(vec2(cell)+.5+(vec2(hash1(glintHash),hash1(glintHash^1u))-.5)*.35)*.06;\r\n    vec2 shadowLocal=local-vec2(.002,-.017);\r\n    vec2 bounds=vec2(clipLeft,clipRight);\r\n    // letter, its two bevel slopes, shadow and, while dissolving, the glint's stroke, all through one font lookup so it compiles once\r\n    vec4 field=vec4(1.);\r\n    float glintField=1.;\r\n    int lookups=release>0.?5:4;\r\n    for(int k=0;k<lookups;k++){\r\n        vec2 probe=k==3?shadowLocal:(k==4?glint:local+.02*vec2(k==1,k==2));\r\n        float f=cellField(w,probe,bounds);\r\n        if(k<4)field[k]=f;\r\n        else glintField=f;\r\n    }\r\n    vec3 pigment=wordColor(w);\r\n    pigment/=max(pigment.r,max(pigment.g,pigment.b));\r\n    float aa=max(.003,.64*pixel);\r\n    float dissolve=released(local,release);\r\n    // Solid ink stays inside its own cell: tails use the continued field, while\r\n    // a neighbouring glyph is never redrawn as the slices pull apart.\r\n    float inkField=local.x<clipLeft||local.x>clipRight?1.:field.x;\r\n    float alpha=(1.-smoothstep(-aa,aa,inkField))*(1.-dissolve);\r\n    // A pale, continuous face across the phrase. The stronger pigment\r\n    // reaches the edge of the ink just before that stroke turns to dust.\r\n    float height=smoothstep(-.1,CAP_HEIGHT,local.y);\r\n    float tint=letterTint*(.32+.68*letterTint);\r\n    float wash=mix(tint*(1.-.57*height),.88,released(local,1.32*release));\r\n    // Folia: host keyword colours are meant to be noticed, not just a faint tint\r\n    // like the rotating palette. Raise the pigment wash for a keyword token so the\r\n    // theme colour reads clearly on the glyph while keeping the same bevel/shadow.\r\n    if(KEYWORD_COLORS[w].a>.5) wash=clamp(wash*1.9+.22,0.,.92);\r\n    vec3 face=mix(vec3(.956,.946,.938),vec3(1.,.998,.985),height);\r\n    vec3 color=mix(face,pigment,wash);\r\n    // Light catches the upper rim; a soft contact shadow keeps fine strokes\r\n    // readable over bright flakes without a solid outline.\r\n    vec2 slope=(field.yz-field.x)*bevel*smoothstep(-.035,.002,field.x);\r\n    float rim=dot(slope,vec2(-.28,.67));\r\n    color=color*(1.+min(0.,rim)*.46)+vec3(max(0.,rim));\r\n    float reflection=local.y-.31+(local.x-.5*words[w].w)*.062;\r\n    color+=vec3(.04,.045,.05)*exp(-72.*reflection*reflection)*min(1.,bevel*.14);\r\n    color=clamp(color,0.,1.)*alpha;\r\n    // Optional soft contact shadow, using the continued field near cell edges.\r\n    float contact=1.-smoothstep(-.008,.042,field.x);\r\n    float penumbra=1.-smoothstep(-.035,.128,field.w);\r\n    float shade=WORD_SHADOW*(.46*contact+.69*penumbra)*(1.-released(shadowLocal,release))*(1.-alpha);\r\n    color+=shade*vec3(.034,.028,.07);\r\n    alpha+=shade;\r\n    float r=released(glint,release),pulse=pow(max(0.,4.*r*(1.-r)),10.);\r\n    vec2 offset=(local-glint)/pixel;\r\n    float diamond=exp(-1.45*(abs(offset.x)+abs(offset.y))),rays=exp(-abs(offset.x)*4.-abs(offset.y)*.7)+exp(-abs(offset.y)*4.-abs(offset.x)*.7);\r\n    float glintAlpha=step(.84,hash1(glintHash^2u))*step(glintField,0.)*pulse*min(.95,diamond*.65+rays*.32)*step(clipLeft,local.x)*(1.-step(clipRight,local.x));\r\n    color=color*(1.-glintAlpha)+mix(pigment,vec3(1.),.45)*glintAlpha;\r\n    alpha+=glintAlpha*(1.-alpha);\r\n    return vec4(color,alpha);\r\n}\r\n";
}));
// src/ui/sandglint/arrival.glsl?raw
var arrival_default;
var init_arrival = __esmMin((() => {
	arrival_default = "in vec2 sheetCoord;\r\nflat in vec4 glyphPose;\r\nflat in vec2 glyphScale;\r\nflat in int row;\r\nflat in vec2 sliceBounds;\r\nin float opacity;\r\nvoid mainImage(out vec4 fragColor,in vec2 fragCoord){\r\n    // Recover the glyph's own em coordinates from the plane position so the ink\r\n    // atlas is sampled per fragment and stays crisp under any camera angle.\r\n    vec2 plane=glyph3D!=0?layoutPoint(sheetCoord):sheetCoord;\r\n    float mid=.5*(sliceBounds.x+sliceBounds.y);\r\n    vec2 local=(plane-glyphPose.xy)/glyphPose.z;\r\n    float c=cos(glyphPose.w),s=sin(glyphPose.w);\r\n    vec2 raw=vec2(c*local.x+s*local.y,-s*local.x+c*local.y)/max(vec2(.0001),glyphScale);\r\n    vec2 inkCoord=vec2(mid,.28)+raw;\r\n    float pixel=max(length(dFdx(inkCoord)),length(dFdy(inkCoord)));\r\n    float release=clamp((iTime-wordTimes[row].y)/RELEASE,0.,1.);\r\n    vec4 ink=paintInk(row,inkCoord,release,pixel,sliceBounds.x,sliceBounds.y,0.);\r\n    fragColor=ink*opacity;\r\n}\r\n";
}));
// src/ui/sandglint/arrival.vert.glsl?raw
var arrival_vert_default;
var init_arrival_vert = __esmMin((() => {
	arrival_vert_default = "#version 300 es\r\nprecision highp float;\r\nprecision highp int;\r\nlayout(location=0) in vec4 sliceInfo; // atlas row, glyph slice left/right edges, opacity\r\nlayout(location=1) in vec4 poseA;     // letterPose x, y, rotation, scaleX\r\nlayout(location=2) in vec4 poseB;     // scaleY, padding\r\nuniform vec3 iResolution;\r\nuniform vec4 words[24];\r\nuniform int glyph3D;\r\nuniform mat3 glyphBasis;\r\nuniform vec3 glyphEye;\r\nuniform mat3 basis;\r\nuniform vec3 EYE;\r\nconst float CAM_ZOOM=2.41421342;\r\nconst float SHEET_Y=.04;\r\n// 3D mode: position on the pigment sheet (affine on the plane, so it interpolates\r\n// perspective-correctly). 2D mode: the original layout coordinate.\r\nout vec2 sheetCoord;\r\n// Layout-space glyph centre, height and rotation, flat per slice, so the fragment\r\n// can recover the glyph's own em coordinates exactly under any camera angle.\r\nflat out vec4 glyphPose;\r\nflat out vec2 glyphScale;\r\nflat out int row;\r\nflat out vec2 sliceBounds;\r\nout float opacity;\r\nvoid main(){\r\n    row=int(sliceInfo.x);\r\n    vec4 word=words[row];\r\n    float mid=.5*(sliceInfo.y+sliceInfo.z);\r\n    vec2 corner=vec2(gl_VertexID&1,gl_VertexID>>1);\r\n    // Pad each slice so its light spill and soft shadow have room to finish;\r\n    // the fragment shader keeps the solid ink inside sliceInfo.yz.\r\n    float pad=min(.5,.46+.04*max(.08,sliceInfo.z-sliceInfo.y));\r\n    vec2 inkCoord=vec2(mix(sliceInfo.y-pad,sliceInfo.z+pad,corner.x),mix(-.78,1.50,corner.y));\r\n    sliceBounds=sliceInfo.yz;\r\n    opacity=sliceInfo.w;\r\n    vec2 local=(inkCoord-vec2(mid,.28))*vec2(poseA.w,poseB.x);\r\n    float c=cos(poseA.z),s=sin(poseA.z);\r\n    vec2 center=word.xy+word.z*(vec2(mid,.28)+poseA.xy);\r\n    vec2 layoutPos=center+word.z*mat2(c,s,-s,c)*local;\r\n    glyphPose=vec4(center,word.z,poseA.z);\r\n    glyphScale=vec2(poseA.w,poseB.x);\r\n    if(glyph3D!=0){\r\n        // Layout coordinate -> pigment sheet through the fixed reference camera.\r\n        vec3 ray=glyphBasis[2]*CAM_ZOOM+glyphBasis[0]*layoutPos.x+glyphBasis[1]*layoutPos.y;\r\n        float along=(SHEET_Y-glyphEye.y)/ray.y;\r\n        vec2 q=glyphEye.xz+along*ray.xz;\r\n        sheetCoord=q;\r\n        // Sheet point -> clip space through the live camera with real perspective.\r\n        vec3 v=vec3(q.x,SHEET_Y,q.y)-EYE;\r\n        gl_Position=vec4(dot(v,basis[0])*(iResolution.y/iResolution.x),dot(v,basis[1]),0.,dot(v,basis[2])/CAM_ZOOM);\r\n    }else{\r\n        sheetCoord=layoutPos;\r\n        gl_Position=vec4(layoutPos*vec2(iResolution.y/iResolution.x,1.),0.,1.);\r\n    }\r\n}\r\n";
}));
// src/ui/sandglint/render.ts
var render_exports = /* @__PURE__ */ __exportAll({ createRenderer: () => createRenderer });
function compileProgram(gl, body, vert = vertex) {
	const p = gl.createProgram();
	for (const [kind, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, header + common_default + "\n" + body + main]]) {
		const shader = gl.createShader(kind);
		gl.shaderSource(shader, src);
		gl.compileShader(shader);
		gl.attachShader(p, shader);
		gl.deleteShader(shader);
	}
	gl.linkProgram(p);
	return p;
}
function finishProgram(gl, p) {
	if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
		const error = gl.getAttachedShaders(p)?.map((s) => gl.getShaderInfoLog(s)).join("\n") || gl.getProgramInfoLog(p);
		gl.deleteProgram(p);
		throw Error("Diamond Dust: " + error);
	}
	const u = Object.fromEntries([
		"iChannel0",
		"iChannel1",
		"iChannel2",
		"iResolution",
		"iTime",
		"iTimeDelta",
		"iFrame",
		"lyricDelta",
		"wordCount",
		"words",
		"wordTimes",
		"vortices",
		"vortexCount",
		"basis",
		"EYE",
		"prevBasis",
		"prevEye",
		"FLOW_SPEED",
		"COLOR_FADE",
		"RELEASE",
		"swirlAmount",
		"flowMode",
		"WORD_COLORS",
		"KEYWORD_COLORS",
		"WELL_INK",
		"SPARKLE",
		"FRESH_SHINE",
		"FOCUS",
		"APERTURE",
		"flakeSize",
		"WORD_SHADOW",
		"bevel",
		"letterTint",
		"flyingMask",
		"bloomAmount",
		"filmGrain",
		"brightness",
		"sceneTint",
		"glyph3D",
		"glyphBasis",
		"glyphEye"
	].map((k) => [k, gl.getUniformLocation(p, k)]));
	gl.useProgram(p);
	for (let i = 0; i < 3; i++) gl.uniform1i(u["iChannel" + i], i);
	return {
		p,
		u
	};
}
/**
* Linking six large programs synchronously blocks the main thread for about a
* second in ANGLE/WebView2. Queue all links, then wait for
* KHR_parallel_shader_compile so opening the lyrics page keeps painting its
* transition instead of freezing on the first shader.
*/
async function linkPrograms(gl) {
	const compiled = [
		fluid_default,
		flakes_default,
		lens_default,
		refine_default,
		ink_default + image_default,
		ink_default + arrival_default
	].map((body, i) => compileProgram(gl, body, i === 5 ? arrival_vert_default : vertex));
	const parallel = gl.getExtension("KHR_parallel_shader_compile");
	if (parallel) while (compiled.some((p) => !gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR))) {
		if (gl.isContextLost()) throw Error("流麻闪粉 WebGL 上下文已丢失");
		await new Promise((resolve) => setTimeout(resolve, 4));
	}
	return compiled.map((p) => finishProgram(gl, p));
}
function texture(gl, mips = false) {
	const tex = gl.createTexture();
	gl.bindTexture(gl.TEXTURE_2D, tex);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
	return tex;
}
async function createRenderer(canvas) {
	const context = canvas.getContext("webgl2", {
		alpha: false,
		antialias: false,
		depth: false,
		stencil: false,
		powerPreference: "high-performance"
	});
	if (!context || !(context.getExtension("EXT_color_buffer_float") || context.getExtension("EXT_color_buffer_half_float"))) throw Error("流麻闪粉需要 WebGL2 浮点渲染");
	const gl = context;
	const programs = await linkPrograms(gl);
	if (gl.isContextLost()) throw Error("流麻闪粉 WebGL 上下文已丢失");
	const quads = gl.createVertexArray();
	const instances = gl.createBuffer();
	gl.bindVertexArray(quads);
	gl.bindBuffer(gl.ARRAY_BUFFER, instances);
	for (let i = 0; i < 3; i++) {
		gl.enableVertexAttribArray(i);
		gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16);
		gl.vertexAttribDivisor(i, 1);
	}
	gl.bindVertexArray(null);
	const atlas = texture(gl);
	gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, 1280, 6144);
	let frame = 0, lastTime = -1, w = 0, h = 0;
	function target(mips) {
		const tex = texture(gl, mips);
		const fbo = gl.createFramebuffer();
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
		gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
		if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error("浮点帧缓冲不可用");
		return {
			tex,
			fbo,
			mips
		};
	}
	let layers = [];
	function clear() {
		for (const layer of layers) {
			gl.deleteTexture(layer.tex);
			gl.deleteFramebuffer(layer.fbo);
		}
		layers = [];
	}
	let previous;
	function draw(time, dt, text, reset, settings, view, palette, glyphView) {
		const s = settings;
		const ratio = Math.min(1, Math.sqrt([
			52e4,
			104e4,
			207e4
		][s.quality] / (canvas.width * canvas.height)));
		const width = Math.max(2, 2 * Math.round(canvas.width * ratio / 2)), height = Math.max(2, 2 * Math.round(canvas.height * ratio / 2));
		if (width !== w || height !== h) {
			clear();
			w = width;
			h = height;
			layers = [
				target(false),
				target(false),
				target(true),
				target(false),
				target(true)
			];
			reset = true;
		}
		if (reset) frame = 0;
		const old = !previous || reset ? view : previous;
		previous = view;
		const matrix = [
			...view.right,
			...view.up,
			...view.forward
		];
		const glyph3D = glyphView || s.cameraMode === 1 ? 1 : 0;
		const glyphLive = glyphView ?? (s.cameraMode === 1 ? glyphCamera(s) : view);
		const glyphMatrix = [
			...glyphLive.right,
			...glyphLive.up,
			...glyphLive.forward
		];
		const delta = frame === 0 ? 0 : Math.max(0, time - lastTime);
		lastTime = time;
		if (text.uploads.length) {
			gl.bindTexture(gl.TEXTURE_2D, atlas);
			for (const { row, width, data } of text.uploads) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row * 256, width, 256, gl.RED, gl.UNSIGNED_BYTE, data);
		}
		const a = layers[frame % 2], prev = layers[1 - frame % 2], b = layers[2], c = layers[3], d = layers[4];
		function pass(index, out, channels) {
			const ctx = gl;
			const { p, u } = programs[index];
			ctx.bindFramebuffer(ctx.FRAMEBUFFER, out?.fbo ?? null);
			const x = out ? w : canvas.width, y = out ? h : canvas.height;
			ctx.viewport(0, 0, x, y);
			ctx.useProgram(p);
			ctx.uniform3f(u.iResolution, x, y, 1);
			ctx.uniform1f(u.iTime, time);
			ctx.uniform1f(u.iTimeDelta, dt);
			ctx.uniform1i(u.iFrame, frame);
			ctx.uniformMatrix3fv(u.basis, false, matrix);
			ctx.uniform3fv(u.EYE, view.eye);
			if (u.glyph3D) ctx.uniform1i(u.glyph3D, glyph3D);
			if (u.glyphBasis) ctx.uniformMatrix3fv(u.glyphBasis, false, glyphMatrix);
			if (u.glyphEye) ctx.uniform3fv(u.glyphEye, glyphLive.eye);
			if (index === 0 || index === 1) {
				ctx.uniform1f(u.FLOW_SPEED, s.speed * .01);
				ctx.uniform1f(u.swirlAmount, s.swirl * .01);
				ctx.uniform1i(u.flowMode, s.flow);
			}
			if (index === 0) {
				ctx.uniformMatrix3fv(u.prevBasis, false, [
					...old.right,
					...old.up,
					...old.forward
				]);
				ctx.uniform3fv(u.prevEye, old.eye);
				ctx.uniform1f(u.WELL_INK, s.ink * .01);
				ctx.uniform1f(u.COLOR_FADE, s.persistence);
			}
			if (index === 1) {
				ctx.uniform1f(u.flakeSize, s.flakes * .01);
				ctx.uniform1f(u.SPARKLE, s.sparkle * .01);
				ctx.uniform1f(u.FRESH_SHINE, s.fresh * .01);
				ctx.uniform1f(u.FOCUS, 1 + view.distance * (1.2 + s.focus * .006));
				ctx.uniform1f(u.APERTURE, 59e-5 * s.aperture * view.distance / 2.129);
			}
			if (index >= 4) {
				ctx.uniform1f(u.WORD_SHADOW, s.shadow * .01);
				ctx.uniform1f(u.bevel, s.bevel * .25);
				ctx.uniform1f(u.letterTint, s.tint * .01);
				ctx.uniform1i(u.flyingMask, text.flights.mask);
				ctx.uniform1f(u.bloomAmount, s.bloom * .01);
				ctx.uniform1f(u.filmGrain, s.grain * .01);
				ctx.uniform1f(u.brightness, s.light * .01);
				ctx.uniform1f(u.sceneTint, palette.tint);
			}
			if (u.lyricDelta) ctx.uniform1f(u.lyricDelta, delta);
			if (u.vortices) {
				ctx.uniform1i(u.vortexCount, text.vortexCount);
				if (text.vortexCount) ctx.uniform4fv(u.vortices, text.vortices, 0, text.vortexCount * 4);
			}
			if (u.wordCount || index === 5) {
				ctx.uniform1i(u.wordCount, text.count);
				ctx.uniform1f(u.RELEASE, s.dissolve * .001);
				ctx.uniform3fv(u.WORD_COLORS, palette.rgb);
				if (u.KEYWORD_COLORS) ctx.uniform4fv(u.KEYWORD_COLORS, text.keywordColors);
				ctx.uniform4fv(u.words, text.words);
				ctx.uniform4fv(u.wordTimes, text.times);
			}
			channels.forEach((texture, i) => {
				ctx.activeTexture(ctx.TEXTURE0 + i);
				ctx.bindTexture(ctx.TEXTURE_2D, texture);
			});
			if (index === 5) {
				const { values, count } = text.flights;
				ctx.bindVertexArray(quads);
				ctx.bindBuffer(ctx.ARRAY_BUFFER, instances);
				ctx.bufferData(ctx.ARRAY_BUFFER, values, ctx.STREAM_DRAW, 0, count * 12);
				ctx.enable(ctx.BLEND);
				ctx.blendFunc(ctx.ONE, ctx.ONE_MINUS_SRC_ALPHA);
				ctx.drawArraysInstanced(ctx.TRIANGLE_STRIP, 0, 4, count);
				ctx.disable(ctx.BLEND);
				ctx.bindVertexArray(null);
			} else ctx.drawArrays(ctx.TRIANGLES, 0, 3);
			if (out?.mips) {
				ctx.bindTexture(ctx.TEXTURE_2D, out.tex);
				ctx.generateMipmap(ctx.TEXTURE_2D);
			}
		}
		pass(0, a, [prev.tex, atlas]);
		pass(1, b, [a.tex]);
		pass(2, c, [b.tex, a.tex]);
		pass(3, d, [
			c.tex,
			b.tex,
			a.tex
		]);
		pass(4, null, [
			d.tex,
			atlas,
			a.tex
		]);
		if (text.flights.count) pass(5, null, [d.tex, atlas]);
		frame++;
	}
	return {
		draw,
		dispose() {
			clear();
			gl.deleteBuffer(instances);
			gl.deleteVertexArray(quads);
			gl.deleteTexture(atlas);
			for (const { p } of programs) gl.deleteProgram(p);
			gl.getExtension("WEBGL_lose_context")?.loseContext?.();
		}
	};
}
var vertex, header, main;
var init_render = __esmMin((() => {
	init_camera();
	init_common();
	init_fluid();
	init_flakes();
	init_lens();
	init_refine();
	init_image();
	init_ink();
	init_arrival();
	init_arrival_vert();
	vertex = `#version 300 es
void main(){gl_Position=vec4(float((gl_VertexID&1)<<2)-1.,float((gl_VertexID&2)<<1)-1.,0.,1.);}`;
	header = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D iChannel0,iChannel1,iChannel2;
uniform vec3 iResolution;
uniform float iTime,iTimeDelta;
uniform int iFrame;
out vec4 resultColor;
`;
	main = "\nvoid main(){mainImage(resultColor,gl_FragCoord.xy);}";
}));
// src/ui/sandglintStage.ts
init_settings();
init_camera();
/** How long a manual gesture in follow mode holds the camera before auto resumes. */
var MANUAL_HOLD_MS = 2600;
function createCache() {
	return {
		canvas: document.createElement("canvas"),
		generation: 0
	};
}
var mainCache = createCache();
function loadRenderer(cache) {
	if (cache.renderer) return Promise.resolve(cache.renderer);
	if (cache.loading) return cache.loading;
	const generation = cache.generation;
	const canvas = cache.canvas;
	const loading = Promise.resolve().then(() => (init_render(), render_exports)).then(({ createRenderer }) => createRenderer(canvas)).then((next) => {
		if (cache.loading === loading) cache.loading = void 0;
		if (cache.generation !== generation || cache.canvas !== canvas) {
			next.dispose();
			throw Error("流麻闪粉渲染器已过期");
		}
		cache.renderer = next;
		return next;
	}, (error) => {
		if (cache.loading === loading) cache.loading = void 0;
		throw error;
	});
	cache.loading = loading;
	return loading;
}
function createSandglintStage(draft, cameraChanged) {
	const settings = draft ?? read();
	const root = document.createElement("div");
	root.className = "lyrics-stage is-sandglint";
	const cache = draft ? createCache() : mainCache;
	const canvas = cache.canvas;
	root.append(canvas);
	const director = createDirector();
	let auto = settings.cameraMode === 1;
	let manualAuto = false;
	let holdUntil = 0;
	let controls;
	controls = createControls(canvas, settings, cameraChanged, () => {
		if (!auto) return;
		if (!manualAuto) {
			manualAuto = true;
			controls.takeover(director.pose() ?? {
				yaw: settings.yaw,
				tilt: settings.tilt,
				zoom: settings.zoom,
				panX: 0,
				panY: 0,
				roll: 0
			});
		}
		holdUntil = performance.now() + MANUAL_HOLD_MS;
	}, () => {
		if (!auto) return;
		manualAuto = false;
		holdUntil = 0;
		controls.cancel();
		director.reset();
		redraw = true;
	});
	const lettering = createLettering();
	let palette = colors(settings, null);
	let cover = null;
	let signature = "", layout = "", redraw = true;
	function syncSettings() {
		const next = [
			settings.placement,
			settings.width,
			settings.height,
			settings.size,
			settings.font,
			settings.weight,
			settings.spacing,
			settings.rows,
			settings.tracking,
			settings.entry,
			settings.motion,
			settings.fade,
			settings.stretch,
			settings.sentence,
			settings.sentenceTilt,
			settings.sentenceTime,
			settings.release,
			settings.hold
		].join("/");
		if (next !== layout) {
			layout = next;
			lettering.clear();
		}
		const nextAuto = settings.cameraMode === 1;
		if (nextAuto !== auto) {
			auto = nextAuto;
			manualAuto = false;
			holdUntil = 0;
			director.reset();
			controls.cancel();
		}
		controls.sync();
		root.classList.toggle("is-free", !!settings.free);
		palette = colors(settings, cover);
		redraw = true;
	}
	syncSettings();
	function reload(e) {
		if (e instanceof StorageEvent && e.key !== "zilux2.sandglint.settings") return;
		Object.assign(settings, read());
		syncSettings();
	}
	if (!draft) {
		window.addEventListener(storageKey, reload);
		window.addEventListener("storage", reload);
	}
	let renderer;
	let active = false, alive = true, dirty = true;
	let source, offset = -1, lastTitle = "";
	let score = [];
	let prev = -1, lastDraw = 0, stamp = 0, lastPosition = NaN;
	function invalidate() {
		lettering.clear();
		dirty = true;
	}
	const off = onLyricFont(invalidate);
	document.fonts.addEventListener("loadingdone", invalidate);
	function start() {
		if (!alive || !active) return;
		const generation = cache.generation;
		loadRenderer(cache).then((next) => {
			if (!alive || !active || cache.generation !== generation || cache.canvas !== canvas) return;
			renderer = next;
			root.classList.remove("is-failed");
			invalidate();
		}, (error) => {
			if (!alive || !active || cache.generation !== generation) return;
			console.error("流麻闪粉初始化失败", error);
			root.classList.add("is-failed");
		});
	}
	const lose = (e) => {
		e.preventDefault();
		renderer = void 0;
		cache.renderer = void 0;
		cache.loading = void 0;
		cache.generation++;
		root.classList.remove("is-on", "is-painted", "is-ready", "is-content");
	};
	const restore = () => {
		if (active) start();
	};
	canvas.addEventListener("webglcontextlost", lose);
	canvas.addEventListener("webglcontextrestored", restore);
	function update(ms, playing, lines, first, title, album = null, _pulse, external = false) {
		if (!active || !renderer || !root.clientWidth || !root.clientHeight || document.hidden) return;
		const now = performance.now();
		if (draft) {
			const key = JSON.stringify(draft);
			if (key !== signature) {
				signature = key;
				syncSettings();
			}
		}
		if (cover !== album) {
			cover = album;
			if (settings.followCover) {
				palette = colors(settings, cover);
				redraw = true;
			}
		}
		const ratio = Math.min(devicePixelRatio || 1, Math.sqrt(215e4 / (root.clientWidth * root.clientHeight)));
		const w = Math.max(2, 2 * Math.round(root.clientWidth * ratio / 2)), h = Math.max(2, 2 * Math.round(root.clientHeight * ratio / 2));
		if (w !== canvas.width || h !== canvas.height) {
			canvas.width = w;
			canvas.height = h;
			invalidate();
		}
		if (source !== lines || first !== offset || title !== lastTitle) {
			source = lines;
			offset = first;
			lastTitle = title;
			score = compileScore(lines ?? [], first, title);
			invalidate();
		}
		if (!dirty && !redraw && !controls.needsFrame() && !director.needsFrame() && (!playing && ms === lastPosition || playing && now - lastDraw < (settings.quality === 0 ? 29 : 14))) return;
		if (ms !== lastPosition || !playing || dirty) {
			stamp = now;
			lastPosition = ms;
		}
		const time = Math.max(0, ms + (external && playing ? Math.min(120, now - stamp) : 0)) / 1e3;
		const reset = dirty || time < prev - .08 || time - prev > .7;
		const dt = reset ? 0 : Math.max(0, time - prev);
		let handedBack = false;
		if (auto && manualAuto && !controls.interacting() && now >= holdUntil) {
			const handed = controls.snapshot();
			manualAuto = false;
			controls.cancel();
			director.adopt(handed, now);
			handedBack = true;
		}
		const focus = lettering.focus(score, time, w / h, settings);
		const view = auto ? manualAuto ? controls.view(now) : director.view(now, time, settings, focus, reset && !handedBack) : controls.view(now);
		const glyphView = auto ? glyphCamera(settings) : void 0;
		renderer.draw(time, dt, lettering.sample(score, time, w / h, settings, view, glyphView), reset, settings, view, palette, glyphView);
		redraw = false;
		dirty = false;
		lastDraw = now;
		prev = time;
		if (!root.classList.contains("is-painted")) root.classList.add("is-ready", "is-content", "is-painted");
	}
	function deactivate() {
		if (!active) return;
		active = false;
		controls.cancel();
		director.reset();
		root.classList.remove("is-on", "is-painted", "is-ready", "is-content");
		invalidate();
	}
	return {
		root,
		update,
		needsFrame: () => controls.needsFrame() || director.needsFrame() || dirty || redraw,
		activate() {
			if (active) return;
			active = true;
			root.classList.remove("is-failed");
			root.classList.add("is-on");
			start();
		},
		deactivate,
		dispose() {
			alive = false;
			deactivate();
			off();
			controls.dispose();
			window.removeEventListener(storageKey, reload);
			window.removeEventListener("storage", reload);
			canvas.removeEventListener("webglcontextlost", lose);
			canvas.removeEventListener("webglcontextrestored", restore);
			document.fonts.removeEventListener("loadingdone", invalidate);
			root.remove();
			cache.generation++;
			const owned = cache.renderer;
			cache.renderer = void 0;
			cache.loading = void 0;
			try {
				owned?.dispose();
			} catch {}
		}
	};
}
// src/ui/sandglintFoliaLayer.ts
init_settings();
var CELL = 96;
var FALLBACK = [
	"\"Segoe UI Variable Display\",\"Zilux2 Sans SC\",\"PingFang SC\",\"Microsoft YaHei UI\",\"Noto Sans CJK SC\",sans-serif",
	"\"Songti SC\",SimSun,serif",
	"\"Arial Rounded MT Bold\",\"YouYuan\",sans-serif",
	"KaiTi,\"Kaiti SC\",serif"
];
var clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
var easeOutCubic = (p) => 1 - Math.pow(1 - p, 3);
var easeOutBack = (p, overshoot) => {
	const c = Math.max(0, overshoot);
	return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2);
};
var TAU = Math.PI * 2;
function hash01(n) {
	let x = (Math.imul(n | 0, 0x9e3779b1) ^ 0x85ebca6b) >>> 0;
	x ^= x >>> 13;
	x = Math.imul(x, 0xc2b2ae35) >>> 0;
	x ^= x >>> 16;
	return (x >>> 0) / 4294967296;
}
function hexToRgb(value) {
	let hex = String(value ?? "").replace("#", "");
	if (hex.length === 3) hex = hex.split("").map((ch) => ch + ch).join("");
	if (!/^[0-9a-f]{6}$/i.test(hex)) return null;
	const n = parseInt(hex, 16);
	return [
		n >> 16 & 255,
		n >> 8 & 255,
		n & 255
	];
}
function mix(a, b, t) {
	const k = clamp(t, 0, 1);
	return [
		a[0] + (b[0] - a[0]) * k,
		a[1] + (b[1] - a[1]) * k,
		a[2] + (b[2] - a[2]) * k
	];
}
function css(rgb, alpha = 1) {
	return `rgba(${Math.round(clamp(rgb[0], 0, 255))},${Math.round(clamp(rgb[1], 0, 255))},${Math.round(clamp(rgb[2], 0, 255))},${alpha})`;
}
function applyLight(rgb, light) {
	const gain = clamp(light / 90, .4, 1.5);
	return gain >= 1 ? mix(rgb, [
		255,
		255,
		255
	], (gain - 1) * .55) : [
		rgb[0] * gain,
		rgb[1] * gain,
		rgb[2] * gain
	];
}
function createSandglintFoliaLayer() {
	const canvas = document.createElement("canvas");
	canvas.className = "sg-folia-transparent";
	canvas.setAttribute("aria-hidden", "true");
	canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:none;pointer-events:none;";
	const ctx = canvas.getContext("2d", { alpha: true });
	let cssWidth = 0;
	let cssHeight = 0;
	let cache = /* @__PURE__ */ new Map();
	let cacheKey = "";
	let lastMeta = "";
	let lastFontMeta = "";
	function invalidate() {
		cache = /* @__PURE__ */ new Map();
		cacheKey = "";
	}
	function ensureSize(width, height, dpr) {
		const ratio = Math.min(Math.max(1, dpr || 1), 2, Math.sqrt(36e5 / Math.max(1, width * height)));
		const w = Math.max(2, Math.round(width * ratio));
		const h = Math.max(2, Math.round(height * ratio));
		if (canvas.width !== w || canvas.height !== h) {
			canvas.width = w;
			canvas.height = h;
		}
		cssWidth = width;
		cssHeight = height;
	}
	function layoutOf(cue, aspect, s, fontStackCss) {
		const cached = cache.get(cue);
		if (cached) return cached;
		if (!ctx) return {
			placements: [],
			pivotX: 0,
			pivotY: 0,
			fontStack: fontStackCss
		};
		const tokens = cue.tokens;
		ctx.letterSpacing = s.tracking * .69 + "px";
		ctx.font = s.weight + " 69px " + fontStackCss;
		const widths = tokens.map((token) => Math.min(10, ctx.measureText(token.text).width / CELL));
		const gap = (i) => (tokens[i].gap ? .215 : .012) * s.spacing * .01;
		const length = (a, b) => {
			let sum = 0;
			for (let i = a; i < b; i++) sum += widths[i] + (i === a ? 0 : gap(i));
			return sum;
		};
		const maxWidth = s.width * .02 * aspect;
		const desired = s.size * .0036;
		let split = tokens.length;
		if (length(0, split) * desired > maxWidth) {
			let best = 1e400;
			for (let i = 1; i < tokens.length; i++) {
				const cost = Math.max(length(0, i), length(i, tokens.length));
				if (cost < best) {
					best = cost;
					split = i;
				}
			}
		}
		const top = length(0, split);
		const bottom = length(split, tokens.length);
		const size = Math.min(desired, 1.42 / (.8 + (bottom ? s.rows * .01 : 0)), maxWidth / Math.max(top, bottom, .1));
		const row = s.rows * .01 * size;
		const boxH = (bottom ? row : 0) + size * .8;
		const xSlot = [
			0,
			-1,
			1,
			0,
			1,
			-1,
			1,
			-1,
			0
		][cue.index % 9];
		const ySlot = [
			.22,
			-.45,
			.68,
			-.3,
			.32,
			.78,
			-.55,
			.2,
			.76
		][cue.index % 9];
		const x = [
			xSlot,
			0,
			-1,
			1
		][s.placement] * Math.max(0, aspect * .89 - size * Math.max(top, bottom) * .5);
		const limit = .87 - boxH * .5;
		const y = Math.max(-limit, Math.min(limit, 1 - s.height * .02 + (s.placement === 0 ? ySlot * Math.max(.12, .68 - boxH * .5) : 0)));
		let left = x - .5 * top * size;
		let baseline = y + (bottom ? .5 * row : 0) - .28 * size;
		const placements = [];
		for (let i = 0; i < tokens.length; i++) {
			const rowIndex = i < split ? 0 : 1;
			if (i === split) {
				left = x - .5 * bottom * size;
				baseline -= row;
			} else if (i > 0) left += gap(i) * size;
			const token = tokens[i];
			const raw = Array.from(token.text).map((ch) => ctx.measureText(ch).width / CELL);
			const rawSum = raw.reduce((sum, w) => sum + w, 0) || 1;
			const factor = widths[i] / rawSum;
			placements.push({
				token,
				index: i,
				left,
				baseline,
				size,
				widthUnits: widths[i],
				charWidths: raw.map((w) => w * factor),
				row: rowIndex
			});
			left += widths[i] * size;
		}
		const layout = {
			placements,
			pivotX: (Math.min(...placements.map((word) => word.left)) + Math.max(...placements.map((word) => word.left + word.size * word.widthUnits))) * .5,
			pivotY: (Math.min(...placements.map((word) => word.baseline - word.size * .04)) + Math.max(...placements.map((word) => word.baseline + word.size * 1.27))) * .5,
			fontStack: fontStackCss
		};
		cache.set(cue, layout);
		return layout;
	}
	function entryTransform(style, seed, p, s) {
		const inv = 1 - p;
		const stretch = s.stretch * .01;
		const back = easeOutBack(p, s.elastic * .01 * (1.4 - (.2 + s.elasticSoft * .008)));
		const side = seed < .5 ? -1 : 1;
		switch (style) {
			case 0: return {
				dx: (seed - .5) * .16 * inv,
				dy: (.5 - seed) * .18 * inv,
				sx: 1 - .2 * inv,
				sy: 1 - .2 * inv,
				rot: (seed - .5) * .35 * inv
			};
			case 1: return {
				dx: 0,
				dy: .08 * inv,
				sx: 1 + .55 * inv,
				sy: 1 + .55 * inv,
				rot: 0
			};
			case 2: return {
				dx: side * .62 * inv,
				dy: 0,
				sx: 1 - .22 * inv * stretch,
				sy: 1,
				rot: 0
			};
			case 3: return {
				dx: 0,
				dy: -.62 * inv,
				sx: 1,
				sy: 1 + .55 * inv * stretch + .1 * inv,
				rot: 0
			};
			case 4: return {
				dx: 0,
				dy: .06 * inv,
				sx: .55 + .45 * back,
				sy: .55 + .45 * back,
				rot: 0
			};
			case 5: return {
				dx: 0,
				dy: 0,
				sx: 1 + .38 * inv,
				sy: .16 + .84 * back,
				rot: 0
			};
			case 6: return {
				dx: side * .12 * inv,
				dy: -.22 * inv,
				sx: 1,
				sy: 1,
				rot: side * .62 * inv
			};
			case 7: return {
				dx: side * .34 * inv,
				dy: -.24 * inv,
				sx: .58 + .42 * back,
				sy: .58 + .42 * back,
				rot: side * 1.25 * inv
			};
			default: return {
				dx: 0,
				dy: 0,
				sx: 1,
				sy: 1,
				rot: 0
			};
		}
	}
	function drawStar(x, y, radius, alpha, color) {
		if (!ctx || alpha <= .01 || radius <= .2) return;
		const r = radius;
		ctx.save();
		ctx.globalAlpha = Math.min(1, alpha);
		ctx.fillStyle = css(mix(color, [
			255,
			255,
			255
		], .55));
		ctx.beginPath();
		ctx.moveTo(x, y - r);
		ctx.quadraticCurveTo(x + r * .14, y - r * .14, x + r, y);
		ctx.quadraticCurveTo(x + r * .14, y + r * .14, x, y + r);
		ctx.quadraticCurveTo(x - r * .14, y + r * .14, x - r, y);
		ctx.quadraticCurveTo(x - r * .14, y - r * .14, x, y - r);
		ctx.fill();
		ctx.globalAlpha = Math.min(1, alpha * .34);
		ctx.fillStyle = css(color);
		ctx.beginPath();
		ctx.arc(x, y, r * 1.9, 0, TAU);
		ctx.fill();
		ctx.restore();
	}
	function draw(frame) {
		if (!ctx) return;
		const s = frame.settings;
		const cues = frame.cues;
		const clock = Math.max(0, frame.ms) / 1e3;
		const W = cssWidth;
		const H = cssHeight;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		if (!W || !H || !s.showLyrics || !cues.length) {
			if (lastMeta !== "empty") {
				lastMeta = "empty";
				canvas.dataset.sgTokens = "[]";
			}
			return;
		}
		const aspect = W / H;
		const pal = colors(s, frame.cover);
		const swatches = Array.from({ length: 5 }, (_, i) => [
			pal.rgb[i * 3] * 255,
			pal.rgb[i * 3 + 1] * 255,
			pal.rgb[i * 3 + 2] * 255
		]);
		const text = cues.map((cue) => cue.tokens.map((token) => token.text).join("")).join("");
		const fontStackCss = lyricFontStack(FALLBACK[s.font] ?? FALLBACK[0], text, "sandglint");
		if (fontStackCss !== lastFontMeta) {
			lastFontMeta = fontStackCss;
			canvas.dataset.sgLayer = "transparent-canvas2d";
			canvas.dataset.sgFont = fontStackCss;
			canvas.dataset.sgWeight = String(s.weight);
		}
		const key = [
			aspect,
			fontStackCss,
			s.weight,
			s.size,
			s.width,
			s.height,
			s.rows,
			s.placement,
			s.spacing,
			s.tracking,
			s.font,
			s.entry,
			s.motion,
			s.fade,
			s.stretch,
			s.elastic,
			s.elasticSoft,
			s.sentence,
			s.sentenceTilt,
			s.sentenceTime,
			s.release,
			s.hold,
			s.dissolve,
			s.shadow,
			s.bevel,
			s.tint,
			s.light,
			s.bloom,
			s.flakes,
			s.sparkle,
			s.flow,
			s.speed,
			s.swirl,
			s.fresh,
			s.quality
		].join("|");
		if (key !== cacheKey) {
			cacheKey = key;
			cache = /* @__PURE__ */ new Map();
		}
		ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
		ctx.textAlign = "center";
		ctx.textBaseline = "alphabetic";
		ctx.letterSpacing = "0px";
		ctx.lineJoin = "round";
		const visible = [];
		let current = null;
		for (const cue of cues) {
			if (cue.start > clock + .02) break;
			let releaseEnd = cue.start;
			for (const token of cue.tokens) {
				const releaseAt = s.release ? cue.end : Math.max(token.end, Math.min(cue.end, Math.max(0, token.start) + s.hold * .001));
				releaseEnd = Math.max(releaseEnd, releaseAt);
			}
			if (clock > releaseEnd + s.dissolve * .001 + .08) continue;
			visible.push({
				cue,
				current: false
			});
			current = cue;
		}
		if (current) {
			for (const entry of visible) entry.current = entry.cue === current;
			if (visible.length > 3) visible.splice(0, visible.length - 3);
		}
		const metaTokens = [];
		const pxPerLocal = H / 2;
		const sentenceDir = (cue) => cue.index % 2 ? 1 : -1;
		for (const { cue, current: isCurrent } of visible) {
			const layout = layoutOf(cue, aspect, s, fontStackCss);
			if (!layout.placements.length) continue;
			let tilt = 0;
			if (s.sentence && s.sentenceTilt) {
				const p = clamp((clock - cue.start) / Math.max(.05, s.sentenceTime * .001), 0, 1);
				tilt = s.sentenceTilt * Math.PI / 180 * (1 - easeOutCubic(p)) * .92 * sentenceDir(cue);
			}
			const pivotPx = W / 2 + layout.pivotX * pxPerLocal;
			const pivotPy = H / 2 - layout.pivotY * pxPerLocal;
			ctx.save();
			if (tilt) {
				ctx.translate(pivotPx, pivotPy);
				ctx.rotate(tilt);
				ctx.translate(-pivotPx, -pivotPy);
			}
			for (const placement of layout.placements) {
				const token = placement.token;
				const keywordRgb = token.keyword ? hexToRgb(token.keyword) : null;
				const paletteRgb = swatches[(cue.color + placement.index) % 5];
				const rgb = keywordRgb ?? paletteRgb;
				const keywordCss = keywordRgb ? css(keywordRgb) : void 0;
				const chars = Array.from(token.text);
				if (isCurrent || token.keyword) {
					if (!metaTokens.find((entry) => entry.text === token.text)) metaTokens.push({
						text: token.text,
						color: css(rgb),
						...keywordCss ? { keyword: keywordCss } : {}
					});
				}
				const nonSpace = chars.filter((ch) => !/\s/.test(ch)).length || 1;
				let ordinal = 0;
				let offsetUnits = 0;
				for (let gi = 0; gi < chars.length; gi++) {
					const ch = chars[gi];
					const cw = placement.charWidths[gi] ?? 0;
					if (/\s/.test(ch)) {
						offsetUnits += cw;
						continue;
					}
					const tick = token.ticks && token.ticks.length >= nonSpace ? token.ticks[Math.min(ordinal, token.ticks.length - 1)] : null;
					const start = Math.max(0, tick ? tick.start / 1e3 : token.start + (token.end - token.start) * ordinal / nonSpace);
					const end = Math.max(start, tick ? tick.end / 1e3 : token.start + (token.end - token.start) * (ordinal + 1) / nonSpace);
					const since = clock - start;
					if (since < -.001) {
						ordinal += 1;
						offsetUnits += cw;
						continue;
					}
					const duration = s.motion > 0 ? .14 + .52 * (s.motion / 100) : 1e-4;
					const eased = easeOutCubic(clamp(since / duration, 0, 1));
					const fadeDuration = s.fade * .001;
					const alphaIn = fadeDuration > 0 ? clamp(since / fadeDuration, 0, 1) : 1;
					const release = clamp((clock - (s.release ? cue.end : Math.max(end, Math.min(cue.end, start + s.hold * .001)))) / Math.max(.05, s.dissolve * .001), 0, 1);
					if (release >= 1) {
						ordinal += 1;
						offsetUnits += cw;
						continue;
					}
					const alpha = alphaIn * (1 - release * release);
					const seed = hash01(cue.index * 131 + placement.index * 29 + gi * 7 + 3);
					const t = entryTransform(s.entry, seed, eased, s);
					const fresh = clamp(s.fresh * .01, 0, 1.8);
					const landing = 1 - clamp(Math.abs(since - duration * .78) / (duration * .22), 0, 1);
					const flash = landing * landing * clamp(fresh - .6, 0, .9) * .4;
					const colorForGlyph = flash > .005 ? mix(rgb, [
						255,
						255,
						255
					], flash) : rgb;
					const centerX = W / 2 + (placement.left + (offsetUnits + cw * .5) * placement.size) * pxPerLocal;
					const centerY = H / 2 - placement.baseline * pxPerLocal - .28 * placement.size * pxPerLocal;
					const fontPx = 69 / CELL * placement.size * pxPerLocal;
					if (fontPx < 4 || alpha <= .004) {
						ordinal += 1;
						offsetUnits += cw;
						continue;
					}
					if (isCurrent || release > 0) {
						const drift = clock * (.25 + s.speed * .006);
						const sparkleGain = clamp(s.sparkle * .01, -1.5, 1.5);
						const flakes = s.flakes * .01;
						const flow = s.flow;
						for (let g = 0; g < 3; g++) {
							const h1 = hash01(cue.index * 977 + placement.index * 89 + gi * 13 + g * 5 + 1);
							const h2 = hash01(cue.index * 331 + placement.index * 41 + gi * 11 + g * 3 + 2);
							const h3 = hash01(cue.index * 577 + placement.index * 67 + gi * 17 + g * 7 + 3);
							const orbit = .4 + s.swirl * .006;
							let fx = 0;
							let fy = 0;
							if (flow === 0) {
								fx = Math.sin(drift * .8 + h1 * TAU) * orbit;
								fy = Math.cos(drift * .7 + h2 * TAU) * orbit;
							} else if (flow === 1) {
								fy = -((drift * .45 + h1 + h2 * .3) % 1) * 1.5 + .25;
								fx = Math.sin(drift * .9 + h1 * TAU) * orbit * .7;
							} else if (flow === 2) {
								fx = ((drift * .55 + h1 * .7) % 1 - .5) * 1.9;
								fy = Math.sin(drift * .9 + h2 * TAU) * orbit * .55;
							} else if (flow === 3) {
								fy = (drift * .45 + h1 + h2 * .3) % 1 * 1.5 - .3;
								fx = Math.cos(drift * .9 + h1 * TAU) * orbit * .7;
							} else {
								const angle = h1 * TAU + drift * .9;
								fx = Math.cos(angle) * orbit * 1.3;
								fy = Math.sin(angle) * orbit * .95;
							}
							fx += (h2 - .5) * .55;
							fy += (h3 - .5) * .55;
							const twinkle = Math.pow(.5 + .5 * Math.sin(clock * (2.2 + h3 * 5.5) + h1 * 19), 2);
							const gain = sparkleGain >= 0 ? .4 + sparkleGain * .6 : .4 + sparkleGain * .45;
							const starAlpha = alpha * twinkle * gain * (.35 + .65 * (1 - release));
							const radius = (1.1 + h3 * 4.8) * flakes * (fontPx / 70) * (.6 + .4 * twinkle);
							drawStar(centerX + fx * placement.size * pxPerLocal, centerY + fy * placement.size * pxPerLocal, Math.max(.8, radius), starAlpha, h2 > .55 && keywordRgb ? keywordRgb : swatches[(cue.color + placement.index + g + 1) % 5]);
						}
					}
					ctx.save();
					ctx.globalAlpha = Math.min(1, alpha);
					const meltDy = release * release * .26 + t.dy;
					ctx.translate(centerX + t.dx * placement.size * pxPerLocal, centerY + meltDy * placement.size * pxPerLocal);
					if (t.rot) ctx.rotate(t.rot);
					const shrink = 1 - release * .16;
					ctx.scale(t.sx * shrink, t.sy * shrink);
					ctx.font = `${s.weight} ${fontPx}px ${fontStackCss}`;
					const drawY = .28 * placement.size * pxPerLocal;
					ctx.lineWidth = Math.max(2, fontPx * (.072 + s.bevel * 55e-5));
					ctx.strokeStyle = "rgba(7,10,20,0.9)";
					ctx.shadowColor = `rgba(3,6,15,${clamp(.5 + s.shadow * .004, 0, .95)})`;
					ctx.shadowBlur = fontPx * (.1 + s.shadow * .0045 + s.bloom * .0025);
					ctx.shadowOffsetY = fontPx * (.03 + s.shadow * .0011);
					ctx.strokeText(ch, 0, drawY);
					ctx.shadowColor = `rgba(${Math.round(colorForGlyph[0])},${Math.round(colorForGlyph[1])},${Math.round(colorForGlyph[2])},${clamp(.18 + s.bloom * .004, 0, .6)})`;
					ctx.shadowBlur = fontPx * (.05 + s.bloom * .0035);
					ctx.shadowOffsetY = 0;
					const tint = clamp(s.tint * .01, 0, 1);
					const lit = applyLight(colorForGlyph, s.light);
					const gradient = ctx.createLinearGradient(0, drawY - fontPx * .82, 0, drawY + fontPx * .18);
					gradient.addColorStop(0, css(mix(lit, [
						255,
						255,
						255
					], .9 - tint * .34)));
					gradient.addColorStop(.54, css(mix(lit, [
						255,
						255,
						255
					], .56 - tint * .34)));
					gradient.addColorStop(1, css(lit));
					ctx.fillStyle = gradient;
					ctx.fillText(ch, 0, drawY);
					ctx.restore();
					ordinal += 1;
					offsetUnits += cw;
				}
			}
			ctx.restore();
		}
		const meta = JSON.stringify({
			font: fontStackCss,
			tokens: metaTokens
		});
		if (meta !== lastMeta) {
			lastMeta = meta;
			canvas.dataset.sgTokens = JSON.stringify(metaTokens);
			canvas.dataset.sgKeywordColors = JSON.stringify(metaTokens.filter((entry) => entry.keyword).map((entry) => ({
				text: entry.text,
				color: entry.keyword
			})));
		}
	}
	function clear() {
		if (!ctx) return;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(0, 0, canvas.width, canvas.height);
	}
	return {
		canvas,
		draw(frame) {
			if (!cssWidth || !cssHeight) return;
			draw(frame);
		},
		resize(width, height, dpr = 1) {
			if (!width || !height) return;
			ensureSize(width, height, dpr);
		},
		invalidate,
		clear,
		dispose() {
			clear();
			cache = /* @__PURE__ */ new Map();
			canvas.remove();
		}
	};
}
// src/sandglintEngineEntry.ts
/**
* 流麻闪粉 Sandglint 的 Folia 引擎入口。
*
* 正常模式：Zilux2 v1.4.0 的 createSandglintStage + WebGL2 六通道着色器，draft 模式
* 使用每次挂载独立的 renderer cache（不碰上游 mainCache，也不读 localStorage）。
* 透明背景模式：隐藏 WebGL 舞台，改由 sandglintFoliaLayer 的透明 Canvas2D 歌词层
* 绘制（同一个 compileScore 分镜、宿主字体、关键词色、逐字入场/融化与闪粉）。
* 字体：只用 setFoliaFontStack 传入的 Folia 宿主字体栈；宿主栈为空时才用上游 font 后备。
*/
init_settings();
var catalog = {
	defaults,
	sliders,
	choices,
	palettes
};
function fieldRow(key) {
	return sliders[key] ?? choices[key];
}
/** 与上游 settings.read() 的钳制规则一致：范围数值只认有限数字，枚举只认范围内的整数。 */
function normalizeSettings(values) {
	const source = values && typeof values === "object" ? values : {};
	const result = { ...defaults };
	for (const key of Object.keys(defaults)) {
		const row = fieldRow(key);
		const value = source[key];
		if (!row) continue;
		if (typeof row[2] === "number") {
			if (typeof value === "number" && Number.isFinite(value)) result[key] = Math.max(row[2], Math.min(row[3], value));
		} else {
			let index = NaN;
			if (typeof value === "number") index = value;
			else if (typeof value === "string" && /^\d+$/.test(value.trim())) index = Number(value.trim());
			if (Number.isInteger(index) && index >= 0 && index < row[2].length) result[key] = index;
		}
	}
	return result;
}
var CSS = `
.sg-folia-root{position:absolute;inset:0;overflow:hidden;background:#070b12}
.sg-folia-root.sg-is-transparent{background:transparent}
.sg-folia-root .lyrics-stage.is-sandglint{position:absolute;inset:0;z-index:1;overflow:hidden;pointer-events:none;opacity:0;transition:opacity .7s ease;background:#070b12}
.sg-folia-root .lyrics-stage.is-sandglint.is-on.is-ready{opacity:1}
.sg-folia-root .lyrics-stage.is-sandglint.is-failed{opacity:0!important}
.sg-folia-root .lyrics-stage.is-sandglint.sg-is-hidden{visibility:hidden;opacity:0!important;pointer-events:none;transition:none}
.sg-folia-root .lyrics-stage.is-sandglint canvas{position:absolute;inset:0;display:block;width:100%;height:100%;touch-action:none}
.sg-folia-root .lyrics-stage.is-sandglint.is-free.is-on.is-painted{pointer-events:auto;touch-action:none;cursor:grab}
.sg-folia-root .lyrics-stage.is-sandglint.is-free:active{cursor:grabbing}
.sg-folia-root .sg-folia-transparent{z-index:2;display:none}
.sg-folia-root.sg-is-transparent .sg-folia-transparent{display:block}
.sg-folia-root.sg-is-hidden{visibility:hidden}
`;
function ensureStyle(doc) {
	if (doc.getElementById("sandglint-folia-style")) return;
	const style = doc.createElement("style");
	style.id = "sandglint-folia-style";
	style.textContent = CSS;
	(doc.head || doc.documentElement).appendChild(style);
}
function createSandglintEngine(host, options = {}) {
	const doc = host.ownerDocument || document;
	ensureStyle(doc);
	const root = doc.createElement("div");
	root.className = "sg-folia-root";
	host.appendChild(root);
	const draft = {
		...defaults,
		transparentBackground: false
	};
	const stage = createSandglintStage(draft, options.onCameraChanged ?? (() => {}));
	root.appendChild(stage.root);
	const layer = createSandglintFoliaLayer();
	root.appendChild(layer.canvas);
	stage.activate();
	let transparent = false;
	let disposed = false;
	let fontStack = "";
	let lines = [];
	let first = 0;
	let title = "";
	let score = compileScore([], 0, "");
	let cover = null;
	function applyTransparent(next) {
		if (next === transparent) return;
		transparent = next;
		root.classList.toggle("sg-is-transparent", next);
		stage.root.classList.toggle("sg-is-hidden", next);
		layer.canvas.style.display = next ? "block" : "none";
		if (!next) layer.clear();
	}
	function setSettings(values) {
		if (disposed) return normalizeSettings(values);
		const normalized = normalizeSettings(values);
		for (const key of Object.keys(defaults)) draft[key] = normalized[key];
		const nextTransparent = !!(values && typeof values === "object" && values.transparentBackground === true);
		draft.transparentBackground = nextTransparent;
		applyTransparent(nextTransparent);
		return normalized;
	}
	function setLines(next, nextFirst = 0, nextTitle = "") {
		if (disposed) return;
		if (next === lines && nextFirst === first && nextTitle === title) return;
		lines = next;
		first = nextFirst;
		title = nextTitle;
		score = compileScore(lines, first, title);
		layer.invalidate();
	}
	function setFont(stack) {
		if (disposed) return;
		const next = String(stack ?? "");
		if (next === fontStack) return;
		fontStack = next;
		setFoliaFontStack(next);
	}
	function update(frame) {
		if (disposed) return;
		const visible = frame.visible !== false;
		root.style.visibility = visible ? "" : "hidden";
		if (!visible) {
			layer.clear();
			return;
		}
		if (frame.cover !== void 0) cover = frame.cover;
		const ms = Number.isFinite(frame.ms) ? Math.max(0, frame.ms) : 0;
		if (transparent) {
			const width = root.clientWidth || host.clientWidth;
			const height = root.clientHeight || host.clientHeight;
			if (!width || !height) return;
			layer.resize(width, height, window.devicePixelRatio || 1);
			layer.draw({
				ms,
				cues: score,
				settings: draft,
				cover,
				fontStack
			});
		} else {
			layer.clear();
			stage.update(ms, !!frame.playing, lines, first, title, cover, 0, false);
		}
	}
	return {
		root,
		stageRoot: stage.root,
		layerCanvas: layer.canvas,
		catalog,
		setSettings,
		setLines,
		setFont,
		update,
		failed: () => stage.root.classList.contains("is-failed"),
		currentFontStack: () => lyricFontStack("", "", "sandglint"),
		dispose() {
			if (disposed) return;
			disposed = true;
			try {
				stage.dispose();
			} catch {}
			layer.dispose();
			root.remove();
		}
	};
}
export { catalog, createSandglintEngine, normalizeSettings };
