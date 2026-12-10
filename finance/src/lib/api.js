// Finance ("Hisab") API: everything lives under /api/fin with its own tables.
import axios from "axios";
import { supabase } from "./supabase";

const http = axios.create({
  baseURL: `${(import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/$/, "")}/api/fin`,
  timeout: 70000 // Render free instances can take ~50s to wake up.
});

http.interceptors.request.use(async config => {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export function errorMessage(error) {
  if (error?.code === "ECONNABORTED") return "The server took too long to answer. Please try again.";
  if (!error?.response) return "Can't reach the server. It may be waking up — try again in a minute.";
  return error.response.data?.error || error.message || "Something went wrong.";
}

const get = (url, params) => http.get(url, { params }).then(r => r.data);
const post = (url, body) => http.post(url, body).then(r => r.data);
const put = (url, body) => http.put(url, body).then(r => r.data);
const del = url => http.delete(url).then(r => r.data);

export const api = {
  dashboard: month => get("/dashboard", { month }),
  reports: year => get("/reports", { year }),

  entries: params => get("/entries", params),
  createEntry: body => post("/entries", body),
  updateEntry: (id, body) => put(`/entries/${id}`, body),
  deleteEntry: id => del(`/entries/${id}`),
  categories: () => get("/categories"),

  accounts: () => get("/accounts"),
  createAccount: body => post("/accounts", body),
  updateAccount: (id, body) => put(`/accounts/${id}`, body),
  deleteAccount: id => del(`/accounts/${id}`),

  ebayStatus: () => get("/ebay/status"),
  ebayConnect: id => post(`/accounts/${id}/ebay/connect`),
  ebayDisconnect: id => post(`/accounts/${id}/ebay/disconnect`),
  ebaySync: (id, from) => post(`/accounts/${id}/ebay/sync`, from ? { from } : {}),
  ebaySyncAll: stale => post("/ebay/sync", stale ? { stale: true } : {}),
  ebayLive: () => get("/ebay/live"),

  settings: () => get("/settings"),
  saveSettings: body => put("/settings", body)
};
