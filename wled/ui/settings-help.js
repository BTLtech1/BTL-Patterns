/* BTL help: a small "?" after each setting on WLED's settings pages, with a plain-English note.
   Hover it (mouse) or tap it (phone) to see the note. wled/install.sh puts this, after the page's own list
   (BTL_HELP: [field, note] pairs), at the end of each settings page. A field is a regular expression for the
   setting's form name, or "#" and one for its id (for a field with no name). WLED adds rows (LED outputs, timers, buttons) while the
   page runs, and replaces some fields, so the "?" marks are kept in step as the page changes. */
(function () {
	var list = (window.BTL_HELP || []).map(function (h) {
		var byId = h[0].charAt(0) == "#";
		return { byId: byId, re: new RegExp("^(?:" + (byId ? h[0].slice(1) : h[0]) + ")$"), note: h[1] };
	});
	var css = document.createElement("style");
	css.textContent =
		".btlq{display:inline-block;width:16px;height:16px;line-height:15px;margin:0 2px 0 5px;border:1px solid currentColor;" +
		"border-radius:50%;font:bold 11px sans-serif;text-align:center;vertical-align:middle;opacity:.55;cursor:help;" +
		"user-select:none;-webkit-user-select:none}" +
		".btlq:hover,.btlq.on{opacity:1}" +
		"#btlnote{position:absolute;z-index:1000;max-width:260px;padding:8px 12px;border-radius:6px;background:#555;" +
		"color:#fff;font:14px/1.35 sans-serif;text-align:left;box-shadow:4px 4px 10px 4px #111;pointer-events:none;display:none}";
	document.head.appendChild(css);
	var box = document.createElement("div");
	box.id = "btlnote";
	document.body.appendChild(box);
	var shown = null;

	function show(q) {
		if (shown) shown.classList.remove("on");
		shown = q;
		q.classList.add("on");
		box.textContent = q.btlNote;
		box.style.display = "block";
		var r = q.getBoundingClientRect(), w = box.offsetWidth;
		var left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), document.documentElement.clientWidth - w - 8);
		box.style.left = left + window.scrollX + "px";
		box.style.top = r.bottom + 8 + window.scrollY + "px";
	}
	function hide() {
		if (shown) shown.classList.remove("on");
		shown = null;
		box.style.display = "none";
	}
	document.addEventListener("click", function (e) {
		var q = e.target.closest && e.target.closest(".btlq");
		// with a mouse the note is already open from hovering, so a click keeps it; on a phone a tap toggles it
		if (q) { e.preventDefault(); e.stopPropagation(); if (shown == q && !matchMedia("(hover:hover)").matches) hide(); else show(q); }
		else hide();
	}, true);
	window.addEventListener("scroll", hide, true);

	function noteFor(el) {
		for (var i = 0; i < list.length; i++) {
			var h = list[i];
			if (h.byId ? (el.id && h.re.test(el.id)) : (el.name && h.re.test(el.name))) return h.note;
		}
		return null;
	}
	function mark() {
		document.querySelectorAll("input,select,textarea").forEach(function (el) {
			if (el.type == "hidden" || el.btlQ) return;
			var note = noteFor(el);
			if (!note) return;
			var q = document.createElement("span");
			q.className = "btlq";
			q.textContent = "?";
			q.btlNote = note;
			q.btlField = el;
			q.setAttribute("role", "button");
			q.setAttribute("aria-label", note);
			q.addEventListener("mouseenter", function () { if (matchMedia("(hover:hover)").matches) show(q); });
			q.addEventListener("mouseleave", function () { if (matchMedia("(hover:hover)").matches) hide(); });
			el.insertAdjacentElement("afterend", q);
			el.btlQ = q;
		});
		// a "?" follows its field: gone with it, hidden with it
		document.querySelectorAll(".btlq").forEach(function (q) {
			if (!q.btlField.isConnected) { if (shown == q) hide(); q.remove(); return; }
			var hidden = q.btlField.offsetParent === null && getComputedStyle(q.btlField).position != "fixed";
			q.style.display = hidden ? "none" : "";
		});
	}
	var queued = false;
	function soon() { if (!queued) { queued = true; setTimeout(function () { queued = false; mark(); }, 50); } }
	new MutationObserver(soon).observe(document.body, { childList: true, subtree: true });
	document.addEventListener("change", soon, true);
	document.addEventListener("input", soon, true);
	setInterval(mark, 1000);
	mark();
})();
