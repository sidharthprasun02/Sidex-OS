const {randomBytes,randomUUID} = require("crypto");
const bcrypt = require("bcryptjs");
const createApp = require("./app");

function demo(password) {
  const users = ["student","faculty","admin"].map(role => ({
    username:role+"_demo",role,_id:randomUUID(),password:bcrypt.hashSync(password,10)
  }));
  const courses = new Map();
  const sample = { _id:randomUUID(),name:"Computer Science · CS101",teacher:"faculty_demo",
    students:["student_demo"],archived:false,version:0,attendance:[],assessments:[],log:[],
    assignments:[{id:randomUUID(),title:"Comparing search algorithms",max:20,
      due:new Date(Date.now()+7*86400000).toISOString().slice(0,10),
      instructions:"Compare linear and binary search. Include an example and explain the time complexity.",work:[]}] };
  courses.set(sample._id,sample);
  const notices = [{_id:randomUUID(),author:"faculty_demo",createdAt:new Date(),
    body:"Welcome to Sidex OS. Find your timetable, attendance and assignments under Academics."}];
  const store = {
    courses: filter=>Array.from(courses.values()).filter(c=>
      (!filter.teacher || c.teacher===filter.teacher) &&
      (!filter.students || c.students.includes(filter.students)) &&
      (filter.archived===undefined || c.archived===filter.archived)).map(c=>structuredClone(c)),
    course: id=>structuredClone(courses.get(id)),
    insert: data=>courses.set(data._id,structuredClone(data)),
    save(data){
      if(courses.get(data._id)?.version!==data.version-1) return false;
      courses.set(data._id,structuredClone(data));
      return true;
    },
    removeNotice(id){
      const i=notices.findIndex(n=>n._id===id);
      return i!==-1 && notices.splice(i,1).length===1;
    },
    ready:()=>true,
    find:name=>users.find(u=>u.username===name),
    get:id=>users.find(u=>u._id===id),
    list:()=>users,
    create(data) {
      if(users.some(u=>u.username===data.username || u.email===data.email || u.mobNo===data.mobNo))
        throw Object.assign(new Error(),{code:11000});
      const user = {...data,_id:randomUUID()};
      users.push(user);
      return user;
    },
    change(name,role) {
      const user = users.find(u=>u.username===name && u.role!=="admin");
      if(user) user.role=role;
      return user;
    },
    notices:()=>notices.slice(0,30),
    post(data) {
      notices.unshift({...data,createdAt:new Date(),_id:randomUUID()});
      return notices[0];
    }
  };
  return createApp(store,randomBytes(32).toString("hex"),"http://127.0.0.1:5173,http://localhost:5173");
}
module.exports=demo;
if(require.main===module) {
  if(process.env.RENDER || process.env.NODE_ENV==="production") throw Error("Local demo only");
  const password=randomBytes(9).toString("hex");
  demo(password).listen(Number(process.env.DEMO_PORT || 8081),"127.0.0.1",()=>console.log("Local demo password",password));
}
