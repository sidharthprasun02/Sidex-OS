import {createElement,useContext} from "react";
import { BrowserRouter, Routes, Route, Navigate, NavLink, Link } from "react-router-dom";
import {LogOut, UserRound} from "lucide-react";
import Academic from "./Academic/Academic";
import Exam from "./Exam/Exam";
import Fees from "./Fees/Fees";
import Library from "./Library/Library";
import ExtraCurricular from "./Extra Curricular/ExtraCurricular";
import HostelTransport from "./Hostel & Transport/HostelTransport";
import Login,{Brand} from "./Login/Login";
import Signup from "./Signup/Signup";
import ScrollToTop from "./ScrollToTop";
import {AuthContext} from './Context/session';
import {AuthProvider} from "./Context/AuthContext";
import Dashboard,{Directory} from "./Dashboard/Dashboard";
import "./portal.css";

const services=[
  ["academic","Academics",Academic],["exam","Exams",Exam],["fees","Fees",Fees],
  ["library","Library",Library],["extracurricular","Campus life",ExtraCurricular],
  ["hostel&transport","Housing & travel",HostelTransport]
];
function Portal(){
  const {auth,logout}=useContext(AuthContext);
  if(!auth) return <Routes>
    <Route path="/login" element={<Login/>}/><Route path="/signup" element={<Signup/>}/>
    <Route path="*" element={<Navigate to="/login" replace/>}/>
  </Routes>;
  const pages=services.filter(([path])=>auth.role==="student" || ["academic","extracurricular"].includes(path))
    .map(([path,label,component])=>[path,path==="academic"?
      ({admin:"Subject management",faculty:"Teaching",student:"Academics"})[auth.role]:label,component]);
  return <>
    <header className="os-header"><div>
      <Link to="/dashboard"><Brand/></Link>
      <nav><NavLink to="/dashboard">Overview</NavLink>
        {pages.map(([path,label])=><NavLink key={path} to={"/"+path}>{label}</NavLink>)}
        {auth.role==="admin"&&<NavLink to="/users">People</NavLink>}
      </nav>
      <NavLink aria-label="Profile" to="/profile"><UserRound size={20}/></NavLink>
      <button aria-label="Sign out" title="Sign out" onClick={logout}><LogOut size={19}/></button>
    </div></header>
    <main className="os-main"><Routes>
      <Route path="/dashboard" element={<Dashboard pages={pages}/>}/>
      {pages.map(([path,label,Page])=><Route key={path} path={"/"+path} element={<>
        {path==="academic"?<Academic/>:<><small>Sample content</small><h1>{label}</h1>
          <div className="os-service">{createElement(Page)}</div></>}</>}/>)}
      {auth.role==="admin"&&<Route path="/users" element={<Directory/>}/>}
      <Route path="/profile" element={<><small>Account</small><h1>My profile</h1>
        <div className="os-panel"><h2>{auth.username}</h2><p>{auth.role} account</p>
        <button className="os-primary" onClick={logout}>Sign out</button></div></>}/>
      <Route path="*" element={<Navigate to="/dashboard" replace/>}/>
    </Routes></main>
  </>;
}
export default function App(){
  return <BrowserRouter><AuthProvider><ScrollToTop/><Portal/></AuthProvider></BrowserRouter>;
}
