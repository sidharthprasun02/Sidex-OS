import { useState } from "react";

function Transport() {
  const [routeData, setRouteData] = useState({
    name: "",
    roll: "",
    currentRoute: "ISBT → Clock Tower → University",
    newRoute: "",
    reason: "",
  });
  const [routeStatus, setRouteStatus] = useState("No Request");

  // Transport Route Change
  const handleRouteChange = (e) => {
    setRouteData({ ...routeData, [e.target.name]: e.target.value });
  };

  const handleRouteSubmit = (e) => {
    e.preventDefault();
    setRouteStatus("Pending");
    alert(
      `Route Change Requested!\nName: ${routeData.name}\nRoll: ${routeData.roll}\nCurrent Route: ${routeData.currentRoute}\nRequested Route: ${routeData.newRoute}\nReason: ${routeData.reason}`
    );
    setRouteData({
      name: "",
      roll: "",
      currentRoute: "ISBT → Clock Tower → University",
      newRoute: "",
      reason: "",
    });
  };

  return (
    <>
      <section
        className="ht-section transport"
        id="transportinfo"
        style={{ scrollMarginTop: "70px" }}
      >
        <div className="ht-container">
          <h1>Transport Details</h1>
          <div className="ht-cards-row">
            <div className="ht-card">
              <h2>Bus Allocation</h2>
              <ul>
                <li>
                  <strong>Name:</strong> Aditya Singh
                </li>
                <li>
                  <strong>Roll No:</strong> 43
                </li>
                <li>
                  <strong>Bus No:</strong> 12
                </li>
                <li>
                  <strong>Route:</strong> ISBT → Clock Tower → University
                </li>
                <li>
                  <strong>Driver:</strong> Mr. Rajesh
                </li>
                <li>
                  <strong>Driver Contact:</strong> +91 91234 56789
                </li>
                <li>
                  <strong>Conductor Contact:</strong> +91 98765 12345
                </li>
              </ul>
              <p
                className={`status ${routeStatus
                  .toLowerCase()
                  .replace(" ", "-")}`}
              >
                Route Change Status: {routeStatus}
              </p>
            </div>

            <div className="ht-card">
              <h2>Apply for Route Change</h2>
              <form onSubmit={handleRouteSubmit} className="route-form">
                <label>
                  Name
                  <input
                    type="text"
                    name="name"
                    value={routeData.name}
                    onChange={handleRouteChange}
                    required
                  />
                </label>
                <label>
                  Roll Number
                  <input
                    type="text"
                    name="roll"
                    value={routeData.roll}
                    onChange={handleRouteChange}
                    required
                  />
                </label>
                <label>
                  Current Route
                  <input
                    type="text"
                    name="currentRoute"
                    value={routeData.currentRoute}
                    readOnly
                  />
                </label>
                <label>
                  Requested New Route
                  <input
                    type="text"
                    name="newRoute"
                    value={routeData.newRoute}
                    onChange={handleRouteChange}
                    required
                  />
                </label>
                <label>
                  Reason
                  <textarea
                    name="reason"
                    value={routeData.reason}
                    onChange={handleRouteChange}
                    required
                  />
                </label>
                <button type="submit">Submit Request</button>
              </form>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

export default Transport;
