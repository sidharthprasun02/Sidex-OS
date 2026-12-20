const test = require("node:test");
const assert = require("node:assert/strict");
const demo = require("./demo");
test("API roles and session checks",async t=>{
  const password="test-password";
  const server=demo(password).listen(0,"127.0.0.1");
  t.after(()=>server.close());
  await new Promise(resolve=>server.once("listening",resolve));
  async function call(path,status,token,data,method=data?"POST":"GET") {
    const r=await fetch("http://127.0.0.1:"+server.address().port+path,{
      method,headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
      body:JSON.stringify(data)
    });
    assert.equal(r.status,status,path);
    if(status!==204) return r.json();
  }
  await call("/me",401,"invalid");
  const user={username:"newstudent",email:"new@example.org",mobNo:"1234567890",password};
  await call("/signup",403,null,{...user,role:"admin"});
  const s=await call("/signup",200,null,user);
  assert.equal(s.role,"student");
  await call("/signup",409,null,user);
  await call("/login",401,null,{...user,role:"faculty"});
  await call("/users",403,s.token);
  await call("/notices",403,s.token,{body:"test"});
  const login=role=>call("/login",200,null,{role,password,username:role+"_demo"});
  const f=await login("faculty"), a=await login("admin");
  await call("/notices",201,f.token,{body:"test"});
  assert.equal((await call("/notices",200,s.token))[0].body,"test");
  await call("/users",403,f.token);
  await call("/users",200,a.token);
  await call("/users/newstudent",400,a.token,{role:"admin"},"PATCH");
  const student=await login("student");
  const roster={name:"Physics",teacher:"faculty_demo",students:["newstudent","student_demo"]};
  await call("/courses",403,f.token,roster);
  let course=await call("/courses",201,a.token,roster);
  const path="/courses/"+course._id;
  const patch=async(token,data,status=200)=>{
    const result=await call(path,status,token,{version:course.version,...data},"PATCH");
    if(status===200) course=result;
    return result;
  };
  const record={title:"Lab",date:"2025-01-01",action:"attendance",
    rows:[{student:"newstudent",value:"Present"},{student:"student_demo",value:"Absent"}]};
  await patch(s.token,record,403);
  await patch(f.token,{action:"roster",...roster},403);
  await patch(f.token,record);
  await patch(f.token,{...record,version:0},409);
  await patch(f.token,{...record,id:course.attendance[0].id});
  assert.equal(course.attendance.length,1);
  const marks={...record,action:"marks",max:10,
    rows:[{student:"newstudent",value:9},{student:"student_demo",value:0}]};
  await patch(f.token,{...marks,max:8},400);
  await patch(f.token,marks);
  await patch(f.token,{action:"assignment",title:"Report",instructions:"Explain",max:10,due:"2099-01-01"});
  const id=course.assignments[0].id;
  await patch(s.token,{action:"submit",id,answer:"My report",student:"student_demo"});
  const peer=(await call("/courses",200,student.token)).find(c=>c._id===course._id);
  assert.equal(peer.students,undefined);
  assert.equal(peer.assignments[0].work.length,0);
  assert.deepEqual(peer.assessments[0].rows,[marks.rows[1]]);
  assert.deepEqual(peer.attendance[0].rows,[record.rows[1]]);
  const review={action:"review",id,student:"newstudent",feedback:"Explain more",status:"Revise"};
  await patch(f.token,review);
  await patch(s.token,{action:"submit",id,answer:"Revised report"});
  await patch(a.token,{...review,status:"Graded",score:8});
  await patch(s.token,{action:"submit",id,answer:"Late edit"},400);
  const mine=(await call("/courses",200,s.token))[0];
  assert.equal(mine.assignments[0].work[0].score,8);
  await patch(a.token,{action:"archive"});
  await patch(f.token,marks,403);
  await patch(a.token,{action:"archive"});
  await call("/users/newstudent",200,a.token,{role:"faculty"},"PATCH");
  await patch(s.token,marks,403);
  const notice="/notices/"+(await call("/notices",200,a.token))[0]._id;
  await call(notice,403,f.token,undefined,"DELETE");
  await call(notice,204,a.token,undefined,"DELETE");
  await call("/users/faculty_demo",200,a.token,{role:"student"},"PATCH");
  await call("/notices",403,f.token,{body:"test"});
});
