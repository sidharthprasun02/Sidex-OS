import { useAuth } from "../../hooks/useAuth";
import Oversight from "./Oversight";
import Corrections from "./Corrections";
import Register from "./Register";
import Timetable from "./Timetable";
import Results from "./Results";
import "./teaching.css";
export default function Teaching({ kind }) {
  const { user } = useAuth();
  const student = user.role === "student";
  return (
    <section className="directory teaching">
      <h1>
        {kind === "attendance"
          ? "Attendance"
          : kind === "marks"
            ? student
              ? "My results"
              : "Marks"
            : "Timetable"}
      </h1>
      {kind === "attendance" && ["faculty", "admin"].includes(user.role) && <Oversight />}
      {kind === "attendance" && student && <Corrections />}
      {kind === "timetable" ? (
        <Timetable />
      ) : student ? (
        <Results attendance={kind === "attendance"} />
      ) : (
        <Register kind={kind} />
      )}
    </section>
  );
}
