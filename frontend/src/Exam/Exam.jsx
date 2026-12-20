import "./Exam.css";

import ExamApply from "./ExamApply";
import AdmitCard from "./AdmitCard";
import Results from "./Results";
import Credits from "./Credits";

function Exam() {
  return (
    <div className="exam-page">
      <Results />
      <Credits />
      <AdmitCard />
      <ExamApply />
    </div>
  );
}

export default Exam;
