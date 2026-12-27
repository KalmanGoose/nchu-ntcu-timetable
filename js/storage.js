/* Local-only storage helpers (never sends any data to a server) */
(function (global) {
  "use strict";

  const STORAGE_KEY = "nchu_ntcu_timetable_1152_v1";

  function defaultState() {
    return {
      version: 2,
      selectedIds: [],
      checkedRequired: {},
      courseNotes: {}, // courseId -> { sweet: "", workload: "", note: "" }
      manualCredits: {
        genEd: "",
        deptElective: "",
        external: "",
        pe: "",
      },
      theme: "auto", // auto | light | dark
      palette: "botanical", // botanical | ocean | sunset | minimal
      lang: "zh", // zh | en
      algorithm: "beam", // beam | csp | greedy
      viewMode: "week", // week (default) | day
      activeDay: 1,
      migratedWeekDefault: true,
    };
  }

  function loadState() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      const base = defaultState();
      const merged = {
        ...base,
        ...parsed,
        selectedIds: Array.isArray(parsed.selectedIds) ? parsed.selectedIds : [],
        checkedRequired:
          parsed.checkedRequired && typeof parsed.checkedRequired === "object"
            ? parsed.checkedRequired
            : {},
        courseNotes:
          parsed.courseNotes && typeof parsed.courseNotes === "object"
            ? parsed.courseNotes
            : {},
        manualCredits: {
          ...base.manualCredits,
          ...(parsed.manualCredits || {}),
        },
      };
      // One-time migration so returning users immediately get the new "整週" default
      if (!parsed.migratedWeekDefault) {
        merged.viewMode = "week";
        merged.migratedWeekDefault = true;
      }
      return merged;
    } catch {
      return defaultState();
    }
  }

  function saveState(state) {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch {
      return false;
    }
  }

  function exportJson(state) {
    const payload = {
      app: "nchu-ntcu-timetable",
      semester: "115-2",
      exportedAt: new Date().toISOString(),
      selectedIds: state.selectedIds,
      checkedRequired: state.checkedRequired,
      courseNotes: state.courseNotes,
      manualCredits: state.manualCredits,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "timetable-115-2-backup.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function parseImportJson(text, validCourseIds) {
    const parsed = JSON.parse(text);
    if (!parsed || !Array.isArray(parsed.selectedIds)) {
      throw new Error("檔案格式不符：找不到 selectedIds 陣列。");
    }
    const filteredIds = parsed.selectedIds.filter((id) => validCourseIds.has(id));
    return {
      selectedIds: Array.from(new Set(filteredIds)),
      droppedCount: parsed.selectedIds.length - filteredIds.length,
      checkedRequired:
        parsed.checkedRequired && typeof parsed.checkedRequired === "object"
          ? parsed.checkedRequired
          : {},
      courseNotes:
        parsed.courseNotes && typeof parsed.courseNotes === "object"
          ? parsed.courseNotes
          : null,
      manualCredits:
        parsed.manualCredits && typeof parsed.manualCredits === "object"
          ? parsed.manualCredits
          : null,
    };
  }

  global.TimetableStorage = {
    defaultState,
    loadState,
    saveState,
    exportJson,
    parseImportJson,
  };
})(window);
