import { useState } from "react";

function Credits() {
  const [credits] = useState({
    earned: 68,
    required: 160,
  });

  const remaining = credits.required - credits.earned;
  const percentComplete = Math.round((credits.earned / credits.required) * 100);

  return (
    <>
      <section
        className="exam-section"
        id="creditprogress"
        style={{ scrollMarginTop: "80px" }}
      >
        <h2>🎓 Credit Progress</h2>
        <div className="credits-container">
          <div className="credit-stats">
            <p>
              <strong>Credits Earned:</strong> {credits.earned}
            </p>
            <p>
              <strong>Credits Required:</strong> {credits.required}
            </p>
            <p>
              <strong>Credits Remaining:</strong> {remaining}
            </p>
          </div>
          <div className="progress-ring">
            <svg className="ring" width="120" height="120">
              <circle
                className="ring-bg"
                cx="60"
                cy="60"
                r="50"
                strokeWidth="12"
              />
              <circle
                className="ring-progress"
                cx="60"
                cy="60"
                r="50"
                strokeWidth="12"
                strokeDasharray={2 * Math.PI * 50}
                strokeDashoffset={
                  2 * Math.PI * 50 * (1 - percentComplete / 100)
                }
              />
            </svg>
            <span className="progress-label">{percentComplete}%</span>
          </div>
        </div>
      </section>
    </>
  );
}

export default Credits;
