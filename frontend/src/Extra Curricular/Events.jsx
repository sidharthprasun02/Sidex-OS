function Events() {
  return (
    <>
      <section
        className="section events"
        id="events"
        style={{ scrollMarginTop: "70px" }}
      >
        <h1>Events</h1>
        <p>A vibrant calendar of fests, workshops, and cultural activities.</p>
        <div className="cards">
          <div className="card">
            <h2>Tech Fest</h2>
            <p>Robotics, coding challenges, and project exhibitions.</p>
          </div>
          <div className="card">
            <h2>Cultural Fest</h2>
            <p>Music, fashion shows, theatre, and dance battles.</p>
          </div>
          <div className="card">
            <h2>Workshops</h2>
            <p>Skill-building sessions led by industry experts.</p>
          </div>
        </div>
      </section>
    </>
  );
}

export default Events;
