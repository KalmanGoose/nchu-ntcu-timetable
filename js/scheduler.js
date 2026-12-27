/* Client-side heuristic auto-scheduler for NCHU x NTCU 115-2 timetable */
(function (global) {
  "use strict";

  const MathUtil = global.TimetableMath;

  function normalizeTitle(str) {
    return String(str || "")
      .replace(/（/g, "(")
      .replace(/）/g, ")")
      .trim()
      .replace(/\s+[A-Za-z0-9]$/, "")
      .replace(/\s+/g, "")
      .toLowerCase();
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function intervalBand(iv) {
    if (iv.startMin >= 18 * 60) return "evening";
    if (iv.startMin >= 12 * 60 + 20) return "afternoon";
    return "morning";
  }

  function courseAllowedByPrefs(course, periodsMeta, opts) {
    const intervals = MathUtil.expandCourseIntervals(course, periodsMeta);
    if (!intervals.length) return false;
    if (!course.credits || Number(course.credits) <= 0) return false;
    if (opts.excludeGrad && course.level === "碩士班") return false;
    if (opts.excludeCompleted && opts.completedMatcher && opts.completedMatcher(course)) {
      return false;
    }
    // Skip capstone/internship/advising/restricted-major courses during auto-fill
    if (/實習|專題|討論與輔導|論文|獨立研究/.test(course.name || "")) return false;
    if (course.note && /限.+系學生修課|限.+系所學生/.test(course.note)) return false;
    const avoidDays = new Set(opts.avoidDays || []);
    const bands = new Set(opts.timeBands || ["morning", "afternoon", "evening"]);
    for (const iv of intervals) {
      if (avoidDays.has(iv.day)) return false;
      if (opts.avoidEarly8 && iv.startMin < 8 * 60 + 30) return false;
      if (!bands.has(intervalBand(iv))) return false;
    }
    return true;
  }

  function courseMatchesKeyword(course, keyword) {
    const cn = normalizeTitle(course.name);
    const kw = normalizeTitle(keyword);
    if (!kw) return false;
    if (cn === kw) return true;
    // Allow close equivalents like 行銷管理 <-> 國際行銷管理, 人力資源管理 <-> 國際人力資源管理
    if (kw.length >= 4 && cn.includes(kw)) return true;
    return false;
  }

  function canAddCourse(cand, chosen, usedTitles, periodsMeta, opts) {
    const title = normalizeTitle(cand.name);
    if (usedTitles.has(title)) return false;
    const candCr = Number(cand.credits) || 0;
    const curTotal = chosen.reduce((s, c) => s + (Number(c.credits) || 0), 0);
    const curNtcu = chosen.reduce((s, c) => s + (c.school === "ntcu" ? Number(c.credits) || 0 : 0), 0);
    const maxTotal = Math.max(opts.targetCredits + 2, curTotal);
    if (curTotal + candCr > maxTotal) return false;

    if (opts.enforceCrossRules && cand.school === "ntcu") {
      const maxCross = (periodsMeta.graduationRules && periodsMeta.graduationRules.maxCrossSchoolCredits) || 6;
      if (curNtcu + candCr > maxCross) return false;
    }

    for (const existing of chosen) {
      if (MathUtil.coursesConflict(cand, existing, periodsMeta).length > 0) {
        return false;
      }
    }
    return true;
  }

  function evaluatePlan(courses, periodsMeta, opts) {
    let total = 0;
    let nchu = 0;
    let ntcu = 0;
    const daySet = new Set();
    const matchedKeywords = [];
    for (const c of courses) {
      const cr = Number(c.credits) || 0;
      total += cr;
      if (c.school === "nchu") nchu += cr;
      else ntcu += cr;
      for (const s of c.slots || []) {
        if (s.day >= 1 && s.day <= 7) daySet.add(s.day);
      }
    }
    for (const kw of opts.priorityKeywords || []) {
      if (courses.some((c) => courseMatchesKeyword(c, kw))) {
        matchedKeywords.push(kw);
      }
    }
    const maxCross = (periodsMeta.graduationRules && periodsMeta.graduationRules.maxCrossSchoolCredits) || 6;
    const ratioOk = ntcu === 0 || ntcu / Math.max(1, total) <= (1 / 3) + 0.005;
    const crossOk = ntcu <= maxCross && ratioOk;
    const diffTarget = Math.abs(total - opts.targetCredits);

    let score = 0;
    score += matchedKeywords.length * 120;
    score -= diffTarget * 15;
    score -= daySet.size * 6;
    if (opts.enforceCrossRules && !crossOk) score -= 200;
    if (opts.schoolPref === "ntcu") score += ntcu * 7;
    else if (opts.schoolPref === "nchu") score += nchu * 4;
    else score += Math.min(nchu, ntcu) * 3;
    for (const c of courses) {
      if (c.required === "必修") score += 4;
    }

    return {
      courses,
      totalCredits: total,
      nchuCredits: nchu,
      ntcuCredits: ntcu,
      dayCount: daySet.size,
      days: Array.from(daySet).sort((a, b) => a - b),
      matchedKeywords,
      crossOk,
      score,
    };
  }

  function buildOneAttempt(pool, locked, periodsMeta, opts, rng) {
    const chosen = locked.slice();
    const usedTitles = new Set(chosen.map((c) => normalizeTitle(c.name)));
    const usedDays = new Set();
    for (const c of chosen) {
      for (const s of c.slots || []) usedDays.add(s.day);
    }

    // Step 1: Try to satisfy priority keywords (shuffled tie-break)
    const kws = (opts.priorityKeywords || []).slice().sort(() => rng() - 0.5);
    for (const kw of kws) {
      if (chosen.some((c) => courseMatchesKeyword(c, kw))) continue;
      const matches = pool
        .filter((c) => courseMatchesKeyword(c, kw))
        .map((c) => {
          let w = rng() * 6;
          if (opts.schoolPref === "ntcu" && c.school === "ntcu") w += 20;
          if (opts.schoolPref === "nchu" && c.school === "nchu") w += 20;
          if (c.deptCode === "N01G" && opts.schoolPref !== "ntcu") w += 6;
          if (c.required === "必修") w += 4;
          return { c, w };
        })
        .sort((a, b) => b.w - a.w);
      for (const { c } of matches) {
        if (canAddCourse(c, chosen, usedTitles, periodsMeta, opts)) {
          chosen.push(c);
          usedTitles.add(normalizeTitle(c.name));
          for (const s of c.slots || []) usedDays.add(s.day);
          break;
        }
      }
    }

    // Step 2: Fill toward target credits respecting cross-school cap & day compactness
    let guard = 0;
    while (guard < 40) {
      guard += 1;
      const curTotal = chosen.reduce((s, c) => s + (Number(c.credits) || 0), 0);
      if (curTotal >= opts.targetCredits) break;
      const curNchu = chosen.reduce((s, c) => s + (c.school === "nchu" ? Number(c.credits) || 0 : 0), 0);
      const curNtcu = chosen.reduce((s, c) => s + (c.school === "ntcu" ? Number(c.credits) || 0 : 0), 0);

      const candidates = pool
        .filter((c) => !chosen.includes(c) && canAddCourse(c, chosen, usedTitles, periodsMeta, opts))
        .map((c) => {
          const cr = Number(c.credits) || 0;
          let w = rng() * 14;
          if (opts.schoolPref === "ntcu") w += c.school === "ntcu" ? 28 : c.deptCode === "N01G" ? 6 : 0;
          else if (opts.schoolPref === "nchu") w += c.school === "nchu" ? (c.deptCode === "N01G" ? 24 : 14) : 0;
          else {
            if (c.school === "ntcu" && curNtcu < curNchu) w += 12;
            if (c.school === "nchu" && curNchu <= curNtcu) w += 10;
          }
          if (c.required === "必修") w += 6;
          if (c.deptCode === "N01G" && opts.schoolPref !== "ntcu") w += 5;
          if (c.deptCode === "AID" && opts.schoolPref === "ntcu") w += 4;
          const reusesDay = (c.slots || []).every((s) => usedDays.has(s.day));
          if (reusesDay) w += 9;
          // Prefer hitting target precisely rather than overshooting
          if (curTotal + cr === opts.targetCredits) w += 10;
          else if (curTotal + cr > opts.targetCredits) w -= 18;
          return { c, w };
        })
        .sort((a, b) => b.w - a.w);

      if (!candidates.length) break;
      const pick = candidates[0].c;
      chosen.push(pick);
      usedTitles.add(normalizeTitle(pick.name));
      for (const s of pick.slots || []) usedDays.add(s.day);
    }

    // If strict cross-school ratio violated (e.g. too few NCHU credits), trim one NTCU elective or backfill NCHU
    if (opts.enforceCrossRules) {
      let safety = 0;
      while (safety < 10) {
        safety += 1;
        const tot = chosen.reduce((s, c) => s + (Number(c.credits) || 0), 0);
        const nt = chosen.reduce((s, c) => s + (c.school === "ntcu" ? Number(c.credits) || 0 : 0), 0);
        if (nt === 0 || nt / Math.max(1, tot) <= (1 / 3) + 0.005) break;
        const nchuBackfill = pool.find(
          (c) =>
            c.school === "nchu" &&
            !chosen.includes(c) &&
            canAddCourse(c, chosen, usedTitles, periodsMeta, { ...opts, targetCredits: Math.max(opts.targetCredits, nt * 3) })
        );
        if (nchuBackfill) {
          chosen.push(nchuBackfill);
          usedTitles.add(normalizeTitle(nchuBackfill.name));
          continue;
        }
        // Otherwise drop last unlocked NTCU course
        const dropIdx = [...chosen]
          .map((c, idx) => ({ c, idx }))
          .reverse()
          .find((x) => x.c.school === "ntcu" && !locked.includes(x.c));
        if (!dropIdx) break;
        usedTitles.delete(normalizeTitle(dropIdx.c.name));
        chosen.splice(dropIdx.idx, 1);
      }
    }

    return evaluatePlan(chosen, periodsMeta, opts);
  }

  function generateSchedules(allCourses, periodsMeta, rawOpts) {
    const opts = {
      targetCredits: Number(rawOpts.targetCredits) || 18,
      schoolPref: rawOpts.schoolPref || "balanced",
      timeBands: rawOpts.timeBands || ["morning", "afternoon", "evening"],
      avoidDays: rawOpts.avoidDays || [],
      avoidEarly8: Boolean(rawOpts.avoidEarly8),
      enforceCrossRules: rawOpts.enforceCrossRules !== false,
      excludeCompleted: rawOpts.excludeCompleted !== false,
      excludeGrad: rawOpts.excludeGrad !== false,
      keepSelectedIds: rawOpts.keepSelectedIds || [],
      priorityKeywords: rawOpts.priorityKeywords || [],
      completedMatcher: rawOpts.completedMatcher || null,
      seedOffset: Number(rawOpts.seedOffset) || 0,
      maxResults: Number(rawOpts.maxResults) || 3,
    };

    const byId = new Map(allCourses.map((c) => [c.id, c]));
    const locked = opts.keepSelectedIds.map((id) => byId.get(id)).filter(Boolean);
    const lockedIds = new Set(locked.map((c) => c.id));

    const pool = allCourses.filter(
      (c) => !lockedIds.has(c.id) && courseAllowedByPrefs(c, periodsMeta, opts)
    );

    const seen = new Set();
    const plans = [];
    const attempts = 48;
    const rng = mulberry32(1152027 + opts.seedOffset * 7919);

    for (let i = 0; i < attempts; i++) {
      const plan = buildOneAttempt(pool, locked, periodsMeta, opts, rng);
      const sig = plan.courses
        .map((c) => c.id)
        .sort()
        .join("|");
      if (seen.has(sig)) continue;
      seen.add(sig);
      plans.push(plan);
    }

    plans.sort((a, b) => b.score - a.score);
    return {
      poolSize: pool.length,
      lockedCount: locked.length,
      plans: plans.slice(0, opts.maxResults),
    };
  }

  global.TimetableScheduler = {
    generateSchedules,
    normalizeTitle,
  };
})(window);
