import { useState } from "react";
import { Link } from "react-router-dom";
import { HashLink } from "react-router-hash-link";
import { useContext } from "react";
import { AuthContext } from "./Context/session";

import "./Navbar.css";

function Navbar() {
  const { logout } = useContext(AuthContext);

  const [openMenu, setOpenMenu] = useState(null);

  const menus = [
    {
      name: "Academic",
      submenu: [
        { label: "Time Table", icon: "/assets/Timetable.svg" },
        { label: "Attendance", icon: "/assets/Attendance.svg" },
        { label: "Assignments", icon: "/assets/Assignments.svg" },
        { label: "Syllabus", icon: "/assets/Syllabus.svg" },
      ],
    },
    {
      name: "Fees",
      submenu: [
        { label: "Fees Dashboard", icon: "/assets/FeeDashboard.svg" },
        { label: "Demand Letter", icon: "/assets/DemandLetter.svg" },
        {
          label: "Transaction History",
          icon: "/assets/TransactionHistory.svg",
        },
      ],
    },
    {
      name: "Library",
    },
    {
      name: "Exam",
      submenu: [
        { label: "Semester Results", icon: "/assets/SemesterResults.svg" },
        { label: "Credit Progress", icon: "/assets/CreditProgress.svg" },
        { label: "Admit Card", icon: "/assets/AdmitCard.svg" },
        { label: "Exam Apply", icon: "/assets/ExamApply.svg" },
      ],
    },
    {
      name: "Extra Curricular",
      submenu: [
        { label: "Clubs", icon: "/assets/Clubs.svg" },
        { label: "Sports", icon: "/assets/Sports.svg" },
        { label: "Events", icon: "/assets/Events.svg" },
        { label: "NCC", icon: "/assets/NCC.svg" },
      ],
    },
    {
      name: "Hostel & Transport",
      submenu: [
        { label: "Hostel Info", icon: "/assets/Hostel.svg" },
        { label: "Transport Info", icon: "/assets/Transport.svg" },
      ],
    },
  ];

  return (
    <nav className="navbar navbar-expand-lg navbar-light bg-light sticky-top shadow-sm px-5 py-3">
      <Link className="navbar-brand fw-bold text-primary" to="/">
        <img src="/assets/Logo.png" height={100} width={125} />
      </Link>
      <div className="collapse navbar-collapse justify-content-end">
        <ul className="navbar-nav">
          {menus.map((menu, idx) => (
            <li
              key={idx}
              className={`nav-item dropdown ${
                openMenu === menu.name ? "show" : ""
              }`}
              onMouseEnter={() => setOpenMenu(menu.name)}
              onMouseLeave={() => setOpenMenu(null)}
              style={{ marginRight: "1rem" }}
            >
              <Link
                className="nav-link"
                to={`/${menu.name.replace(/\s+/g, "").toLowerCase()}`}
                id={`navbarDropdown${idx}`}
              >
                {menu.name}
              </Link>
              {menu.submenu && (
                <div
                  className={`dropdown-menu ${
                    openMenu === menu.name ? "show" : ""
                  }`}
                  aria-labelledby={`navbarDropdown${idx}`}
                >
                  {menu.submenu.map((item, i) => (
                    <HashLink
                      key={i}
                      className="dropdown-item d-flex align-items-center"
                      smooth
                      to={`/${menu.name
                        .replace(/\s+/g, "")
                        .toLowerCase()}#${item.label
                        .replace(/\s+/g, "")
                        .toLowerCase()}`}
                    >
                      {item.icon && (
                        <img
                          src={item.icon}
                          alt={item.label}
                          style={{ width: "18px", marginRight: "8px" }}
                        />
                      )}
                      {item.label}
                    </HashLink>
                  ))}
                </div>
              )}
            </li>
          ))}
          <ul class="navbar-nav">
            <li class="nav-item dropdown profile">
              <a href="#" class="nav-link">
                <i class="fa-solid fa-user"></i>
              </a>
              <ul class="dropdown-menu">
                <li>
                  <Link class="dropdown-item" to="/profile">
                    <img src="/assets/Profile.svg" /> &nbsp;My Profile
                  </Link>
                </li>
                <li>
                  <Link class="dropdown-item" to="/#">
                    <img src="/assets/ChangePassword.svg" /> &nbsp;Change
                    Password
                  </Link>
                </li>
                <li>
                  <Link class="dropdown-item" onClick={logout} to="/#">
                    <img src="/assets/Logout.svg" /> &nbsp;Logout
                  </Link>
                </li>
              </ul>
            </li>
          </ul>
        </ul>
      </div>
    </nav>
  );
}

export default Navbar;
