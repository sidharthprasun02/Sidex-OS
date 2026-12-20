function Clubs() {
  return (
    <>
      <section
        className="section clubs"
        id="clubs"
        style={{ scrollMarginTop: "70px" }}
      >
        <h1>Clubs / Committees</h1>
        <p>
          Explore student-led organizations that foster leadership, innovation,
          and creativity.
        </p>
        <div className="cards">
          <div className="card">
            <h2>Coding Club</h2>
            <p>
              Workshops, hackathons, and coding competitions for tech lovers.
            </p>
          </div>
          <div className="card">
            <h2>Cultural Committee</h2>
            <p>Promotes music, dance, theatre, and festivals on campus.</p>
          </div>
          <div className="card">
            <h2>Literary Club</h2>
            <p>Debates, poetry sessions, writing contests, and open mics.</p>
          </div>
        </div>
      </section>
    </>
  );
}

export default Clubs;
