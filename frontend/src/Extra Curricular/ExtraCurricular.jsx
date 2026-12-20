import { useEffect } from "react";
import "./ExtraCurricular.css";

import Clubs from "./Clubs";
import Sports from "./Sports";
import Events from "./Events";
import NCC from "./NCC";

function ExtraCurricular() {
  useEffect(() => {
    const sections = document.querySelectorAll(".section");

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
    <div className="extra-page">
      <Clubs />
      <Sports />
      <Events />
      <NCC />
    </div>
  );
}

export default ExtraCurricular;
