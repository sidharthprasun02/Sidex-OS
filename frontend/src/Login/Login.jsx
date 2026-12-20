import {useContext,useState} from "react";
import {Link} from "react-router-dom";
import {ArrowRight, Eye, EyeOff} from "lucide-react";
import {AuthContext} from "../Context/session";
import {api,message} from "../utils/auth";

export function Brand(){
  return <span className="os-brand"><img alt="Sidex OS" src="/sidex-os.png" style={{width:160,background:"white",borderRadius:10}}/></span>;
}

export default function Login({signup=false}) {
  const {login}=useContext(AuthContext);
  const [role,setRole]=useState("student");
  const [show,setShow]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function submit(e){
    e.preventDefault();
    const fields=Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError("");
    try {
      const result=await api.post(signup?"/signup":"/login",{...fields,role});
      login(result.data);
    } catch(err){setError(message(err));}
    finally {setBusy(false);}
  }
  return <main className="os-entry">
    <aside className="os-landscape"><Brand/>
      <h1>Your campus.<br/>One place.</h1>
      <p>Classes, updates and campus life, together.</p>
    </aside>
    <form className="os-form" onSubmit={submit}>
      <Brand/>
      <small>{import.meta.env.VITE_DEMO==="true"?"Local demo":"Campus portal"}</small>
      <h2>{signup?"Create account":"Welcome back"}</h2>
      {signup?<p>Register as a student.</p>:<div className="os-switch" role="group" aria-label="Account role">
        {["student","faculty","admin"].map(r=><button type="button" key={r} aria-pressed={role===r}
          onClick={()=>{setRole(r);setError("");}}>{r==="faculty"?"Teacher":r}</button>)}
      </div>}
      <label>Username<input name="username" autoComplete="username" placeholder="Enter your username" required/></label>
      {signup&&<><label>Email<input name="email" type="email" autoComplete="email" required/></label>
        <label>Mobile number<input name="mobNo" type="tel" pattern="[0-9]{10}" placeholder="10 digits" required/></label></>}
      <label>Password<span className="os-password">
        <input name="password" type={show?"text":"password"} autoComplete={signup?"new-password":"current-password"}
          minLength={signup?10:1} placeholder={signup?"At least 10 characters":"Enter your password"} required/>
        <button type="button" aria-label={show?"Hide password":"Show password"} onClick={()=>setShow(!show)}>{show?<EyeOff/>:<Eye/>}</button>
      </span></label>
      {error&&<p role="alert">{error}</p>}
      <button className="os-primary" disabled={busy}>{busy?"Please wait…":signup?"Create account":"Sign in"} <ArrowRight size={18}/></button>
      <footer>{signup?"Already registered? ":"New student? "}<Link to={signup?"/login":"/signup"}>{signup?"Sign in":"Create an account"}</Link></footer>
    </form>
  </main>;
}
