import { useState, useEffect, useCallback } from "react";
import { api } from "../utils/auth";
import { jwtDecode } from "jwt-decode";

import {AuthContext} from './session';
const key = "campus.session";
export function AuthProvider({children}) {
  const [auth,setAuth] = useState(null);
  const [loading,setLoading] = useState(!!sessionStorage.getItem(key));
  const logout = useCallback(()=>{
    sessionStorage.removeItem(key);
    setAuth(null);
  },[]);
  function login(data) {
    sessionStorage.setItem(key,data.token);
    setAuth(data);
  }
  useEffect(()=>{
    const token = sessionStorage.getItem(key);
    if(token) api.get("/me").then(({data})=>setAuth({...data,token}))
      .catch(logout).finally(()=>setLoading(false));
  },[logout]);
  useEffect(()=>{
    if(!auth) return;
    const timer = setTimeout(logout,jwtDecode(auth.token).exp*1000-Date.now());
    return ()=>clearTimeout(timer);
  },[auth,logout]);
  if(loading) return <p className="os-loading">Opening Sidex OS…</p>;
  return <AuthContext.Provider value={{auth,login,logout}}>{children}</AuthContext.Provider>;
}
