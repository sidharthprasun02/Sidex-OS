import React, { useState } from "react";
import "./Assignment.css";

const Assignment = () => {
  const [assignments, setAssignments] = useState([
    {
      id: 1,
      topic: "Linear Algebra and Matrix Operations",
      facultyName: "Dr. Priya Sharma",
      uploadDate: "2024-01-15",
      dueDate: "2024-01-25",
      maxMarks: 100,
      subject: "Mathematics",
      status: "pending",
      submitted: false,
      fileName: "math_assignment_1.pdf",
    },
    {
      id: 2,
      topic: "Thermodynamics and Heat Transfer",
      facultyName: "Prof. Rajesh Kumar",
      uploadDate: "2024-01-18",
      dueDate: "2024-01-28",
      maxMarks: 75,
      subject: "Physics",
      status: "submitted",
      submitted: true,
      fileName: "physics_assignment_2.pdf",
    },
    {
      id: 3,
      topic: "Organic Chemistry Reactions",
      facultyName: "Dr. Anita Singh",
      uploadDate: "2024-01-20",
      dueDate: "2024-01-30",
      maxMarks: 80,
      subject: "Chemistry",
      status: "pending",
      submitted: false,
      fileName: "chemistry_assignment_3.pdf",
    },
    {
      id: 4,
      topic: "Cell Biology and Genetics",
      facultyName: "Prof. Suresh Patel",
      uploadDate: "2024-01-22",
      dueDate: "2024-02-01",
      maxMarks: 90,
      subject: "Biology",
      status: "pending",
      submitted: false,
      fileName: "biology_assignment_4.pdf",
    },
  ]);

  const [selectedFile, setSelectedFile] = useState(null);
  const [uploadingId, setUploadingId] = useState(null);

  const handleFileSelect = (event, assignmentId) => {
    const file = event.target.files[0];
    if (file) {
      setSelectedFile({ file, assignmentId });
    }
  };

  const handleSubmit = (assignmentId) => {
    if (selectedFile && selectedFile.assignmentId === assignmentId) {
      setUploadingId(assignmentId);

      // Simulate upload process
      setTimeout(() => {
        setAssignments((prev) =>
          prev.map((assignment) =>
            assignment.id === assignmentId
              ? { ...assignment, status: "submitted", submitted: true }
              : assignment
          )
        );
        setSelectedFile(null);
        setUploadingId(null);
      }, 2000);
    }
  };

  const handleDownload = (fileName) => {
    // Simulate download
    console.log(`Downloading: ${fileName}`);
  };

  const getStatusColor = (status) => {
    switch (status) {
      case "submitted":
        return "status-submitted";
      case "pending":
        return "status-pending";
      case "overdue":
        return "status-overdue";
      default:
        return "status-pending";
    }
  };

  const getDaysRemaining = (dueDate) => {
    const today = new Date();
    const due = new Date(dueDate);
    const diffTime = due - today;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays;
  };

  return (
    <section id="assignments" style={{ scrollMarginTop: "80px" }}>
      <div className="assignment-container">
        {/* Header */}
        <div className="assignment-header">
          <h1 className="assignment-title">Assignments</h1>
          <p className="assignment-subtitle">
            Manage your academic assignments
          </p>
        </div>

        {/* Stats Cards */}
        <div className="stats-container">
          <div className="stat-card stat-total">
            <div className="stat-content">
              <div className="stat-number">{assignments.length}</div>
              <div className="stat-label">Total Assignments</div>
            </div>
            <div className="stat-icon">📝</div>
          </div>

          <div className="stat-card stat-pending">
            <div className="stat-content">
              <div className="stat-number">
                {assignments.filter((a) => !a.submitted).length}
              </div>
              <div className="stat-label">Pending</div>
            </div>
            <div className="stat-icon">⏰</div>
          </div>

          <div className="stat-card stat-completed">
            <div className="stat-content">
              <div className="stat-number">
                {assignments.filter((a) => a.submitted).length}
              </div>
              <div className="stat-label">Completed</div>
            </div>
            <div className="stat-icon">✅</div>
          </div>
        </div>

        {/* Assignment Cards */}
        <div className="assignments-grid">
          {assignments.map((assignment) => (
            <div key={assignment.id} className="assignment-card">
              <div className="assignment-card-header">
                <div className="assignment-subject">{assignment.subject}</div>
                <div
                  className={`assignment-status ${getStatusColor(
                    assignment.status
                  )}`}
                >
                  {assignment.status.charAt(0).toUpperCase() +
                    assignment.status.slice(1)}
                </div>
              </div>

              <div className="assignment-card-body">
                <h3 className="assignment-topic">{assignment.topic}</h3>

                <div className="assignment-info">
                  <div className="info-row">
                    <span className="info-label">Faculty:</span>
                    <span className="info-value">{assignment.facultyName}</span>
                  </div>

                  <div className="info-row">
                    <span className="info-label">Upload Date:</span>
                    <span className="info-value">
                      {new Date(assignment.uploadDate).toLocaleDateString()}
                    </span>
                  </div>

                  <div className="info-row">
                    <span className="info-label">Due Date:</span>
                    <span className="info-value">
                      {new Date(assignment.dueDate).toLocaleDateString()}
                      {getDaysRemaining(assignment.dueDate) >= 0 && (
                        <span className="days-remaining">
                          ({getDaysRemaining(assignment.dueDate)} days left)
                        </span>
                      )}
                    </span>
                  </div>

                  <div className="info-row">
                    <span className="info-label">Max Marks:</span>
                    <span className="info-value marks">
                      {assignment.maxMarks}
                    </span>
                  </div>
                </div>
              </div>

              <div className="assignment-card-footer">
                <div className="assignment-actions">
                  <button
                    className="action-btn download-btn"
                    onClick={() => handleDownload(assignment.fileName)}
                  >
                    <span className="btn-icon">⬇️</span>
                    Download
                  </button>

                  {!assignment.submitted && (
                    <>
                      <div className="upload-section">
                        <input
                          type="file"
                          id={`file-${assignment.id}`}
                          className="file-input"
                          onChange={(e) => handleFileSelect(e, assignment.id)}
                          accept=".pdf,.doc,.docx,.txt"
                        />
                        <label
                          htmlFor={`file-${assignment.id}`}
                          className="action-btn upload-btn"
                        >
                          <span className="btn-icon">📤</span>
                          Upload
                        </label>
                      </div>

                      <button
                        className={`action-btn submit-btn ${
                          selectedFile?.assignmentId === assignment.id
                            ? "active"
                            : "disabled"
                        }`}
                        onClick={() => handleSubmit(assignment.id)}
                        disabled={
                          !selectedFile ||
                          selectedFile.assignmentId !== assignment.id ||
                          uploadingId === assignment.id
                        }
                      >
                        {uploadingId === assignment.id ? (
                          <>
                            <span className="btn-icon spinner">⟳</span>
                            Submitting...
                          </>
                        ) : (
                          <>
                            <span className="btn-icon">✉️</span>
                            Submit
                          </>
                        )}
                      </button>
                    </>
                  )}

                  {assignment.submitted && (
                    <div className="submitted-badge">
                      <span className="btn-icon">✅</span>
                      Submitted
                    </div>
                  )}
                </div>

                {selectedFile?.assignmentId === assignment.id && (
                  <div className="selected-file">
                    <span className="file-icon">📎</span>
                    <span className="file-name">{selectedFile.file.name}</span>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default Assignment;
