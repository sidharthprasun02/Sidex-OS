const {Router} = require("express");
const {randomUUID} = require("crypto");

function check(condition,message,status=400) {
  if (!condition) throw Object.assign(new Error(message),{courseStatus:status});
}
function field(value,length) {
  check(typeof value==="string" && value.trim() && value.trim().length<=length,
    "Enter text between 1 and "+length+" characters.");
  return value.trim();
}
function date(value) {
  check(typeof value==="string" && /^\d{4}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value),
    "Select a valid date.");
  return value;
}
const today=()=>new Date(Date.now()+19800000).toISOString().slice(0,10);
function maximum(value) {
  check(Number.isInteger(value) && value>0 && value<=10000,"Maximum marks must be 1–10,000.");
  return value;
}
function score(value,max) {
  check(Number.isFinite(value) && value>=0 && value<=max,"Marks must be between 0 and "+max+".");
  return value;
}
async function roster(store,b) {
  const name=field(b.name,90);
  const users=await store.list();
  check(users.some(u=>u.username===b.teacher && u.role==="faculty"),"Choose a faculty account.");
  check(Array.isArray(b.students) && new Set(b.students).size===b.students.length &&
    b.students.every(s=>users.some(u=>u.username===s && (u.role || "student")==="student")),
    "Choose registered students.");
  return {name,teacher:b.teacher,students:b.students};
}

function visible(course,user) {
  const {username,role}=user;
  if(role==="admin") return course;
  if(role==="faculty") {
    const active=row=>course.students.includes(row.student);
    return {...course,attendance:course.attendance.map(s=>({...s,rows:s.rows.filter(active)})),
      assessments:course.assessments.map(s=>({...s,rows:s.rows.filter(active)})),
      assignments:course.assignments.map(a=>({...a,work:a.work.filter(active)}))};
  }
  const mine=row=>row.student===username;
  const records=list=>list.map(s=>({...s,rows:s.rows.filter(mine)})).filter(s=>s.rows.length);
  return {_id:course._id,name:course.name,teacher:course.teacher,version:course.version,
    attendance:records(course.attendance),assessments:records(course.assessments),
    assignments:course.assignments.map(a=>({...a,work:a.work.filter(mine)}))};
}

function register(course,b) {
  const attendance=b.action==="attendance";
  const list=attendance?course.attendance:course.assessments;
  const day=date(b.date);
  const title=field(b.title,80);
  check(day<=today(),"Records cannot be dated in the future.");
  let item=b.id?list.find(x=>x.id===b.id):null;
  check(!b.id || item,"Record unavailable.",404);
  check(!list.some(x=>x!==item && x.date===day && x.title.toLowerCase()===title.toLowerCase()),
    "This record exists. Select it to make corrections.",409);
  check(Array.isArray(b.rows) && b.rows.length && b.rows.length===course.students.length &&
    course.students.every(student=>b.rows.some(row=>row?.student===student)),
    "Provide one entry for each enrolled student.");
  const max=attendance?null:maximum(b.max);
  const rows=b.rows.map(({student,value})=>{
    if(attendance) check(["Present","Absent","Excused"].includes(value),"Select each attendance status.");
    else if(value!==null) score(value,max);
    return {student,value};
  });
  const previous=item?.rows.filter(row=>!course.students.includes(row.student)) || [];
  if(previous.length && !attendance) check(max===item.max,"Keep the original maximum for historical grades.");
  if(!item) {
    item={id:randomUUID()};
    list.unshift(item);
  }
  Object.assign(item,{title,date:day,max,rows:[...previous,...rows]});
  return (attendance?"Attendance":"Marks")+" · "+day+" · "+title;
}

