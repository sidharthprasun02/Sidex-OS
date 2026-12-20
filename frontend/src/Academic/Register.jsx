import {entry,stats} from './reports';
import {useState} from "react";

const today=()=>new Date(Date.now()+19800000).toISOString().slice(0,10);
export function Summary({course,username,open}){
  const staff=!!course.students;
  const rows=(course.students || [username]).map(name=>stats(course,name));
  const pending=course.assignments.reduce((sum,a)=>sum+a.work.filter(w=>w.status==="Submitted"&&course.students?.includes(w.student)).length,0);
  const tiles=staff?[["Sessions",course.attendance.length,"Attendance"],["Assessments",course.assessments.length,"Marks"],
    ["To review",pending,"Assignments"]]:[["Attendance",rows[0].attendance,"Attendance"],["Overall marks",rows[0].marks,"Marks"],
    ["Ungraded tasks",rows[0].pending,"Assignments"]];
  return <>
    <div className="class-metrics">{tiles.map(([label,value,tab])=><button key={label} onClick={()=>open(tab)}>
      <span>{label}</span><strong>{value}</strong></button>)}</div>
    <div className="class-card"><h2>{staff?"Student progress":"My progress"}</h2>
      <p>Attendance excludes excused sessions. Marks combine graded assessments and assignments by points.</p>
      {!rows.length?<p>No students enrolled yet.</p>:<div className="class-scroll"><table>
        <thead><tr><th>Student</th><th>Attendance</th><th>Overall marks</th><th>Ungraded tasks</th></tr></thead>
        <tbody>{rows.map(r=><tr key={r.name}><td>{r.name}</td><td>{r.attendance} ({r.present}/{r.classes})</td>
          <td>{r.marks}</td><td>{r.pending}</td></tr>)}</tbody></table></div>}
    </div>
  </>;
}

function Sheet({course,attendance,record,save,done}){
  const [values,setValues]=useState(()=>new Map(course.students.map(n=>[n,record?entry(record,n)??"":""])));
  const [max,setMax]=useState(record?.max??100);
  const [query,setQuery]=useState("");
  const visible=course.students.filter(n=>n.toLowerCase().includes(query.toLowerCase()));
  const statuses=["Present","Absent","Excused"];
  async function submit(e){
    e.preventDefault();
    const fields=Object.fromEntries(new FormData(e.currentTarget));
    const rows=course.students.map(student=>{
      const v=values.get(student);
      return {student,value:attendance?v:v===""?null:Number(v)};
    });
    if(await save({...fields,id:record?.id,max:Number(max),rows,action:attendance?"attendance":"marks"},
      attendance?"Attendance saved":"Marks saved")) done();
  }
  return <form onSubmit={submit} className="class-card">
    <h2>{record?"Edit record":attendance?"Take attendance":"Enter marks"}</h2>
    <div className="class-fields">
      <label>{attendance?"Session":"Assessment"}<input name="title" required maxLength={80}
        defaultValue={record?.title || (attendance?"Lecture":"")} placeholder="Midterm"/></label>
      <label>Date<input type="date" name="date" required defaultValue={record?.date||today()} max={today()}/></label>
      {!attendance&&<label>Out of<input type="number" min="1" max="10000" required value={max} onChange={e=>setMax(e.target.value)}/></label>}
    </div>
    <div className="class-bar">
      <input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Find a student" aria-label="Find a student"/>
      {attendance&&<button type="button" onClick={()=>setValues(new Map([...values,...visible.map(n=>[n,"Present"])]))}>Mark visible present</button>}
    </div>
    {!attendance&&<p>Leave a score blank for ungraded work. Enter 0 for a zero score.</p>}
    {visible.map(n=><div className="class-line" key={n}><strong>{n}</strong>
      {attendance?<div className="class-options">{statuses.map(status=><button key={status} type="button"
        aria-label={n+" "+status} aria-pressed={values.get(n)===status} onClick={()=>setValues(new Map(values).set(n,status))}>{status}</button>)}</div>:
        <input className="class-score" type="number" aria-label={"Marks for "+n} min="0" step="any" max={max}
          value={values.get(n)} onChange={e=>setValues(new Map(values).set(n,e.target.value))}/>}
    </div>)}
    <div className="class-bar"><button className="main-action" disabled={!course.students.length || (attendance&&[...values.values()].includes(""))}>
      {attendance?"Save attendance":"Save marks"}</button>
      <span>{[...values.values()].filter(v=>v!=="").length} of {course.students.length} recorded</span>
      {record&&<button type="button" onClick={done}>Cancel edit</button>}
    </div>
  </form>;
}

export function Register({course,attendance,save}){
  const [editing,setEditing]=useState(null);
  const list=attendance?course.attendance:course.assessments;
  const staff=!!course.students;
  const taskMarks=attendance||staff?[]:course.assignments.filter(a=>a.work[0]?.status==="Graded");
  return <>
    {staff&&(course.students.length?<Sheet key={editing?.id||course.version} course={course} record={editing}
      attendance={attendance} save={save} done={()=>setEditing(null)}/>:<p>Enroll students before recording results.</p>)}
    <section className="class-card"><h2>{attendance?"Attendance history":"Gradebook"}</h2>
      {!list.length&&!taskMarks.length&&<p>No records yet.</p>}
      {list.map(item=><div key={item.id} className="class-line">
        <div><strong>{item.title}</strong><p>{item.date}{!attendance&&" · Out of "+item.max}</p></div>
        {staff?<button onClick={()=>{setEditing(item);window.scrollTo(0,0);}}>View or edit</button>:
          <strong>{item.rows[0].value??"Ungraded"}</strong>}
      </div>)}
      {taskMarks.map(a=><div className="class-line" key={a.id}><span>{a.title} · Assignment</span><strong>{a.work[0].score} / {a.max}</strong></div>)}
    </section>
  </>;
}
