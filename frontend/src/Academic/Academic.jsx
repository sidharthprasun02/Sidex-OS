import {useContext,useEffect,useState} from "react";
import {Link,useSearchParams} from "react-router-dom";
import {RefreshCw,Plus,Download} from "lucide-react";
import {AuthContext} from "../Context/session";
import {api,message} from "../utils/auth";
import {Register,Summary} from "./Register";
import {downloadReport} from "./reports";
import Coursework from "./Coursework";
import TimeTable from "./TimeTable";
import Syllabus from "./Syllabus";
import "./workspace.css";

function Roster({course,users,save,cancel}){
  const [search,setSearch]=useState("");
  const students=users.filter(u=>u.role==="student").map(u=>u.username);
  const [selected,setSelected]=useState(()=>students.filter(s=>course?.students.includes(s)));
  const teachers=users.filter(u=>u.role==="faculty");
  const matches=students.filter(s=>s.toLowerCase().includes(search.toLowerCase()));
  function submit(e){
    e.preventDefault();
    const fields=Object.fromEntries(new FormData(e.currentTarget));
    save({action:"roster",...fields,students:selected},course?"Roster updated":"Subject created",!course);
  }
  return <form className="class-card" onSubmit={submit}>
    <h2>{course?"Manage subject":"New subject"}</h2>
    <div className="class-fields">
      <label>Subject and section<input name="name" required maxLength={90} defaultValue={course?.name} placeholder="Physics · Section A"/></label>
      <label>Teacher<select name="teacher" required defaultValue={course?.teacher || ""}>
        <option value="">Choose a teacher</option>
        {teachers.map(u=><option key={u.username}>{u.username}</option>)}
      </select></label>
    </div>
    {!teachers.length&&<p>Assign a faculty account in <Link to="/users">People</Link> first.</p>}
    <h3>Enrollment · {selected.length} selected</h3>
    <p>Removing a student hides the subject from them. Re-enrolling restores their records.</p>
    <div className="class-bar">
      <input type="search" placeholder="Search students" aria-label="Search students" value={search} onChange={e=>setSearch(e.target.value)}/>
      <button type="button" onClick={()=>setSelected([...new Set([...selected,...matches])])}>Select visible</button>
      <button type="button" onClick={()=>setSelected(selected.filter(s=>!matches.includes(s)))}>Clear visible</button>
    </div>
    <div className="class-roster">{matches.map(s=><label key={s}>
      <input type="checkbox" checked={selected.includes(s)} onChange={e=>setSelected(e.target.checked?[...selected,s]:selected.filter(x=>x!==s))}/>{s}
    </label>)}{!matches.length&&"No matching students."}</div>
    <div className="class-bar"><button className="main-action">{course?"Save changes":"Create subject"}</button>
      {!course&&<button type="button" onClick={cancel}>Cancel</button>}
      {course&&<button className="archive" type="button" onClick={()=>{
        if(window.confirm("Hide this subject from students and teachers? You can restore it later.")) save({action:"archive"},"Subject archived");
      }}>Archive subject</button>}</div>
  </form>;
}

