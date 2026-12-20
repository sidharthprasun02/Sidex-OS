import "./Hero.css";

function Hero() {
  return (
    <>
      <div className="top-blocks">
        <div className="top-row">
          <div className="block block-courses">
            <div className="block-content">
              <div className="block-icon">📘</div>
              <div className="block-text">
                <h3>Notification</h3>
                <p></p>
              </div>
            </div>
          </div>

          <div className="block block-schedule">
            <div className="block-content">
              <div className="block-icon">📅</div>
              <div className="block-text">
                <h3>Notice</h3>
                <p></p>
              </div>
            </div>
          </div>
        </div>

        <div className="bottom-row">
          <div className="block block-assignments">
            <div className="block-content">
              <div className="block-icon">📝</div>
              <div className="block-text">
                <h3>Events</h3>
                <p></p>
              </div>
            </div>
          </div>

          <div className="block block-attendance">
            <div className="block-content">
              <div className="block-icon">📊</div>
              <div className="block-text">
                <h3>Dashboard</h3>
                <p>Attendance summary & details</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

export default Hero;
