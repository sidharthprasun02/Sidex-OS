import React, { useState } from "react";
import "./Syllabus.css";

const Syllabus = () => {
  const [session, setSession] = useState("2025/26");
  const [semester, setSemester] = useState("5");

  const syllabusData = [
    {
      session: "2025/26",
      course: "B.Tech.",
      branch: "CSE",
      semester: "5",
      subject: "Visual Programming and .NET Technologies",
      code: "TCS-302",
    },
    {
      session: "2025/26",
      course: "B.Tech.",
      branch: "CSE",
      semester: "5",
      subject: "R Programming Lab",
      code: "PCS-311",
    },
    {
      session: "2025/26",
      course: "B.Tech.",
      branch: "CSE",
      semester: "5",
      subject: "Computer Networks",
      code: "TCS-301",
    },
    {
      session: "2025/26",
      course: "B.Tech.",
      branch: "CSE",
      semester: "5",
      subject: "IT System Security",
      code: "TCS-315",
    },
    {
      session: "2025/26",
      course: "B.Tech.",
      branch: "CSE",
      semester: "5",
      subject: "Ethical Hacking Fundamentals & Penetration Testing",
      code: "TCS-316",
    },
    {
      session: "2025/26",
      course: "B.Tech.",
      branch: "CSE",
      semester: "5",
      subject: "Fundamentals of Machine Learning",
      code: "TCS-303",
    },
    {
      session: "2025/26",
      course: "B.Tech.",
      branch: "CSE",
      semester: "5",
      subject: "Computer Network Lab",
      code: "PCS-302",
    },
    {
      session: "2025/26",
      course: "B.Tech.",
      branch: "CSE",
      semester: "5",
      subject: "Introduction of Soft Computing",
      code: "TCS-312",
    },
  ];

  return (
    <div
      className="syllabus-container"
      id="syllabus"
      style={{ scrollMarginTop: "80px" }}
    >
      <h2 className="title">📘 Syllabus for the Semester</h2>

      {/* Filters */}
      <div className="filters">
        <div className="filter-item">
          <label>Session</label>
          <select value={session} onChange={(e) => setSession(e.target.value)}>
            <option>2025/26</option>
            <option>2024/25</option>
          </select>
        </div>

        <div className="filter-item">
          <label>Year/Sem</label>
          <select
            value={semester}
            onChange={(e) => setSemester(e.target.value)}
          >
            <option>5</option>
            <option>6</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="table-wrapper">
        <table className="syllabus-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Session</th>
              <th>Course</th>
              <th>Branch</th>
              <th>Semester</th>
              <th>Subject</th>
            </tr>
          </thead>
          <tbody>
            {syllabusData.map((item, index) => (
              <tr key={index}>
                <td>{index + 1}</td>
                <td>{item.session}</td>
                <td>{item.course}</td>
                <td>{item.branch}</td>
                <td>{item.semester}</td>
                <td>
                  {item.subject} <span className="code">({item.code})</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default Syllabus;