export default function Academic(){
  const {auth:{role,username}}=useContext(AuthContext);
  const admin=role==="admin", staff=role!=="student";
  const [courses,setCourses]=useState(null);
  const [users,setUsers]=useState([]);
  const [parameters]=useSearchParams();
  const [selected,setSelected]=useState(parameters.get("subject")||"");
  const [tab,setTab]=useState("Overview");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [info,setInfo]=useState("");
  const [refresh,setRefresh]=useState(0);
  const [creating,setCreating]=useState(false);
  useEffect(()=>{
    let active=true;
    Promise.all([api.get("/courses"),admin?api.get("/users"):null]).then(([list,people])=>{
      if(!active)return;
      setCourses(list.data);
      setUsers(people?.data || []);
    }).catch(e=>{if(active)setError(message(e));});
    return ()=>{active=false;};
  },[admin,refresh]);
  const course=courses?.find(c=>c._id===selected) || courses?.find(c=>!c.archived) || courses?.[0];
  const tabs=["Overview","Attendance","Marks","Assignments",...(staff?["Activity"]:[]),...(admin?["Manage"]:[])];
  function reset(){
    setInfo("");setError("");setCreating(false);setTab("Overview");
  }
  async function update(data){
    // A classmate's submission can advance the version without changing the current form.
    let current=course;
    const target=c=>{
      const base=[c.teacher,c.students,c.archived];
      if(data.action==="submit" || data.action==="review"){
        const task=c.assignments.find(a=>a.id===data.id);
        if(!task)return null;
        const {work,...details}=task;
        return [...base,details,work.find(w=>w.student===(data.student||username))];
      }
      if(data.action==="attendance")return [...base,c.attendance];
      if(data.action==="marks")return [...base,c.assessments];
      return c;
    };
    for(let attempt=0; ;attempt++){
      try{
        return await api.patch("/courses/"+course._id,{...data,version:current.version});
      }catch(e){
        if(e.response?.status!==409 || attempt>=3)throw e;
        const fresh=(await api.get("/courses")).data.find(c=>c._id===course._id);
        if(!fresh || fresh.version===current.version ||
          JSON.stringify(target(fresh))!==JSON.stringify(target(course)))throw e;
        current=fresh;
      }
    }
  }
  async function save(data,confirmation,create=false){
    setBusy(true);setInfo("");setError("");
    try{
      const response=create?await api.post("/courses",data):await update(data);
      const updated=response.data;
      setCourses(prev=>create?[updated,...prev]:prev.map(c=>c._id===updated._id?updated:c));
      setSelected(updated._id);
      setCreating(false);
      if(create||data.action==="archive")setTab("Overview");
      setInfo(confirmation);
      return true;
    }catch(e){setError(message(e));return false;}
    finally{setBusy(false);}
  }
  return <div className="classroom">
    <small>{admin?"Administration":staff?"Teacher workspace":"Student workspace"}</small>
    <div className="class-bar"><h1>{admin?"Subjects":staff?"Teaching":"Academics"}</h1>
      <button disabled={busy} onClick={()=>{reset();setCourses(null);setRefresh(x=>x+1);}}><RefreshCw size={16}/> Refresh</button>
      {admin&&<button className="main-action" disabled={busy||!courses} onClick={()=>{reset();setCreating(true);}}><Plus size={17}/> New subject</button>}
    </div>
    {error&&<div className="class-error" role="alert">{error}</div>}
    {info&&<div className="class-info" role="status">{info}</div>}
    {!courses&&!error&&<p>Loading subjects…</p>}
    <fieldset disabled={busy}>
      {creating?<Roster users={users} save={save} cancel={reset}/>:course?<div>
        <div className="class-heading">
          <div><small>Subject · {courses.length} available</small>
            <select aria-label="Current subject" value={course._id} onChange={e=>{reset();setSelected(e.target.value);}}>
              {courses.map(c=><option value={c._id} key={c._id}>{c.name}{c.archived?" (archived)":""}</option>)}
            </select>
            <p>Teacher · {course.teacher}{staff&&"   ·   "+course.students.length+(course.students.length===1?" student":" students")}</p>
          </div>
          <button onClick={()=>downloadReport(course,username)}><Download size={17}/> Export CSV</button>
        </div>
        {course.archived?<section className="class-card"><h2>Archived subject</h2>
          <button onClick={()=>save({action:"archive"},"Subject restored")}>Restore subject</button></section>:<>
          <div className="class-tabs">{tabs.map(t=><button key={t} aria-pressed={tab===t}
            onClick={()=>{setTab(t);setError("");setInfo("");}}>{t}</button>)}</div>
          <div key={course._id}>
            {tab==="Overview"&&<Summary course={course} username={username} open={setTab}/>}
            {["Attendance","Marks"].includes(tab)&&<Register key={tab} course={course} attendance={tab==="Attendance"} save={save}/>}
            {tab==="Assignments"&&<Coursework course={course} save={save}/>}
            {tab==="Manage"&&admin&&<Roster key={course.version} course={course} users={users} save={save}/>}
            {tab==="Activity"&&staff&&<section className="class-card"><h2>Recent activity</h2>
              {!course.log.length&&"No changes yet."}
              {course.log.map((entry,i)=><div key={i} className="class-line"><strong>{entry.event}</strong>
                <span>{entry.by} · {new Date(entry.at).toLocaleString("en-IN")}</span></div>)}</section>}
          </div>
        </>}
      </div>:courses&&<div className="class-card">{admin?"Create your first subject to assign a teacher and enroll students.":
        "No subjects assigned yet. Contact your administrator to join a class."}</div>}
    </fieldset>
    {!staff&&<details className="class-samples"><summary>Sample timetable and syllabus</summary><TimeTable/><Syllabus/></details>}
  </div>;
}
