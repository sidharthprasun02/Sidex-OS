import { useEffect } from "react";
import "./HostelTransport.css";

import Hostel from "./Hostel";
import Transport from "./Transport";

function HostelTransport() {
  useEffect(() => {
    const sections = document.querySelectorAll(".ht-section");
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("visible");
          }
        });
      },
      { threshold: 0.2 }
    );

    sections.forEach((sec) => observer.observe(sec));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="ht-page">
      <Hostel />
      <Transport />
    </div>
  );
}

export default HostelTransport;
