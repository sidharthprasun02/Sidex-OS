import { useState } from "react";

function DemandLetter() {
  const [demandStatus, setDemandStatus] = useState("No Request");

  const handleDemandSubmit = (e) => {
    e.preventDefault();
    setDemandStatus("Pending");
  };

  return (
    <>
      <section
        className="fees-section demand"
        id="demandletter"
        style={{ scrollMarginTop: "75px" }}
      >
        <div className="fees-container">
          <h1>📄 Demand Letter Application</h1>
          <div className="fees-card wide">
            <h2>Generate Demand Letter</h2>
            <form className="demand-form" onSubmit={handleDemandSubmit}>
              <label>
                Name
                <input type="text" value="Aditya Singh" readOnly />
              </label>

              <label>
                Roll Number
                <input type="text" value="43" readOnly />
              </label>

              <label>
                Semester
                <select required>
                  <option value="">-- Select Semester --</option>
                  <option value="1">1st Semester</option>
                  <option value="2">2nd Semester</option>
                  <option value="3">3rd Semester</option>
                  <option value="4">4th Semester</option>
                  <option value="5">5th Semester</option>
                  <option value="6">6th Semester</option>
                  <option value="7">7th Semester</option>
                  <option value="8">8th Semester</option>
                </select>
              </label>

              <label>
                Type of Demand Letter
                <select required>
                  <option value="">-- Select Type --</option>
                  <option value="fee-receipt">Fee Receipt</option>
                  <option value="hostel-fee">Hostel Fee</option>
                  <option value="transport-fee">Transport Fee</option>
                  <option value="other">Other</option>
                </select>
              </label>

              <button type="submit">Submit Request</button>
            </form>
            <p className={`status ${demandStatus.toLowerCase()}`}>
              Status: {demandStatus}
            </p>
          </div>
        </div>
      </section>
    </>
  );
}

export default DemandLetter;
