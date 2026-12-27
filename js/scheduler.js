/* Client-side 3-tier auto-scheduler (major required -> priority keywords -> electives) */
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

  function getDeptGradeInfo(course, deptCode) {
    if (!deptCode) return null;
    if (course.deptGrades && course.deptGrades[deptCode]) {
      return course.deptGrades[deptCode];
    }
    if (course.deptCode === deptCode) {
      return { grade: course.grade, req: course.required };
    }
    return null;
  }

  function courseAllowedByPrefs(course, periodsMeta, opts, isMajorRequired) {
    const intervals = MathUtil.expandCourseIntervals(course, periodsMeta);
    if (!intervals.length) return false;
    if (!course.credits || Number(course.credits) <= 0) return false;
    if (opts.excludeCompleted && opts.completedMatcher && opts.completedMatcher(course)) {
      return false;
    }
    if (!isMajorRequired) {
      if (/實習|專題|討論與輔導|論文|獨立研究/.test(course.name || "")) return false;
      if (course.note && /限.+系學生修課|限.+系所學生/.test(course.note)) return false;
      const avoidDays = new Set(opts.avoidDays || []);
      const bands = new Set(opts.timeBands || ["morning", "afternoon", "evening"]);
      for (const iv of intervals) {
        if (avoidDays.has(iv.day)) return false;
        if (opts.avoidEarly8 && iv.startMin < 8 * 60 + 30) return false;
        if (!bands.has(intervalBand(iv))) return false;
      }
    } else {
      // Skip only pure internship/thesis/advising for Tier 1 required auto-pick
      if (/實習|論文|獨立研究|討論與輔導|服務學習/.test(course.name || "")) return false;
    }
    return true;
  }

  function courseMatchesKeyword(course, keyword) {
    const cn = normalizeTitle(course.name);
    const kw = normalizeTitle(keyword);
    if (!kw) return false;
    if (cn === kw) return true;
    if (kw.length >= 4 && cn.includes(kw)) return true;
    return false;
  }

  function buildRangeCache(allCourses, periodsMeta) {
    const cache = new Map();
    for (const c of allCourses) {
      const ivs = MathUtil.expandCourseIntervals(c, periodsMeta);
      const flat = [];
      for (const iv of ivs) {
        for (const r of iv.exactRanges) {
          flat.push([iv.day, r.startMin, r.endMin]);
        }
      }
      cache.set(c.id, flat);
    }
    return cache;
  }

  function fastConflict(idA, idB, rangeCache) {
    if (idA === idB) return false;
    const ra = rangeCache.get(idA);
    const rb = rangeCache.get(idB);
    if (!ra || !rb) return false;
    for (let i = 0; i < ra.length; i++) {
      const a = ra[i];
      for (let j = 0; j < rb.length; j++) {
        const b = rb[j];
        if (a[0] === b[0] && a[1] < b[2] && b[1] < a[2]) return true;
      }
    }
    return false;
  }

  function canAddCourse(cand, chosen, usedTitles, periodsMeta, opts, relaxMax, rangeCache) {
    const title = normalizeTitle(cand.name);
    if (usedTitles.has(title)) return false;
    const candCr = Number(cand.credits) || 0;
    const curTotal = chosen.reduce((s, c) => s + (Number(c.credits) || 0), 0);
    const curNtcu = chosen.reduce((s, c) => s + (c.school === "ntcu" ? Number(c.credits) || 0 : 0), 0);
    if (!relaxMax) {
      const maxTotal = Math.max(opts.targetCredits + 2, curTotal);
      if (curTotal + candCr > maxTotal) return false;
      if (opts.enforceCrossRules && cand.school === "ntcu") {
        const maxCross =
          (periodsMeta.graduationRules && periodsMeta.graduationRules.maxCrossSchoolCredits) || 6;
        if (curNtcu + candCr > maxCross) return false;
      }
    }
    for (let i = 0; i < chosen.length; i++) {
      if (fastConflict(cand.id, chosen[i].id, rangeCache)) {
        return false;
      }
    }
    return true;
  }

  function evaluatePlan(courses, periodsMeta, opts, majorReqIds, majorCollege) {
    let total = 0;
    let nchu = 0;
    let ntcu = 0;
    let majorReqCount = 0;
    let sameDeptOrCollege = 0;
    const daySet = new Set();
    const matchedKeywords = [];

    for (const c of courses) {
      const cr = Number(c.credits) || 0;
      total += cr;
      if (c.school === "nchu") nchu += cr;
      else ntcu += cr;
      if (majorReqIds.has(c.id)) majorReqCount += 1;
      if (opts.majorDept && (c.deptTags || []).includes(opts.majorDept)) sameDeptOrCollege += 2;
      else if (majorCollege && (c.colleges || [c.college]).includes(majorCollege)) sameDeptOrCollege += 1;
      for (const s of c.slots || []) {
        if (s.day >= 1 && s.day <= 7) daySet.add(s.day);
      }
    }
    for (const kw of opts.priorityKeywords || []) {
      if (courses.some((c) => courseMatchesKeyword(c, kw))) {
        matchedKeywords.push(kw);
      }
    }

    const maxCross =
      (periodsMeta.graduationRules && periodsMeta.graduationRules.maxCrossSchoolCredits) || 6;
    const ratioOk = ntcu === 0 || ntcu / Math.max(1, total) <= 1 / 3 + 0.005;
    const crossOk = ntcu <= maxCross && ratioOk;
    const diffTarget = Math.abs(total - opts.targetCredits);

    let score = 0;
    score += majorReqCount * 200;
    score += matchedKeywords.length * 120;
    score += sameDeptOrCollege * 8;
    score -= diffTarget * 15;
    score -= daySet.size * 5;
    if (opts.enforceCrossRules && !crossOk) score -= 220;
    if (opts.schoolPref === "ntcu") score += ntcu * 7;
    else if (opts.schoolPref === "nchu") score += nchu * 4;
    else score += Math.min(nchu, ntcu) * 3;
    for (const c of courses) {
      if (c.required === "選修") score += 2;
    }

    return {
      courses,
      totalCredits: total,
      nchuCredits: nchu,
      ntcuCredits: ntcu,
      dayCount: daySet.size,
      days: Array.from(daySet).sort((a, b) => a - b),
      matchedKeywords,
      majorReqCount,
      crossOk,
      score,
    };
  }

  function buildOneAttempt(majorReqPool, pool, locked, periodsMeta, opts, majorCollege, rng, rangeCache) {
    const chosen = locked.slice();
    const usedTitles = new Set(chosen.map((c) => normalizeTitle(c.name)));
    const usedDays = new Set();
    const majorReqIds = new Set(majorReqPool.map((c) => c.id));
    for (const c of chosen) {
      for (const s of c.slots || []) usedDays.add(s.day);
    }

    // Tier 1: Auto-fill selected department + grade required courses first
    const reqShuffled = majorReqPool.slice().sort(() => (rng() - 0.5) * 1.2);
    for (const c of reqShuffled) {
      if (chosen.some((x) => x.id === c.id)) continue;
      if (canAddCourse(c, chosen, usedTitles, periodsMeta, opts, true, rangeCache)) {
        chosen.push(c);
        usedTitles.add(normalizeTitle(c.name));
        for (const s of c.slots || []) usedDays.add(s.day);
      }
    }

    // Tier 2: Priority keywords
    const kws = (opts.priorityKeywords || []).slice().sort(() => rng() - 0.5);
    for (const kw of kws) {
      if (chosen.some((c) => courseMatchesKeyword(c, kw))) continue;
      const matches = pool
        .filter((c) => courseMatchesKeyword(c, kw))
        .map((c) => {
          let w = rng() * 6;
          if (opts.schoolPref === "ntcu" && c.school === "ntcu") w += 20;
          if (opts.schoolPref === "nchu" && c.school === "nchu") w += 20;
          if (opts.majorDept && (c.deptTags || []).includes(opts.majorDept)) w += 12;
          if (c.required === "必修") w += 4;
          return { c, w };
        })
        .sort((a, b) => b.w - a.w);
      for (const { c } of matches) {
        if (canAddCourse(c, chosen, usedTitles, periodsMeta, opts, false, rangeCache)) {
          chosen.push(c);
          usedTitles.add(normalizeTitle(c.name));
          for (const s of c.slots || []) usedDays.add(s.day);
          break;
        }
      }
    }

    // Tier 3: Fill remaining credits with electives (preferring same dept/college & compact days)
    let guard = 0;
    while (guard < 45) {
      guard += 1;
      const curTotal = chosen.reduce((s, c) => s + (Number(c.credits) || 0), 0);
      if (curTotal >= opts.targetCredits) break;
      const curNchu = chosen.reduce((s, c) => s + (c.school === "nchu" ? Number(c.credits) || 0 : 0), 0);
      const curNtcu = chosen.reduce((s, c) => s + (c.school === "ntcu" ? Number(c.credits) || 0 : 0), 0);

      const candidates = pool
        .filter((c) => !chosen.includes(c) && canAddCourse(c, chosen, usedTitles, periodsMeta, opts, false, rangeCache))
        .map((c) => {
          const cr = Number(c.credits) || 0;
          let w = rng() * 14;
          if (c.required === "選修") w += 12;
          if (opts.majorDept && (c.deptTags || []).includes(opts.majorDept)) w += 22;
          else if (majorCollege && (c.colleges || [c.college]).includes(majorCollege)) w += 9;

          if (opts.schoolPref === "ntcu") w += c.school === "ntcu" ? 26 : 0;
          else if (opts.schoolPref === "nchu") w += c.school === "nchu" ? 18 : 0;
          else {
            if (c.school === "ntcu" && curNtcu < curNchu) w += 10;
            if (c.school === "nchu" && curNchu <= curNtcu) w += 10;
          }
          const reusesDay = (c.slots || []).every((s) => usedDays.has(s.day));
          if (reusesDay) w += 8;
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

    // Backfill / trim if strict cross-school ratio enforced
    if (opts.enforceCrossRules) {
      let safety = 0;
      while (safety < 10) {
        safety += 1;
        const tot = chosen.reduce((s, c) => s + (Number(c.credits) || 0), 0);
        const nt = chosen.reduce((s, c) => s + (c.school === "ntcu" ? Number(c.credits) || 0 : 0), 0);
        if (nt === 0 || nt / Math.max(1, tot) <= 1 / 3 + 0.005) break;
        const nchuBackfill = pool.find(
          (c) =>
            c.school === "nchu" &&
            !chosen.includes(c) &&
            c.required === "選修" &&
            canAddCourse(c, chosen, usedTitles, periodsMeta, { ...opts, targetCredits: Math.max(opts.targetCredits, nt * 3) }, false, rangeCache)
        );
        if (nchuBackfill) {
          chosen.push(nchuBackfill);
          usedTitles.add(normalizeTitle(nchuBackfill.name));
          continue;
        }
        const dropIdx = [...chosen]
          .map((c, idx) => ({ c, idx }))
          .reverse()
          .find((x) => x.c.school === "ntcu" && !locked.includes(x.c) && !majorReqIds.has(x.c.id));
        if (!dropIdx) break;
        usedTitles.delete(normalizeTitle(dropIdx.c.name));
        chosen.splice(dropIdx.idx, 1);
      }
    }

    return evaluatePlan(chosen, periodsMeta, opts, majorReqIds, majorCollege);
  }

  function generateSchedules(allCourses, periodsMeta, rawOpts) {
    const opts = {
      majorDept: rawOpts.majorDept || "",
      majorGrade: Number(rawOpts.majorGrade) || 0,
      targetCredits: Number(rawOpts.targetCredits) || 18,
      schoolPref: rawOpts.schoolPref || "balanced",
      timeBands: rawOpts.timeBands || ["morning", "afternoon", "evening"],
      avoidDays: rawOpts.avoidDays || [],
      avoidEarly8: Boolean(rawOpts.avoidEarly8),
      enforceCrossRules: rawOpts.enforceCrossRules !== false,
      excludeCompleted: rawOpts.excludeCompleted !== false,
      keepSelectedIds: rawOpts.keepSelectedIds || [],
      priorityKeywords: rawOpts.priorityKeywords || [],
      completedMatcher: rawOpts.completedMatcher || null,
      seedOffset: Number(rawOpts.seedOffset) || 0,
      maxResults: Number(rawOpts.maxResults) || 3,
    };

    // Determine major college for smarter elective affinity
    let majorCollege = "";
    if (opts.majorDept && periodsMeta && periodsMeta.depts) {
      const allDepts = [...(periodsMeta.depts.nchu || []), ...(periodsMeta.depts.ntcu || [])];
      const found = allDepts.find((d) => d.code === opts.majorDept);
      if (found) majorCollege = found.college;
    }

    const byId = new Map(allCourses.map((c) => [c.id, c]));
    const locked = opts.keepSelectedIds.map((id) => byId.get(id)).filter(Boolean);
    const lockedIds = new Set(locked.map((c) => c.id));

    // Tier 1 pool: required courses matching selected majorDept (+ optional majorGrade)
    const majorReqPool = opts.majorDept
      ? allCourses.filter((c) => {
          if (lockedIds.has(c.id)) return false;
          const info = getDeptGradeInfo(c, opts.majorDept);
          if (!info || info.req !== "必修") return false;
          if (opts.majorGrade > 0 && info.grade !== opts.majorGrade) return false;
          return courseAllowedByPrefs(c, periodsMeta, opts, true);
        })
      : [];

    const pool = allCourses.filter(
      (c) => !lockedIds.has(c.id) && courseAllowedByPrefs(c, periodsMeta, opts, false)
    );

    const rangeCache = buildRangeCache(allCourses, periodsMeta);
    const seen = new Set();
    const plans = [];
    const attempts = 24;
    const rng = mulberry32(1152028 + opts.seedOffset * 7919);

    for (let i = 0; i < attempts; i++) {
      const plan = buildOneAttempt(majorReqPool, pool, locked, periodsMeta, opts, majorCollege, rng, rangeCache);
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
      majorReqPoolSize: majorReqPool.length,
      lockedCount: locked.length,
      plans: plans.slice(0, opts.maxResults),
    };
  }

  global.TimetableScheduler = {
    generateSchedules,
    normalizeTitle,
  };
})(window);
