// News & Think
// Views (by location.hash):  ""  -> topics,  #cat-<key>  -> lessons in a topic,  #lesson-<id>  -> one lesson.
// Progress, pen drawings and notes are kept in this browser (localStorage).
{
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ---------- Local storage (safe) ---------- */
  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem("nt:" + key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem("nt:" + key, JSON.stringify(value)); return true; } catch { return false; }
    },
    remove(key) { try { localStorage.removeItem("nt:" + key); } catch {} },
  };
  const isDone = (id) => !!store.get("done", {})[id];
  const setDone = (id, on) => {
    const d = store.get("done", {});
    if (on) d[id] = new Date().toISOString().slice(0, 10); else delete d[id];
    store.set("done", d);
  };
  const hasMemo = (id) => !!(store.get("memo:" + id, "") || "").trim();
  const hasInk = (id) => (store.get("ink:" + id, []) || []).length > 0;

  /* ---------- Data ---------- */
  let categories = [];
  let lessons = [];
  const catOf = (key) => categories.find((c) => c.key === key) || { key, ko: key, en: "", color: "#555" };

  async function getJson(url) {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return res.json();
  }

  const fmtDate = (iso, opts) => new Date(iso + "T00:00:00").toLocaleDateString("ko-KR", opts);

  /* ---------- Breadcrumbs ---------- */
  function crumbs(items) {
    $("crumbs").innerHTML = items
      .map((it) => (it.href ? `<a href="${esc(it.href)}">${esc(it.label)}</a>` : `<span>${esc(it.label)}</span>`))
      .join('<span class="sep">/</span>');
  }

  function show(view) {
    for (const v of document.querySelectorAll(".view")) v.hidden = v.id !== "view-" + view;
    $("status").hidden = true;
    document.body.dataset.view = view;
    if (view !== "lesson") { setPen(false); setMemo(false); hideTip(); }
    window.scrollTo(0, 0);
  }

  /* ---------- Home ---------- */
  function renderHome() {
    crumbs([]);
    document.title = "News & Think";
    const done = lessons.filter((l) => isDone(l.id)).length;
    $("hero-stats").innerHTML =
      `<span><b>${lessons.length}</b> 기사</span><span><b>${done}</b> 수업 완료</span><span><b>${lessons.length - done}</b> 남음</span>`;

    const next = lessons.find((l) => !isDone(l.id));
    $("latest").innerHTML = next
      ? `<a class="latest-card" href="#lesson-${esc(next.id)}" style="--c:${esc(catOf(next.category).color)}">
           <span class="latest-label">다음 수업 Up next · ${esc(catOf(next.category).ko)}</span>
           <span class="latest-title">${esc(next.title)}</span>
           <span class="latest-meta">${esc(fmtDate(next.date, { month: "long", day: "numeric", weekday: "short" }))} · ${esc(next.source_name)}</span>
         </a>`
      : lessons.length ? `<p class="all-done">모든 기사를 다 했어요! 새 기사를 기다려요.</p>` : "";

    $("cat-grid").innerHTML = categories
      .map((c) => {
        const list = lessons.filter((l) => l.category === c.key);
        const d = list.filter((l) => isDone(l.id)).length;
        const pct = list.length ? Math.round((d / list.length) * 100) : 0;
        const newest = list[0];
        return `<a class="cat-card" href="#cat-${esc(c.key)}" style="--c:${esc(c.color)}">
            <span class="cat-en">${esc(c.en)}</span>
            <span class="cat-ko">${esc(c.ko)}</span>
            <span class="cat-blurb">${esc(c.blurb)}</span>
            <span class="cat-latest">${newest ? "최근: " + esc(newest.title) : "곧 올라와요"}</span>
            <span class="cat-progress"><span style="width:${pct}%"></span></span>
            <span class="cat-count">${list.length ? `${d} / ${list.length} 완료` : "기사 없음"}</span>
          </a>`;
      })
      .join("");
    show("home");
  }

  /* ---------- Category ---------- */
  let filter = "all";
  let currentCat = null;

  function renderCategory(key) {
    currentCat = key;
    const c = catOf(key);
    crumbs([{ label: "주제", href: "#" }, { label: c.ko }]);
    document.title = `${c.ko} — News & Think`;
    const all = lessons.filter((l) => l.category === key);
    const d = all.filter((l) => isDone(l.id)).length;

    $("cat-head").style.setProperty("--c", c.color);
    $("cat-head").innerHTML =
      `<span class="cat-en">${esc(c.en)}</span><h1>${esc(c.ko)}</h1>
       <p>${esc(c.blurb)} · 기사 ${all.length}개 중 <b>${d}개 완료</b></p>
       <span class="cat-progress big"><span style="width:${all.length ? (d / all.length) * 100 : 0}%"></span></span>`;

    for (const b of document.querySelectorAll(".chip")) b.setAttribute("aria-pressed", String(b.dataset.filter === filter));

    const list = all.filter((l) => (filter === "all" ? true : filter === "done" ? isDone(l.id) : !isDone(l.id)));
    if (!list.length) {
      $("cat-list").innerHTML = `<p class="empty">${all.length ? "해당하는 기사가 없어요." : "이 주제의 기사가 아직 없어요. 곧 올라와요!"}</p>`;
    } else {
      const groups = new Map();
      for (const l of list) {
        const m = fmtDate(l.date, { year: "numeric", month: "long" });
        if (!groups.has(m)) groups.set(m, []);
        groups.get(m).push(l);
      }
      $("cat-list").innerHTML = [...groups]
        .map(([month, items]) => `<h2 class="month">${esc(month)}</h2><ul class="rows">${items.map(row).join("")}</ul>`)
        .join("");
    }
    show("category");
  }

  function row(l) {
    const done = isDone(l.id);
    const tags = [
      done ? `<span class="tag done">완료 ✓</span>` : `<span class="tag todo">아직</span>`,
      hasMemo(l.id) ? `<span class="tag">메모</span>` : "",
      hasInk(l.id) ? `<span class="tag">필기</span>` : "",
    ].join("");
    return `<li><a class="row ${done ? "is-done" : ""}" href="#lesson-${esc(l.id)}">
        <span class="row-date"><b>${new Date(l.date + "T00:00:00").getDate()}</b>${esc(fmtDate(l.date, { weekday: "short" }))}</span>
        <span class="row-body">
          <span class="row-title">${esc(l.title)}</span>
          <span class="row-sum">${esc(l.summary || "")}</span>
          <span class="row-meta">${esc(l.source_name)} ${tags}</span>
        </span>
      </a></li>`;
  }

  for (const b of document.querySelectorAll(".chip")) {
    b.addEventListener("click", () => { filter = b.dataset.filter; if (currentCat) renderCategory(currentCat); });
  }

  /* ---------- Lesson ---------- */
  let glossary = new Map();
  let lessonId = null;

  function renderParagraph(text) {
    return esc(text).replace(/\[\[([^\]]+)\]\]/g, (_, word) => {
      const key = word.toLowerCase();
      if (!glossary.has(key)) return word;
      return `<span class="w" tabindex="0" data-key="${esc(key)}">${word}</span>`;
    });
  }

  async function renderLesson(id) {
    const entry = lessons.find((l) => l.id === id);
    if (!entry) return renderHome();
    let lesson;
    try {
      lesson = await getJson(`data/lessons/${encodeURIComponent(id)}.json`);
    } catch (err) {
      console.error(err);
      $("status").hidden = false;
      $("status").textContent = "기사를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.";
      return;
    }
    lessonId = id;
    const c = catOf(entry.category);
    crumbs([{ label: "주제", href: "#" }, { label: c.ko, href: "#cat-" + c.key }, { label: fmtDate(lesson.date, { month: "numeric", day: "numeric" }) }]);
    document.title = `${lesson.title} — News & Think`;

    glossary = new Map((lesson.glossary || []).map((g) => [g.word.toLowerCase(), g]));
    const dateText = fmtDate(lesson.date, { year: "numeric", month: "long", day: "numeric", weekday: "short" });
    $("meta").innerHTML =
      `<span class="pill" style="--c:${esc(c.color)}">${esc(c.ko)}</span> ${esc(dateText)} · 출처 Source: ` +
      (lesson.source_url ? `<a href="${esc(lesson.source_url)}" target="_blank" rel="noopener">${esc(lesson.source_name)}</a>` : esc(lesson.source_name));
    $("title").textContent = lesson.title;
    $("summary").textContent = lesson.summary || "";
    $("parts").innerHTML = lesson.parts
      .map((p) => `<section class="part"><h3></h3><h4>${esc(p.heading)}</h4>${p.paragraphs.map((t) => `<p>${renderParagraph(t)}</p>`).join("")}</section>`)
      .join("");

    const talked = store.get("talked:" + id, {});
    $("questions").innerHTML = lesson.questions
      .map((q, i) => `<li class="${talked[i] ? "talked" : ""}">
          <span class="q">${esc(q.question)}</span>
          ${q.follow_up ? `<span class="follow">↳ ${esc(q.follow_up)}</span>` : ""}
          <label class="talk-check"><input type="checkbox" data-q="${i}" ${talked[i] ? "checked" : ""}> 이야기했어요</label>
        </li>`)
      .join("");

    $("source").innerHTML = lesson.source_url
      ? `출처 Source — this lesson is a summary of: <a href="${esc(lesson.source_url)}" target="_blank" rel="noopener">${esc(lesson.source_title || lesson.source_name)}</a> (${esc(lesson.source_name)})`
      : esc(lesson.source_name);

    $("memo-text").value = store.get("memo:" + id, "");
    $("memo-saved").textContent = "";
    updateDoneButton();
    show("lesson");
    loadInk();
  }

  $("questions").addEventListener("change", (e) => {
    const box = e.target.closest("input[data-q]");
    if (!box || !lessonId) return;
    const talked = store.get("talked:" + lessonId, {});
    if (box.checked) talked[box.dataset.q] = true; else delete talked[box.dataset.q];
    store.set("talked:" + lessonId, talked);
    box.closest("li").classList.toggle("talked", box.checked);
  });

  function updateDoneButton() {
    const done = isDone(lessonId);
    const b = $("btn-done");
    b.textContent = done ? "수업 완료 ✓" : "수업 완료 표시";
    b.classList.toggle("on", done);
    b.setAttribute("aria-pressed", String(done));
  }
  $("btn-done").addEventListener("click", () => { setDone(lessonId, !isDone(lessonId)); updateDoneButton(); });

  /* ---------- Memo ---------- */
  function setMemo(open) {
    $("memo").hidden = !open;
    $("btn-memo").setAttribute("aria-pressed", String(open));
    document.body.classList.toggle("memo-open", open);
    if (open) $("memo-text").focus();
  }
  $("btn-memo").addEventListener("click", () => setMemo($("memo").hidden));
  $("memo-close").addEventListener("click", () => setMemo(false));
  let memoTimer;
  $("memo-text").addEventListener("input", () => {
    clearTimeout(memoTimer);
    $("memo-saved").textContent = "저장 중…";
    memoTimer = setTimeout(() => {
      const ok = store.set("memo:" + lessonId, $("memo-text").value);
      $("memo-saved").textContent = ok ? "저장됨" : "저장 안 됨 (브라우저 설정 확인)";
    }, 400);
  });

  /* ---------- Pen (drawing over the article) ---------- */
  const canvas = $("ink");
  const ctx = canvas.getContext("2d");
  const article = $("lesson");
  let strokes = [];
  let history = [];
  let tool = "pen";
  let color = "#e03131";
  let penOn = false;
  let drawing = null;

  const W = () => article.clientWidth;

  function sizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(article.clientWidth * dpr);
    canvas.height = Math.round(article.scrollHeight * dpr);
    canvas.style.height = article.scrollHeight + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    redraw();
  }

  function drawStroke(s) {
    const w = W();
    ctx.save();
    if (s.tool === "marker") { ctx.globalAlpha = 0.35; ctx.globalCompositeOperation = "multiply"; ctx.lineWidth = 18; ctx.strokeStyle = "#ffd400"; }
    else { ctx.lineWidth = 3; ctx.strokeStyle = s.color; }
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath();
    s.points.forEach(([x, y], i) => (i ? ctx.lineTo(x * w, y * w) : ctx.moveTo(x * w, y * w)));
    if (s.points.length === 1) ctx.lineTo(s.points[0][0] * w + 0.1, s.points[0][1] * w);
    ctx.stroke();
    ctx.restore();
  }
  function redraw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const s of strokes) drawStroke(s);
  }
  function saveInk() { store.set("ink:" + lessonId, strokes); }
  function loadInk() {
    strokes = store.get("ink:" + lessonId, []) || [];
    history = [];
    requestAnimationFrame(sizeCanvas);
  }
  const snapshot = () => { history.push(JSON.stringify(strokes)); if (history.length > 40) history.shift(); };

  function point(e) {
    const r = canvas.getBoundingClientRect();
    const w = W();
    return [(e.clientX - r.left) / w, (e.clientY - r.top) / w];
  }
  function eraseAt(p) {
    const w = W();
    const before = strokes.length;
    strokes = strokes.filter((s) => !s.points.some(([x, y]) => Math.hypot((x - p[0]) * w, (y - p[1]) * w) < 14));
    if (strokes.length !== before) redraw();
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (!penOn) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    snapshot();
    if (tool === "eraser") { drawing = { tool: "eraser" }; eraseAt(point(e)); return; }
    drawing = { tool, color, points: [point(e)] };
    strokes.push(drawing);
    drawStroke(drawing);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drawing) return;
    if (drawing.tool === "eraser") return eraseAt(point(e));
    drawing.points.push(point(e));
    redraw();
  });
  const endStroke = () => {
    if (!drawing) return;
    drawing = null;
    saveInk();
  };
  canvas.addEventListener("pointerup", endStroke);
  canvas.addEventListener("pointercancel", endStroke);

  function setPen(on) {
    penOn = on;
    document.body.classList.toggle("pen-on", on);
    $("btn-pen").setAttribute("aria-pressed", String(on));
    $("btn-pen").textContent = on ? "펜 끄기" : "펜";
    $("pen-tools").hidden = !on;
    if (on) hideTip();
  }
  $("btn-pen").addEventListener("click", () => setPen(!penOn));
  for (const b of document.querySelectorAll(".tool")) {
    b.addEventListener("click", () => {
      tool = b.dataset.tool;
      for (const t of document.querySelectorAll(".tool")) t.setAttribute("aria-pressed", String(t === b));
    });
  }
  for (const b of document.querySelectorAll(".swatch")) {
    b.style.background = b.dataset.color;
    b.addEventListener("click", () => {
      color = b.dataset.color;
      for (const s of document.querySelectorAll(".swatch")) s.setAttribute("aria-pressed", String(s === b));
      if (tool !== "pen") document.querySelector('.tool[data-tool="pen"]').click();
    });
  }
  $("btn-undo").addEventListener("click", () => {
    if (!history.length) return;
    strokes = JSON.parse(history.pop());
    redraw(); saveInk();
  });
  let clearArmed = null;
  $("btn-clear").addEventListener("click", () => {
    const b = $("btn-clear");
    if (!clearArmed) {
      b.textContent = "한 번 더 누르면 지워져요";
      b.classList.add("warn");
      clearArmed = setTimeout(() => { clearArmed = null; b.textContent = "모두 지우기"; b.classList.remove("warn"); }, 3000);
      return;
    }
    clearTimeout(clearArmed); clearArmed = null;
    b.textContent = "모두 지우기"; b.classList.remove("warn");
    snapshot(); strokes = []; redraw(); saveInk();
  });
  const ro = new ResizeObserver(() => { if (!$("view-lesson").hidden) sizeCanvas(); });
  ro.observe(article);

  /* ---------- Tooltip ---------- */
  const tip = $("tip");
  let pinned = null;

  function showTip(el) {
    if (penOn) return;
    const g = glossary.get(el.dataset.key);
    if (!g) return;
    tip.innerHTML =
      `<b>${esc(g.word)}</b>${g.pos ? `<span class="pos">${esc(g.pos)}</span>` : ""}` +
      `<span class="def">${esc(g.definition)}</span>` +
      (g.example ? `<span class="ex">e.g. ${esc(g.example)}</span>` : "");
    tip.hidden = false;
    const r = el.getBoundingClientRect();
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let left = r.left + window.scrollX + r.width / 2 - tw / 2;
    left = Math.max(8 + window.scrollX, Math.min(left, window.scrollX + document.documentElement.clientWidth - tw - 8));
    let top = r.top + window.scrollY - th - 10;
    if (r.top - th - 10 < 70) top = r.bottom + window.scrollY + 10;
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }
  function hideTip() {
    tip.hidden = true;
    if (pinned) pinned.classList.remove("active");
    pinned = null;
  }
  document.addEventListener("mouseover", (e) => { const el = e.target.closest(".w"); if (el && !pinned) showTip(el); });
  document.addEventListener("mouseout", (e) => { if (e.target.closest(".w") && !pinned) tip.hidden = true; });
  document.addEventListener("focusin", (e) => { const el = e.target.closest(".w"); if (el) showTip(el); });
  document.addEventListener("focusout", (e) => { if (e.target.closest(".w") && !pinned) tip.hidden = true; });
  document.addEventListener("click", (e) => {
    const el = e.target.closest(".w");
    if (!el) { if (!e.target.closest(".tip")) hideTip(); return; }
    if (pinned === el) return hideTip();
    if (pinned) pinned.classList.remove("active");
    pinned = el; el.classList.add("active");
    showTip(el);
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { hideTip(); setMemo(false); } });
  window.addEventListener("resize", hideTip);

  /* ---------- Router ---------- */
  function route() {
    const h = decodeURIComponent(location.hash.slice(1));
    hideTip();
    if (h.startsWith("lesson-")) return renderLesson(h.slice(7));
    if (h.startsWith("cat-") && categories.some((c) => c.key === h.slice(4))) { filter = "all"; return renderCategory(h.slice(4)); }
    renderHome();
  }

  async function boot() {
    try {
      [categories, lessons] = await Promise.all([getJson("data/categories.json"), getJson("data/lessons.json")]);
    } catch (err) {
      console.error(err);
      $("status").textContent = "기사 목록을 불러오지 못했어요.";
      return;
    }
    lessons.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    window.addEventListener("hashchange", route);
    route();
  }
  boot();
}