function assignment(course,b,user) {
  const task=course.assignments.find(a=>a.id===b.id);
  if(b.action==="assignment") {
    check(!b.id || task,"Assignment unavailable.",404);
    const due=date(b.due);
    const max=maximum(b.max);
    check(due>=today(),"Choose today or a future deadline.");
    check(!task?.work.length || task.max===max,"Maximum marks are locked after a submission.");
    const fields={title:field(b.title,100),instructions:field(b.instructions,3000),max,due};
    if(task) Object.assign(task,fields);
    else course.assignments.unshift({...fields,id:randomUUID(),work:[]});
    return "Assignment · "+fields.title;
  }
  check(task,"Assignment unavailable.",404);
  const student=b.action==="submit"?user.username:b.student;
  check(course.students.includes(student),"Student is not enrolled.");
  const work=task.work.find(w=>w.student===student);
  if(b.action==="submit") {
    check(!work || work.status!=="Graded","Graded work is locked.");
    check(today()<=task.due || work?.status==="Revise","The deadline has passed.");
    const answer=field(b.answer,6000);
    const link=typeof b.link==="string"?b.link.trim():"";
    check(!link || (link.length<=1500 && URL.canParse(link) && new URL(link).protocol==="https:"),
      "Provide an HTTPS link.");
    const submission={student,answer,link,status:"Submitted",submittedAt:new Date().toISOString()};
    if(work) Object.assign(work,submission);
    else task.work.push(submission);
    return "Submitted · "+task.title;
  }
  check(b.action==="review" && work,"Submission unavailable.");
  check(["Graded","Revise"].includes(b.status),"Choose a review outcome.");
  work.score=b.status==="Graded"?score(b.score,task.max):null;
  work.feedback=field(b.feedback,2000);
  work.status=b.status;
  work.reviewer=user.username;
  work.reviewedAt=new Date().toISOString();
  return b.status+" · "+student+" · "+task.title;
}

module.exports=(store,allow)=>{
  const router=Router();
  router.get("/",async(req,res)=>{
    const {role,username}=req.user;
    const filter=role==="admin"?{}:role==="faculty"?
      {teacher:username,archived:false}:{students:username,archived:false};
    const courses=await store.courses(filter);
    res.json(courses.map(course=>visible(course,req.user)));
  });
  router.post("/",allow("admin"),async(req,res)=>{
    const course={...await roster(store,req.body),_id:randomUUID(),archived:false,
      attendance:[],assessments:[],assignments:[],version:0,
      log:[{by:req.user.username,at:new Date().toISOString(),event:"Subject created"}]};
    await store.insert(course);
    res.status(201).json(course);
  });
  router.patch("/:id",async(req,res)=>{
    const b=req.body;
    const {username,role}=req.user;
    const course=await store.course(req.params.id);
    const admin=role==="admin";
    check(course && (admin || (!course.archived && (role==="faculty"?
      course.teacher===username:course.students.includes(username)))),"Subject unavailable.",403);
    check(role==="student"?b.action==="submit":b.action!=="submit","Access denied.",403);
    const conflict="This subject changed. Refresh before saving again.";
    check(course.version===b.version,conflict,409);
    let event;
    if(b.action==="archive"){
      check(admin,"Admin access required.",403);
      course.archived=!course.archived;
      event=course.archived?"Subject archived":"Subject restored";
    } else {
      check(!course.archived,"Restore this subject before editing.");
      if(b.action==="roster") {
        check(admin,"Admin access required.",403);
        Object.assign(course,await roster(store,b));
        event="Roster updated · "+course.teacher+" · "+course.students.length+" students";
      } else if(["attendance","marks"].includes(b.action)) event=register(course,b);
      else if(["assignment","submit","review"].includes(b.action)) event=assignment(course,b,req.user);
      else check(false,"Unknown operation.");
    }
    course.log.unshift({by:username,event,at:new Date().toISOString()});
    course.log=course.log.slice(0,100);
    course.version++;
    check(await store.save(course),conflict,409);
    res.json(visible(course,req.user));
  });
  router.use((err,req,res,next)=>err.courseStatus?
    res.status(err.courseStatus).json({message:err.message}):next(err));
  return router;
};
