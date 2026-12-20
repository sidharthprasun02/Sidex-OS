import { useState } from "react";

function Results() {
  const [results] = useState([
    { semester: "Semester 1 (2024)", gpa: "8.4", file: "/results/sem1.pdf" },
    { semester: "Semester 2 (2025)", gpa: "8.7", file: "/results/sem2.pdf" },
    { semester: "Semester 3 (2025)", gpa: "8.9", file: "/results/sem3.pdf" },
  ]);

  return (
    <>
      <section
        className="exam-section"
        id="semesterresults"
        style={{ scrollMarginTop: "80px" }}
      >
        <h2>📊 Semester Results</h2>

        {/* Current Result */}
        <div className="current-result">
          <h3>Semester 4 (2026)</h3>
          <p>
            <strong>GPA:</strong> 9.1
          </p>
          <button className="download-btn">⬇ Download Current Result</button>
        </div>

        {/* Past Results */}
        <div className="past-results">
          <h3>Past Results</h3>
          <ul className="results-list">
            {results.map((res, index) => (
              <li key={index} className="result-item">
                <span>
                  {res.semester} — GPA: {res.gpa}
                </span>
                <a href={res.file} download className="small-download">
                  ⬇
                </a>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}

export default Results;
