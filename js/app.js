/* Main UI controller for 115-2 NCHU × NTCU Timetable PWA */
(function () {
  "use strict";

  const Storage = window.TimetableStorage;
  const MathUtil = window.TimetableMath;
  const I18n = window.TimetableI18n;
  const tr = (key) => I18n.t(state.lang || "zh", key);
  const cName = (course) => I18n.courseDisplayName(course, state.lang || "zh");
  const cCampus = (campus) => I18n.campusName(campus, state.lang || "zh");

  const ICONS = {
    pin: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>`,
    user: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20c1.6-3.4 4.7-5 8-5s6.4 1.6 8 5"/></svg>`,
    clock: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>`,
    alert: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m10.29 3.86-8.4 14.5A2 2 0 0 0 3.62 21h16.76a2 2 0 0 0 1.73-2.64l-8.4-14.5a2 2 0 0 0-3.42 0Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
    check: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
    plus: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
    chevronRight: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>`,
    calendarEmpty: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="3"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
    sun: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`,
    moon: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z"/></svg>`,
    auto: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor" stroke="none"/></svg>`,
    checkCircle: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="9 12 11 14 15 10"/></svg>`,
    note: `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
  };

  const SWEET_OPTIONS = [
    { val: "sweet", label: "超甜", cls: "tag-sweet" },
    { val: "mid", label: "普通", cls: "tag-mid" },
    { val: "hard", label: "偏硬", cls: "tag-hard" },
  ];

  const WORKLOAD_OPTIONS = [
    { val: "light", label: "涼・作業少", cls: "tag-sweet" },
    { val: "mid", label: "適中", cls: "tag-mid" },
    { val: "heavy", label: "重・報告多", cls: "tag-hard" },
  ];

  function getCourseNote(courseId) {
    const raw = state.courseNotes && state.courseNotes[courseId];
    return raw && typeof raw === "object" ? raw : { sweet: "", workload: "", note: "" };
  }

  function hasAnyCourseNote(courseId) {
    const n = getCourseNote(courseId);
    return Boolean(n.sweet || n.workload || (n.note && n.note.trim()));
  }

  function renderNoteTagsHtml(n) {
    const tags = [];
    const sOpt = SWEET_OPTIONS.find((x) => x.val === n.sweet);
    if (sOpt) tags.push(`<span class="tag ${sOpt.cls}">${I18n.STRINGS[state.lang || "zh"].sweetOpts[sOpt.val]}</span>`);
    const wOpt = WORKLOAD_OPTIONS.find((x) => x.val === n.workload);
    if (wOpt) tags.push(`<span class="tag ${wOpt.cls}">${I18n.STRINGS[state.lang || "zh"].workOpts[wOpt.val]}</span>`);
    return tags.join("");
  }

  const state = Storage.loadState();
  const filters = {
    query: "",
    school: "all",
    college: "all",
    dept: "all",
    grade: "all",
    day: "all",
    type: "all",
    hideConflicts: false,
    hideCompleted: false,
  };

  const PAGE_SIZE = 40;
  let visibleLimit = PAGE_SIZE;
  let autoSeed = 0;
  let lastAutoPlans = [];

  let periodsMeta = null;
  let allCourses = [];
  let courseMap = new Map();
  let completedNames = [];
  let completedNormSet = new Set();
  let toastTimer = null;

  function normalizeCourseName(str) {
    return String(str || "")
      .replace(/（/g, "(")
      .replace(/）/g, ")")
      .trim()
      .replace(/\s+[A-Za-z0-9]$/, "")
      .replace(/\s+/g, "")
      .toLowerCase();
  }

  function isCompletedCourse(course) {
    return completedNormSet.has(normalizeCourseName(course.name));
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 2300);
  }

  function applyPalette() {
    const pal = state.palette || "botanical";
    document.documentElement.setAttribute("data-palette", pal);
    document.querySelectorAll("[data-palette]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.palette === pal);
    });
  }

  function applyLanguage() {
    const lang = state.lang || "zh";
    document.documentElement.lang = lang === "en" ? "en" : "zh-Hant-TW";
    const langBtn = document.getElementById("langToggle");
    if (langBtn) langBtn.textContent = lang === "en" ? "中" : "EN";

    // Update elements with data-i18n
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const k = el.dataset.i18n;
      const mapPal = { palBotanical: "botanical", palOcean: "ocean", palSunset: "sunset", palMinimal: "minimal" };
      if (mapPal[k]) {
        el.textContent = I18n.STRINGS[lang].palettes[mapPal[k]];
      } else {
        el.textContent = tr(k);
      }
    });

    // Sync key static UI controls
    const setTxt = (sel, txt) => {
      const el = document.querySelector(sel);
      if (el) el.textContent = txt;
    };
    setTxt(".eyebrow", tr("eyebrow"));
    setTxt(".app-title", tr("appTitle"));
    setTxt("#btnViewWeek", tr("viewWeek"));
    setTxt("#btnViewDay", tr("viewDay"));
    setTxt('.nav-btn[data-tab="schedule"] .nav-label', tr("navSchedule"));
    setTxt('.nav-btn[data-tab="browse"] .nav-label', tr("navBrowse"));
    setTxt('.nav-btn[data-tab="credits"] .nav-label', tr("navCredits"));
    const autoBtn = document.getElementById("openAutoSchedBtn");
    if (autoBtn && autoBtn.lastChild) autoBtn.lastChild.textContent = ` ${tr("autoBtn")}`;
    const sIn = document.getElementById("searchInput");
    if (sIn) sIn.placeholder = tr("searchPlaceholder");
    setTxt("#resetFiltersBtn", tr("resetFilters"));
    setTxt("#clearAllBtn", tr("clearAll"));
    setTxt("#runAutoBtn", tr("runAuto"));
    setTxt("#rerollAutoBtn", tr("rerollAuto"));
    setTxt("#autoTitle", tr("autoTitle"));
    setTxt("#filterSchool [data-val='all']", tr("allSchools"));
    setTxt("#filterSchool [data-val='nchu']", tr("nchu"));
    setTxt("#filterSchool [data-val='ntcu']", tr("ntcu"));
    setTxt("#filterDay [data-val='all']", tr("allDays"));
    setTxt("#filterType [data-val='all']", tr("allTypes"));
    setTxt("#filterType [data-val='必修']", tr("required"));
    setTxt("#filterType [data-val='選修']", tr("elective"));
    const dArr = I18n.STRINGS[lang].dayShort;
    [1, 2, 3, 4, 5].forEach((d) => setTxt(`#filterDay [data-val='${d}']`, dArr[d]));
    const gs = document.getElementById("filterGradeSelect");
    if (gs) {
      gs.options[0].textContent = tr("allGrades");
      for (let i = 1; i <= 4; i++) gs.options[i].textContent = I18n.STRINGS[lang].gradeNames[i];
      gs.options[5].textContent = tr("gradeOther");
    }
    const amg = document.getElementById("autoMajorGrade");
    if (amg) {
      amg.options[0].textContent = tr("allGrades");
      for (let i = 1; i <= 4; i++) amg.options[i].textContent = I18n.STRINGS[lang].gradeNames[i];
    }
    setTxt("#autoSchool [data-val='ntcu']", tr("prefNtcu"));
    setTxt("#autoSchool [data-val='balanced']", tr("prefBalanced"));
    setTxt("#autoSchool [data-val='nchu']", tr("prefNchu"));
    setTxt("#autoBands [data-val='morning']", tr("bandMorning"));
    setTxt("#autoBands [data-val='afternoon']", tr("bandAfternoon"));
    setTxt("#autoBands [data-val='evening']", tr("bandEvening"));
    setTxt("#autoAvoid [data-val='early8']", tr("avoidEarly8"));
    setTxt("#autoAvoid [data-val='day1']", tr("avoidDay1"));
    setTxt("#autoAvoid [data-val='day5']", tr("avoidDay5"));
    const autoSub = document.querySelector("#autoBackdrop .auto-head .muted-note");
    if (autoSub) autoSub.textContent = tr("autoSub");
    const autoEnfSpan = document.querySelector("#autoEnforceCross + .switch-ui + span");
    if (autoEnfSpan) autoEnfSpan.textContent = tr("swCross");
    const autoDoneSpan = document.querySelector("#autoExcludeDone + .switch-ui + span");
    if (autoDoneSpan) autoDoneSpan.textContent = tr("swDone");
    const autoKeepSpan = document.querySelector("#autoKeepCurrent + .switch-ui + span");
    if (autoKeepSpan) autoKeepSpan.textContent = tr("swKeep");
    const hideCompSpan = document.querySelector("#hideCompletedToggle + .switch-ui + span");
    if (hideCompSpan) hideCompSpan.textContent = tr("hideDone");
    const hideConfSpan = document.querySelector("#hideConflictToggle + .switch-ui + span");
    if (hideConfSpan) hideConfSpan.textContent = tr("hideConflict");
    setTxt(".swipe-hint", tr("swipeHint"));
    setTxt(".hero-stats-card .card-head h2", tr("creditsDistTitle"));
    setTxt(".total-row .label", tr("totalLabel"));
    setTxt(".ratio-label-row span", tr("ratioLabel"));
  }

  function applyTheme() {
    const root = document.documentElement;
    if (state.theme === "light" || state.theme === "dark") {
      root.setAttribute("data-theme", state.theme);
    } else {
      root.removeAttribute("data-theme");
    }
    const icon = document.getElementById("themeIcon");
    icon.innerHTML =
      state.theme === "dark" ? ICONS.moon : state.theme === "light" ? ICONS.sun : ICONS.auto;
  }

  function getSelectedCourses() {
    return state.selectedIds.map((id) => courseMap.get(id)).filter(Boolean);
  }

  function schoolTag(course) {
    const cls = course.school === "nchu" ? "tag-nchu" : "tag-ntcu";
    const label = course.school === "nchu" ? tr("nchu") : tr("ntcu");
    return `<span class="tag ${cls}">${label}</span>`;
  }

  function extraTags(course) {
    const parts = [schoolTag(course)];
    parts.push(`<span class="tag tag-neutral">${esc(course.dept)}</span>`);
    const reqLbl = course.required === "必修" ? tr("required") : tr("elective");
    parts.push(`<span class="tag tag-neutral">${reqLbl} · ${esc(course.credits)} ${tr("creditsUnit")}</span>`);
    if (course.lang && (course.lang.includes("EMI") || course.lang.includes("全英") || course.lang === "英")) {
      parts.push(`<span class="tag tag-warning">EMI</span>`);
    }
    if (isCompletedCourse(course)) {
      parts.push(`<span class="tag tag-done">${tr("tagDone")}</span>`);
    }
    return parts.join("");
  }

  function persist() {
    Storage.saveState(state);
  }

  function renderAll() {
    const selected = getSelectedCourses();
    const conflicts = MathUtil.findAllConflicts(selected, periodsMeta);
    const summary = MathUtil.computeCreditSummary(selected, periodsMeta.graduationRules);

    renderHeader(summary, conflicts);
    renderScheduleTab(selected, conflicts);
    renderBrowseTab(selected);
    renderCreditsTab(selected, summary, conflicts);
  }

  function renderHeader(summary, conflicts) {
    document.getElementById("hdrTotal").textContent = summary.total;
    document.getElementById("hdrNchu").textContent = summary.nchu;
    document.getElementById("hdrNtcu").textContent = summary.ntcu;
    const conflictPill = document.getElementById("hdrConflict");
    const navDot = document.getElementById("navConflictDot");
    if (conflicts.pairs.length > 0) {
      document.getElementById("hdrConflictCount").textContent = conflicts.pairs.length;
      conflictPill.classList.remove("hidden");
      navDot.classList.remove("hidden");
    } else {
      conflictPill.classList.add("hidden");
      navDot.classList.add("hidden");
    }
  }

  function renderPresetButtons(container, attrName) {
    container.innerHTML = (periodsMeta.presets || [])
      .map(
        (pr) => `
        <button class="preset-card" type="button" ${attrName}="${esc(pr.id)}">
          <div>
            <div class="preset-card-title">${esc(pr.label)}</div>
            <div class="preset-card-desc">${esc(pr.description || "")}</div>
          </div>
          ${ICONS.chevronRight}
        </button>`
      )
      .join("");
    container.querySelectorAll(`[${attrName}]`).forEach((btn) => {
      btn.onclick = () => loadPreset(btn.getAttribute(attrName));
    });
  }

  function renderScheduleTab(selected, conflicts) {
    const btnDay = document.getElementById("btnViewDay");
    const btnWeek = document.getElementById("btnViewWeek");
    const dayView = document.getElementById("dayView");
    const weekView = document.getElementById("weekView");

    const isWeek = state.viewMode === "week";
    btnDay.classList.toggle("active", !isWeek);
    btnWeek.classList.toggle("active", isWeek);
    dayView.classList.toggle("hidden", isWeek);
    weekView.classList.toggle("hidden", !isWeek);

    const dNames = I18n.STRINGS[state.lang || "zh"].days;
    const dShorts = I18n.STRINGS[state.lang || "zh"].dayShort;
    const banner = document.getElementById("scheduleConflictBanner");
    if (conflicts.pairs.length > 0) {
      const firstPair = conflicts.pairs[0];
      const jumpDay = firstPair.hits[0].day;
      const items = conflicts.pairs
        .map(
          (p) =>
            `${esc(cName(p.a))} ↔ ${esc(cName(p.b))}（${dNames[p.hits[0].day]}）`
        )
        .join("；");
      const prefix =
        state.lang === "en"
          ? `${conflicts.pairs.length} conflict(s): `
          : `偵測到 ${conflicts.pairs.length} 組衝堂：`;
      const jumpLbl = state.lang === "en" ? `View ${dNames[jumpDay]}` : `查看${dNames[jumpDay]}`;
      banner.innerHTML = `${ICONS.alert}<div><strong>${prefix}</strong>${items} <button type="button" data-jump-day="${jumpDay}">${jumpLbl}</button></div>`;
      banner.classList.remove("hidden");
      const jumpBtn = banner.querySelector("[data-jump-day]");
      if (jumpBtn) {
        jumpBtn.onclick = () => {
          state.viewMode = "day";
          state.activeDay = Number(jumpBtn.dataset.jumpDay);
          persist();
          renderAll();
        };
      }
    } else {
      banner.classList.add("hidden");
    }

    const dayBuckets = { 1: [], 2: [], 3: [], 4: [], 5: [] };
    for (const c of selected) {
      const intervals = MathUtil.expandCourseIntervals(c, periodsMeta);
      for (const iv of intervals) {
        if (dayBuckets[iv.day]) {
          dayBuckets[iv.day].push({ course: c, iv });
        }
      }
    }
    for (const d of [1, 2, 3, 4, 5]) {
      dayBuckets[d].sort((a, b) => a.iv.startMin - b.iv.startMin);
    }

    // Day pills with colored school dots
    const pillsEl = document.getElementById("dayPills");
    pillsEl.innerHTML = [1, 2, 3, 4, 5]
      .map((d) => {
        const list = dayBuckets[d];
        const hasConf = list.some((item) =>
          (conflicts.byCourse[item.course.id] || []).some((x) => x.day === d)
        );
        const dots = list
          .slice(0, 4)
          .map((item) => {
            const isC = (conflicts.byCourse[item.course.id] || []).some((x) => x.day === d);
            const cls = isC ? "conflict" : item.course.school;
            return `<span class="mini-dot ${cls}"></span>`;
          })
          .join("");
        return `<button class="day-pill ${state.activeDay === d ? "active" : ""} ${hasConf ? "has-conflict" : ""}" type="button" data-day="${d}">
          <span class="day-char">${dShorts[d]}</span>
          <span class="day-dots">${dots || '<span class="mini-dot" style="opacity:0"></span>'}</span>
        </button>`;
      })
      .join("");
    pillsEl.querySelectorAll(".day-pill").forEach((btn) => {
      btn.onclick = () => {
        state.activeDay = Number(btn.dataset.day);
        persist();
        renderAll();
      };
    });

    const dayHead = document.getElementById("dayHeader");
    const items = dayBuckets[state.activeDay] || [];
    const dayCredits = items.reduce((acc, it) => acc + (Number(it.course.credits) || 0), 0);
    dayHead.innerHTML = `<h2>${dNames[state.activeDay]}</h2><span>${items.length ? `${items.length} ${state.lang === "en" ? "classes" : "堂"} · ${dayCredits} ${tr("creditsUnit")}` : tr("dayEmptyTitle")}</span>`;

    const dayListEl = document.getElementById("daySwipeArea");
    if (selected.length === 0) {
      dayListEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">${ICONS.calendarEmpty}</div>
          <h3>${tr("emptyTitle")}</h3>
          <p>${tr("emptyDesc")}</p>
          <button class="btn btn-primary btn-block" type="button" id="emptyGoBrowse" style="margin-bottom:10px">${tr("emptyBrowse")}</button>
          <div id="emptyPresets" class="preset-list" style="margin-bottom:0"></div>
        </div>`;
      document.getElementById("emptyGoBrowse").onclick = () => switchTab("browse");
      renderPresetButtons(document.getElementById("emptyPresets"), "data-load-preset");
    } else if (items.length === 0) {
      dayListEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">${ICONS.calendarEmpty}</div>
          <h3>${dNames[state.activeDay]} ${tr("dayEmptyTitle")}</h3>
          <p>${tr("dayEmptyDesc")}</p>
        </div>`;
    } else {
      dayListEl.innerHTML = items
        .map(({ course, iv }) => {
          const cConflicts = (conflicts.byCourse[course.id] || []).filter(
            (x) => x.day === state.activeDay
          );
          const confHtml = cConflicts.length
            ? `<div class="slot-conflict-note">${ICONS.alert}<span>${tr("conflict")}：${cConflicts
                .map((x) => `${esc(cName(x.other))}（${x.time}）`)
                .join("、")}</span></div>`
            : "";
          const roomText = course.room
            ? `${esc(course.room)}${course.campus ? " · " + esc(cCampus(course.campus)) : ""}`
            : state.lang === "en" ? "Room TBD" : "教室未定";
          const cNote = getCourseNote(course.id);
          const noteTags = renderNoteTagsHtml(cNote);
          const hasNote = hasAnyCourseNote(course.id);
          const noteBarHtml = `
            <div class="slot-note-bar">
              <div class="slot-note-top">
                <div class="badges">${noteTags || `<span class="tag tag-neutral">${tr("noNoteYet")}</span>`}</div>
                <button class="note-edit-btn" type="button" data-note-id="${esc(course.id)}">${ICONS.note}<span>${hasNote ? tr("editNote") : tr("addNote")}</span></button>
              </div>
              ${cNote.note && cNote.note.trim() ? `<p class="slot-note-text">${esc(cNote.note.trim())}</p>` : ""}
            </div>`;
          const reqLbl = course.required === "必修" ? tr("required") : tr("elective");
          return `
            <div class="t-row">
              <div class="t-rail">
                <div>
                  <div class="t-start">${iv.start}</div>
                  <div class="t-period">${esc(iv.periodLabel)}${state.lang === "en" ? "" : " 節"}</div>
                </div>
                <div class="t-end">${iv.end}</div>
              </div>
              <article class="slot-card ${course.school} ${cConflicts.length ? "conflict" : ""}" data-course-id="${esc(course.id)}">
                <div class="slot-top">
                  <div class="badges">${schoolTag(course)}<span class="tag tag-neutral">${reqLbl} · ${esc(course.credits)} ${tr("creditsUnit")}</span></div>
                </div>
                <h3 class="slot-title">${esc(cName(course))}</h3>
                <div class="meta-row">
                  <span class="meta-item">${ICONS.pin}${roomText}</span>
                  <span class="meta-item">${ICONS.user}${esc(course.instructor || "TBD")}</span>
                </div>
                ${confHtml}
                ${noteBarHtml}
              </article>
            </div>`;
        })
        .join("");
      dayListEl.querySelectorAll("[data-note-id]").forEach((btn) => {
        btn.onclick = (e) => {
          e.stopPropagation();
          openCourseDetail(btn.dataset.noteId, true);
        };
      });
      dayListEl.querySelectorAll("[data-course-id]").forEach((card) => {
        card.onclick = () => openCourseDetail(card.dataset.courseId, false);
      });
    }

    const weekViewEl = document.getElementById("weekView");
    if (selected.length === 0) {
      weekViewEl.innerHTML = `
        <div class="empty-state" style="border:0;padding:24px 16px">
          <div class="empty-icon">${ICONS.calendarEmpty}</div>
          <h3>課表目前是空的</h3>
          <p>按右上角「自動排課」、前往「找課」挑選，或載入公開範例組合試排。</p>
          <button class="btn btn-primary btn-block" type="button" id="weekEmptyAuto" style="margin-bottom:8px">啟動自動排課</button>
          <button class="btn btn-tonal btn-block" type="button" id="weekEmptyBrowse">去「找課」挑課程</button>
        </div>`;
      document.getElementById("weekEmptyAuto").onclick = () =>
        document.getElementById("openAutoSchedBtn").click();
      document.getElementById("weekEmptyBrowse").onclick = () => switchTab("browse");
    } else {
      weekViewEl.innerHTML = `<div id="weekGrid" class="week-grid"></div>`;
      renderWeekGrid(dayBuckets, conflicts);
    }
  }

  function renderWeekGrid(dayBuckets, conflicts) {
    const grid = document.getElementById("weekGrid");
    const START_MIN = 8 * 60;
    const HOUR_PX = 42;
    const PX_PER_MIN = HOUR_PX / 60;

    const headers = `<div class="week-head"></div>${[1, 2, 3, 4, 5]
      .map((d) => `<div class="week-head">${I18n.STRINGS[state.lang || "zh"].dayShort[d]}</div>`)
      .join("")}`;

    const hourMarks = [];
    for (let h = 8; h <= 22; h++) {
      const top = (h - 8) * HOUR_PX;
      hourMarks.push(`<span class="hour-mark" style="top:${top}px">${String(h).padStart(2, "0")}</span>`);
    }
    const hoursCol = `<div class="week-hours">${hourMarks.join("")}</div>`;

    const dayCols = [1, 2, 3, 4, 5]
      .map((d) => {
        const list = dayBuckets[d] || [];
        const placed = list.map((item) => ({ ...item, col: 0, totalCols: 1 }));
        for (let i = 0; i < placed.length; i++) {
          const group = [placed[i]];
          for (let j = 0; j < placed.length; j++) {
            if (i === j) continue;
            if (
              placed[i].iv.startMin < placed[j].iv.endMin &&
              placed[j].iv.startMin < placed[i].iv.endMin
            ) {
              group.push(placed[j]);
            }
          }
          if (group.length > 1) {
            group.sort((a, b) => a.iv.startMin - b.iv.startMin || a.course.id.localeCompare(b.course.id));
            group.forEach((g, idx) => {
              g.col = idx;
              g.totalCols = Math.max(g.totalCols, group.length);
            });
          }
        }
        const blocks = placed
          .map((p) => {
            const top = Math.max(0, (p.iv.startMin - START_MIN) * PX_PER_MIN);
            const height = Math.max(26, (p.iv.endMin - p.iv.startMin) * PX_PER_MIN);
            const wPct = 100 / p.totalCols;
            const leftPct = p.col * wPct;
            const isConf = (conflicts.byCourse[p.course.id] || []).some((x) => x.day === d);
            const noteDot = hasAnyCourseNote(p.course.id) ? `<span class="week-note-dot" title="已有註記"></span>` : "";
            return `<div class="week-block ${p.course.school} ${isConf ? "conflict" : ""}" style="top:${top}px;height:${height}px;left:calc(${leftPct}% + 2px);width:calc(${wPct}% - 4px);" data-course-id="${esc(p.course.id)}" title="${esc(p.course.name)} ${p.iv.start}-${p.iv.end}">
              ${noteDot}
              <span class="week-block-name">${esc(cName(p.course))}</span>
              <span class="week-block-room">${esc(p.course.room || "")}</span>
            </div>`;
          })
          .join("");
        return `<div class="week-day-col">${blocks}</div>`;
      })
      .join("");

    grid.innerHTML = headers + hoursCol + dayCols;
    grid.querySelectorAll("[data-course-id]").forEach((el) => {
      el.onclick = () => openCourseDetail(el.dataset.courseId);
    });
  }

  function courseMatchesFilters(course, selected) {
    if (filters.school !== "all" && course.school !== filters.school) return false;
    if (filters.college !== "all") {
      const cols = Array.isArray(course.colleges) ? course.colleges : [course.college];
      if (!cols.includes(filters.college)) return false;
    }
    const dg = filters.dept !== "all" && course.deptGrades ? course.deptGrades[filters.dept] : null;
    if (filters.dept !== "all") {
      const tags = Array.isArray(course.deptTags) ? course.deptTags : [course.deptCode];
      if (!tags.includes(filters.dept)) return false;
    }
    const effectiveGrade = dg ? dg.grade : course.grade;
    const effectiveReq = dg ? dg.req : course.required;
    if (filters.grade !== "all") {
      if (filters.grade === "other") {
        if (!(effectiveGrade === 0 || effectiveGrade >= 5)) return false;
      } else {
        if (Number(effectiveGrade) !== Number(filters.grade)) return false;
      }
    }
    if (filters.type !== "all" && effectiveReq !== filters.type) return false;
    if (filters.day !== "all") {
      const targetDay = Number(filters.day);
      if (!(course.slots || []).some((s) => s.day === targetDay)) return false;
    }
    if (filters.query) {
      const q = filters.query.toLowerCase();
      const hay = [
        course.name,
        course.nameEn,
        course.code,
        course.instructor,
        course.room,
        course.dept,
        course.className,
        course.note,
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filters.hideCompleted && isCompletedCourse(course) && !state.selectedIds.includes(course.id)) {
      return false;
    }
    if (filters.hideConflicts && !state.selectedIds.includes(course.id)) {
      if (MathUtil.findConflictsWithSelection(course, selected, periodsMeta).length > 0) {
        return false;
      }
    }
    return true;
  }

  function renderBrowseTab(selected) {
    const filtered = allCourses.filter((c) => courseMatchesFilters(c, selected));
    const shown = filtered.slice(0, visibleLimit);
    document.getElementById("browseCount").textContent =
      state.lang === "en"
        ? `Showing ${shown.length} / ${filtered.length} (${allCourses.length} total)`
        : `顯示 ${shown.length} / ${filtered.length} 門（共 ${allCourses.length} 門）`;

    const loadMoreBtn = document.getElementById("loadMoreBtn");
    if (loadMoreBtn) {
      const remain = filtered.length - shown.length;
      loadMoreBtn.classList.toggle("hidden", remain <= 0);
      loadMoreBtn.textContent =
        state.lang === "en"
          ? `${tr("loadMore")} (${remain} left)`
          : `${tr("loadMore")}（還有 ${remain} 門）`;
    }

    const listEl = document.getElementById("courseList");
    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="empty-state"><h3>${tr("noResultsTitle")}</h3><p>${tr("noResultsDesc")}</p></div>`;
      return;
    }

    listEl.innerHTML = shown
      .map((c) => {
        const isAdded = state.selectedIds.includes(c.id);
        const isDone = isCompletedCourse(c);
        const wouldConf = isAdded
          ? []
          : MathUtil.findConflictsWithSelection(c, selected, periodsMeta);
        const timeStr = MathUtil.formatCourseTime(c, periodsMeta);
        const btnCls = isAdded ? "added" : wouldConf.length ? "would-conflict" : "";
        const btnHtml = isAdded
          ? `${ICONS.check}<span>${tr("btnAdded")}</span>`
          : wouldConf.length
          ? `${ICONS.alert}<span>${tr("btnConflict")}</span>`
          : `${ICONS.plus}<span>${tr("btnAdd")}</span>`;
        return `
          <article class="course-item ${isAdded ? "selected" : ""} ${isDone && !isAdded ? "is-completed" : ""}">
            <div class="course-item-main" data-detail-id="${esc(c.id)}">
              <div class="badges">${extraTags(c)}</div>
              <h3 class="course-name">${esc(cName(c))}</h3>
              <div class="course-sub">
                <div class="course-sub-line">${ICONS.clock}<span>${esc(timeStr)}</span></div>
                <div class="course-sub-line">${ICONS.pin}<span>${esc(c.room || "TBD")}${c.campus ? " · " + esc(cCampus(c.campus)) : ""} · ${esc(c.instructor || "TBD")}</span></div>
                ${c.note ? `<div class="course-note">${esc(c.note)}</div>` : ""}
              </div>
            </div>
            <button class="course-action ${btnCls}" type="button" data-toggle-id="${esc(c.id)}">${btnHtml}</button>
          </article>`;
      })
      .join("");

    listEl.querySelectorAll("[data-detail-id]").forEach((el) => {
      el.onclick = () => openCourseDetail(el.dataset.detailId);
    });
    listEl.querySelectorAll("[data-toggle-id]").forEach((btn) => {
      btn.onclick = () => toggleCourse(btn.dataset.toggleId);
    });
  }

  function renderDonut(summary) {
    const el = document.getElementById("donutChart");
    const r = 44;
    const circ = 2 * Math.PI * r;
    const total = summary.total;
    if (total <= 0) {
      el.innerHTML = `
        <svg viewBox="0 0 112 112" width="112" height="112">
          <circle cx="56" cy="56" r="${r}" fill="none" stroke="var(--bg-subtle)" stroke-width="13"/>
        </svg>
        <div class="donut-center"><strong>0</strong><span>總學分</span></div>`;
      return;
    }
    const nchuLen = (summary.nchu / total) * circ;
    const ntcuLen = (summary.ntcu / total) * circ;
    el.innerHTML = `
      <svg viewBox="0 0 112 112" width="112" height="112" style="transform:rotate(-90deg)">
        <circle cx="56" cy="56" r="${r}" fill="none" stroke="var(--bg-subtle)" stroke-width="13"/>
        <circle cx="56" cy="56" r="${r}" fill="none" stroke="var(--nchu)" stroke-width="13" stroke-dasharray="${nchuLen} ${circ}" stroke-linecap="butt"/>
        <circle cx="56" cy="56" r="${r}" fill="none" stroke="var(--ntcu)" stroke-width="13" stroke-dasharray="${ntcuLen} ${circ}" stroke-dashoffset="${-nchuLen}" stroke-linecap="butt"/>
      </svg>
      <div class="donut-center"><strong>${total}</strong><span>總學分</span></div>`;
  }

  function renderCreditsTab(selected, summary, conflicts) {
    document.getElementById("statTotal").textContent = summary.total;
    document.getElementById("statNchu").textContent = summary.nchu;
    document.getElementById("statNtcu").textContent = summary.ntcu;
    renderDonut(summary);

    const pct = Math.min(100, Math.round(summary.crossRatio * 100));
    document.getElementById("ratioText").textContent = `${pct}%`;
    const bar = document.getElementById("ratioBar");
    bar.style.width = `${pct}%`;
    bar.classList.toggle(
      "over",
      summary.ntcu > 0 && summary.crossRatio > (periodsMeta.graduationRules.maxCrossSchoolRatio || 1 / 3)
    );

    const warnEl = document.getElementById("ruleWarnings");
    warnEl.innerHTML = summary.warnings
      .map(
        (w) =>
          `<div class="alert-card ${w.level}">${w.level === "info" ? ICONS.checkCircle : ICONS.alert}<div>${esc(w.text)}</div></div>`
      )
      .join("");

    const confListEl = document.getElementById("creditsConflictList");
    if (conflicts.pairs.length > 0) {
      confListEl.innerHTML = conflicts.pairs
        .map(
          (p) =>
            `<div class="alert-card danger">${ICONS.alert}<div><strong>衝堂：</strong>${esc(p.a.name)} ↔ ${esc(p.b.name)}（${MathUtil.DAY_LABELS[p.hits[0].day]}）</div></div>`
        )
        .join("");
    } else if (selected.length > 0) {
      confListEl.innerHTML = `<div class="alert-card info">${ICONS.checkCircle}<div>目前所選課程無衝堂。</div></div>`;
    } else {
      confListEl.innerHTML = "";
    }

    renderPresetButtons(document.getElementById("presetButtons"), "data-preset");

    const cnSub = document.getElementById("completedCountSub");
    const cnList = document.getElementById("completedNamesList");
    if (cnSub && cnList) {
      cnSub.textContent = `共 ${completedNames.length} 筆課名`;
      cnList.innerHTML = completedNames
        .map((n) => `<span class="tag tag-done">${esc(n)}</span>`)
        .join("");
    }

    const reqList = periodsMeta.referenceRequired || [];
    const checklistEl = document.getElementById("requiredChecklist");
    checklistEl.innerHTML = reqList
      .map((item) => {
        const checked = Boolean(state.checkedRequired[item.id]);
        return `<label class="check-row">
          <input type="checkbox" data-req-id="${esc(item.id)}" ${checked ? "checked" : ""} />
          <span>${esc(item.name)}</span>
          <em>${item.credits}</em>
        </label>`;
      })
      .join("");
    checklistEl.querySelectorAll("[data-req-id]").forEach((cb) => {
      cb.onchange = () => {
        state.checkedRequired[cb.dataset.reqId] = cb.checked;
        persist();
        updateTrackerSummary();
      };
    });

    const mc = state.manualCredits;
    document.getElementById("mcGenEd").value = mc.genEd;
    document.getElementById("mcDeptElective").value = mc.deptElective;
    document.getElementById("mcExternal").value = mc.external;
    document.getElementById("mcPe").value = mc.pe;
    updateTrackerSummary();

    const tl = periodsMeta.timeline || [];
    document.getElementById("timelineList").innerHTML = tl
      .map((t) => `<li><span class="timeline-date">${esc(t.date)}</span><span>${esc(t.label)}</span></li>`)
      .join("");
  }

  function updateTrackerSummary() {
    const reqList = periodsMeta.referenceRequired || [];
    let checkedReqCredits = 0;
    let checkedReqCount = 0;
    for (const item of reqList) {
      if (state.checkedRequired[item.id]) {
        checkedReqCredits += item.credits;
        checkedReqCount += 1;
      }
    }
    const mc = state.manualCredits;
    const gVal = Number(mc.genEd) || 0;
    const dVal = Number(mc.deptElective) || 0;
    const eVal = Math.min(24, Number(mc.external) || 0);
    const totalDone = gVal + dVal + eVal + checkedReqCredits;
    document.getElementById("trackerSummary").innerHTML =
      `已勾選必修 <strong>${checkedReqCount}/${reqList.length}</strong> 門（${checkedReqCredits}/40 學分）｜手動合計 <strong>${totalDone}/128</strong> 學分（不含體育；外系上限 24）。`;
  }

  function toggleCourse(courseId) {
    const course = courseMap.get(courseId);
    if (!course) return;
    const idx = state.selectedIds.indexOf(courseId);
    if (idx >= 0) {
      state.selectedIds.splice(idx, 1);
      persist();
      renderAll();
      showToast(`已移除「${course.name}」`);
      return;
    }
    const conf = MathUtil.findConflictsWithSelection(course, getSelectedCourses(), periodsMeta);
    state.selectedIds.push(courseId);
    persist();
    renderAll();
    if (conf.length > 0) {
      showToast(`已加入（與 ${conf[0].other.name} 衝堂）`);
    } else if (isCompletedCourse(course)) {
      showToast(`已加入（提醒：名稱與避重清單重複）`);
    } else {
      showToast(`已加入「${course.name}」`);
    }
  }

  function loadPreset(presetId) {
    const preset = (periodsMeta.presets || []).find((p) => p.id === presetId);
    if (!preset) return;
    state.selectedIds = preset.courseIds.filter((id) => courseMap.has(id));
    persist();
    renderAll();
    switchTab("schedule");
    showToast(`已載入範例`);
  }

  function openCourseDetail(courseId, focusNote) {
    const c = courseMap.get(courseId);
    if (!c) return;
    const isAdded = state.selectedIds.includes(c.id);
    const conflicts = MathUtil.findConflictsWithSelection(c, getSelectedCourses(), periodsMeta);
    const confHtml = conflicts.length
      ? `<div class="alert-card danger">${ICONS.alert}<div><strong>與已選課程衝堂：</strong>${conflicts
          .map((x) => esc(x.other.name))
          .join("、")}</div></div>`
      : "";
    const roomStr = `${c.room || "未定"}${c.campus ? "（" + c.campus + "）" : ""}`;
    const rows = [
      ["開課單位", `${c.dept}（${c.className}）`],
      ["課程代碼", `${c.code}${c.serial ? " / 序號 " + c.serial : ""}`],
      ["上課時間", MathUtil.formatCourseTime(c, periodsMeta)],
      ["教室校區", roomStr],
      ["授課教師", c.instructor || "待聘"],
      ["授課語言", c.lang || "中文"],
      ["名額資訊", c.capacity || "—"],
    ];
    if (c.note) rows.push(["備註", c.note]);
    const dlHtml = rows
      .map(([k, v]) => `<div class="detail-dl-row"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`)
      .join("");

    const cNote = getCourseNote(c.id);
    const curLang = state.lang || "zh";
    const sweetChips = SWEET_OPTIONS.map(
      (o) => `<button class="chip ${cNote.sweet === o.val ? "active" : ""}" type="button" data-sweet-val="${o.val}">${I18n.STRINGS[curLang].sweetOpts[o.val]}</button>`
    ).join("");
    const workChips = WORKLOAD_OPTIONS.map(
      (o) => `<button class="chip ${cNote.workload === o.val ? "active" : ""}" type="button" data-work-val="${o.val}">${I18n.STRINGS[curLang].workOpts[o.val]}</button>`
    ).join("");

    document.getElementById("detailBody").innerHTML = `
      <div class="badges">${extraTags(c)}</div>
      <h2 id="detailTitle" class="detail-title">${esc(cName(c))}</h2>
      <p class="detail-en">${esc(curLang === "en" ? c.name : c.nameEn || "")}</p>
      ${confHtml}
      <div class="note-editor" id="noteEditorBox">
        <div class="note-editor-head">${tr("noteEditorTitle")}<span>${tr("noteEditorSub")}</span></div>
        <div class="auto-group">
          <span class="auto-label">${tr("noteSweetLabel")}</span>
          <div class="chip-row" id="noteSweetGroup">${sweetChips}</div>
        </div>
        <div class="auto-group">
          <span class="auto-label">${tr("noteWorkLabel")}</span>
          <div class="chip-row" id="noteWorkGroup">${workChips}</div>
        </div>
        <textarea id="noteTextarea" class="note-textarea" placeholder="${esc(tr("notePlaceholder"))}">${esc(cNote.note || "")}</textarea>
        <button id="saveNoteBtn" class="btn btn-tonal btn-block" type="button">${tr("saveNote")}</button>
      </div>
      <dl class="detail-dl">${dlHtml}</dl>
      <div class="detail-actions">
        <button id="detailToggleBtn" class="btn ${isAdded ? "btn-danger-ghost" : "btn-primary"}" type="button">${isAdded ? tr("detailRemove") : tr("detailAdd")}</button>
        <button id="detailCloseBtn" class="btn btn-tonal" type="button">${tr("close")}</button>
      </div>
    `;
    document.getElementById("detailBackdrop").classList.remove("hidden");

    let draftSweet = cNote.sweet || "";
    let draftWork = cNote.workload || "";
    document.querySelectorAll("#noteSweetGroup .chip").forEach((chip) => {
      chip.onclick = () => {
        draftSweet = draftSweet === chip.dataset.sweetVal ? "" : chip.dataset.sweetVal;
        document.querySelectorAll("#noteSweetGroup .chip").forEach((x) => {
          x.classList.toggle("active", x.dataset.sweetVal === draftSweet);
        });
      };
    });
    document.querySelectorAll("#noteWorkGroup .chip").forEach((chip) => {
      chip.onclick = () => {
        draftWork = draftWork === chip.dataset.workVal ? "" : chip.dataset.workVal;
        document.querySelectorAll("#noteWorkGroup .chip").forEach((x) => {
          x.classList.toggle("active", x.dataset.workVal === draftWork);
        });
      };
    });
    document.getElementById("saveNoteBtn").onclick = () => {
      const text = document.getElementById("noteTextarea").value.trim();
      state.courseNotes = state.courseNotes || {};
      if (!draftSweet && !draftWork && !text) {
        delete state.courseNotes[c.id];
      } else {
        state.courseNotes[c.id] = { sweet: draftSweet, workload: draftWork, note: text };
      }
      persist();
      renderAll();
      showToast("已儲存課程註記（僅存本機）");
    };

    document.getElementById("detailCloseBtn").onclick = closeDetail;
    document.getElementById("detailToggleBtn").onclick = () => {
      toggleCourse(c.id);
      closeDetail();
    };
    if (focusNote) {
      setTimeout(() => document.getElementById("noteTextarea")?.focus(), 80);
    }
  }

  function closeDetail() {
    document.getElementById("detailBackdrop").classList.add("hidden");
  }

  function switchTab(tabName) {
    document.querySelectorAll(".tab-panel").forEach((el) => {
      el.classList.toggle("active", el.id === `tab-${tabName}`);
    });
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tabName);
    });
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function populateCatalogSelectors() {
    if (!periodsMeta) return;
    const colleges = periodsMeta.colleges || [];
    const allDepts = [
      ...(periodsMeta.depts?.nchu || []).map((d) => ({ ...d, school: "nchu" })),
      ...(periodsMeta.depts?.ntcu || []).map((d) => ({ ...d, school: "ntcu" })),
    ];

    // 1. College filter chips
    renderCollegeChips();

    // 2. Dept select (filtered by school/college)
    renderDeptSelect();

    // 3. Auto-scheduler majorDept grouped select
    const majorSel = document.getElementById("autoMajorDept");
    if (majorSel) {
      const groups = colleges
        .filter((col) => col.id !== "taica")
        .map((col) => {
          const opts = allDepts
            .filter((d) => d.college === col.id)
            .map((d) => `<option value="${esc(d.code)}">${esc(d.name)}（${d.code}）</option>`)
            .join("");
          return `<optgroup label="${esc(col.name)}">${opts}</optgroup>`;
        })
        .join("");
      majorSel.innerHTML = `<option value="">不指定（依關鍵字與選修排）</option>${groups}`;
    }
  }

  function renderCollegeChips() {
    const grp = document.getElementById("filterCollege");
    if (!grp || !periodsMeta) return;
    const cols = (periodsMeta.colleges || []).filter(
      (c) => filters.school === "all" || c.school === filters.school
    );
    grp.innerHTML =
      `<button class="chip ${filters.college === "all" ? "active" : ""}" type="button" data-val="all">全部學院</button>` +
      cols
        .map(
          (c) =>
            `<button class="chip ${filters.college === c.id ? "active" : ""}" type="button" data-val="${esc(c.id)}">${esc(c.name.replace("（含創經）", "").replace("（學士班）", ""))}</button>`
        )
        .join("");
    grp.querySelectorAll(".chip").forEach((chip) => {
      chip.onclick = () => {
        filters.college = chip.dataset.val;
        filters.dept = "all";
        visibleLimit = PAGE_SIZE;
        grp.querySelectorAll(".chip").forEach((x) => x.classList.remove("active"));
        chip.classList.add("active");
        renderDeptSelect();
        renderBrowseTab(getSelectedCourses());
      };
    });
  }

  function renderDeptSelect() {
    const sel = document.getElementById("filterDeptSelect");
    if (!sel || !periodsMeta) return;
    const allDepts = [
      ...(periodsMeta.depts?.nchu || []).map((d) => ({ ...d, school: "nchu" })),
      ...(periodsMeta.depts?.ntcu || []).map((d) => ({ ...d, school: "ntcu" })),
    ].filter((d) => {
      if (filters.school !== "all" && d.school !== filters.school) return false;
      if (filters.college !== "all" && d.college !== filters.college) return false;
      return true;
    });
    sel.innerHTML =
      `<option value="all">全部系所（${allDepts.length}）</option>` +
      allDepts
        .map(
          (d) =>
            `<option value="${esc(d.code)}" ${filters.dept === d.code ? "selected" : ""}>${esc(d.name)}</option>`
        )
        .join("");
  }

  function bindChipGroup(containerId, filterKey) {
    const group = document.getElementById(containerId);
    if (!group) return;
    group.querySelectorAll(".chip").forEach((chip) => {
      chip.onclick = () => {
        filters[filterKey] = chip.dataset.val;
        visibleLimit = PAGE_SIZE;
        group.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
        if (filterKey === "school") {
          filters.college = "all";
          filters.dept = "all";
          renderCollegeChips();
          renderDeptSelect();
        }
        renderBrowseTab(getSelectedCourses());
      };
    });
  }

  function wireEvents() {
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.onclick = () => switchTab(btn.dataset.tab);
    });

    document.getElementById("btnViewDay").onclick = () => {
      state.viewMode = "day";
      persist();
      renderAll();
    };
    document.getElementById("btnViewWeek").onclick = () => {
      state.viewMode = "week";
      persist();
      renderAll();
    };

    document.getElementById("themeToggle").onclick = () => {
      const order = ["auto", "light", "dark"];
      state.theme = order[(order.indexOf(state.theme) + 1) % order.length];
      persist();
      applyTheme();
      const labels = { auto: "跟隨系統", light: "淺色", dark: "深色" };
      showToast(`主題：${labels[state.theme]}`);
    };

    const swipeArea = document.getElementById("daySwipeArea");
    let touchX = null;
    swipeArea.addEventListener(
      "touchstart",
      (e) => {
        touchX = e.changedTouches[0].clientX;
      },
      { passive: true }
    );
    swipeArea.addEventListener(
      "touchend",
      (e) => {
        if (touchX === null) return;
        const dx = e.changedTouches[0].clientX - touchX;
        touchX = null;
        if (Math.abs(dx) < 55) return;
        if (dx < 0 && state.activeDay < 5) {
          state.activeDay += 1;
        } else if (dx > 0 && state.activeDay > 1) {
          state.activeDay -= 1;
        } else {
          return;
        }
        persist();
        renderAll();
      },
      { passive: true }
    );

    const searchInput = document.getElementById("searchInput");
    const clearBtn = document.getElementById("clearSearchBtn");
    searchInput.oninput = () => {
      filters.query = searchInput.value.trim();
      visibleLimit = PAGE_SIZE;
      clearBtn.classList.toggle("hidden", !filters.query);
      renderBrowseTab(getSelectedCourses());
    };
    clearBtn.onclick = () => {
      searchInput.value = "";
      filters.query = "";
      visibleLimit = PAGE_SIZE;
      clearBtn.classList.add("hidden");
      renderBrowseTab(getSelectedCourses());
    };
    bindChipGroup("filterSchool", "school");
    bindChipGroup("filterDay", "day");
    bindChipGroup("filterType", "type");
    document.getElementById("filterDeptSelect").onchange = (e) => {
      filters.dept = e.target.value;
      visibleLimit = PAGE_SIZE;
      renderBrowseTab(getSelectedCourses());
    };
    document.getElementById("filterGradeSelect").onchange = (e) => {
      filters.grade = e.target.value;
      visibleLimit = PAGE_SIZE;
      renderBrowseTab(getSelectedCourses());
    };
    document.getElementById("loadMoreBtn").onclick = () => {
      visibleLimit += PAGE_SIZE;
      renderBrowseTab(getSelectedCourses());
    };
    document.getElementById("hideCompletedToggle").onchange = (e) => {
      filters.hideCompleted = e.target.checked;
      visibleLimit = PAGE_SIZE;
      renderBrowseTab(getSelectedCourses());
    };
    document.getElementById("hideConflictToggle").onchange = (e) => {
      filters.hideConflicts = e.target.checked;
      visibleLimit = PAGE_SIZE;
      renderBrowseTab(getSelectedCourses());
    };
    document.getElementById("resetFiltersBtn").onclick = () => {
      filters.query = "";
      filters.school = "all";
      filters.college = "all";
      filters.dept = "all";
      filters.grade = "all";
      filters.day = "all";
      filters.type = "all";
      filters.hideConflicts = false;
      filters.hideCompleted = false;
      visibleLimit = PAGE_SIZE;
      searchInput.value = "";
      clearBtn.classList.add("hidden");
      document.getElementById("hideConflictToggle").checked = false;
      document.getElementById("hideCompletedToggle").checked = false;
      document.getElementById("filterGradeSelect").value = "all";
      for (const [id, def] of [
        ["filterSchool", "all"],
        ["filterDay", "all"],
        ["filterType", "all"],
      ]) {
        document.getElementById(id).querySelectorAll(".chip").forEach((c) => {
          c.classList.toggle("active", c.dataset.val === def);
        });
      }
      renderCollegeChips();
      renderDeptSelect();
      renderBrowseTab(getSelectedCourses());
    };

    // Auto scheduler modal
    wireAutoScheduler();

    document.getElementById("clearAllBtn").onclick = () => {
      if (state.selectedIds.length === 0) {
        showToast("目前課表已經是空的");
        return;
      }
      if (window.confirm("確定要清空目前課表嗎？（不影響畢業追蹤勾選紀錄）")) {
        state.selectedIds = [];
        persist();
        renderAll();
        showToast("已清空課表");
      }
    };

    document.getElementById("langToggle").onclick = () => {
      state.lang = state.lang === "en" ? "zh" : "en";
      persist();
      applyLanguage();
      renderCollegeChips();
      renderDeptSelect();
      renderAll();
      if (lastAutoPlans.length) runAutoSchedule();
      showToast(state.lang === "en" ? "Language: English" : "語言：繁體中文");
    };

    document.querySelectorAll("[data-palette]").forEach((btn) => {
      btn.onclick = () => {
        state.palette = btn.dataset.palette;
        persist();
        applyPalette();
        const label = I18n.STRINGS[state.lang || "zh"].palettes[state.palette] || state.palette;
        showToast(`${tr("paletteTitle")}：${label}`);
      };
    });

    document.getElementById("exportIcsBtn").onclick = () => {
      const sel = getSelectedCourses();
      if (!sel.length) {
        showToast(state.lang === "en" ? "Schedule is empty" : "課表目前是空的");
        return;
      }
      window.TimetableICS.downloadIcs(sel, periodsMeta);
      showToast(state.lang === "en" ? "Exported .ics calendar" : "已匯出 .ics 行事曆檔");
    };

    document.getElementById("exportBtn").onclick = () => {
      Storage.exportJson(state);
      showToast("已匯出 JSON 備份檔");
    };
    document.getElementById("importInput").onchange = async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!file) return;
      try {
        const text = await file.text();
        const validIds = new Set(allCourses.map((c) => c.id));
        const res = Storage.parseImportJson(text, validIds);
        state.selectedIds = res.selectedIds;
        state.checkedRequired = res.checkedRequired;
        if (res.courseNotes) {
          state.courseNotes = { ...state.courseNotes, ...res.courseNotes };
        }
        if (res.manualCredits) {
          state.manualCredits = { ...state.manualCredits, ...res.manualCredits };
        }
        persist();
        renderAll();
        showToast(
          res.droppedCount > 0
            ? `已匯入 ${res.selectedIds.length} 門（略過 ${res.droppedCount} 筆無效課號）`
            : `已匯入 ${res.selectedIds.length} 門`
        );
      } catch (err) {
        showToast(`匯入失敗：${err.message}`);
      }
    };

    const mcMap = {
      mcGenEd: "genEd",
      mcDeptElective: "deptElective",
      mcExternal: "external",
      mcPe: "pe",
    };
    for (const [elId, key] of Object.entries(mcMap)) {
      document.getElementById(elId).oninput = (e) => {
        state.manualCredits[key] = e.target.value;
        persist();
        updateTrackerSummary();
      };
    }

    document.getElementById("detailBackdrop").onclick = (e) => {
      if (e.target.id === "detailBackdrop") closeDetail();
    };
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeDetail();
        closeAuto();
      }
    });
  }

  function closeAuto() {
    document.getElementById("autoBackdrop").classList.add("hidden");
  }

  function getActiveVals(containerId) {
    return Array.from(document.querySelectorAll(`#${containerId} .chip.active`)).map(
      (el) => el.dataset.val
    );
  }

  function runAutoSchedule() {
    const Scheduler = window.TimetableScheduler;
    if (!Scheduler || !periodsMeta) return;
    const algorithm = getActiveVals("autoAlgo")[0] || state.algorithm || "beam";
    state.algorithm = algorithm;
    persist();
    const majorDept = document.getElementById("autoMajorDept").value;
    const majorGrade = Number(document.getElementById("autoMajorGrade").value || 0);
    const targetCredits = Number(getActiveVals("autoCredits")[0] || 18);
    const schoolPref = getActiveVals("autoSchool")[0] || "balanced";
    const timeBands = getActiveVals("autoBands");
    if (!timeBands.length) {
      showToast(state.lang === "en" ? "Pick at least one time band" : "請至少選一個允許時段");
      return;
    }
    const avoidVals = getActiveVals("autoAvoid");
    const avoidDays = [];
    if (avoidVals.includes("day1")) avoidDays.push(1);
    if (avoidVals.includes("day5")) avoidDays.push(5);
    const avoidEarly8 = avoidVals.includes("early8");
    const priorityKeywords = getActiveVals("autoKeywords");
    const transitBuffer = document.getElementById("autoTransitBuffer").checked;
    const enforceCrossRules = document.getElementById("autoEnforceCross").checked;
    const excludeCompleted = document.getElementById("autoExcludeDone").checked;
    const keepCurrent = document.getElementById("autoKeepCurrent").checked;

    const res = Scheduler.generateSchedules(allCourses, periodsMeta, {
      algorithm,
      majorDept,
      majorGrade,
      targetCredits,
      schoolPref,
      timeBands,
      avoidDays,
      avoidEarly8,
      transitBuffer,
      enforceCrossRules,
      excludeCompleted,
      keepSelectedIds: keepCurrent ? state.selectedIds : [],
      priorityKeywords,
      completedMatcher: isCompletedCourse,
      notesMap: state.courseNotes,
      seedOffset: autoSeed,
      maxResults: 3,
    });

    lastAutoPlans = res.plans;
    const out = document.getElementById("autoResults");
    if (!res.plans.length || res.plans[0].courses.length === 0) {
      out.innerHTML = `<div class="alert-card warning">${ICONS.alert}<div>${esc(tr("noPlanWarn"))}</div></div>`;
      return;
    }

    const algoNames = { beam: "Beam Search", csp: "CSP + MRV", greedy: "Greedy" };
    const perfLine = `<div class="algo-perf">${algoNames[res.algorithm] || res.algorithm} · ${res.elapsedMs} ms · BigInt Bitmask</div>`;
    const isEn = state.lang === "en";

    out.innerHTML =
      perfLine +
      res.plans
        .map((plan, idx) => {
          const dArr = I18n.STRINGS[isEn ? "en" : "zh"].dayShort;
          const dayStr = plan.days.map((d) => (isEn ? dArr[d] : `週${dArr[d]}`)).join("・") || "—";
          const reqNote =
            majorDept && plan.majorReqCount > 0
              ? isEn
                ? ` · ${plan.majorReqCount} req`
                : `｜含本系必修 ${plan.majorReqCount} 門`
              : "";
          const gapNote =
            plan.gapMinutes > 0
              ? isEn
                ? ` · idle ${plan.gapMinutes}m`
                : `｜空堂 ${plan.gapMinutes} 分`
              : isEn
              ? " · compact"
              : "｜無長空堂";
          const kwNote =
            priorityKeywords.length > 0
              ? isEn
                ? ` · kw ${plan.matchedKeywords.length}/${priorityKeywords.length}`
                : `｜命中關鍵字 ${plan.matchedKeywords.length}/${priorityKeywords.length}`
              : "";
          const chips = plan.courses
            .slice()
            .sort((a, b) => (a.slots[0]?.day || 9) - (b.slots[0]?.day || 9))
            .map(
              (c) =>
                `<span class="tag ${c.school === "nchu" ? "tag-nchu" : "tag-ntcu"}">${esc(cName(c))} (${esc(c.credits)})</span>`
            )
            .join("");
          return `
            <div class="auto-plan-card">
              <div class="auto-plan-head">
                <div class="auto-plan-title">${isEn ? `Plan ${idx + 1}` : `方案 ${idx + 1}`} · ${plan.totalCredits} ${tr("creditsUnit")}</div>
                <span class="tag tag-neutral">${tr("nchu")} ${plan.nchuCredits} ＋ ${tr("ntcu")} ${plan.ntcuCredits}</span>
              </div>
              <div class="auto-plan-meta">${isEn ? `${plan.dayCount} days` : `上課 ${plan.dayCount} 天`}（${dayStr}）${reqNote}${kwNote}${gapNote}</div>
              <div class="auto-plan-courses">${chips}</div>
              <button class="btn btn-primary btn-block" type="button" data-apply-plan="${idx}">${esc(tr("applyPlan"))}</button>
            </div>`;
        })
        .join("");

    out.querySelectorAll("[data-apply-plan]").forEach((btn) => {
      btn.onclick = () => {
        const plan = lastAutoPlans[Number(btn.dataset.applyPlan)];
        if (!plan) return;
        state.selectedIds = plan.courses.map((c) => c.id);
        persist();
        renderAll();
        closeAuto();
        switchTab("schedule");
        showToast(`已套用方案 ${Number(btn.dataset.applyPlan) + 1}（${plan.totalCredits} 學分）`);
      };
    });
  }

  function wireAutoScheduler() {
    document.getElementById("openAutoSchedBtn").onclick = () => {
      document.getElementById("autoBackdrop").classList.remove("hidden");
      if (!lastAutoPlans.length) runAutoSchedule();
    };
    document.getElementById("closeAutoBtn").onclick = closeAuto;
    document.getElementById("autoBackdrop").onclick = (e) => {
      if (e.target.id === "autoBackdrop") closeAuto();
    };

    // Single-select chip groups (restore saved algorithm)
    document.querySelectorAll("#autoAlgo .chip").forEach((c) => {
      c.classList.toggle("active", c.dataset.val === (state.algorithm || "beam"));
    });
    for (const id of ["autoAlgo", "autoCredits", "autoSchool"]) {
      const grp = document.getElementById(id);
      grp.querySelectorAll(".chip").forEach((c) => {
        c.onclick = () => {
          grp.querySelectorAll(".chip").forEach((x) => x.classList.remove("active"));
          c.classList.add("active");
        };
      });
    }
    // Multi-select chip groups
    for (const id of ["autoBands", "autoAvoid", "autoKeywords"]) {
      document.querySelectorAll(`#${id} .chip`).forEach((c) => {
        c.onclick = () => c.classList.toggle("active");
      });
    }

    document.getElementById("runAutoBtn").onclick = () => {
      autoSeed = 0;
      runAutoSchedule();
      document.getElementById("autoResults").scrollIntoView({ behavior: "smooth", block: "nearest" });
    };
    document.getElementById("rerollAutoBtn").onclick = () => {
      autoSeed += 1;
      runAutoSchedule();
      document.getElementById("autoResults").scrollIntoView({ behavior: "smooth", block: "nearest" });
    };
  }

  async function init() {
    applyTheme();
    applyPalette();
    applyLanguage();
    wireEvents();
    try {
      const ver = "20261228-v10";
      const [periodsRes, nchuRes, ntcuRes, compRes] = await Promise.all([
        fetch(`./data/periods.json?v=${ver}`, { cache: "no-store" }),
        fetch(`./data/nchu-1152-courses.json?v=${ver}`, { cache: "no-store" }),
        fetch(`./data/ntcu-1152.json?v=${ver}`, { cache: "no-store" }),
        fetch(`./data/completed-names.json?v=${ver}`, { cache: "no-store" }).catch(() => null),
      ]);
      periodsMeta = await periodsRes.json();
      const nchuData = await nchuRes.json();
      const ntcuData = await ntcuRes.json();
      if (compRes && compRes.ok) {
        const compData = await compRes.json();
        completedNames = Array.isArray(compData.names) ? compData.names : [];
        completedNormSet = new Set(completedNames.map(normalizeCourseName));
      }
      allCourses = [...ntcuData.courses, ...nchuData.courses];
      courseMap = new Map(allCourses.map((c) => [c.id, c]));
      populateCatalogSelectors();
      renderAll();
    } catch (err) {
      document.getElementById("daySwipeArea").innerHTML = `
        <div class="empty-state">
          <h3>載入課表資料失敗</h3>
          <p>${esc(err.message)}。請確認透過 HTTPS 或本機 HTTP 伺服器開啟此頁面。</p>
        </div>`;
    }

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  }

  init();
})();
