import { useState } from "react";
import "./Profile.css";
import { Mail, Phone, Edit3 } from "lucide-react";

function Profile() {
  // Default tab set to "academic"
  const [activeTab, setActiveTab] = useState("academic");

  const details = {
    name: "sidharth",
    hindiName: "सिद्धार्थ",
    studentId: "20250012345",
    email: "sidharth@example.com",
    phone: "+91 9876543210",
    father: "xyx",
    mother: "zyz",
    dob: "01/01/2000",
    college: "Faculty of Engineering, Example University",
    course: "B.TECH.",
    specialization: "Artificial Intelligence",
    year: "3",
    branch: "Computer Science and Engineering",
    section: "CSE-A",
    classRoll: "21",
    enroll: "EXU2025010021",
    universityRoll: "2025010123",
    highschool: "92.3",
    intermediate: "88.5",
  };

  return (
    <div className="profile-page">
      {/* Header */}
      <div className="profile-header">
        <img
          src="https://via.placeholder.com/150"
          alt="Profile"
          className="profile-photo"
        />
        <h1 className="profile-name">{details.name}</h1>
        <h2 className="profile-hindi">{details.hindiName}</h2>
        <p className="profile-id">{details.studentId}</p>

        <div className="profile-contact">
          <span>
            <Mail size={18} /> {details.email}
          </span>
          <span>
            <Phone size={18} /> {details.phone}
          </span>
        </div>

        <button className="update-btn">
          <Edit3 size={16} /> Update Contact Information
        </button>
      </div>

      {/* Tabs */}
      <div className="tabs">
        <button
          className={activeTab === "personal" ? "tab active" : "tab"}
          onClick={() => setActiveTab("personal")}
        >
          Personal Info
        </button>
        <button
          className={activeTab === "academic" ? "tab active" : "tab"}
          onClick={() => setActiveTab("academic")}
        >
          Academic Info
        </button>
        <button
          className={activeTab === "performance" ? "tab active" : "tab"}
          onClick={() => setActiveTab("performance")}
        >
          Performance
        </button>
      </div>

      {/* Tab Content */}
      <div className="tab-content">
        {activeTab === "personal" && (
          <div className="info-grid">
            <div>
              <strong>Father Name :</strong> {details.father}
            </div>
            <div>
              <strong>Mother Name :</strong> {details.mother}
            </div>
            <div>
              <strong>D.O.B. :</strong> {details.dob}
            </div>
          </div>
        )}

        {activeTab === "academic" && (
          <div className="info-grid">
            <div>
              <strong>College :</strong> {details.college}
            </div>
            <div>
              <strong>Course :</strong> {details.course}
            </div>
            <div>
              <strong>Specialization :</strong> {details.specialization}
            </div>
            <div>
              <strong>Year/Sem :</strong> {details.year}
            </div>
            <div>
              <strong>Branch :</strong> {details.branch}
            </div>
            <div>
              <strong>Section :</strong> {details.section}
            </div>
            <div>
              <strong>Class Roll No :</strong> {details.classRoll}
            </div>
            <div>
              <strong>Enroll No :</strong> {details.enroll}
            </div>
            <div>
              <strong>University Roll No :</strong> {details.universityRoll}
            </div>
          </div>
        )}

        {activeTab === "performance" && (
          <div className="info-grid">
            <div>
              <strong>HighSchool % :</strong> {details.highschool}
            </div>
            <div>
              <strong>Intermediate % :</strong> {details.intermediate}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default Profile;
