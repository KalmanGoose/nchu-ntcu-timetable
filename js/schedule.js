/* Pure schedule math: clock-time normalization, conflict detection, credit checks */
(function (global) {
  "use strict";

  const DAY_LABELS = {
    1: "週一",
    2: "週二",
    3: "週三",
    4: "週四",
    5: "週五",
    6: "週六",
    7: "週日",
  };

  const DAY_SHORT = { 1: "一", 2: "二", 3: "三", 4: "四", 5: "五", 6: "六", 7: "日" };

  function toMinutes(hhmm) {
    const [h, m] = String(hhmm).split(":").map(Number);
    return h * 60 + m;
  }

  function fromMinutes(total) {
    const h = String(Math.floor(total / 60)).padStart(2, "0");
    const m = String(total % 60).padStart(2, "0");
    return `${h}:${m}`;
  }

  function expandCourseIntervals(course, periodsMeta) {
    const schoolPeriods =
      periodsMeta && periodsMeta.schools && periodsMeta.schools[course.school]
        ? periodsMeta.schools[course.school].periods
        : {};
    const out = [];
    for (const slot of course.slots || []) {
      const valid = slot.periods
        .map((p) => ({ p, info: schoolPeriods[p] }))
        .filter((x) => Boolean(x.info));
      if (!valid.length) continue;
      valid.sort((a, b) => toMinutes(a.info.start) - toMinutes(b.info.start));
      // Merge consecutive periods into one interval block per day for display
      const first = valid[0];
      const last = valid[valid.length - 1];
      out.push({
        courseId: course.id,
        day: slot.day,
        periods: valid.map((v) => v.p),
        periodLabel: valid.map((v) => v.p).join(""),
        start: first.info.start,
        end: last.info.end,
        startMin: toMinutes(first.info.start),
        endMin: toMinutes(last.info.end),
        exactRanges: valid.map((v) => ({
          startMin: toMinutes(v.info.start),
          endMin: toMinutes(v.info.end),
        })),
      });
    }
    return out;
  }

  function intervalsOverlap(a, b) {
    if (a.day !== b.day) return false;
    // Compare exact individual period ranges so break gaps don't falsely trigger overlap
    for (const ra of a.exactRanges) {
      for (const rb of b.exactRanges) {
        if (ra.startMin < rb.endMin && rb.startMin < ra.endMin) {
          return true;
        }
      }
    }
    return false;
  }

  function coursesConflict(courseA, courseB, periodsMeta) {
    if (courseA.id === courseB.id) return [];
    const ia = expandCourseIntervals(courseA, periodsMeta);
    const ib = expandCourseIntervals(courseB, periodsMeta);
    const hits = [];
    for (const a of ia) {
      for (const b of ib) {
        if (intervalsOverlap(a, b)) {
          hits.push({
            day: a.day,
            aTime: `${a.start}–${a.end}`,
            bTime: `${b.start}–${b.end}`,
          });
        }
      }
    }
    return hits;
  }

  function findAllConflicts(selectedCourses, periodsMeta) {
    const byCourse = {}; // courseId -> [{otherCourse, day, aTime, bTime}]
    const pairs = [];
    for (let i = 0; i < selectedCourses.length; i++) {
      for (let j = i + 1; j < selectedCourses.length; j++) {
        const a = selectedCourses[i];
        const b = selectedCourses[j];
        const hits = coursesConflict(a, b, periodsMeta);
        if (hits.length) {
          pairs.push({ a, b, hits });
          byCourse[a.id] = byCourse[a.id] || [];
          byCourse[b.id] = byCourse[b.id] || [];
          for (const h of hits) {
            byCourse[a.id].push({ other: b, day: h.day, time: h.bTime });
            byCourse[b.id].push({ other: a, day: h.day, time: h.aTime });
          }
        }
      }
    }
    return { byCourse, pairs };
  }

  function findConflictsWithSelection(candidate, selectedCourses, periodsMeta) {
    const hits = [];
    for (const cur of selectedCourses) {
      if (cur.id === candidate.id) continue;
      const overlap = coursesConflict(candidate, cur, periodsMeta);
      if (overlap.length) {
        hits.push({ other: cur, overlap });
      }
    }
    return hits;
  }

  function computeCreditSummary(selectedCourses, rules) {
    let nchu = 0;
    let ntcu = 0;
    let nchuRequired = 0;
    let nchuElective = 0;
    let ntcuGrad = 0;
    for (const c of selectedCourses) {
      const cr = Number(c.credits) || 0;
      if (c.school === "nchu") {
        nchu += cr;
        if (c.required === "必修") nchuRequired += cr;
        else nchuElective += cr;
      } else {
        ntcu += cr;
        if (c.level === "碩士班") ntcuGrad += cr;
      }
    }
    const total = nchu + ntcu;
    const crossRatio = total > 0 ? ntcu / total : 0;
    const maxCross = (rules && rules.maxCrossSchoolCredits) || 6;
    const maxRatio = (rules && rules.maxCrossSchoolRatio) || 1 / 3;
    const warnings = [];
    if (ntcu > maxCross) {
      warnings.push({
        level: "danger",
        text: `跨校（中教大）共 ${ntcu} 學分，超過一般上限 ${maxCross} 學分（若為特殊需求須先向系辦與教務處確認）。`,
      });
    }
    if (ntcu > 0 && crossRatio > maxRatio) {
      const pct = Math.round(crossRatio * 100);
      const minTotal = ntcu * 3;
      warnings.push({
        level: "warning",
        text: `跨校學分占比 ${pct}%（超過當學期總學分 1/3）；依規定 ${ntcu} 學分跨校需搭配總計至少 ${minTotal} 學分。`,
      });
    }
    if (ntcuGrad > 0) {
      warnings.push({
        level: "info",
        text: `目前含中教大碩士班課程 ${ntcuGrad} 學分，學士／進修學士班跨修碩班課程前請確認系所核可條件。`,
      });
    }
    return {
      total,
      nchu,
      ntcu,
      nchuRequired,
      nchuElective,
      ntcuGrad,
      crossRatio,
      maxCross,
      warnings,
    };
  }

  function formatCourseTime(course, periodsMeta) {
    const intervals = expandCourseIntervals(course, periodsMeta);
    if (!intervals.length) return course.timeRaw || "時間未定";
    return intervals
      .map((iv) => {
        const dayText = DAY_LABELS[iv.day] || `週${iv.day}`;
        return `${dayText} ${iv.periodLabel} (${iv.start}–${iv.end})`;
      })
      .join(" / ");
  }

  global.TimetableMath = {
    DAY_LABELS,
    DAY_SHORT,
    toMinutes,
    fromMinutes,
    expandCourseIntervals,
    coursesConflict,
    findAllConflicts,
    findConflictsWithSelection,
    computeCreditSummary,
    formatCourseTime,
  };
})(window);
