import { useEffect, useState } from "react";
import { ClipboardCheck, CalendarDays, GraduationCap } from "lucide-react";
import { api, message } from "../../api/http";

export const teachingMenu = [
  ["/attendance", "Attendance", ClipboardCheck, "attendance"],
  ["/marks", "Marks & results", GraduationCap, "marks"],
  ["/timetable", "Timetable", CalendarDays, "timetable"],
];
export const hints = {
  attendance: "Class registers and attendance history.",
  marks: "Internal and external scores and results.",
  timetable: "Weekly classes, teachers and rooms.",
};
export const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const today = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);
export function useList(path, initial) {
  const [params, set] = useState({ page: 1, size: 20, q: "", order: "asc", ...initial });
  const [result, receive] = useState({});
  const [revision, refresh] = useState(0);
  const key = JSON.stringify([path, params, revision]);
  const change = (patch) => set((prev) => ({ ...prev, page: 1, ...patch }));
  const reload = () => refresh((n) => n + 1);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const {
          data: { data },
        } = await api.get(path, { params, signal: controller.signal });
        if (controller.signal.aborted) return;
        if (!data.items.length && params.page > 1) {
          set((prev) => ({ ...prev, page: 1 }));
          return;
        }
        receive({ data, key });
      } catch (e) {
        if (!controller.signal.aborted)
          receive({ error: message(e), status: e.response?.status, key });
      }
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [path, params, key]);
  return { path, params, change, reload, ...(result.key === key ? result : {}) };
}
