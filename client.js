// dsh-opencode-usage — browser half (hand-written bundle, no build step).
//
// Mounts a composer-dock badge under the input card showing the OpenCode Go
// rolling / weekly / monthly usage (percent + reset countdown), expandable
// into a card with progress bars, an instant-refresh button, and the API key
// / base URL / refresh-interval configuration form. All data flows through
// the host's /api/dsh-opencode-usage routes (same-origin fetch), so the API
// key never lives in the browser.
//
// This file is the raw bundle the module loader serves at
// /plugins/@chen-001/dsh-opencode-usage/client.js — keep it dependency-free
// beyond the injected client runtime and React.

window.__ModuleLoader__.load({
	id: "@chen-001/dsh-opencode-usage",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react_jsx_runtime = require("react/jsx-runtime");
		let react = require("react");
		//#region lib/client-core.ts
		/**
		* Route paths (mirror of the host half's routes.mjs API_PATHS).
		*/
		const API_USAGE = "/api/dsh-opencode-usage/usage";
		const API_CONFIG = "/api/dsh-opencode-usage/config";
		/**
		* Window label mapping (zh, matching the opencode dashboard).
		*/
		const WINDOW_LABELS = {
			rolling: "滚动用量",
			weekly: "每周用量",
			monthly: "每月用量"
		};
		/**
		* Parse a JSON response or throw with the route's error message.
		*/
		async function readJson(response) {
			let body;
			try {
				body = await response.json();
			} catch {
				throw new Error(`HTTP ${response.status}: invalid JSON response`);
			}
			if (!response.ok) {
				const message = body && typeof body === "object" && typeof body.error === "string" ? body.error : `HTTP ${response.status}`;
				throw new Error(message);
			}
			return body;
		}
		/**
		* Fetch the current usage snapshot from the host proxy.
		* @returns {Promise<object>} { ok, data?, error? }.
		*/
		async function fetchUsage() {
			try {
				const body = await readJson(await fetch(API_USAGE, { cache: "no-store" }));
				return body;
			} catch (error) {
				return { ok: false, error: error instanceof Error ? error.message : String(error) };
			}
		}
		/**
		* Fetch the (secret-free) config.
		* @returns {Promise<object>} the public config.
		*/
		async function fetchConfig() {
			const body = await readJson(await fetch(API_CONFIG, { cache: "no-store" }));
			return body.config;
		}
		/**
		* Persist a config patch; resolves to the updated public config.
		* @param {object} patch - { apiKey?, baseUrl?, refreshSeconds? }.
		* @returns {Promise<object>} the public config.
		*/
		async function saveConfig(patch) {
			const body = await readJson(await fetch(API_CONFIG, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(patch)
			}));
			return body.config;
		}
		/**
		* Format a countdown in seconds (zh), e.g. "3 小时 20 分钟".
		* @param {number|null} seconds - remaining seconds.
		* @returns {string}
		*/
		function formatRemaining(seconds) {
			if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return "未知";
			if (seconds <= 0) return "已重置";
			const d = Math.floor(seconds / 86400);
			const h = Math.floor((seconds % 86400) / 3600);
			const m = Math.floor((seconds % 3600) / 60);
			const parts = [];
			if (d > 0) parts.push(`${d} 天`);
			if (h > 0) parts.push(`${h} 小时`);
			if (m > 0) parts.push(`${m} 分钟`);
			if (parts.length === 0) return "不足 1 分钟";
			return parts.join(" ");
		}
		//#endregion
		//#region UsageBadge.tsx
		/**
		* Shared inline styles (dsw alias variables keep the plugin theme-aware;
		* every var() carries a fallback so an unset alias degrades gracefully).
		*/
		const S = {
			row: {
				boxSizing: "border-box",
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				gap: "6px",
				margin: "0 auto",
				maxWidth: "var(--dsh-chat-content-width, 748px)",
				padding: "0 var(--dsh-composer-side-clearance, 0px)",
				width: "100%",
				textAlign: "center"
			},
			badge: {
				border: "none",
				background: "none",
				padding: "2px 10px",
				borderRadius: "10px",
				cursor: "pointer",
				color: "var(--dsw-alias-label-secondary, #61666b)",
				fontSize: "12px",
				lineHeight: "20px",
				fontVariantNumeric: "tabular-nums",
				whiteSpace: "nowrap",
				display: "inline-flex",
				alignItems: "center",
				gap: "6px",
				maxWidth: "100%",
				overflow: "hidden"
			},
			badgeHover: {
				background: "var(--dsw-alias-interactive-bg-hover, rgb(0 0 0 / 6%))"
			},
			dot: {
				width: "8px",
				height: "8px",
				borderRadius: "50%",
				flexShrink: 0
			},
			card: {
				boxSizing: "border-box",
				margin: "0 auto",
				maxWidth: "var(--dsh-chat-content-width, 748px)",
				padding: "0 var(--dsh-composer-side-clearance, 0px) 2px",
				width: "100%"
			},
			cardBox: {
				background: "var(--dsw-alias-bg-module-platform, #ffffff)",
				border: "1px solid var(--dsw-alias-border-l2, rgb(0 0 0 / 10%))",
				borderRadius: "12px",
				boxShadow: "var(--dsw-shadow-lv2, 0 4px 16px rgb(0 0 0 / 12%))",
				padding: "12px 14px",
				fontSize: "13px",
				lineHeight: "20px",
				color: "var(--dsw-alias-label-primary, #0f1115)"
			},
			cardHead: {
				display: "flex",
				alignItems: "center",
				gap: "8px",
				marginBottom: "10px"
			},
			cardTitle: {
				flex: 1,
				fontWeight: 600,
				fontSize: "13px"
			},
			headBtn: {
				border: "1px solid var(--dsw-alias-border-l2, rgb(0 0 0 / 10%))",
				background: "var(--dsw-alias-bg-module-platform, #ffffff)",
				color: "var(--dsw-alias-label-secondary, #61666b)",
				borderRadius: "8px",
				padding: "2px 10px",
				fontSize: "12px",
				cursor: "pointer"
			},
			windowRow: {
				display: "flex",
				alignItems: "center",
				gap: "10px",
				padding: "6px 0"
			},
			windowLabel: {
				width: "64px",
				flexShrink: 0,
				color: "var(--dsw-alias-label-secondary, #61666b)"
			},
			track: {
				flex: 1,
				height: "6px",
				borderRadius: "3px",
				background: "var(--dsw-alias-border-l2, rgb(0 0 0 / 10%))",
				overflow: "hidden"
			},
			fill: {
				height: "100%",
				borderRadius: "3px",
				transition: "width 300ms ease"
			},
			windowValue: {
				width: "52px",
				textAlign: "right",
				flexShrink: 0,
				fontVariantNumeric: "tabular-nums"
			},
			windowReset: {
				width: "130px",
				textAlign: "right",
				flexShrink: 0,
				color: "var(--dsw-alias-label-tertiary, #81858c)",
				fontSize: "12px",
				fontVariantNumeric: "tabular-nums"
			},
			meta: {
				marginTop: "6px",
				fontSize: "11px",
				color: "var(--dsw-alias-label-tertiary, #81858c)",
				display: "flex",
				gap: "10px",
				alignItems: "center",
				flexWrap: "wrap"
			},
			error: {
				marginTop: "8px",
				fontSize: "12px",
				color: "var(--dsw-alias-danger, #e5484d)",
				wordBreak: "break-all"
			},
			config: {
				marginTop: "10px",
				borderTop: "1px solid var(--dsw-alias-border-l2, rgb(0 0 0 / 10%))",
				paddingTop: "10px",
				display: "flex",
				flexDirection: "column",
				gap: "8px"
			},
			field: {
				display: "flex",
				alignItems: "center",
				gap: "8px"
			},
			fieldLabel: {
				width: "88px",
				flexShrink: 0,
				fontSize: "12px",
				color: "var(--dsw-alias-label-secondary, #61666b)"
			},
			input: {
				flex: 1,
				minWidth: 0,
				background: "var(--dsw-alias-bg-input, var(--dsw-alias-bg-module-platform, #ffffff))",
				border: "1px solid var(--dsw-alias-border-l2, rgb(0 0 0 / 10%))",
				borderRadius: "8px",
				color: "var(--dsw-alias-label-primary, #0f1115)",
				padding: "4px 10px",
				fontSize: "12px",
				fontFamily: "inherit"
			},
			configActions: {
				display: "flex",
				justifyContent: "flex-end",
				gap: "8px"
			},
			primaryBtn: {
				border: "none",
				background: "var(--dsw-alias-interactive-accent, #3964fe)",
				color: "var(--dsw-alias-label-primary-invert, #ffffff)",
				borderRadius: "8px",
				padding: "4px 14px",
				fontSize: "12px",
				cursor: "pointer"
			},
			keySource: {
				fontSize: "11px",
				color: "var(--dsw-alias-label-tertiary, #81858c)"
			}
		};
		/**
		* Progress fill color by used percent.
		* @param {number|null} percent - used share 0-100.
		* @returns {string} css color.
		*/
		function fillColor(percent) {
			if (percent === null || percent === undefined) return "var(--dsw-alias-border-l2, rgb(0 0 0 / 10%))";
			if (percent >= 90) return "var(--dsw-alias-danger, #e5484d)";
			if (percent >= 60) return "#e6a23c";
			return "var(--dsw-alias-interactive-accent, #3964fe)";
		}
		/**
		* The composer-dock badge + expandable usage card.
		* @param {object} props - slot owner props (ignored; self-contained).
		*/
		function UsageBadge(props) {
			const [usage, setUsage] = react.useState(null);
			const [error, setError] = react.useState(null);
			const [expanded, setExpanded] = react.useState(false);
			const [now, setNow] = react.useState(Date.now());
			const [config, setConfig] = react.useState(null);
			const [draft, setDraft] = react.useState({ apiKey: "", baseUrl: "", refreshSeconds: "" });
			const [saving, setSaving] = react.useState(false);
			const [saveError, setSaveError] = react.useState(null);
			const [hover, setHover] = react.useState(false);
			const refreshSeconds = config && typeof config.refreshSeconds === "number" ? config.refreshSeconds : 300;
			// Load config once; seed the draft from it.
			react.useEffect(() => {
				let alive = true;
				fetchConfig().then((cfg) => {
					if (!alive) return;
					setConfig(cfg);
					setDraft({
						apiKey: "",
						baseUrl: cfg.baseUrl || "",
						refreshSeconds: String(cfg.refreshSeconds ?? 300)
					});
				}).catch((err) => {
					if (alive) setError(err instanceof Error ? err.message : String(err));
				});
				return () => { alive = false; };
			}, []);
			// Fetch usage immediately, then poll on the configured interval.
			react.useEffect(() => {
				let alive = true;
				let timer = null;
				const tick = async () => {
					const result = await fetchUsage();
					if (!alive) return;
					if (result.ok) {
						setUsage(result);
						setError(null);
					} else {
						setUsage(null);
						setError(result.error ?? "查询失败");
					}
				};
				tick();
				timer = setInterval(tick, Math.max(10, refreshSeconds) * 1000);
				return () => {
					alive = false;
					if (timer !== null) clearInterval(timer);
				};
			}, [refreshSeconds]);
			// Countdown tick (only while the card is open; light either way).
			react.useEffect(() => {
				if (!expanded) return;
				const timer = setInterval(() => setNow(Date.now()), 1000);
				return () => clearInterval(timer);
			}, [expanded]);
			// Derive live countdowns from fetched resetsInSeconds (host already
			// computes relative to server time; drift here is capped by polling).
			const windows = (usage && usage.ok ? usage.data.windows : []) || [];
			const derived = windows.map((w) => {
				let remaining = w.resetsInSeconds;
				if (remaining !== null && remaining !== undefined) {
					remaining = Math.max(0, remaining - Math.floor((now - (usage.data.fetchedAt || now)) / 1000));
				}
				return { ...w, remaining };
			});
			const sourceBadge = config ? (config.apiKeySource === "env" ? "环境变量" : config.apiKeySource === "file" ? "配置文件" : "未配置") : "";
			const onClickSave = async () => {
				setSaving(true);
				setSaveError(null);
				try {
					const patch = {};
					if (draft.apiKey !== "" && draft.apiKey !== undefined) patch.apiKey = draft.apiKey;
					if (draft.baseUrl !== "") patch.baseUrl = draft.baseUrl;
					const parsedRefresh = Number(draft.refreshSeconds);
					if (Number.isFinite(parsedRefresh) && parsedRefresh >= 10) patch.refreshSeconds = parsedRefresh;
					const next = await saveConfig(patch);
					setConfig(next);
					setDraft((d) => ({ ...d, apiKey: "", baseUrl: next.baseUrl, refreshSeconds: String(next.refreshSeconds) }));
					const result = await fetchUsage();
					if (result.ok) {
						setUsage(result);
						setError(null);
					} else {
						setError(result.error ?? "查询失败");
					}
				} catch (err) {
					setSaveError(err instanceof Error ? err.message : String(err));
				} finally {
					setSaving(false);
				}
			};
			const dotColor = error !== null ? "var(--dsw-alias-danger, #e5484d)" : usage === null ? "var(--dsw-alias-label-tertiary, #81858c)" : "var(--dsw-alias-interactive-accent, #3964fe)";
			const badgeText = error !== null
				? "OpenCode Go：查询失败"
				: usage === null
					? "OpenCode Go：加载中…"
					: `OpenCode Go：${derived.map((w) => `${WINDOW_LABELS[w.key] ?? w.key} ${w.percent === null ? "?" : w.percent + "%"}`).join(" · ")}`;
			return react_jsx_runtime.jsxs(react.Fragment, {
				children: [
					react_jsx_runtime.jsx("div", {
						style: S.row,
						children: react_jsx_runtime.jsx("button", {
							type: "button",
							style: { ...S.badge, ...(hover ? S.badgeHover : null) },
							onMouseEnter: () => setHover(true),
							onMouseLeave: () => setHover(false),
							onClick: () => setExpanded((v) => !v),
							title: "点击查看 OpenCode Go 套餐用量详情 / 配置",
							"aria-expanded": expanded,
							children: [
								react_jsx_runtime.jsx("span", { style: { ...S.dot, background: dotColor } }),
								react_jsx_runtime.jsx("span", { children: badgeText })
							]
						})
					}),
					expanded ? react_jsx_runtime.jsx("div", {
						style: S.card,
						children: react_jsx_runtime.jsx("div", {
							style: S.cardBox,
							children: [
								react_jsx_runtime.jsxs("div", {
									style: S.cardHead,
									children: [
										react_jsx_runtime.jsx("div", { style: S.cardTitle, children: "OpenCode Go 套餐用量" }),
										react_jsx_runtime.jsx("button", {
											type: "button",
											style: S.headBtn,
											onClick: async () => {
												const result = await fetchUsage();
												if (result.ok) { setUsage(result); setError(null); } else { setUsage(null); setError(result.error ?? "查询失败"); }
											},
											children: "立即刷新"
										}),
										react_jsx_runtime.jsx("button", {
											type: "button",
											style: S.headBtn,
											onClick: () => setExpanded(false),
											children: "收起"
										})
									]
								}),
								error !== null ? react_jsx_runtime.jsx("div", { style: S.error, children: error }) : null,
								derived.map((w) => {
									const percent = w.percent === null || w.percent === undefined ? 0 : Math.min(100, Math.max(0, w.percent));
									return react_jsx_runtime.jsxs("div", {
										style: S.windowRow,
										children: [
											react_jsx_runtime.jsx("div", { style: S.windowLabel, children: w.label }),
											react_jsx_runtime.jsx("div", {
												style: S.track,
												children: react_jsx_runtime.jsx("div", { style: { ...S.fill, width: `${percent}%`, background: fillColor(w.percent) } })
											}),
											react_jsx_runtime.jsx("div", { style: S.windowValue, children: w.percent === null ? "?" : `${w.percent}%` }),
											react_jsx_runtime.jsx("div", { style: S.windowReset, children: `重置于 ${formatRemaining(w.remaining)}` })
										]
									}, w.key);
								}),
								react_jsx_runtime.jsxs("div", {
									style: S.meta,
									children: [
										react_jsx_runtime.jsx("span", { children: `API key：${sourceBadge}` }),
										usage && usage.ok ? react_jsx_runtime.jsx("span", { children: `接口：${usage.data.baseUrl}` }) : null,
										react_jsx_runtime.jsx("span", { children: `自动刷新：每 ${refreshSeconds} 秒` })
									]
								}),
								react_jsx_runtime.jsxs("div", {
									style: S.config,
									children: [
										react_jsx_runtime.jsxs("div", {
											style: S.field,
											children: [
												react_jsx_runtime.jsx("div", { style: S.fieldLabel, children: "API Key" }),
												react_jsx_runtime.jsx("input", {
													type: "password",
													style: S.input,
													placeholder: "留空则沿用环境变量 / 现有配置",
													value: draft.apiKey,
													onChange: (e) => setDraft((d) => ({ ...d, apiKey: e.target.value })),
													autoComplete: "off"
												})
											]
										}),
										react_jsx_runtime.jsxs("div", {
											style: S.field,
											children: [
												react_jsx_runtime.jsx("div", { style: S.fieldLabel, children: "Base URL" }),
												react_jsx_runtime.jsx("input", {
													type: "text",
													style: S.input,
													placeholder: "https://opencode.ai/zen/go",
													value: draft.baseUrl,
													onChange: (e) => setDraft((d) => ({ ...d, baseUrl: e.target.value }))
												})
											]
										}),
										react_jsx_runtime.jsxs("div", {
											style: S.field,
											children: [
												react_jsx_runtime.jsx("div", { style: S.fieldLabel, children: "刷新间隔(秒)" }),
												react_jsx_runtime.jsx("input", {
													type: "number",
													style: S.input,
													min: 10,
													value: draft.refreshSeconds,
													onChange: (e) => setDraft((d) => ({ ...d, refreshSeconds: e.target.value }))
												})
											]
										}),
										saveError !== null ? react_jsx_runtime.jsx("div", { style: S.error, children: saveError }) : null,
										react_jsx_runtime.jsxs("div", {
											style: S.configActions,
											children: [
												react_jsx_runtime.jsx("span", { style: S.keySource, children: "API key 存于 ~/.dsh/dsh-opencode-usage.json（0600）" }),
												react_jsx_runtime.jsx("button", {
													type: "button",
													style: S.primaryBtn,
													disabled: saving,
													onClick: onClickSave,
													children: saving ? "保存中…" : "保存并刷新"
												})
											]
										})
									]
								})
							]
						})
					}) : null
				]
			});
		}
		//#endregion
		//#region index.ts
		/**
		* Dictionary namespace owned by this plugin (registered for slot-locale
		* hygiene; the badge copy is intentionally hard-coded zh).
		*/
		const NS = "dsh-opencode-usage";
		const zh = { title: "OpenCode Go 套餐用量" };
		const en = { title: "OpenCode Go plan usage" };
		/**
		* Required services.
		*/
		const inject = ["slots", "locale"];
		/**
		* Browser plugin body: register the composer-dock badge.
		* @param ctx - client cordis context.
		*/
		function apply(ctx) {
			ctx.effect(() => ctx.locale.register(NS, { zh, en }), "dsh-opencode-usage: dictionaries");
			ctx.slots.inject("conversation.composer.dock", () => ctx.slots.register({
				name: "conversation.composer.dock",
				id: "opencode-usage",
				order: 200,
				locale: NS,
				inject: () => ({})
			}, UsageBadge));
			ctx.effect(() => () => { /* slot registration is fiber-scoped */ }, "dsh-opencode-usage: ui");
		}
		//#endregion
		exports.apply = apply;
		exports.inject = inject;
		exports.UsageBadge = UsageBadge;
		return module.exports;
	}
});
