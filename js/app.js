/* Main UI controller for 115-2 NCHU × NTCU Timetable PWA */
(function () {
  "use strict";

  const Storage = window.TimetableStorage;
  const MathUtil = window.TimetableMath;

  const state = Storage.loadState();
  const filters = {
    query: "",
    school: "all",
    level: "undergrad",
    day: "all",
    type: "all",
    hideConflicts: false,
  };

  let periodsMeta = null;
  let allCourses = [];
  let courseMap = new Map();
  let toastTimer = null;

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

  function applyTheme() {
    const root = document.documentElement;
    if (state.theme === "light" || state.theme === "dark") {
      root.setAttribute("data-theme", state.theme);
    } else {
      root.removeAttribute("data-theme");
    }
    const icon = document.getElementById("themeIcon");
    icon.textContent = state.theme === "dark" ? "☾" : state.theme === "light" ? "☀" : "◐";
  }

  function getSelectedCourses() {
    return state.selectedIds.map((id) => courseMap.get(id)).filter(Boolean);
  }

  function schoolBadge(course) {
    const cls = course.school === "nchu" ? "badge-nchu" : "badge-ntcu";
    const label = course.school === "nchu" ? "中興" : "中教大";
    return `<span class="badge ${cls}">${label}</span>`;
  }

  function extraBadges(course) {
    const parts = [schoolBadge(course)];
    parts.push(`<span class="badge badge-neutral">${esc(course.required)} · ${esc(course.credits)}學分</span>`);
    if (course.level === "碩士班") {
      parts.push(`<span class="badge badge-warning">碩班</span>`);
    }
    if (course.lang && (course.lang.includes("EMI") || course.lang.includes("全英") || course.lang === "英")) {
      parts.push(`<span class="badge badge-warning">EMI</span>`);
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

    const banner = document.getElementById("scheduleConflictBanner");
    if (conflicts.pairs.length > 0) {
      const firstPair = conflicts.pairs[0];
      const jumpDay = firstPair.hits[0].day;
      const items = conflicts.pairs
        .map(
          (p) =>
            `${esc(p.a.name)} ↔ ${esc(p.b.name)}（${MathUtil.DAY_LABELS[p.hits[0].day]}）`
        )
        .join("；");
      banner.innerHTML = `<strong>⚠ 偵測到 ${conflicts.pairs.length} 組衝堂：</strong>${items} <button type="button" data-jump-day="${jumpDay}">跳至${MathUtil.DAY_LABELS[jumpDay]}</button>`;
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

    // Build day counts & conflict flags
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

    // Render day pills
    const pillsEl = document.getElementById("dayPills");
    pillsEl.innerHTML = [1, 2, 3, 4, 5]
      .map((d) => {
        const hasConf = dayBuckets[d].some((item) => {
          const cs = conflicts.byCourse[item.course.id] || [];
          return cs.some((x) => x.day === d);
        });
        return `<button class="day-pill ${state.activeDay === d ? "active" : ""} ${hasConf ? "has-conflict" : ""}" type="button" data-day="${d}">
          <span>${MathUtil.DAY_SHORT[d]}</span>
          <span class="pill-count">${dayBuckets[d].length} 堂</span>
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

    // Empty state if no courses selected at all
    const dayListEl = document.getElementById("daySwipeArea");
    if (selected.length === 0) {
      const presets = (periodsMeta.presets || [])
        .map(
          (pr) =>
            `<button class="btn btn-secondary btn-block" type="button" data-load-preset="${esc(pr.id)}">${esc(pr.label)}</button>`
        )
        .join("");
      dayListEl.innerHTML = `
        <div class="empty-state">
          <h3>課表目前是空的</h3>
          <p>可以前往「找課」自己挑選，或先載入一組公開課號範例測試衝堂與學分規則（不會上傳任何資料）。</p>
          <div class="stack-buttons">
            <button class="btn btn-primary btn-block" type="button" id="emptyGoBrowse">去「找課」挑課程</button>
            ${presets}
          </div>
        </div>`;
      document.getElementById("emptyGoBrowse").onclick = () => switchTab("browse");
      dayListEl.querySelectorAll("[data-load-preset]").forEach((b) => {
        b.onclick = () => loadPreset(b.dataset.loadPreset);
      });
    } else {
      const items = dayBuckets[state.activeDay] || [];
      if (items.length === 0) {
        dayListEl.innerHTML = `
          <div class="empty-state">
            <h3>${MathUtil.DAY_LABELS[state.activeDay]}沒排課</h3>
            <p>這天是空的，左右滑動看看其他天，或去「找課」加課。</p>
          </div>`;
      } else {
        dayListEl.innerHTML = items
          .map(({ course, iv }) => {
            const cConflicts = (conflicts.byCourse[course.id] || []).filter(
              (x) => x.day === state.activeDay
            );
            const confHtml = cConflicts.length
              ? `<div class="slot-conflict-note">⚠ 衝堂：${cConflicts
                  .map((x) => `${esc(x.other.name)}（${x.time}）`)
                  .join("、")}</div>`
              : "";
            const roomText = course.room
              ? `${esc(course.room)}${course.campus ? " · " + esc(course.campus) : ""}`
              : "教室未定";
            return `
              <article class="slot-card ${course.school} ${cConflicts.length ? "conflict" : ""}" data-course-id="${esc(course.id)}">
                <div class="slot-top">
                  <div>
                    <span class="slot-time">${iv.start}–${iv.end}</span>
                    <span class="slot-period">第 ${esc(iv.periodLabel)} 節</span>
                  </div>
                  <div class="badges">${schoolBadge(course)}</div>
                </div>
                <h3 class="slot-title">${esc(course.name)}</h3>
                <div class="slot-meta">
                  <span>📍 ${roomText}</span>
                  <span>👤 ${esc(course.instructor || "待聘")}</span>
                  <span>${esc(course.dept)} · ${esc(course.required)} ${esc(course.credits)}學分</span>
                </div>
                ${confHtml}
              </article>`;
          })
          .join("");
        dayListEl.querySelectorAll("[data-course-id]").forEach((card) => {
          card.onclick = () => openCourseDetail(card.dataset.courseId);
        });
      }
    }

    renderWeekGrid(dayBuckets, conflicts);
  }

  function renderWeekGrid(dayBuckets, conflicts) {
    const grid = document.getElementById("weekGrid");
    const START_MIN = 8 * 60; // 08:00
    const PX_PER_MIN = 40 / 60; // 40px per hour

    const headers = `<div class="week-head"></div>${[1, 2, 3, 4, 5]
      .map((d) => `<div class="week-head">${MathUtil.DAY_SHORT[d]}</div>`)
      .join("")}`;

    const hourMarks = [];
    for (let h = 8; h <= 22; h++) {
      const top = (h - 8) * 40;
      hourMarks.push(`<span class="hour-mark" style="top:${top}px">${String(h).padStart(2, "0")}</span>`);
    }
    const hoursCol = `<div class="week-hours">${hourMarks.join("")}</div>`;

    const dayCols = [1, 2, 3, 4, 5]
      .map((d) => {
        const list = dayBuckets[d] || [];
        // Group overlapping blocks so colliding courses display side-by-side
        const placed = list.map((item) => ({ ...item, col: 0, totalCols: 1 }));
        for (let i = 0; i < placed.length; i++) {
          const group = [placed[i]];
          for (let j = 0; j < placed.length; j++) {
            if (i === j) continue;
            if (placed[i].iv.startMin < placed[j].iv.endMin && placed[j].iv.startMin < placed[i].iv.endMin) {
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
            const height = Math.max(24, (p.iv.endMin - p.iv.startMin) * PX_PER_MIN);
            const wPct = 100 / p.totalCols;
            const leftPct = p.col * wPct;
            const isConf = (conflicts.byCourse[p.course.id] || []).some((x) => x.day === d);
            return `<div class="week-block ${p.course.school} ${isConf ? "conflict" : ""}" style="top:${top}px;height:${height}px;left:calc(${leftPct}% + 1px);width:calc(${wPct}% - 2px);" data-course-id="${esc(p.course.id)}" title="${esc(p.course.name)} ${p.iv.start}-${p.iv.end}">
              <span class="week-block-name">${esc(p.course.name)}</span>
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
    if (filters.level === "undergrad" && course.level === "碩士班") return false;
    if (filters.level === "grad" && course.level !== "碩士班") return false;
    if (filters.type !== "all" && course.required !== filters.type) return false;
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
    if (filters.hideConflicts && !state.selectedIds.includes(course.id)) {
      if (MathUtil.findConflictsWithSelection(course, selected, periodsMeta).length > 0) {
        return false;
      }
    }
    return true;
  }

  function renderBrowseTab(selected) {
    const filtered = allCourses.filter((c) => courseMatchesFilters(c, selected));
    document.getElementById("browseCount").textContent = `顯示 ${filtered.length} / ${allCourses.length} 門課程`;

    const listEl = document.getElementById("courseList");
    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="empty-state"><h3>找不到符合條件的課程</h3><p>試試放寬關鍵字或切換篩選條件。</p></div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((c) => {
        const isAdded = state.selectedIds.includes(c.id);
        const wouldConf = isAdded
          ? []
          : MathUtil.findConflictsWithSelection(c, selected, periodsMeta);
        const timeStr = MathUtil.formatCourseTime(c, periodsMeta);
        const btnCls = isAdded ? "added" : wouldConf.length ? "would-conflict" : "";
        const btnLabel = isAdded ? "已加入" : wouldConf.length ? "會衝堂" : "＋加入";
        return `
          <article class="course-item ${isAdded ? "selected" : ""}">
            <div class="course-item-main" data-detail-id="${esc(c.id)}">
              <div class="badges">${extraBadges(c)}</div>
              <h3 class="course-name">${esc(c.name)}</h3>
              <div class="course-sub">
                <span>🕒 ${esc(timeStr)}</span>
                <span>📍 ${esc(c.room || "未定")}${c.campus ? " · " + esc(c.campus) : ""} ｜ 👤 ${esc(c.instructor || "待聘")}</span>
                <span>${esc(c.dept)} · ${esc(c.code)}${c.note ? " · " + esc(c.note) : ""}</span>
              </div>
            </div>
            <button class="course-action ${btnCls}" type="button" data-toggle-id="${esc(c.id)}">${btnLabel}</button>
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

  function renderCreditsTab(selected, summary, conflicts) {
    document.getElementById("statTotal").textContent = summary.total;
    document.getElementById("statNchu").textContent = summary.nchu;
    document.getElementById("statNtcu").textContent = summary.ntcu;

    const pct = Math.min(100, Math.round(summary.crossRatio * 100));
    document.getElementById("ratioText").textContent = `${pct}%`;
    const bar = document.getElementById("ratioBar");
    bar.style.width = `${pct}%`;
    bar.classList.toggle("over", summary.ntcu > 0 && summary.crossRatio > (periodsMeta.graduationRules.maxCrossSchoolRatio || 1 / 3));

    const warnEl = document.getElementById("ruleWarnings");
    warnEl.innerHTML = summary.warnings
      .map((w) => `<div class="banner banner-${w.level}">${esc(w.text)}</div>`)
      .join("");

    const confListEl = document.getElementById("creditsConflictList");
    if (conflicts.pairs.length > 0) {
      confListEl.innerHTML = conflicts.pairs
        .map(
          (p) =>
            `<div class="banner banner-danger"><strong>衝堂：</strong>${esc(p.a.name)} ↔ ${esc(p.b.name)}（${MathUtil.DAY_LABELS[p.hits[0].day]}）</div>`
        )
        .join("");
    } else if (selected.length > 0) {
      confListEl.innerHTML = `<div class="banner banner-info">目前所選課程無衝堂。</div>`;
    } else {
      confListEl.innerHTML = "";
    }

    // Presets
    const presetsEl = document.getElementById("presetButtons");
    presetsEl.innerHTML = (periodsMeta.presets || [])
      .map(
        (pr) =>
          `<button class="btn btn-secondary btn-block" type="button" data-preset="${esc(pr.id)}">${esc(pr.label)}</button>`
      )
      .join("");
    presetsEl.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.onclick = () => loadPreset(btn.dataset.preset);
    });

    // Tracker (purely blank local-only checkboxes)
    const reqList = periodsMeta.referenceRequired || [];
    let checkedReqCredits = 0;
    let checkedReqCount = 0;
    const checklistEl = document.getElementById("requiredChecklist");
    checklistEl.innerHTML = reqList
      .map((item) => {
        const checked = Boolean(state.checkedRequired[item.id]);
        if (checked) {
          checkedReqCredits += item.credits;
          checkedReqCount += 1;
        }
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

    // Timeline
    const tl = periodsMeta.timeline || [];
    document.getElementById("timelineList").innerHTML = tl
      .map(
        (t) => `<li><span class="timeline-date">${esc(t.date)}</span><span>${esc(t.label)}</span></li>`
      )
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
      `已勾選必修 <strong>${checkedReqCount}/${reqList.length}</strong> 門（${checkedReqCredits}/40 學分）｜手動填入＋必修合計 <strong>${totalDone}/128</strong> 學分（不含體育；外系上限採計 24）。`;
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
      showToast(`已加入「${course.name}」（⚠ 與 ${conf[0].other.name} 衝堂）`);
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
    showToast(`已載入「${preset.label}」`);
  }

  function openCourseDetail(courseId) {
    const c = courseMap.get(courseId);
    if (!c) return;
    const isAdded = state.selectedIds.includes(c.id);
    const conflicts = MathUtil.findConflictsWithSelection(c, getSelectedCourses(), periodsMeta);
    const confHtml = conflicts.length
      ? `<div class="banner banner-danger"><strong>⚠ 與下列已選課程衝堂：</strong>${conflicts
          .map((x) => esc(x.other.name))
          .join("、")}</div>`
      : "";
    const roomStr = `${c.room || "未定"}${c.campus ? "（" + c.campus + "）" : ""}`;
    document.getElementById("detailBody").innerHTML = `
      <div class="badges">${extraBadges(c)}</div>
      <h2 id="detailTitle" class="detail-title">${esc(c.name)}</h2>
      <p class="detail-en">${esc(c.nameEn || "")}</p>
      ${confHtml}
      <dl class="detail-dl">
        <dt>開課單位</dt><dd>${esc(c.dept)}（${esc(c.className)}）</dd>
        <dt>課程代碼</dt><dd>${esc(c.code)}${c.serial ? " / 序號 " + esc(c.serial) : ""}</dd>
        <dt>上課時間</dt><dd>${esc(MathUtil.formatCourseTime(c, periodsMeta))}</dd>
        <dt>教室校區</dt><dd>${esc(roomStr)}</dd>
        <dt>授課教師</dt><dd>${esc(c.instructor || "待聘")}</dd>
        <dt>授課語言</dt><dd>${esc(c.lang || "中文")}</dd>
        <dt>名額資訊</dt><dd>${esc(c.capacity || "—")}</dd>
        ${c.note ? `<dt>備註</dt><dd>${esc(c.note)}</dd>` : ""}
      </dl>
      <div class="detail-actions">
        <button id="detailToggleBtn" class="btn ${isAdded ? "btn-danger-outline" : "btn-primary"}" type="button">${isAdded ? "從課表移除" : "加入我的課表"}</button>
        <button id="detailCloseBtn" class="btn btn-secondary" type="button">關閉</button>
      </div>
    `;
    document.getElementById("detailBackdrop").classList.remove("hidden");
    document.getElementById("detailCloseBtn").onclick = closeDetail;
    document.getElementById("detailToggleBtn").onclick = () => {
      toggleCourse(c.id);
      closeDetail();
    };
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

  function bindChipGroup(containerId, filterKey) {
    const group = document.getElementById(containerId);
    group.querySelectorAll(".chip").forEach((chip) => {
      chip.onclick = () => {
        filters[filterKey] = chip.dataset.val;
        group.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
        renderBrowseTab(getSelectedCourses());
      };
    });
  }

  function wireEvents() {
    // Bottom nav
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.onclick = () => switchTab(btn.dataset.tab);
    });

    // View toggle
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

    // Theme toggle
    document.getElementById("themeToggle").onclick = () => {
      const order = ["auto", "light", "dark"];
      state.theme = order[(order.indexOf(state.theme) + 1) % order.length];
      persist();
      applyTheme();
      const labels = { auto: "跟隨系統", light: "淺色", dark: "深色" };
      showToast(`主題：${labels[state.theme]}`);
    };

    // Touch swipe on day view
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

    // Search & filters
    const searchInput = document.getElementById("searchInput");
    const clearBtn = document.getElementById("clearSearchBtn");
    searchInput.oninput = () => {
      filters.query = searchInput.value.trim();
      clearBtn.classList.toggle("hidden", !filters.query);
      renderBrowseTab(getSelectedCourses());
    };
    clearBtn.onclick = () => {
      searchInput.value = "";
      filters.query = "";
      clearBtn.classList.add("hidden");
      renderBrowseTab(getSelectedCourses());
    };
    bindChipGroup("filterSchool", "school");
    bindChipGroup("filterLevel", "level");
    bindChipGroup("filterDay", "day");
    bindChipGroup("filterType", "type");
    document.getElementById("hideConflictToggle").onchange = (e) => {
      filters.hideConflicts = e.target.checked;
      renderBrowseTab(getSelectedCourses());
    };
    document.getElementById("resetFiltersBtn").onclick = () => {
      filters.query = "";
      filters.school = "all";
      filters.level = "undergrad";
      filters.day = "all";
      filters.type = "all";
      filters.hideConflicts = false;
      searchInput.value = "";
      clearBtn.classList.add("hidden");
      document.getElementById("hideConflictToggle").checked = false;
      for (const [id, def] of [
        ["filterSchool", "all"],
        ["filterLevel", "undergrad"],
        ["filterDay", "all"],
        ["filterType", "all"],
      ]) {
        document.getElementById(id).querySelectorAll(".chip").forEach((c) => {
          c.classList.toggle("active", c.dataset.val === def);
        });
      }
      renderBrowseTab(getSelectedCourses());
    };

    // Clear all
    document.getElementById("clearAllBtn").onclick = () => {
      if (state.selectedIds.length === 0) {
        showToast("目前課表已經是空的");
        return;
      }
      if (window.confirm("確定要清空目前課表嗎？（不影響你的畢業追蹤勾選紀錄）")) {
        state.selectedIds = [];
        persist();
        renderAll();
        showToast("已清空課表");
      }
    };

    // Export / Import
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
        if (res.manualCredits) {
          state.manualCredits = { ...state.manualCredits, ...res.manualCredits };
        }
        persist();
        renderAll();
        showToast(
          res.droppedCount > 0
            ? `已匯入 ${res.selectedIds.length} 門課（略過 ${res.droppedCount} 筆無效課號）`
            : `已匯入 ${res.selectedIds.length} 門課`
        );
      } catch (err) {
        showToast(`匯入失敗：${err.message}`);
      }
    };

    // Manual credits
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

    // Modal backdrop close & ESC
    document.getElementById("detailBackdrop").onclick = (e) => {
      if (e.target.id === "detailBackdrop") closeDetail();
    };
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeDetail();
    });
  }

  async function init() {
    applyTheme();
    wireEvents();
    try {
      const [periodsRes, nchuRes, ntcuRes] = await Promise.all([
        fetch("./data/periods.json"),
        fetch("./data/nchu-1152-n01g.json"),
        fetch("./data/ntcu-1152.json"),
      ]);
      periodsMeta = await periodsRes.json();
      const nchuData = await nchuRes.json();
      const ntcuData = await ntcuRes.json();
      allCourses = [...ntcuData.courses, ...nchuData.courses];
      courseMap = new Map(allCourses.map((c) => [c.id, c]));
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
