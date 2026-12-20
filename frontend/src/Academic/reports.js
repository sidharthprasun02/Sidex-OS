export const entry=(record,name)=>record.rows.find(r=>r.student===name)?.value;
const percentage=(a,b)=>b?Math.round(a/b*100)+"%":"—";

export function stats(course,name){
  const classes=course.attendance.map(r=>entry(r,name)).filter(v=>v && v!=="Excused");
  const present=classes.filter(v=>v==="Present").length;
  let total=0,earned=0,pending=0;
  course.assessments.forEach(r=>{
    const value=entry(r,name);
    if(value!=null){earned+=value;total+=r.max;}
  });
  course.assignments.forEach(task=>{
    const work=task.work.find(w=>w.student===name);
    if(work?.status==="Graded"){earned+=work.score;total+=task.max;}
    else pending++;
  });
  return {name,present,classes:classes.length,attendance:percentage(present,classes.length),
    marks:percentage(earned,total),pending};
}

export function downloadReport(course,username){
  const rows=[["Student","Attendance","Present","Counted sessions","Marks","Pending assignments",
    ...course.attendance.map(i=>i.date+" "+i.title),...course.assessments.map(i=>i.date+" "+i.title+" / "+i.max),
    ...course.assignments.map(i=>i.title+" / "+i.max)]];
  for(const name of course.students || [username]){
    const s=stats(course,name);
    rows.push([name,s.attendance,s.present,s.classes,s.marks,s.pending,
      ...course.attendance.map(i=>entry(i,name)),...course.assessments.map(i=>entry(i,name)),
      ...course.assignments.map(i=>{
        const w=i.work.find(w=>w.student===name);
        return w?.score??w?.status??"Missing";
      })]);
  }
  const quote=value=>'"'+String(value??"").replace(/^([=+@\-\t\r])/,"'$1").replaceAll('"','""')+'"';
  const link=document.createElement("a");
  link.href=URL.createObjectURL(new Blob(["\uFEFF"+rows.map(row=>row.map(quote).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
  link.download=course.name+"-report.csv";
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
