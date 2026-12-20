import { useState } from "react";

function Hostel() {
  const [leaveData, setLeaveData] = useState({
    name: "",
    roll: "",
    reason: "",
    fromDate: "",
    toDate: "",
  });
  const [leaveStatus, setLeaveStatus] = useState("No Application");

  // Hostel Leave
  const handleLeaveChange = (e) => {
    setLeaveData({ ...leaveData, [e.target.name]: e.target.value });
  };

  const handleLeaveSubmit = (e) => {
    e.preventDefault();
    setLeaveStatus("Pending");
    alert(
      `Leave Applied!\nName: ${leaveData.name}\nRoll: ${leaveData.roll}\nReason: ${leaveData.reason}\nFrom: ${leaveData.fromDate}\nTo: ${leaveData.toDate}`
    );
    setLeaveData({ name: "", roll: "", reason: "", fromDate: "", toDate: "" });
  };

  return (
    <>
      <section
        className="ht-section hostel"
        id="hostelinfo"
        style={{ scrollMarginTop: "70px" }}
      >
        <div className="ht-container">
          <h1>Hostel Details</h1>
          <div className="ht-cards-row">
            <div className="ht-card">
              <h2>Student Information</h2>
              <ul>
                <li>
                  <strong>Name:</strong> Aditya Singh
                </li>
                <li>
                  <strong>Roll No:</strong> 43
                </li>
                <li>
                  <strong>Block:</strong> C
                </li>
                <li>
                  <strong>Room No:</strong> 106
                </li>
                <li>
                  <strong>Hostel Warden:</strong> Mr. Sharma
                </li>
                <li>
                  <strong>Contact:</strong> +91 98765 43210
                </li>
              </ul>
              <p
                className={`status ${leaveStatus
                  .toLowerCase()
                  .replace(" ", "-")}`}
              >
                Leave Status: {leaveStatus}
              </p>
            </div>

            <div className="ht-card">
              <h2>Apply for Leave</h2>
              <form onSubmit={handleLeaveSubmit} className="leave-form">
                <label>
                  Name
                  <input
                    type="text"
                    name="name"
                    value={leaveData.name}
                    onChange={handleLeaveChange}
                    required
                  />
                </label>
                <label>
                  Roll Number
                  <input
                    type="text"
                    name="roll"
                    value={leaveData.roll}
                    onChange={handleLeaveChange}
                    required
                  />
                </label>
                <label>
                  Reason
                  <textarea
                    name="reason"
                    value={leaveData.reason}
                    onChange={handleLeaveChange}
                    required
                  />
                </label>
                <div className="date-fields">
                  <label>
                    From
                    <input
                      type="date"
                      name="fromDate"
                      value={leaveData.fromDate}
                      onChange={handleLeaveChange}
                      required
                    />
                  </label>
                  <label>
                    To
                    <input
                      type="date"
                      name="toDate"
                      value={leaveData.toDate}
                      onChange={handleLeaveChange}
                      required
                    />
                  </label>
                </div>
                <button type="submit">Submit Application</button>
              </form>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

export default Hostel;
