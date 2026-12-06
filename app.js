// News & Think
// Views (by location.hash):  ""  -> topics,  #cat-<key>  -> lessons in a topic,  #lesson-<id>  -> one lesson.
// Progress, quiz answers, pen drawings and notes are kept in this browser (localStorage).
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
  const catOf = (key) => categories.find((c) => c.key === key) || { key, name: key, color: "#555", blurb: "" };

  async function getJson(url) {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return res.json();
  }

  const day = (iso) => new Date(iso + "T00:00:00");
  const fmtDate = (iso, opts) => day(iso).toLocaleDateString("en-US", opts);
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

  /* ---------- Topic navigation bar ---------- */
  function renderNav() {
    $("topnav").innerHTML =
      `<a href="#" data-key="">Home</a>` +
      categories.map((c) => `<a href="#cat-${esc(c.key)}" data-key="${esc(c.key)}">${esc(c.name)}</a>`).join("");
  }
  function navActive(key) {
    for (const a of $("topnav").querySelectorAll("a")) {
      if (a.dataset.key === key) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    }
    const cur = $("topnav").querySelector("[aria-current]");
    if (cur) cur.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  const metaLine = (l) =>
    `<span class="meta-line">${esc(fmtDate(l.date, { day: "numeric", month: "short" }))}<span class="bar"></span>${esc(l.source_name)}${
      isDone(l.id) ? ` <span class="tag done">Done ✓</span>` : ` <span class="tag todo">New</span>`}</span>`;

  function show(view) {
    for (const v of document.querySelectorAll(".view")) v.hidden = v.id !== "view-" + view;
    $("status").hidden = true;
    document.body.dataset.view = view;
    if (view !== "lesson") { setPen(false); setMemo(false); hideTip(); }
    window.scrollTo(0, 0);
  }

  /* ---------- Home ---------- */
  function renderHome() {
    navActive("");
    document.title = "News & Think";
    const done = lessons.filter((l) => isDone(l.id)).length;
    $("hero-stats").innerHTML =
      `<span><b>${lessons.length}</b>${lessons.length === 1 ? "lesson" : "lessons"}</span><span><b>${done}</b>done</span><span><b>${lessons.length - done}</b>to go</span>`;

    const next = lessons.find((l) => !isDone(l.id));
    $("latest").innerHTML = next
      ? `<a class="lead-card" href="#lesson-${esc(next.id)}" style="--c:${esc(catOf(next.category).color)}">
           <span class="label">Up next · ${esc(catOf(next.category).name)}</span>
           <span class="lead-title">${esc(next.title)}</span>
           <p class="lead-sum">${esc(next.summary || "")}</p>
           ${metaLine(next)}
           <span class="lead-go">Start reading →</span>
         </a>`
      : lessons.length ? `<p class="all-done">You have finished every lesson. New stories are on the way!</p>` : "";

    $("story-grid").innerHTML = lessons
      .filter((l) => l !== next)
      .slice(0, 8)
      .map((l) => `<a class="story ${isDone(l.id) ? "is-done" : ""}" href="#lesson-${esc(l.id)}" style="--c:${esc(catOf(l.category).color)}">
          <span class="label">${esc(catOf(l.category).name)}</span>
          <span class="story-title">${esc(l.title)}</span>
          <span class="story-sum">${esc(l.summary || "")}</span>
          ${metaLine(l)}
        </a>`)
      .join("");

    $("cat-grid").innerHTML = categories
      .map((c) => {
        const list = lessons.filter((l) => l.category === c.key);
        const d = list.filter((l) => isDone(l.id)).length;
        const pct = list.length ? Math.round((d / list.length) * 100) : 0;
        const newest = list[0];
        return `<a class="cat-card" href="#cat-${esc(c.key)}" style="--c:${esc(c.color)}">
            <span class="cat-name">${esc(c.name)}</span>
            <span class="cat-blurb">${esc(c.blurb)}</span>
            <span class="cat-latest">${newest ? "Latest: " + esc(newest.title) : "Coming soon"}</span>
            <span class="cat-progress"><span style="width:${pct}%"></span></span>
            <span class="cat-count">${list.length ? `${d} of ${plural(list.length, "lesson")} done` : "No lessons yet"}</span>
          </a>`;
      })
      .join("");
    show("home");
  }

  /* ---------- Topic ---------- */
  let filter = "all";
  let currentCat = null;

  function renderCategory(key) {
    currentCat = key;
    const c = catOf(key);
    navActive(key);
    document.title = `${c.name} — News & Think`;
    const all = lessons.filter((l) => l.category === key);
    const d = all.filter((l) => isDone(l.id)).length;

    $("cat-head").style.setProperty("--c", c.color);
    $("cat-head").innerHTML =
      `<span class="label">Topic</span>
       <h1>${esc(c.name)}</h1>
       <p>${esc(c.blurb)} · <b>${d} of ${plural(all.length, "lesson")} done</b></p>
       <span class="cat-progress big"><span style="width:${all.length ? (d / all.length) * 100 : 0}%"></span></span>`;

    for (const b of document.querySelectorAll(".chip")) b.setAttribute("aria-pressed", String(b.dataset.filter === filter));

    const list = all.filter((l) => (filter === "all" ? true : filter === "done" ? isDone(l.id) : !isDone(l.id)));
    if (!list.length) {
      $("cat-list").innerHTML = `<p class="empty">${all.length ? "Nothing here." : "No lessons in this topic yet. Coming soon!"}</p>`;
    } else {
      const groups = new Map();
      for (const l of list) {
        const m = fmtDate(l.date, { month: "long", year: "numeric" });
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
      done ? `<span class="tag done">Done ✓</span>` : `<span class="tag todo">New</span>`,
      hasMemo(l.id) ? `<span class="tag">Notes</span>` : "",
      hasInk(l.id) ? `<span class="tag">Drawing</span>` : "",
    ].join("");
    return `<li><a class="row ${done ? "is-done" : ""}" href="#lesson-${esc(l.id)}">
        <span class="row-date"><b>${day(l.date).getDate()}</b>${esc(fmtDate(l.date, { month: "short" }))} · ${esc(fmtDate(l.date, { weekday: "short" }))}</span>
        <span class="row-body">
          <span class="row-title">${esc(l.title)}</span>
          <span class="row-sum">${esc(l.summary || "")}</span>
          <span class="meta-line">${esc(l.source_name)} ${tags}</span>
        </span>
      </a></li>`;
  }

  for (const b of document.querySelectorAll(".chip")) {
    b.addEventListener("click", () => { filter = b.dataset.filter; if (currentCat) renderCategory(currentCat); });
  }

  /* ---------- Lesson ---------- */
  let glossary = new Map();
  let lessonId = null;
  let quiz = [];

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
      $("status").textContent = "Sorry, this lesson could not be loaded. Please try again in a moment.";
      return;
    }
    lessonId = id;
    const c = catOf(entry.category);
    navActive(c.key);
    document.title = `${lesson.title} — News & Think`;

    glossary = new Map((lesson.glossary || []).map((g) => [g.word.toLowerCase(), g]));
    const dateText = fmtDate(lesson.date, { weekday: "short", day: "numeric", month: "long", year: "numeric" });
    $("meta").innerHTML =
      `<a class="label" href="#cat-${esc(c.key)}" style="--c:${esc(c.color)}">${esc(c.name)}</a><span class="bar"></span>${esc(dateText)}<span class="bar"></span>` +
      (lesson.source_url ? `<a class="src" href="${esc(lesson.source_url)}" target="_blank" rel="noopener">${esc(lesson.source_name)}</a>` : esc(lesson.source_name));
    $("title").textContent = lesson.title;
    $("summary").textContent = lesson.summary || "";
    $("background").hidden = !lesson.background;
    $("background-text").innerHTML = lesson.background ? renderParagraph(lesson.background) : "";
    $("parts").innerHTML = lesson.parts
      .map((p) => `<section class="part"><h2>${esc(p.heading)}</h2>${p.paragraphs.map((t) => `<p>${renderParagraph(t)}</p>`).join("")}</section>`)
      .join("");

    quiz = lesson.quiz || [];
    $("quiz-box").hidden = !quiz.length;
    renderQuiz();

    const talked = store.get("talked:" + id, {});
    $("questions").innerHTML = lesson.questions
      .map((q, i) => `<li class="${talked[i] ? "talked" : ""}">
          <span class="q">${esc(q.question)}</span>
          ${q.follow_up ? `<span class="follow">↳ ${esc(q.follow_up)}</span>` : ""}
          <label class="talk-check"><input type="checkbox" data-q="${i}" ${talked[i] ? "checked" : ""}> We talked about this</label>
        </li>`)
      .join("");

    $("source").innerHTML = lesson.source_url
      ? `Source — this lesson is a summary of: <a href="${esc(lesson.source_url)}" target="_blank" rel="noopener">${esc(lesson.source_title || lesson.source_name)}</a> (${esc(lesson.source_name)})`
      : esc(lesson.source_name);

    $("memo-text").value = store.get("memo:" + id, "");
    $("memo-saved").textContent = "";
    updateDoneButton();
    show("lesson");
    loadInk();
  }

  /* ---------- Quiz ---------- */
  function renderQuiz() {
    const picks = store.get("quiz:" + lessonId, {});
    const letters = "ABCD";
    $("quiz").innerHTML = quiz
      .map((q, i) => {
        const picked = picks[i];
        const answered = picked !== undefined;
        const opts = q.options
          .map((o, j) => {
            let cls = "";
            if (answered && j === q.answer) cls = "right";
            else if (answered && j === picked) cls = "wrong";
            return `<button class="opt ${cls}" data-q="${i}" data-o="${j}" ${answered ? "disabled" : ""}><span class="letter">${letters[j]}</span>${esc(o)}</button>`;
          })
          .join("");
        const feedback = answered
          ? `<p class="feedback ${picked === q.answer ? "ok" : "no"}">${picked === q.answer ? "Correct!" : "Not quite."} ${esc(q.explanation || "")}</p>`
          : "";
        return `<li><p class="quiz-q">${esc(q.question)}</p><div class="opts">${opts}</div>${feedback}</li>`;
      })
      .join("");
    const answeredCount = Object.keys(picks).length;
    const right = quiz.filter((q, i) => picks[i] === q.answer).length;
    $("quiz-score").textContent = answeredCount ? `${right} / ${quiz.length} correct${answeredCount < quiz.length ? ` · ${quiz.length - answeredCount} left` : ""}` : `${quiz.length} questions`;
    $("quiz-reset").hidden = !answeredCount;
  }
  $("quiz").addEventListener("click", (e) => {
    const b = e.target.closest(".opt");
    if (!b || b.disabled) return;
    const picks = store.get("quiz:" + lessonId, {});
    picks[b.dataset.q] = Number(b.dataset.o);
    store.set("quiz:" + lessonId, picks);
    renderQuiz();
  });
  $("quiz-reset").addEventListener("click", () => { store.set("quiz:" + lessonId, {}); renderQuiz(); });

  /* ---------- Discussion check marks ---------- */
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
    b.textContent = done ? "Done ✓" : "Mark as done";
    b.classList.toggle("on", done);
    b.setAttribute("aria-pressed", String(done));
  }
  $("btn-done").addEventListener("click", () => { setDone(lessonId, !isDone(lessonId)); updateDoneButton(); });

  /* ---------- Notes ---------- */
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
    $("memo-saved").textContent = "Saving…";
    memoTimer = setTimeout(() => {
      const ok = store.set("memo:" + lessonId, $("memo-text").value);
      $("memo-saved").textContent = ok ? "Saved" : "Not saved (check browser settings)";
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
    $("btn-pen").textContent = on ? "Pen off" : "Pen";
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
      b.textContent = "Tap again to clear";
      b.classList.add("warn");
      clearArmed = setTimeout(() => { clearArmed = null; b.textContent = "Clear all"; b.classList.remove("warn"); }, 3000);
      return;
    }
    clearTimeout(clearArmed); clearArmed = null;
    b.textContent = "Clear all"; b.classList.remove("warn");
    snapshot(); strokes = []; redraw(); saveInk();
  });
  const ro = new ResizeObserver(() => { if (!$("view-lesson").hidden) sizeCanvas(); });
  ro.observe(article);

  /* ---------- Word tooltips ---------- */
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
      $("status").textContent = "Sorry, the lesson list could not be loaded.";
      return;
    }
    lessons.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    renderNav();
    window.addEventListener("hashchange", route);
    route();
  }
  boot();
}
