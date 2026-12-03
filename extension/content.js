(function() {
	function normalize(text) {
		return text.normalize("NFC").replace(/\s{2,}|[^\S ]/gu, " ").trim();
	}
	function articleAddress(value, base) {
		try {
			const url = new URL(value, base);
			return ["http:", "https:"].includes(url.protocol) ? url.origin + url.pathname : null;
		} catch {
			return null;
		}
	}
	function record(value) {
		return value !== null && typeof value === "object" && !Array.isArray(value) ? value : null;
	}
	function prefix(normalized) {
		const trim = normalized.match(/(?:…{1,2}|\.{3})$/u)?.[0] ?? "";
		return {
			text: trim ? normalized.slice(0, -trim.length).trimEnd() : normalized,
			trim
		};
	}
	function canAnchor(text, candidate) {
		const first = candidate.paragraphs[0];
		if (!first) return false;
		const normalized = normalize(text);
		if (normalized === first) return true;
		if (normalized.length < 32 || !first.startsWith(normalized.slice(0, 32))) return false;
		const start = prefix(normalized);
		return start.text.length >= 32 && first.startsWith(start.text);
	}
	function matchesHeadline(headline, candidate) {
		return headline.length > 0 && (headline === candidate.headline || headline === candidate.alternateHeadline);
	}
	function decide(existing, candidates, title) {
		const headline = normalize(title);
		let candidate;
		for (const next of candidates) {
			if (!matchesHeadline(headline, next)) continue;
			if (candidate && (candidate.paragraphs.length !== next.paragraphs.length || candidate.paragraphs.some((text, index) => text !== next.paragraphs[index]))) return {
				kind: "preserved",
				reason: "conflicting-body-data"
			};
			candidate = next;
		}
		if (!candidate) return {
			kind: "preserved",
			reason: "no-verified-body"
		};
		if (!existing.length) return {
			kind: "preserved",
			reason: "no-native-anchor"
		};
		const native = existing.map(normalize);
		let expected;
		let visible;
		let rest;
		if (candidate.paragraphs.length === 1) {
			expected = candidate.paragraphs[0];
			visible = native.join(" ");
			rest = [];
		} else {
			if (native.length > candidate.paragraphs.length || native.slice(0, -1).some((text, index) => text !== candidate.paragraphs[index])) return {
				kind: "preserved",
				reason: "native-text-does-not-match"
			};
			expected = candidate.paragraphs[native.length - 1];
			visible = native.at(-1) ?? "";
			rest = candidate.paragraphs.slice(native.length);
		}
		if (!expected) return {
			kind: "preserved",
			reason: "native-text-does-not-match"
		};
		if (visible === expected) return rest.length ? {
			kind: "append",
			paragraphs: rest,
			continuation: "",
			trim: "",
			reason: "verified-paragraph-prefix"
		} : {
			kind: "native",
			reason: "delivered-text-already-present"
		};
		const partial = prefix(normalize(visible));
		if ((candidate.paragraphs.length === 1 ? partial.text.length : native.slice(0, -1).join(" ").length + partial.text.length) < 32 || !expected.startsWith(partial.text)) return {
			kind: "preserved",
			reason: "native-text-does-not-match"
		};
		return {
			kind: "append",
			paragraphs: rest,
			continuation: expected.slice(partial.text.length),
			trim: partial.trim,
			reason: "verified-text-prefix"
		};
	}
	function matchesArticle(value, href) {
		const address = articleAddress(href, href);
		return typeof value === "string" && address !== null && articleAddress(value, href) === address;
	}
	function readWsjDelivery(page, href) {
		const article = record(page.articleData);
		if (!article || article.__typename !== "Article" || !matchesArticle(article.canonicalUrl, href)) return "page-data-identity-unverified";
		if (page.isSnippetView === true || page.isPreviewArticle === true) return "page-data-preview-only";
		if (page.isSnippetView !== false) return "page-data-completeness-unknown";
		const headline = record(article.headline)?.text;
		const body = article.flattenedBody;
		if (typeof headline !== "string" || !normalize(headline) || !Array.isArray(body) || !body.length || body.length > 1e3) return "page-data-body-unsupported";
		const paragraphs = [];
		let characters = 0;
		for (const item of body) {
			const block = record(item);
			if (!block) return "page-data-body-unsupported";
			if (block.type === "image" && block.__typename === "ImageArticleBody" || block.type === "video" && block.__typename === "VideoArticleBody" || block.type === "audio" && block.__typename === "AudioArticleBody") continue;
			if (block.type !== "paragraph" || block.__typename !== "ParagraphArticleBody" || !Array.isArray(block.content) || !block.content.length || block.content.length > 256) return "page-data-body-unsupported";
			let paragraph = "";
			for (const value of block.content) {
				const text = record(value)?.text;
				if (typeof text !== "string") return "page-data-body-unsupported";
				characters += text.length;
				if (characters > 1e6) return "page-data-body-unsupported";
				paragraph += text;
			}
			const text = normalize(paragraph);
			if (!text) return "page-data-body-unsupported";
			paragraphs.push(text);
		}
		return paragraphs.length ? {
			headline: normalize(headline),
			paragraphs
		} : "page-data-body-unsupported";
	}
	const unavailable = (reason) => ({
		texts: [],
		reason
	});
	function readPageDelivery(json, href) {
		const page = record(record(record(json)?.props)?.pageProps);
		if (!page) return unavailable("page-data-no-article");
		const article = record(page.articleData);
		const story = record(page.story);
		if (article && story) return unavailable("page-data-identity-unverified");
		if (!article) return unavailable("page-data-no-article");
		const result = readWsjDelivery(page, href);
		if (typeof result === "string") return unavailable(result);
		return {
			texts: [result],
			reason: "page-data-body-available"
		};
	}
	const sourceSelector = "script#__NEXT_DATA__[type=\"application/json\"]";
	const cache = new WeakMap();
	function readSource(node, address) {
		const text = node.textContent ?? "";
		const cached = cache.get(node);
		if (cached && cached.text === text && cached.address === address) return cached;
		const result = {
			node,
			text,
			address,
			candidates: [],
			reason: ""
		};
		if (text.length <= 1e6) try {
			const delivery = readPageDelivery(JSON.parse(text), address);
			result.candidates = delivery.texts;
			result.reason = delivery.reason;
		} catch {}
		cache.set(node, result);
		return result;
	}
	const inspection = {
		article: "article",
		title: "h1",
		sources: sourceSelector,
		body: "section,[itemprop=\"articleBody\"],.body-content,[class*=\"FeatureContent_body__\"]",
		bodyClass: /(?:^|\s)body-content(?:\s|$)|FeatureContent_body__/u,
		excluded: "aside,nav,footer,figure,figcaption,form,[contenteditable],[role=\"toolbar\"]"
	};
	const titleBoundary = `${inspection.article},${inspection.excluded}`;
	const articleExclusions = `header,${inspection.excluded}`;
	const paragraphBoundary = `${inspection.article},${articleExclusions}`;
	const articleOrTitle = `${inspection.article},${inspection.title}`;
	const svgMetadata = "svg title,svg desc";
	function nativeText(node) {
		if (!node.childElementCount || !node.querySelector(svgMetadata)) return node.textContent ?? "";
		const text = node.ownerDocument.createTreeWalker(node, 5, { acceptNode(child) {
			if (child.nodeType === 3) return 1;
			const element = child;
			return element.namespaceURI === "http://www.w3.org/2000/svg" && (element.localName === "title" || element.localName === "desc") ? 2 : 3;
		} });
		let result = "";
		for (let child = text.nextNode(); child; child = text.nextNode()) result += child.textContent ?? "";
		return result;
	}
	function isNativeText(node) {
		return !node.parentElement?.closest(svgMetadata);
	}
	const attributeScopes = {
		type: "script",
		id: "script",
		contenteditable: "article",
		role: "article",
		itemprop: "article",
		class: "structure"
	};
	function changesInspection(records) {
		const selector = `${articleOrTitle},${inspection.sources}`;
		const roots = new Map();
		if (records.some((record) => {
			const parent = record.target.nodeType === 1 ? record.target : record.target.parentElement;
			if (record.type === "attributes") {
				const scope = attributeScopes[record.attributeName ?? ""];
				if (scope === "script") return parent?.localName === "script" && (parent.id === "__NEXT_DATA__" || record.attributeName === "id" && record.oldValue === "__NEXT_DATA__");
				if (scope === "structure" && parent) return inspection.bodyClass.test(record.oldValue ?? "") !== inspection.bodyClass.test(parent.getAttribute("class") ?? "");
				if (scope === "article") return !!(parent?.closest(articleOrTitle) || parent?.querySelector(articleOrTitle));
				return false;
			}
			const scope = parent?.closest(selector);
			if (scope && scope.localName !== "article") return true;
			const insideArticle = !!scope && !parent?.closest(articleExclusions);
			if (insideArticle && parent?.closest("p")) return true;
			for (const node of [...record.addedNodes, ...record.removedNodes]) {
				if (node.nodeType !== 1) continue;
				const element = node;
				roots.set(element, insideArticle || roots.get(element) === true);
			}
			return false;
		})) return true;
		return [...roots].some(([node, insideArticle]) => {
			for (let parent = node.parentElement; parent; parent = parent.parentElement) {
				const scope = roots.get(parent);
				if (scope || scope === false && !insideArticle) return false;
			}
			const related = insideArticle ? `${selector},p` : selector;
			return node.matches(related) || !!node.querySelector(related);
		});
	}
	function readBody(article, candidates) {
		const paragraphs = [];
		const text = [];
		let scope;
		for (const node of article.querySelectorAll("p")) {
			if (node.closest(paragraphBoundary) !== article) continue;
			const raw = nativeText(node);
			if (!raw.trim()) continue;
			if (candidates.some((candidate) => canAnchor(raw, candidate))) {
				if (scope) return null;
				const body = node.closest(inspection.body);
				scope = body && article.contains(body) ? body : article;
			}
			if (scope === article || scope?.contains(node)) {
				paragraphs.push(node);
				text.push(raw);
			}
		}
		return {
			paragraphs,
			text
		};
	}
	function preserve(reason) {
		return {
			article: null,
			paragraphs: [],
			text: [],
			decision: {
				kind: "preserved",
				reason
			}
		};
	}
	function inspectArticle(document, candidates) {
		const articles = [...document.querySelectorAll(inspection.article)].filter((article) => !article.closest(articleExclusions) && !article.parentElement?.closest(inspection.article));
		const headings = [...document.querySelectorAll(inspection.title)].map((node) => ({
			node,
			scope: node.closest(titleBoundary)
		}));
		let selected;
		let reason = articles.length ? "no-verified-body" : "no-native-anchor";
		for (const article of articles) {
			const inside = headings.filter((heading) => heading.scope === article);
			const choices = inside.length || articles.length > 1 ? inside : headings.filter((heading) => !heading.scope);
			const heading = choices.length === 1 ? choices[0]?.node : void 0;
			if (!heading) continue;
			const title = normalize(nativeText(heading));
			const matches = candidates.filter((candidate) => matchesHeadline(title, candidate));
			if (!matches.length) continue;
			const body = readBody(article, matches);
			if (!body) return preserve("no-native-anchor");
			const decision = decide(body.text, matches, title);
			if (!body.paragraphs.length) {
				if (reason !== "conflicting-body-data") reason = decision.reason;
				continue;
			}
			if (selected) return preserve("no-native-anchor");
			selected = {
				article,
				...body,
				decision
			};
		}
		return selected ?? preserve(reason);
	}
	function inspectPage(document, href) {
		const candidates = [];
		const sources = [];
		const address = articleAddress(href, href) ?? "";
		let deliveryReason = "";
		for (const node of document.querySelectorAll(inspection.sources)) {
			const result = readSource(node, address);
			sources.push(result);
			candidates.push(...result.candidates);
			if (result.reason) deliveryReason = result.reason;
		}
		return {
			address,
			sources,
			...candidates.length ? inspectArticle(document, candidates) : preserve(deliveryReason || "no-verified-body")
		};
	}
	function captureViewport(document) {
		const view = document.defaultView;
		if (!view || document.visibilityState !== "visible" || view.scrollY <= 0) return null;
		const offset = view.scrollY;
		const href = view.location.href;
		const hit = document.elementFromPoint?.(view.innerWidth / 2, Math.min(140, view.innerHeight / 3));
		const anchor = hit && !hit.closest("nav,header,dialog,[role=\"dialog\"],[data-reader]") ? hit.closest("p,h1,h2,h3,h4,li,figure,footer") ?? hit : null;
		const bounds = anchor?.getBoundingClientRect();
		return () => {
			if (view.location.href !== href) return;
			const y = view.scrollY;
			const current = anchor?.isConnected ? anchor.getBoundingClientRect() : null;
			const shift = bounds?.height && current?.height ? current.top - bounds.top : Math.max(0, offset - y);
			if (Math.abs(shift) >= 2) view.scrollTo({
				top: y + shift,
				left: view.scrollX,
				behavior: "instant"
			});
		};
	}
	function ownsAddition({ node, reference, parent, article }) {
		return node.parentNode === parent && !!article?.contains(node) && node.isEqualNode(reference);
	}
	function applyCompletion(snapshot, document, href, signal, beforeWrite) {
		if (snapshot.decision.kind !== "append") return [];
		const last = snapshot.paragraphs.at(-1);
		if (signal.aborted || snapshot.article?.ownerDocument !== document || articleAddress(href, href) !== snapshot.address || !last?.isConnected || !snapshot.article?.contains(last)) return null;
		const current = inspectPage(document, href);
		const actual = current.decision;
		const expected = snapshot.decision;
		if (signal.aborted || current.article !== snapshot.article || current.paragraphs.length !== snapshot.paragraphs.length || current.paragraphs.some((node, index) => node !== snapshot.paragraphs[index] || !node.isConnected || current.text[index] !== snapshot.text[index]) || current.sources.length !== snapshot.sources.length || current.sources.some(({ node, text }, index) => {
			const before = snapshot.sources[index];
			return node !== before?.node || text !== before.text;
		}) || actual.kind !== "append" || actual.continuation !== expected.continuation || actual.trim !== expected.trim || actual.paragraphs.length !== expected.paragraphs.length || actual.paragraphs.some((text, index) => text !== expected.paragraphs[index])) return null;
		const additions = [];
		const capture = (node, parent) => ({
			node,
			reference: node.cloneNode(true),
			parent,
			article: snapshot.article
		});
		let inline;
		let edit;
		if (snapshot.decision.trim) {
			let tail;
			const walker = document.createTreeWalker(last, 4);
			let node;
			while (node = walker.nextNode()) if (isNativeText(node) && node.textContent?.trim()) tail = node;
			if (!tail || tail.parentElement?.closest("a,button,input,textarea,select,[contenteditable],script,style")) return null;
			const before = tail.data;
			const trimmed = before.trimEnd();
			if (!trimmed.endsWith(snapshot.decision.trim)) return null;
			edit = {
				node: tail,
				parent: tail.parentNode,
				before,
				after: trimmed.slice(0, -snapshot.decision.trim.length)
			};
		}
		if (snapshot.decision.continuation || snapshot.decision.trim) {
			const node = document.createElement("span");
			node.textContent = snapshot.decision.continuation;
			node.dataset.reader = "completion";
			inline = capture(node, last);
			additions.push(inline);
		}
		const component = last.getAttribute("data-component");
		const blocks = snapshot.decision.paragraphs.map((text) => {
			const node = document.createElement("p");
			node.className = last.className;
			if (component !== null) node.setAttribute("data-component", component);
			node.textContent = text;
			node.dataset.reader = "completion";
			return capture(node, last.parentNode);
		});
		additions.push(...blocks);
		let committed = false;
		try {
			if (signal.aborted) return null;
			beforeWrite();
			if (inline) last.append(inline.node);
			if (signal.aborted) return null;
			if (edit) {
				if (edit.node.parentNode !== edit.parent || !last.contains(edit.node) || edit.node.data !== edit.before) return null;
				edit.node.data = edit.after;
				if (inline) inline.edit = edit;
			}
			last.after(...blocks.map(({ node }) => node));
			committed = !signal.aborted;
			return committed ? additions : null;
		} finally {
			if (!committed) undoCompletion(additions);
		}
	}
	function undoCompletion(additions) {
		for (const addition of additions) if (ownsAddition(addition)) {
			const { node, edit } = addition;
			node.remove();
			if (edit && edit.node.parentNode === edit.parent && addition.parent?.contains(edit.node) && edit.node.data === edit.after) edit.node.data = edit.before;
		}
	}
	function createCompletion(document) {
		let ledger;
		function reset() {
			if (ledger) undoCompletion(ledger.additions);
			ledger = void 0;
		}
		return {
			reconcile(href, signal) {
				if (signal.aborted) return {
					status: "preserved",
					reason: "cancelled"
				};
				let restore;
				const retainViewport = () => {
					if (restore === void 0) restore = captureViewport(document);
				};
				const resetForAudit = () => {
					if (ledger) retainViewport();
					reset();
				};
				try {
					if (ledger && (articleAddress(href, href) !== ledger.snapshot.address || ledger.snapshot.sources.some(({ node, text }) => !node.isConnected || node.textContent !== text || !node.matches("script#__NEXT_DATA__[type=\"application/json\"]")) || ledger.snapshot.paragraphs.some((node, index) => !node.isConnected || nativeText(node) !== ledger?.paragraphText[index]) || ledger.additions.some((addition) => !addition.node.isConnected || !ownsAddition(addition)))) resetForAudit();
					let snapshot = inspectPage(document, href);
					if (ledger && (snapshot.article !== ledger.snapshot.article || snapshot.decision.kind === "append")) {
						resetForAudit();
						snapshot = inspectPage(document, href);
					}
					if (snapshot.decision.kind === "preserved") {
						resetForAudit();
						return {
							status: "preserved",
							reason: snapshot.decision.reason
						};
					}
					if (snapshot.decision.kind === "native") return {
						status: ledger ? "enhanced" : "native",
						reason: snapshot.decision.reason
					};
					const additions = applyCompletion(snapshot, document, href, signal, retainViewport);
					if (signal.aborted) return {
						status: "preserved",
						reason: "cancelled"
					};
					if (!additions?.length) return {
						status: "preserved",
						reason: "unsafe-or-stale-commit"
					};
					ledger = {
						snapshot,
						additions,
						paragraphText: []
					};
					ledger.paragraphText = snapshot.paragraphs.map(nativeText);
					if (signal.aborted) {
						reset();
						return {
							status: "preserved",
							reason: "cancelled"
						};
					}
					return {
						status: "enhanced",
						reason: snapshot.decision.reason
					};
				} catch (error) {
					resetForAudit();
					throw error;
				} finally {
					restore?.();
				}
			},
			reset
		};
	}
	const containersSelector = `[id^="sp_message_container_"]`;
	const framesSelector = "iframe[id^=\"sp_message_iframe_\"]";
	const dialogsSelector = "dialog[open],[role=\"dialog\"],[aria-modal=\"true\"]";
	const watched = `${containersSelector},${framesSelector},${dialogsSelector},style`;
	const wsjScrollAttributes = [
		"class",
		"style",
		"id",
		"role",
		"open",
		"aria-modal",
		"aria-hidden",
		"hidden"
	];
	function createWsjScroll(document, changed) {
		const root = document.documentElement;
		let watchedNodes = [];
		function setActive(active) {
			if (root.hasAttribute("data-reader-wsj-scroll") === active) return;
			root.toggleAttribute("data-reader-wsj-scroll", active);
			changed?.(active);
		}
		function visible(node) {
			if (typeof node.checkVisibility === "function") return node.checkVisibility({ visibilityProperty: true });
			const style = document.defaultView?.getComputedStyle(node);
			return style?.display !== "none" && style?.visibility !== "hidden";
		}
		function reset() {
			watchedNodes = [];
			setActive(false);
		}
		function update(records) {
			if (!root.classList.contains("sp-message-open")) {
				reset();
				return;
			}
			if (records && !records.some((record) => {
				if (record.type === "characterData") return false;
				const node = record.target;
				if (record.type === "attributes") return (node !== root || record.attributeName === "class") && (node === root || node.matches(watched) || !!node.closest(containersSelector) || watchedNodes.some((known) => node.contains(known)));
				return !!node.closest(`style,${containersSelector}`) || [...record.addedNodes, ...record.removedNodes].some((entry) => entry.nodeType === 1 && (entry.matches(watched) || !!entry.querySelector(watched)));
			})) return;
			const containers = [...document.querySelectorAll(containersSelector)];
			const dialogs = [...document.querySelectorAll(dialogsSelector)];
			watchedNodes = [...containers, ...dialogs];
			setActive(containers.length > 0 && containers.every((container) => !visible(container) && container.querySelector(framesSelector)?.id === "sp_message_iframe_" + container.id.slice(21)) && !dialogs.some(visible));
		}
		return {
			update,
			reset
		};
	}
	function observeDocument(document, notify, options = {}) {
		const view = document.defaultView;
		if (!view) throw new Error("Cannot observe a document without a window");
		const wsj = createWsjScroll(document, options.wsjScrollChanged);
		wsj.update();
		let audit = notify;
		const observer = new view.MutationObserver((records) => {
			wsj.update(records);
			if (!audit) return;
			if (changesInspection(records)) audit();
		});
		function observe() {
			observer.observe(document.documentElement, {
				childList: true,
				characterData: !!audit,
				attributes: true,
				attributeOldValue: !!audit,
				attributeFilter: [...new Set([...audit ? Object.keys(attributeScopes) : [], ...wsjScrollAttributes])],
				subtree: true
			});
		}
		observe();
		return {
			stopArticle() {
				audit = void 0;
				observe();
			},
			stop() {
				audit = void 0;
				observer.disconnect();
				wsj.reset();
			}
		};
	}
	const wsjHost = "cn.wsj.com";
	const isArticleCandidate = (url) => url.pathname.startsWith("/articles/");
	const fixture = {
		isArticleCandidate,
		observeOutsideArticle: false
	};
	const wsj = {
		isArticleCandidate,
		observeOutsideArticle: true
	};
	function sitePolicy(url) {
		if (!["https:", "http:"].includes(url.protocol)) return void 0;
		if (url.hostname === wsjHost) return wsj;
		if (["127.0.0.1", "localhost"].includes(url.hostname)) return fixture;
	}
	function createSession(window, buildId, options = {
		observationMs: 3e4,
		debounceMs: 80
	}, isContextValid) {
		const browserWindow = window;
		const document = window.document;
		const policy = sitePolicy(new URL(window.location.href));
		const observeOutsideArticle = policy?.observeOutsideArticle ?? false;
		const completion = createCompletion(document);
		let address = "";
		let controller = new browserWindow.AbortController();
		let observation;
		let debounce;
		let deadline;
		let contextWatch;
		let keepArticleContext = false;
		let wsjScrollActive = false;
		let disposed = false;
		let started = false;
		function status(value, reason) {
			const data = document.documentElement.dataset;
			if (data.readerStatus !== value) data.readerStatus = value;
			if (data.readerReason !== reason) data.readerReason = reason;
			if (data.readerBuild !== buildId) data.readerBuild = buildId;
		}
		function audit() {
			const { signal } = controller;
			if (disposed || signal.aborted || !checkContext()) return;
			try {
				const result = completion.reconcile(window.location.href, signal);
				if (signal.aborted) return;
				status(result.status, result.reason);
				return result.status;
			} catch (error) {
				if (signal.aborted) return;
				status("error", "processing-error");
				console.error("[Reader] Page processing failed", error);
				return;
			}
		}
		function pause() {
			controller.abort();
			keepArticleContext = false;
			observation?.stop();
			observation = void 0;
			clearPendingAudit();
			window.clearTimeout(deadline);
			window.clearInterval(contextWatch);
			deadline = void 0;
			contextWatch = void 0;
		}
		function updateContextWatch() {
			if (isContextValid && (keepArticleContext || wsjScrollActive)) contextWatch ??= window.setInterval(checkContext, 1e3);
			else if (contextWatch !== void 0) {
				window.clearInterval(contextWatch);
				contextWatch = void 0;
			}
		}
		function scrollChanged(active) {
			wsjScrollActive = active;
			if (!active || checkContext()) updateContextWatch();
		}
		function clearPendingAudit() {
			window.clearTimeout(debounce);
			debounce = void 0;
		}
		function runPendingAudit() {
			clearPendingAudit();
			audit();
		}
		function scheduleAudit() {
			if (disposed || controller.signal.aborted || debounce !== void 0 || !checkContext()) return;
			debounce = window.setTimeout(runPendingAudit, options.debounceMs);
		}
		function enter(force = false) {
			const next = articleAddress(window.location.href, window.location.href) ?? "";
			if (disposed || !checkContext() || !force && next === address) return;
			pause();
			if (next !== address) completion.reset();
			address = next;
			controller = new browserWindow.AbortController();
			if (!policy?.isArticleCandidate(new URL(window.location.href))) {
				if (policy && observeOutsideArticle) observation = observeDocument(document, void 0, { wsjScrollChanged: scrollChanged });
				status("ignored", "outside-article-route");
				return;
			}
			keepArticleContext = true;
			updateContextWatch();
			observation = observeDocument(document, scheduleAudit, { wsjScrollChanged: scrollChanged });
			deadline = window.setTimeout(() => {
				if (observeOutsideArticle) observation?.stopArticle();
				else {
					observation?.stop();
					observation = void 0;
				}
				clearPendingAudit();
				deadline = void 0;
				const result = audit();
				if (result === "native" || result === "preserved") {
					keepArticleContext = false;
					updateContextWatch();
				}
			}, options.observationMs);
			audit();
		}
		const navigate = () => enter();
		const hide = (event) => {
			if (event.persisted) pause();
			else dispose();
		};
		const show = (event) => {
			if (event.persisted) enter(true);
		};
		function dispose() {
			if (disposed) return;
			disposed = true;
			pause();
			completion.reset();
			browserWindow.navigation?.removeEventListener("currententrychange", navigate);
			window.removeEventListener("popstate", navigate);
			window.removeEventListener("pagehide", hide);
			window.removeEventListener("pageshow", show);
		}
		function checkContext() {
			try {
				if (!isContextValid || isContextValid()) return true;
			} catch {}
			dispose();
			status("preserved", "extension-context-invalidated");
			return false;
		}
		return {
			start() {
				if (started || disposed) return;
				started = true;
				if (!checkContext()) return;
				if (!browserWindow.navigation) {
					status("unsupported", "navigation-api-unavailable");
					return;
				}
				browserWindow.navigation.addEventListener("currententrychange", navigate);
				window.addEventListener("popstate", navigate);
				window.addEventListener("pagehide", hide);
				window.addEventListener("pageshow", show);
				enter(true);
			},
			dispose
		};
	}
	const runtime = globalThis.browser?.runtime;
	const extensionId = runtime?.id;
	createSession(window, "0823bb1b675e5b2194241c61e0d2ee65dadd3e5abef5bed57a38b442ec327bec", void 0, typeof extensionId === "string" ? () => runtime?.id === extensionId : void 0).start();
})();

//# sourceMappingURL=content.js.map