import {useState} from "react";

const today=()=>new Date(Date.now()+19800000).toISOString().slice(0,10);
function TaskEditor({task,save,close}){
  async function submit(e){
    e.preventDefault();
    const fields=Object.fromEntries(new FormData(e.currentTarget));
    if(await save({...fields,max:Number(fields.max),id:task?.id,action:"assignment"},
      task?"Assignment updated":"Assignment published")) close();
  }
  return <form className="class-card" onSubmit={submit}>
    <h2>{task?"Edit assignment":"New assignment"}</h2>
    <label>Title<input name="title" required maxLength={100} defaultValue={task?.title}/></label>
    <label>Instructions<textarea name="instructions" required maxLength={3000} rows={4} defaultValue={task?.instructions}/></label>
    <div className="class-fields">
      <label>Due by end of day (IST)<input name="due" type="date" required min={today()} defaultValue={task?.due}/></label>
      <label>Maximum marks<input name="max" type="number" required min={1} max={10000}
        readOnly={!!task?.work.length} defaultValue={task?.max??20}/></label>
    </div>
    <div className="class-bar"><button className="main-action">{task?"Save assignment":"Publish assignment"}</button>
      <button type="button" onClick={close}>Cancel</button></div>
  </form>;
}

function StudentWork({task,save}){
  const work=task.work[0];
  const closed=work?.status==="Graded" || (task.due<today() && work?.status!=="Revise");
  function submit(e){
    e.preventDefault();
    save({...Object.fromEntries(new FormData(e.currentTarget)),action:"submit",id:task.id},"Submission received");
  }
  return <div>
    <h3>{work?.status || (closed?"Deadline passed":"Your submission")}{work?.score!=null&&" · "+work.score+" / "+task.max}</h3>
    {work?.feedback&&<div className="class-feedback"><strong>Feedback from {work.reviewer}</strong><p>{work.feedback}</p></div>}
    {work&&<p>Submitted {new Date(work.submittedAt).toLocaleString("en-IN")}</p>}
    {closed?<><p>{work?.answer}</p>{work?.link&&<a href={work.link} target="_blank" rel="noreferrer">Submitted file</a>}</>:
      <form onSubmit={submit}>
        <label>Answer or summary<textarea name="answer" rows={5} maxLength={6000} required defaultValue={work?.answer}/></label>
        <label>Optional file link<input type="url" name="link" maxLength={1500} placeholder="https://…" defaultValue={work?.link}/></label>
        <p>Share access with your teacher before submitting.</p>
        <button className="main-action">{work?"Resubmit work":"Submit work"}</button>
      </form>}
  </div>;
}

function Review({task,work,save}){
  const [status,setStatus]=useState("Graded");
  function submit(e){
    e.preventDefault();
    const fields=Object.fromEntries(new FormData(e.currentTarget));
    save({action:"review",id:task.id,student:work.student,score:Number(fields.score),feedback:fields.feedback,status},
      status==="Graded"?"Grade published":"Revision requested");
  }
  return <details className="review">
    <summary>{work.student} · {work.status}{work.score!=null&&" · "+work.score+"/"+task.max}</summary>
    <p>{new Date(work.submittedAt).toLocaleString("en-IN")}</p>
    <div className="class-feedback">{work.answer}</div>
    {work.link&&<a href={work.link} target="_blank" rel="noopener noreferrer">Open submitted file ↗</a>}
    <form onSubmit={submit}>
      <div className="class-fields">
        <label>Decision<select value={status} onChange={e=>setStatus(e.target.value)}>
          <option value="Graded">Grade work</option><option value="Revise">Request revision</option>
        </select></label>
        {status==="Graded"&&<label>Marks out of {task.max}<input name="score" type="number" min="0" step="any" max={task.max} required defaultValue={work.score??""}/></label>}
      </div>
      <label>Feedback<textarea name="feedback" required rows={3} maxLength={2000} defaultValue={work.feedback}/></label>
      <button className="main-action">{status==="Graded"?"Publish grade":"Return for revision"}</button>
    </form>
  </details>;
}

export default function Coursework({course,save}){
  const [editing,setEditing]=useState(false);
  const [filter,setFilter]=useState("All");
  const staff=!!course.students;
  if(editing) return <TaskEditor task={editing===true?null:editing} save={save} close={()=>setEditing(false)}/>;
  return <>
    {staff&&<div className="class-bar"><button className="main-action" onClick={()=>setEditing(true)}>New assignment</button>
      <select aria-label="Submission filter" value={filter} onChange={e=>setFilter(e.target.value)}>
        {["All","Submitted","Revise","Graded","Missing"].map(x=><option key={x}>{x}</option>)}
      </select>
    </div>}
    {!course.assignments.length&&<section className="class-card">No assignments yet.</section>}
    {course.assignments.map(task=>{
      const work=task.work.filter(w=>!staff || course.students.includes(w.student));
      const missing=course.students?.filter(n=>!work.some(w=>w.student===n));
      const shown=work.filter(w=>filter==="All" || filter===w.status);
      return <section key={task.id} className="class-card">
        <small>Due {task.due} · 11:59 pm IST · {task.max} marks</small>
        <div className="class-bar"><h2>{task.title}</h2>
          {staff&&<button onClick={()=>setEditing(task)}>Edit</button>}</div>
        <p>{task.instructions}</p>
        {staff?<><h3>{work.length} of {course.students.length} submitted · {work.filter(w=>w.status==="Submitted").length} to review</h3>
          {(filter==="All"||filter==="Missing")&&!!missing.length&&<p>Missing · {missing.join(", ")}</p>}
          {!shown.length&&filter!=="All"&&!(filter==="Missing"&&missing.length)&&<p>No matching submissions.</p>}
          {shown.map(w=><Review key={w.student+w.submittedAt+w.reviewedAt} task={task} work={w} save={save}/>)}</>:
          <StudentWork key={task.work[0]?.submittedAt||"draft"} task={task} save={save}/>}
      </section>;
    })}
  </>;
}
