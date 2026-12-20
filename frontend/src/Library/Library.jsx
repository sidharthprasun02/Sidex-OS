// Library.js
import { useState } from "react";
import "./Library.css";

function Library() {
  const [activeSection, setActiveSection] = useState("account");
  const [searchQuery, setSearchQuery] = useState("");

  // Account books (dummy data)
  const books = [
    { title: "Data Structures in C", issue: "01-Aug-2025", return: "01-Sep-2025", fine: "₹0" },
    { title: "Introduction to Algorithms", issue: "15-Jul-2025", return: "15-Aug-2025", fine: "₹50" },
    { title: "Computer Networks", issue: "05-Sep-2025", return: "05-Oct-2025", fine: "₹0" },
  ];

  // E-Library books (dummy data)
  const ebooks = [
    { title: "Operating System Concepts", author: "Abraham Silberschatz", link: "#" },
    { title: "Database System Concepts", author: "Henry Korth", link: "#" },
    { title: "Artificial Intelligence: A Modern Approach", author: "Stuart Russell", link: "#" },
    { title: "Clean Code", author: "Robert C. Martin", link: "#" },
  ];

  // Filter ebooks by search
  const filteredEbooks = ebooks.filter((ebook) =>
    ebook.title.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="library-page">
      {/* Navigation Tabs */}
      <div className="library-tabs">
        <button
          className={activeSection === "account" ? "active" : ""}
          onClick={() => setActiveSection("account")}
        >
          📚 Library Account
        </button>
        <button
          className={activeSection === "e-library" ? "active" : ""}
          onClick={() => setActiveSection("e-library")}
        >
          🌐 E-Library
        </button>
      </div>

      {/* Account Section */}
      {activeSection === "account" && (
        <section className="library-section fade-in">
          <h2>📚 Library Account</h2>
          <div className="account-details">
            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Book Title</th>
                    <th scope="col">Issue Date</th>
                    <th scope="col">Return Date</th>
                    <th scope="col">Fine</th>
                  </tr>
                </thead>
                <tbody>
                  {books.map((book, index) => (
                    <tr key={index}>
                      <td>{book.title}</td>
                      <td>{book.issue}</td>
                      <td>{book.return}</td>
                      <td>{book.fine}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* E-Library Section */}
      {activeSection === "e-library" && (
        <section className="library-section fade-in">
          <h2>🌐 E-Library</h2>

          {/* Search Bar */}
          <input
            type="text"
            className="search-bar"
            placeholder="🔍 Search e-books..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />

          {/* Ebook Cards */}
          <div className="ebook-list">
            {filteredEbooks.length > 0 ? (
              filteredEbooks.map((ebook, index) => (
                <div className="ebook-card" key={index}>
                  <h3>{ebook.title}</h3>
                  <p>Author: {ebook.author}</p>
                  <button onClick={() => window.open(ebook.link, "_blank")}>
                    Read Online
                  </button>
                </div>
              ))
            ) : (
              <p className="no-results">No books found</p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

export default Library;