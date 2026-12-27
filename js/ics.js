/* Pure client-side RFC 5545 .ics calendar exporter (Google / Apple / Outlook Calendar) */
(function (global) {
  "use strict";

  const MathUtil = global.TimetableMath;

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function escIcs(text) {
    return String(text || "")
      .replace(/\\/g, "\\\\")
      .replace(/\r?\n/g, "\\n")
      .replace(/,/g, "\\,")
      .replace(/;/g, "\\;");
  }

  function firstDateForWeekday(startDateStr, targetDay) {
    // startDateStr = "2027-02-22" (Monday, weekday 1)
    const [y, m, d] = String(startDateStr || "2027-02-22").split("-").map(Number);
    const base = new Date(Date.UTC(y, m - 1, d));
    const baseIsoDay = base.getUTCDay() === 0 ? 7 : base.getUTCDay();
    const diff = (targetDay - baseIsoDay + 7) % 7;
    base.setUTCDate(base.getUTCDate() + diff);
    return `${base.getUTCFullYear()}${pad(base.getUTCMonth() + 1)}${pad(base.getUTCDate())}`;
  }

  function hhmmToIcs(hhmm) {
    const [h, m] = String(hhmm).split(":");
    return `${pad(Number(h))}${pad(Number(m))}00`;
  }

  function buildIcs(selectedCourses, periodsMeta, weeksCount) {
    const startDate = (periodsMeta && periodsMeta.startDate) || "2027-02-22";
    const count = Number(weeksCount) || 18;
    const now = new Date();
    const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;

    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//NCHU-NTCU-Timetable//115-2//ZH",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "X-WR-CALNAME:115-2 雙校課表",
      "X-WR-TIMEZONE:Asia/Taipei",
    ];

    for (const c of selectedCourses) {
      const ivs = MathUtil.expandCourseIntervals(c, periodsMeta);
      const schoolLabel = c.school === "nchu" ? "中興" : "中教大";
      const location = [c.campus, c.room].filter(Boolean).join(" ");
      const desc = [`${schoolLabel} · ${c.dept} (${c.code})`, `教師：${c.instructor || "待聘"}`, c.credits ? `學分：${c.credits}` : "", c.note || ""]
        .filter(Boolean)
        .join("\n");

      ivs.forEach((iv, idx) => {
        const dateToken = firstDateForWeekday(startDate, iv.day);
        const dtStart = `${dateToken}T${hhmmToIcs(iv.start)}`;
        const dtEnd = `${dateToken}T${hhmmToIcs(iv.end)}`;
        lines.push("BEGIN:VEVENT");
        lines.push(`UID:${escIcs(c.id)}-${iv.day}-${idx}@nchu-ntcu-1152`);
        lines.push(`DTSTAMP:${stamp}`);
        lines.push(`DTSTART;TZID=Asia/Taipei:${dtStart}`);
        lines.push(`DTEND;TZID=Asia/Taipei:${dtEnd}`);
        lines.push(`RRULE:FREQ=WEEKLY;COUNT=${count}`);
        lines.push(`SUMMARY:${escIcs(`[${schoolLabel}] ${c.name}`)}`);
        if (location) lines.push(`LOCATION:${escIcs(location)}`);
        lines.push(`DESCRIPTION:${escIcs(desc)}`);
        lines.push("END:VEVENT");
      });
    }

    lines.push("END:VCALENDAR");
    return lines.join("\r\n");
  }

  function downloadIcs(selectedCourses, periodsMeta) {
    const content = buildIcs(selectedCourses, periodsMeta, 18);
    const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "timetable-115-2.ics";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  global.TimetableICS = { buildIcs, downloadIcs };
})(window);
