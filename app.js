// News & Think
// Views (by location.hash):  ""  -> topics,  #cat-<key>  -> lessons in a topic,  #lesson-<id>  -> one lesson.
// Progress, quiz answers and star ratings are kept in this browser (localStorage).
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

  /* ---------- Topic icons (thin line drawings, coloured with the topic colour) ---------- */
  const ICONS = {
    world: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>',
    economy: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    science: '<path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3"/><path d="M7 15h10"/>',
    internet: '<rect x="6" y="2.5" width="12" height="19" rx="2"/><path d="M10.5 18.5h3"/>',
    environment: '<path d="M5 20c0-9 5.5-14 15-15-.5 9.5-6 15-15 15z"/><path d="M5 20c3-4.5 6.5-8 11-10.5"/>',
    animals: '<circle cx="6.5" cy="10" r="1.8"/><circle cx="10" cy="5.8" r="1.8"/><circle cx="14.5" cy="5.8" r="1.8"/><circle cx="18" cy="10" r="1.8"/><path d="M12.2 11.5c-3 0-6 4.2-6 6.7 0 1.6 1.2 2.6 2.7 2.6 1.2 0 2-.6 3.3-.6s2.1.6 3.3.6c1.5 0 2.7-1 2.7-2.6 0-2.5-3-6.7-6-6.7z"/>',
    health: '<path d="M3 12h4l2-4 4 8 2-4h6"/>',
    school: '<path d="M12 6.5C10 5 7 4.5 3 5v13c4-.5 7 0 9 1.5 2-1.5 5-2 9-1.5V5c-4-.5-7 0-9 1.5z"/><path d="M12 6.5v13"/>',
    sports: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4z"/><path d="M8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3M12 13v4M8.5 20h7"/>',
    culture: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  };
  const icon = (key, cls = "") =>
    `<svg class="ticon ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[key] || '<circle cx="12" cy="12" r="8"/>'}</svg>`;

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

  function show(view) {
    for (const v of document.querySelectorAll(".view")) v.hidden = v.id !== "view-" + view;
    $("status").hidden = true;
    document.body.dataset.view = view;
    if (view !== "lesson") hideTip();
    window.scrollTo(0, 0);
  }

  /* ---------- Home ---------- */
  /* Picks for class: lessons the update marked as "pick", newest first, not done yet.
     If fewer than 3, fill up with the newest unread lessons, one per topic. */
  function todaysPicks() {
    const todo = lessons.filter((l) => !isDone(l.id));
    const picks = todo.filter((l) => l.pick).slice(0, 3);
    for (const l of todo) {
      if (picks.length >= 3) break;
      if (!picks.includes(l) && !picks.some((p) => p.category === l.category)) picks.push(l);
    }
    return picks;
  }

  function renderHome() {
    navActive("");
    document.title = "News & Think";
    const done = lessons.filter((l) => isDone(l.id)).length;
    $("hero-stats").innerHTML =
      `<span><b>${lessons.length}</b>${lessons.length === 1 ? "lesson" : "lessons"}</span><span><b>${done}</b>done</span><span><b>${lessons.length - done}</b>to go</span>`;

    const picks = todaysPicks();
    $("picks").innerHTML = picks.length
      ? picks.map((l, i) => {
          const c = catOf(l.category);
          return `<a class="pick" href="#lesson-${esc(l.id)}" style="--c:${esc(c.color)}">
              <span class="pick-top"><span class="pick-num">${i + 1}</span><span class="pick-cat">${icon(c.key)}${esc(c.name)}</span></span>
              <span class="pick-title">${esc(l.title)}</span>
              <span class="pick-sum">${esc(l.summary || "")}</span>
              <span class="pick-foot">${esc(l.source_name)} · ${esc(fmtDate(l.date, { day: "numeric", month: "short" }))}<span class="pick-go">Read →</span></span>
            </a>`;
        }).join("")
      : `<p class="all-done">You have finished every lesson. New stories are on the way!</p>`;

    $("cat-grid").innerHTML = categories
      .map((c) => {
        const list = lessons.filter((l) => l.category === c.key);
        const d = list.filter((l) => isDone(l.id)).length;
        const pct = list.length ? Math.round((d / list.length) * 100) : 0;
        const newest = list[0];
        return `<a class="cat-card" href="#cat-${esc(c.key)}" style="--c:${esc(c.color)}">
            <span class="cat-icon">${icon(c.key)}</span>
            <span class="cat-name">${esc(c.name)}</span>
            <span class="cat-blurb">${esc(c.blurb)}</span>
            <span class="cat-latest">${newest ? esc(newest.title) : "Coming soon"}</span>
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
       <h1><span class="cat-icon big">${icon(c.key)}</span>${esc(c.name)}</h1>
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
      ratingAverage(l.id) ? `<span class="tag">★ ${ratingAverage(l.id).toFixed(1)}</span>` : "",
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

    renderRating();
    updateDoneButton();
    show("lesson");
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
    // Once the story is done, offer a straight path to My Column for this story.
    const w = $("btn-write");
    w.hidden = !done;
    w.href = "write.html#story-" + encodeURIComponent(lessonId);
  }
  $("btn-done").addEventListener("click", () => { setDone(lessonId, !isDone(lessonId)); updateDoneButton(); });

  /* ---------- Student rating (stars for each item + short comment) ---------- */
  const RATING_ITEMS = [
    { key: "interest", label: "Interest", ask: "How interesting was this story?" },
    { key: "understand", label: "Understanding", ask: "How well did I understand it?" },
    { key: "words", label: "New words", ask: "How many useful new words did I learn?" },
    { key: "think", label: "Thinking", ask: "How much did it make me think?" },
  ];
  const getRating = (id) => store.get("rating:" + id, null);
  const ratingAverage = (id) => {
    const s = Object.values((getRating(id) || {}).scores || {}).filter((v) => v > 0);
    return s.length ? s.reduce((a, b) => a + b, 0) / s.length : 0;
  };
  $("star-rows").innerHTML = RATING_ITEMS.map((it) => `
      <div class="star-row" data-item="${it.key}">
        <span class="star-label"><b>${esc(it.label)}</b><span>${esc(it.ask)}</span></span>
        <span class="stars" role="radiogroup" aria-label="${esc(it.label)}">${[1, 2, 3, 4, 5]
          .map((v) => `<button class="star" data-v="${v}" role="radio" aria-checked="false" aria-label="${v} star${v > 1 ? "s" : ""}">★</button>`)
          .join("")}</span>
      </div>`).join("");

  function paintRow(row, n) {
    for (const s of row.querySelectorAll(".star")) {
      const v = Number(s.dataset.v);
      s.classList.toggle("on", v <= n);
      s.setAttribute("aria-checked", String(v === n));
    }
  }
  const savedScore = (key) => ((getRating(lessonId) || {}).scores || {})[key] || 0;
  function renderRating() {
    const r = getRating(lessonId) || {};
    for (const row of document.querySelectorAll(".star-row")) paintRow(row, savedScore(row.dataset.item));
    $("rating-comment").value = r.comment || "";
    $("rating-saved").textContent = Object.keys(r.scores || {}).length || r.comment ? "Saved" : "";
  }
  function saveRating(patch, id = lessonId) {
    const old = getRating(id) || {};
    const r = { ...old, ...patch, scores: { ...(old.scores || {}), ...(patch.scores || {}) }, date: new Date().toISOString().slice(0, 10) };
    const ok = store.set("rating:" + id, r);
    $("rating-saved").textContent = ok ? "Saved" : "Not saved (check browser settings)";
  }
  $("star-rows").addEventListener("click", (e) => {
    const s = e.target.closest(".star");
    if (!s) return;
    const row = s.closest(".star-row");
    const v = Number(s.dataset.v);
    const next = savedScore(row.dataset.item) === v ? 0 : v;
    paintRow(row, next);
    saveRating({ scores: { [row.dataset.item]: next } });
  });
  $("star-rows").addEventListener("mouseover", (e) => {
    const s = e.target.closest(".star");
    if (s) paintRow(s.closest(".star-row"), Number(s.dataset.v));
  });
  $("star-rows").addEventListener("mouseout", (e) => {
    const row = e.target.closest(".star-row");
    if (row && !row.contains(e.relatedTarget)) paintRow(row, savedScore(row.dataset.item));
  });
  let ratingTimer;
  $("rating-comment").addEventListener("input", () => {
    clearTimeout(ratingTimer);
    $("rating-saved").textContent = "Saving…";
    const id = lessonId, text = $("rating-comment").value.trim();
    ratingTimer = setTimeout(() => saveRating({ comment: text }, id), 400);
  });

  /* ---------- Word tooltips ---------- */
  const tip = $("tip");
  let pinned = null;

  function showTip(el) {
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
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") hideTip(); });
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
