import { ChartNoAxesCombined, School } from "lucide-react";
export const academicMenu = [
  ["/performance", "Performance", ChartNoAxesCombined, "performance"],
  ["/insights", "My performance", ChartNoAxesCombined, "insights"],
  ["/administration", "Academic office", School, "administration"],
];
export const academicHints = {
  performance: "Attendance, results and coursework by student.",
  administration: "Sessions, student imports and class promotions.",
};
