/* Client-side multi-algorithm timetable solver:
 * - BigInt bitmask O(1) conflict detection (5-min resolution across Mon-Fri 08:00-22:00)
 * - Cross-campus transit buffer (optional 30 min gap between NCHU <-> NTCU)
 * - 3 switchable algorithms: Beam Search (beam), CSP Backtracking + MRV (csp), Multi-Start Greedy (greedy)
 * - Multi-objective scoring: major required, priority keywords, school pref, idle gap penalty,
 *   day compactness, and local personal sweet/workload notes.
 */
(function (global) {
  "use strict";

  const MathUtil = global.TimetableMath;
  const GRID_START = 8 * 60; // 08:00
  const GRID_END = 22 * 60; // 22:00
  const STEP_MIN = 5; // 5-min bucket gives exact period alignment
  const SLOTS_PER_DAY = Math.ceil((GRID_END - GRID_START) / STEP_MIN); // 168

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

  function buildMetaCache(allCourses, periodsMeta) {
    const cache = new Map();
    for (const c of allCourses) {
      const ivs = MathUtil.expandCourseIntervals(c, periodsMeta);
      let mask = 0n;
      let paddedMask = 0n;
      const byDay = {};
      const daySet = new Set();
      let minStart = 9999;
      let valid = ivs.length > 0;

      for (const iv of ivs) {
        if (iv.day < 1 || iv.day > 5) continue;
        daySet.add(iv.day);
        if (iv.startMin < minStart) minStart = iv.startMin;
        byDay[iv.day] = byDay[iv.day] || [];
        byDay[iv.day].push([iv.startMin, iv.endMin]);

        for (const r of iv.exactRanges) {
          const b0 = Math.max(0, Math.floor((r.startMin - GRID_START) / STEP_MIN));
          const b1 = Math.min(SLOTS_PER_DAY, Math.ceil((r.endMin - GRID_START) / STEP_MIN));
          const dayOffset = BigInt((iv.day - 1) * SLOTS_PER_DAY);
          for (let b = b0; b < b1; b++) {
            mask |= 1n << (dayOffset + BigInt(b));
          }
          // 25-min padding on each side approximates >= 30 min cross-campus transit guard
          const p0 = Math.max(0, b0 - 5);
          const p1 = Math.min(SLOTS_PER_DAY, b1 + 5);
          for (let b = p0; b < p1; b++) {
            paddedMask |= 1n << (dayOffset + BigInt(b));
          }
        }
      }

      cache.set(c.id, {
        valid: valid && mask !== 0n,
        mask,
        paddedMask,
        school: c.school,
        byDay,
        days: Array.from(daySet),
        dayMask: Array.from(daySet).reduce((m, d) => m | (1 << d), 0),
        title: normalizeTitle(c.name),
        minStart,
      });
    }
    return cache;
  }

  function stateMasksInit(locked, metaCache) {
    let mask = 0n;
    let nchuPad = 0n;
    let ntcuPad = 0n;
    let nchuMask = 0n;
    let ntcuMask = 0n;
    let total = 0;
    let ntcu = 0;
    let nchu = 0;
    let dayMask = 0;
    const usedTitles = new Set();
    for (const c of locked) {
      const m = metaCache.get(c.id);
      if (!m) continue;
      mask |= m.mask;
      if (c.school === "nchu") {
        nchuMask |= m.mask;
        nchuPad |= m.paddedMask;
        nchu += Number(c.credits) || 0;
      } else {
        ntcuMask |= m.mask;
        ntcuPad |= m.paddedMask;
        ntcu += Number(c.credits) || 0;
      }
      total += Number(c.credits) || 0;
      dayMask |= m.dayMask;
      usedTitles.add(m.title);
    }
    return { chosen: locked.slice(), mask, nchuMask, ntcuMask, nchuPad, ntcuPad, total, nchu, ntcu, dayMask, usedTitles };
  }

  function canAddToState(st, cand, metaCache, periodsMeta, opts, relaxMax) {
    const m = metaCache.get(cand.id);
    if (!m || !m.valid) return false;
    if (st.usedTitles.has(m.title)) return false;
    // O(1) BigInt bitmask conflict check
    if ((st.mask & m.mask) !== 0n) return false;
    // Optional cross-campus transit buffer (>= ~30 min gap between NCHU and NTCU)
    if (opts.transitBuffer) {
      if (cand.school === "nchu" && (st.ntcuPad & m.mask) !== 0n) return false;
      if (cand.school === "ntcu" && (st.nchuPad & m.mask) !== 0n) return false;
    }
    const cr = Number(cand.credits) || 0;
    if (!relaxMax) {
      const maxTotal = Math.max(opts.targetCredits + 2, st.total);
      if (st.total + cr > maxTotal) return false;
      if (opts.enforceCrossRules && cand.school === "ntcu") {
        const maxCross =
          (periodsMeta.graduationRules && periodsMeta.graduationRules.maxCrossSchoolCredits) || 6;
        if (st.ntcu + cr > maxCross) return false;
      }
    }
    return true;
  }

  function pushToState(st, cand, metaCache) {
    const m = metaCache.get(cand.id);
    const cr = Number(cand.credits) || 0;
    const nextTitles = new Set(st.usedTitles);
    nextTitles.add(m.title);
    return {
      chosen: st.chosen.concat(cand),
      mask: st.mask | m.mask,
      nchuMask: cand.school === "nchu" ? st.nchuMask | m.mask : st.nchuMask,
      ntcuMask: cand.school === "ntcu" ? st.ntcuMask | m.mask : st.ntcuMask,
      nchuPad: cand.school === "nchu" ? st.nchuPad | m.paddedMask : st.nchuPad,
      ntcuPad: cand.school === "ntcu" ? st.ntcuPad | m.paddedMask : st.ntcuPad,
      total: st.total + cr,
      nchu: cand.school === "nchu" ? st.nchu + cr : st.nchu,
      ntcu: cand.school === "ntcu" ? st.ntcu + cr : st.ntcu,
      dayMask: st.dayMask | m.dayMask,
      usedTitles: nextTitles,
    };
  }

  function computeIdleGapsMinutes(courses, metaCache) {
    let gapMin = 0;
    for (let d = 1; d <= 5; d++) {
      const segs = [];
      for (const c of courses) {
        const m = metaCache.get(c.id);
        if (m && m.byDay[d]) {
          for (const s of m.byDay[d]) segs.push(s);
        }
      }
      if (segs.length < 2) continue;
      segs.sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < segs.length; i++) {
        const diff = segs[i][0] - segs[i - 1][1];
        // Gaps up to 75 min (lunch/dinner break) are free; penalize long dead hours
        if (diff > 75) gapMin += diff - 75;
      }
    }
    return gapMin;
  }

  function noteScoreForCourse(course, notesMap) {
    if (!notesMap) return 0;
    const n = notesMap[course.id];
    if (!n) return 0;
    let s = 0;
    if (n.sweet === "sweet") s += 16;
    else if (n.sweet === "hard") s -= 18;
    if (n.workload === "light") s += 14;
    else if (n.workload === "heavy") s -= 14;
    return s;
  }

  function intervalBand(iv) {
    if (iv.startMin >= 18 * 60) return "evening";
    if (iv.startMin >= 12 * 60 + 20) return "afternoon";
    return "morning";
  }

  function getDeptGradeInfo(course, deptCode) {
    if (!deptCode) return null;
    if (course.deptGrades && course.deptGrades[deptCode]) return course.deptGrades[deptCode];
    if (course.deptCode === deptCode) return { grade: course.grade, req: course.required };
    return null;
  }

  function courseAllowedByPrefs(course, periodsMeta, opts, isMajorRequired, metaCache) {
    const m = metaCache.get(course.id);
    if (!m || !m.valid) return false;
    if (!course.credits || Number(course.credits) <= 0) return false;
    if (opts.excludeCompleted && opts.completedMatcher && opts.completedMatcher(course)) {
      return false;
    }
    if (!isMajorRequired) {
      if (/實習|專題|討論與輔導|論文|獨立研究/.test(course.name || "")) return false;
      if (course.note && /限.+系學生修課|限.+系所學生/.test(course.note)) return false;
      const avoidDays = new Set(opts.avoidDays || []);
      const bands = new Set(opts.timeBands || ["morning", "afternoon", "evening"]);
      const ivs = MathUtil.expandCourseIntervals(course, periodsMeta);
      for (const iv of ivs) {
        if (avoidDays.has(iv.day)) return false;
        if (opts.avoidEarly8 && iv.startMin < 8 * 60 + 30) return false;
        if (!bands.has(intervalBand(iv))) return false;
      }
    } else {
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

  function evaluatePlan(courses, periodsMeta, opts, majorReqIds, majorCollege, metaCache) {
    let total = 0;
    let nchu = 0;
    let ntcu = 0;
    let majorReqCount = 0;
    let sameDeptOrCollege = 0;
    let noteBonus = 0;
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
      noteBonus += noteScoreForCourse(c, opts.notesMap);
      for (const s of c.slots || []) {
        if (s.day >= 1 && s.day <= 5) daySet.add(s.day);
      }
    }
    for (const kw of opts.priorityKeywords || []) {
      if (courses.some((c) => courseMatchesKeyword(c, kw))) {
        matchedKeywords.push(kw);
      }
    }

    const gapMinutes = computeIdleGapsMinutes(courses, metaCache);
    const maxCross =
      (periodsMeta.graduationRules && periodsMeta.graduationRules.maxCrossSchoolCredits) || 6;
    const ratioOk = ntcu === 0 || ntcu / Math.max(1, total) <= 1 / 3 + 0.005;
    const crossOk = ntcu <= maxCross && ratioOk;
    const diffTarget = Math.abs(total - opts.targetCredits);

    let score = 0;
    score += majorReqCount * 220;
    score += matchedKeywords.length * 140;
    score += sameDeptOrCollege * 8;
    score += noteBonus;
    score -= diffTarget * 18;
    score -= daySet.size * 7;
    score -= Math.round(gapMinutes / 30) * 4;
    if (opts.enforceCrossRules && !crossOk) score -= 240;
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
      gapMinutes,
      crossOk,
      score,
    };
  }

  function courseAffinityWeight(c, st, opts, majorCollege, jitter) {
    const cr = Number(c.credits) || 0;
    let w = jitter;
    if (c.required === "選修") w += 12;
    if (opts.majorDept && (c.deptTags || []).includes(opts.majorDept)) w += 22;
    else if (majorCollege && (c.colleges || [c.college]).includes(majorCollege)) w += 9;
    w += noteScoreForCourse(c, opts.notesMap);
    if (opts.schoolPref === "ntcu") w += c.school === "ntcu" ? 26 : 0;
    else if (opts.schoolPref === "nchu") w += c.school === "nchu" ? 18 : 0;
    else {
      if (c.school === "ntcu" && st.ntcu < st.nchu) w += 10;
      if (c.school === "nchu" && st.nchu <= st.ntcu) w += 10;
    }
    const dayOverlap = (c.slots || []).every((s) => (st.dayMask & (1 << s.day)) !== 0);
    if (dayOverlap && st.dayMask !== 0) w += 9;
    if (st.total + cr === opts.targetCredits) w += 12;
    else if (st.total + cr > opts.targetCredits) w -= 20;
    return w;
  }

  function finalizeCrossRule(st, pool, lockedIds, majorReqIds, metaCache, periodsMeta, opts) {
    if (!opts.enforceCrossRules) return st;
    let cur = st;
    let safety = 0;
    while (safety < 10) {
      safety += 1;
      if (cur.ntcu === 0 || cur.ntcu / Math.max(1, cur.total) <= 1 / 3 + 0.005) break;
      const bf = pool.find(
        (c) =>
          c.school === "nchu" &&
          !cur.chosen.includes(c) &&
          c.required === "選修" &&
          canAddToState(cur, c, metaCache, periodsMeta, { ...opts, targetCredits: Math.max(opts.targetCredits, cur.ntcu * 3) }, false)
      );
      if (bf) {
        cur = pushToState(cur, bf, metaCache);
        continue;
      }
      const dropIdx = [...cur.chosen]
        .map((c, idx) => ({ c, idx }))
        .reverse()
        .find((x) => x.c.school === "ntcu" && !lockedIds.has(x.c.id) && !majorReqIds.has(x.c.id));
      if (!dropIdx) break;
      const nextChosen = cur.chosen.slice();
      nextChosen.splice(dropIdx.idx, 1);
      cur = stateMasksInit(nextChosen, metaCache);
    }
    return cur;
  }

  /* Algorithm 1: CSP Backtracking with MRV (fewest sections first) */
  function solveCSPRequired(majorReqPool, baseState, metaCache, periodsMeta, opts, rng) {
    // Group sections by normalized title so MRV picks constrained subjects first
    const groupsMap = new Map();
    for (const c of majorReqPool) {
      const t = normalizeTitle(c.name);
      if (baseState.usedTitles.has(t)) continue;
      if (!groupsMap.has(t)) groupsMap.set(t, []);
      groupsMap.get(t).push(c);
    }
    const groups = Array.from(groupsMap.values());
    // MRV: fewest available sections first
    groups.sort((a, b) => a.length - b.length || (rng() - 0.5));

    let bestStates = [baseState];
    let bestCount = 0;
    let nodes = 0;
    const NODE_LIMIT = 450;

    function dfs(idx, st, picked) {
      nodes += 1;
      if (nodes > NODE_LIMIT) return;
      if (picked > bestCount) {
        bestCount = picked;
        bestStates = [st];
      } else if (picked === bestCount && bestStates.length < 8) {
        bestStates.push(st);
      }
      // Upper bound pruning
      if (picked + (groups.length - idx) < bestCount) return;
      if (idx >= groups.length) return;

      const secList = groups[idx].slice().sort(() => rng() - 0.5);
      for (const sec of secList) {
        if (canAddToState(st, sec, metaCache, periodsMeta, opts, true)) {
          dfs(idx + 1, pushToState(st, sec, metaCache), picked + 1);
        }
      }
      // Allow skipping only if group cannot all fit
      dfs(idx + 1, st, picked);
    }

    dfs(0, baseState, 0);
    return bestStates;
  }

  function fillWithGreedy(st, pool, metaCache, periodsMeta, opts, majorCollege, rng, majorReqIds, lockedIds) {
    let cur = st;
    // Tier 2 keywords
    const kws = (opts.priorityKeywords || []).slice().sort(() => rng() - 0.5);
    for (const kw of kws) {
      if (cur.chosen.some((c) => courseMatchesKeyword(c, kw))) continue;
      const matches = pool
        .filter((c) => courseMatchesKeyword(c, kw) && canAddToState(cur, c, metaCache, periodsMeta, opts, false))
        .map((c) => ({
          c,
          w:
            rng() * 6 +
            (opts.schoolPref === "ntcu" && c.school === "ntcu" ? 20 : 0) +
            (opts.schoolPref === "nchu" && c.school === "nchu" ? 20 : 0) +
            (opts.majorDept && (c.deptTags || []).includes(opts.majorDept) ? 12 : 0) +
            noteScoreForCourse(c, opts.notesMap),
        }))
        .sort((a, b) => b.w - a.w);
      if (matches.length) {
        cur = pushToState(cur, matches[0].c, metaCache);
      }
    }
    // Tier 3 electives
    let guard = 0;
    while (guard < 35 && cur.total < opts.targetCredits) {
      guard += 1;
      const cands = pool
        .filter((c) => !cur.chosen.includes(c) && canAddToState(cur, c, metaCache, periodsMeta, opts, false))
        .map((c) => ({ c, w: courseAffinityWeight(c, cur, opts, majorCollege, rng() * 14) }))
        .sort((a, b) => b.w - a.w);
      if (!cands.length) break;
      cur = pushToState(cur, cands[0].c, metaCache);
    }
    return finalizeCrossRule(cur, pool, lockedIds, majorReqIds, metaCache, periodsMeta, opts);
  }

  /* Algorithm 2: Beam Search (width K=18) */
  function runBeamSearch(majorReqPool, pool, locked, metaCache, periodsMeta, opts, majorCollege, rng) {
    const majorReqIds = new Set(majorReqPool.map((c) => c.id));
    const lockedIds = new Set(locked.map((c) => c.id));
    const baseState = stateMasksInit(locked, metaCache);
    const BEAM_K = 18;

    // Seed beam with MRV-ordered Tier 1 required assignments
    let beam = solveCSPRequired(majorReqPool, baseState, metaCache, periodsMeta, opts, rng);

    // Expand Tier 2 keywords via beam
    for (const kw of opts.priorityKeywords || []) {
      const next = [];
      for (const st of beam) {
        if (st.chosen.some((c) => courseMatchesKeyword(c, kw))) {
          next.push(st);
          continue;
        }
        const matches = pool
          .filter((c) => courseMatchesKeyword(c, kw) && canAddToState(st, c, metaCache, periodsMeta, opts, false))
          .slice(0, 4);
        if (!matches.length) next.push(st);
        else {
          for (const m of matches) next.push(pushToState(st, m, metaCache));
        }
      }
      next.sort(
        (a, b) =>
          evaluatePlan(b.chosen, periodsMeta, opts, majorReqIds, majorCollege, metaCache).score -
          evaluatePlan(a.chosen, periodsMeta, opts, majorReqIds, majorCollege, metaCache).score
      );
      beam = dedupStates(next).slice(0, BEAM_K);
    }

    // Pre-rank top elective candidates so Beam stays fast on 1,161+ courses
    const rankedElectives = pool
      .slice()
      .map((c) => ({ c, w: courseAffinityWeight(c, baseState, opts, majorCollege, rng() * 12) }))
      .sort((a, b) => b.w - a.w)
      .slice(0, 48)
      .map((x) => x.c);

    // Expand Tier 3 electives level-by-level until target reached
    for (let step = 0; step < 8; step++) {
      const next = [];
      let expandedAny = false;
      for (const st of beam) {
        if (st.total >= opts.targetCredits) {
          next.push(st);
          continue;
        }
        let added = 0;
        for (const cand of rankedElectives) {
          if (st.chosen.includes(cand)) continue;
          if (canAddToState(st, cand, metaCache, periodsMeta, opts, false)) {
            next.push(pushToState(st, cand, metaCache));
            expandedAny = true;
            added += 1;
            if (added >= 6) break;
          }
        }
        if (added === 0) next.push(st);
      }
      next.forEach((s) => {
        s._score = evaluatePlan(s.chosen, periodsMeta, opts, majorReqIds, majorCollege, metaCache).score;
      });
      next.sort((a, b) => b._score - a._score);
      beam = dedupStates(next).slice(0, BEAM_K);
      if (!expandedAny) break;
    }

    return beam.map((st) =>
      finalizeCrossRule(st, pool, lockedIds, majorReqIds, metaCache, periodsMeta, opts)
    );
  }

  function dedupStates(states) {
    const seen = new Set();
    const out = [];
    for (const s of states) {
      const sig = s.chosen
        .map((c) => c.id)
        .sort()
        .join("|");
      if (seen.has(sig)) continue;
      seen.add(sig);
      out.push(s);
    }
    return out;
  }

  function generateSchedules(allCourses, periodsMeta, rawOpts) {
    const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
    const opts = {
      algorithm: rawOpts.algorithm || "beam", // beam | csp | greedy
      majorDept: rawOpts.majorDept || "",
      majorGrade: Number(rawOpts.majorGrade) || 0,
      targetCredits: Number(rawOpts.targetCredits) || 18,
      schoolPref: rawOpts.schoolPref || "balanced",
      timeBands: rawOpts.timeBands || ["morning", "afternoon", "evening"],
      avoidDays: rawOpts.avoidDays || [],
      avoidEarly8: Boolean(rawOpts.avoidEarly8),
      transitBuffer: rawOpts.transitBuffer !== false,
      enforceCrossRules: rawOpts.enforceCrossRules !== false,
      excludeCompleted: rawOpts.excludeCompleted !== false,
      keepSelectedIds: rawOpts.keepSelectedIds || [],
      priorityKeywords: rawOpts.priorityKeywords || [],
      completedMatcher: rawOpts.completedMatcher || null,
      notesMap: rawOpts.notesMap || null,
      seedOffset: Number(rawOpts.seedOffset) || 0,
      maxResults: Number(rawOpts.maxResults) || 3,
    };

    let majorCollege = "";
    if (opts.majorDept && periodsMeta && periodsMeta.depts) {
      const allDepts = [...(periodsMeta.depts.nchu || []), ...(periodsMeta.depts.ntcu || [])];
      const found = allDepts.find((d) => d.code === opts.majorDept);
      if (found) majorCollege = found.college;
    }

    const metaCache = buildMetaCache(allCourses, periodsMeta);
    const byId = new Map(allCourses.map((c) => [c.id, c]));
    const locked = opts.keepSelectedIds.map((id) => byId.get(id)).filter(Boolean);
    const lockedIds = new Set(locked.map((c) => c.id));

    const majorReqPool = opts.majorDept
      ? allCourses.filter((c) => {
          if (lockedIds.has(c.id)) return false;
          const info = getDeptGradeInfo(c, opts.majorDept);
          if (!info || info.req !== "必修") return false;
          if (opts.majorGrade > 0 && info.grade !== opts.majorGrade) return false;
          return courseAllowedByPrefs(c, periodsMeta, opts, true, metaCache);
        })
      : [];
    const majorReqIds = new Set(majorReqPool.map((c) => c.id));

    const pool = allCourses.filter(
      (c) => !lockedIds.has(c.id) && courseAllowedByPrefs(c, periodsMeta, opts, false, metaCache)
    );

    const rng = mulberry32(1152029 + opts.seedOffset * 7919);
    let finalStates = [];

    if (opts.algorithm === "beam") {
      finalStates = runBeamSearch(majorReqPool, pool, locked, metaCache, periodsMeta, opts, majorCollege, rng);
    } else if (opts.algorithm === "csp") {
      const baseState = stateMasksInit(locked, metaCache);
      const reqSeeds = solveCSPRequired(majorReqPool, baseState, metaCache, periodsMeta, opts, rng);
      for (let i = 0; i < 18; i++) {
        const seedSt = reqSeeds[i % reqSeeds.length];
        finalStates.push(fillWithGreedy(seedSt, pool, metaCache, periodsMeta, opts, majorCollege, rng, majorReqIds, lockedIds));
      }
    } else {
      // Multi-start randomized greedy
      const baseState = stateMasksInit(locked, metaCache);
      for (let i = 0; i < 24; i++) {
        let cur = baseState;
        const reqShuf = majorReqPool.slice().sort(() => rng() - 0.5);
        for (const c of reqShuf) {
          if (canAddToState(cur, c, metaCache, periodsMeta, opts, true)) {
            cur = pushToState(cur, c, metaCache);
          }
        }
        finalStates.push(fillWithGreedy(cur, pool, metaCache, periodsMeta, opts, majorCollege, rng, majorReqIds, lockedIds));
      }
    }

    const deduped = dedupStates(finalStates).map((st) =>
      evaluatePlan(st.chosen, periodsMeta, opts, majorReqIds, majorCollege, metaCache)
    );
    deduped.sort((a, b) => b.score - a.score);

    const elapsedMs = Math.max(
      1,
      Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0)
    );

    return {
      algorithm: opts.algorithm,
      elapsedMs,
      poolSize: pool.length,
      majorReqPoolSize: majorReqPool.length,
      lockedCount: locked.length,
      plans: deduped.slice(0, opts.maxResults),
    };
  }

  global.TimetableScheduler = {
    generateSchedules,
    normalizeTitle,
  };
})(window);
