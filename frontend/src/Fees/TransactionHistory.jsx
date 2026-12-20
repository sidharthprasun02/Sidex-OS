import { useState } from "react";

function TransactionHistory() {
  const [history] = useState([
    { date: "01-Jan-2025", amount: 50000, mode: "Online", receipt: "#123" },
    { date: "15-Mar-2025", amount: 25000, mode: "UPI", receipt: "#124" },
    {
      date: "01-Jun-2025",
      amount: 25000,
      mode: "Net Banking",
      receipt: "#125",
    },
  ]);

  // Mock download function
  const handleDownload = (receiptId) => {
    alert(`Downloading receipt ${receiptId}...`);
    // Here you can trigger actual file download logic
  };

  return (
    <>
      <section
        className="fees-section history"
        id="transactionhistory"
        style={{ scrollMarginTop: "70px" }}
      >
        <div className="fees-container">
          <h1>📑 Transaction History</h1>
          <div className="fees-card wide">
            <table className="history-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Amount</th>
                  <th>Mode</th>
                  <th>Receipt</th>
                  <th>Fee Receipt</th>
                </tr>
              </thead>
              <tbody>
                {history.map((item, index) => (
                  <tr key={index}>
                    <td>{item.date}</td>
                    <td>₹{item.amount}</td>
                    <td>{item.mode}</td>
                    <td>{item.receipt}</td>
                    <td>
                      <button
                        className="download-btn"
                        onClick={() => handleDownload(item.receipt)}
                      >
                        Download
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </>
  );
}

export default TransactionHistory;
