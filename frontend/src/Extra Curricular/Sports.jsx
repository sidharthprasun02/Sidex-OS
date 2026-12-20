function Sports() {
  return (
    <>
      <section
        className="section sports"
        id="sports"
        style={{ scrollMarginTop: "70px" }}
      >
        <h1>Sports</h1>
        <p>Sports bring out fitness, teamwork, and competitive spirit.</p>
        <div className="cards">
          <div className="card">
            <h2>Cricket</h2>
            <p>Inter-college tournaments and annual cricket league.</p>
          </div>
          <div className="card">
            <h2>Basketball</h2>
            <p>Thrilling matches on our modern outdoor courts.</p>
          </div>
          <div className="card">
            <h2>Athletics</h2>
            <p>Track & field events to test endurance and speed.</p>
          </div>
        </div>
      </section>
    </>
  );
}

export default Sports;
