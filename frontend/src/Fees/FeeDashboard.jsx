function FeeDashboard() {
  return (
    <>
      <section
        className="fees-section dashboard"
        id="feesdashboard"
        style={{ scrollMarginTop: "70px" }}
      >
        <div className="fees-container">
          <h1>💳 Fee Dashboard</h1>
          <div className="fees-cards-row">
            <div className="fees-card highlight-card">
              <h2>Current Status</h2>
              <table>
                <tbody>
                  <tr>
                    <td>
                      <strong>Total Fee</strong>
                    </td>
                    <td>₹1,50,000</td>
                  </tr>
                  <tr>
                    <td>
                      <strong>Paid</strong>
                    </td>
                    <td>₹1,00,000</td>
                  </tr>
                  <tr>
                    <td>
                      <strong>Remaining</strong>
                    </td>
                    <td className="highlight">₹50,000</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="fees-card">
              <h2>Fee Breakdown</h2>
              <ul>
                <li>Tuition Fee: ₹1,20,000</li>
                <li>Hostel Fee: ₹20,000</li>
                <li>Examination Fee: ₹10,000</li>
              </ul>
              <button>Proceed to Payment</button>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

export default FeeDashboard;
