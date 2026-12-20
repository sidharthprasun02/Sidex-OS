import "./TimeTable.css";

const timeSlots = [
  "9:30 - 10:30",
  "10:30 - 11:30",
  "11:30 - 12:30",
  "12:30 - 1:30",
  "1:30 - 2:30",
  "2:30 - 3:30",
  "3:30 - 4:30",
];

const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

const subjects = [
  "Mathematics",
  "Physics",
  "Chemistry",
  "Biology",
  "Lunch Break",
  "English",
  "Computer Science",
];

// Generate a sample timetable
const generateTimetable = () => {
  const timetable = {};
  days.forEach((day) => {
    timetable[day] = timeSlots.map((slot, index) => {
      if (index === 4) {
        // Lunch break slot
        return {
          time: slot,
          subject: "Lunch Break",
          teacher: "",
          room: "",
          isLunchBreak: true,
        };
      }
      return {
        time: slot,
        subject: subjects[index] || "Free Period",
        teacher: `Prof. ${String.fromCharCode(
          65 + (index > 4 ? index - 1 : index)
        )} Singh`,
        room: `Room ${101 + (index > 4 ? index - 1 : index)}`,
        isLunchBreak: false,
      };
    });
  });
  return timetable;
};

function TimeTable() {
  const timetable = generateTimetable();

  return (
    <>
      <div
        className="timetable-container"
        id="timetable"
        style={{ scrollMarginTop: "80px" }}
      >
        <div className="timetable-header">
          <h2 className="timetable-title">Weekly Timetable</h2>
          <p className="timetable-subtitle">
            Academic Schedule (9:30 AM - 4:30 PM)
          </p>
        </div>

        <div className="timetable-wrapper">
          <table className="timetable">
            <thead>
              <tr>
                <th className="day-header">Day</th>
                {timeSlots.map((time) => (
                  <th key={time} className="time-header">
                    {time}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((day) => (
                <tr key={day} className="day-row">
                  <td className="day-cell">{day}</td>
                  {timeSlots.map((timeSlot, index) => (
                    <td
                      key={`${day}-${timeSlot}`}
                      className={`subject-cell ${
                        timetable[day][index].isLunchBreak ? "lunch-cell" : ""
                      }`}
                    >
                      <div className="subject-info">
                        <div
                          className={`subject-name ${
                            timetable[day][index].isLunchBreak
                              ? "lunch-title"
                              : ""
                          }`}
                        >
                          {timetable[day][index].subject}
                        </div>
                        {!timetable[day][index].isLunchBreak && (
                          <>
                            <div className="teacher-name">
                              {timetable[day][index].teacher}
                            </div>
                            <div className="room-number">
                              {timetable[day][index].room}
                            </div>
                          </>
                        )}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

export default TimeTable;
