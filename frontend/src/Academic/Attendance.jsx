import React from "react";
import "./Attendance.css";

const Attendance = () => {
  const attendanceData = [
    {
      subject: "FULL STACK DEVELOPMENT",
      code: "TCS-300",
      faculty: "ARUN KUDIYAL",
      totalLecture: 13,
      totalPresent: 7,
      percentage: "53.8%",
    },
    {
      subject: "COMPUTER NETWORKS",
      code: "TCS-301",
      faculty: "ANKIT CHAMOLI",
      totalLecture: 18,
      totalPresent: 8,
      percentage: "44.4%",
    },
    {
      subject: "VISUAL PROGRAMMING AND .NET TECHNOLOGIES",
      code: "TCS-302",
      faculty: "ANURADHA BRIJWAL",
      totalLecture: 15,
      totalPresent: 7,
      percentage: "46.7%",
    },
    {
      subject: "FUNDAMENTAL OF MACHINE LEARNING",
      code: "TCS-303",
      faculty: "NEETU SINGH",
      totalLecture: 18,
      totalPresent: 10,
      percentage: "55.6%",
    },
  ];

  return (
    <div
      className="attendance-container"
      id="attendance"
      style={{ scrollMarginTop: "80px" }}
    >
      <h2 className="attendance-title">📊 Attendance Report</h2>

      <p className="attendance-summary">
        Your Attendance % from <span>01/08/2025</span> to{" "}
        <span>11/09/2025</span> is <span className="highlight">45.8%</span>
      </p>

      <div className="table-wrapper">
        <table className="attendance-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Subject (Code)</th>
              <th>Faculty</th>
              <th>Total Lecture</th>
              <th>Total Present</th>
              <th>Percentage</th>
            </tr>
          </thead>
          <tbody>
            {attendanceData.map((row, index) => (
              <tr key={index}>
                <td>{index + 1}</td>
                <td>
                  <strong>{row.subject}</strong> <br />
                  <span className="subject-code">{row.code}</span>
                </td>
                <td>{row.faculty}</td>
                <td>{row.totalLecture}</td>
                <td>{row.totalPresent}</td>
                <td>
                  <span
                    className={`status ${
                      parseFloat(row.percentage) >= 75
                        ? "good"
                        : parseFloat(row.percentage) >= 50
                        ? "average"
                        : "low"
                    }`}
                  >
                    {row.percentage}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="action-buttons">
        <button className="btn btn-blue">Attendance Detail</button>
        <button className="btn btn-red">Unit Detail</button>
      </div>
    </div>
  );
};

export default Attendance;
