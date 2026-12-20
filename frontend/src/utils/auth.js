import axios from "axios";

const baseURL = import.meta.env.VITE_API_URL;
if (!baseURL) throw Error("Configure VITE_API_URL");
export const api = axios.create({baseURL, timeout:60000});
api.interceptors.request.use(config => {
  const token = sessionStorage.getItem("campus.session");
  if (token) config.headers.Authorization = "Bearer " + token;
  return config;
});
export const message = e => e.response?.data?.message || "Couldn’t reach Sidex OS. Please try again.";
