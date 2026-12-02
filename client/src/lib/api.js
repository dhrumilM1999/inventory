import axios from "axios";
import { supabase } from "./supabase";

const http = axios.create({
  baseURL: `${(import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/$/, "")}/api`,
  timeout: 70000 // Render free instances can take ~50s to wake up.
});

// Attach the current Supabase access token to every request.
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
const patch = (url, body) => http.patch(url, body).then(r => r.data);
const del = url => http.delete(url).then(r => r.data);

export const api = {
  dashboard: month => get("/dashboard", { month }),

  orders: params => get("/orders", params),
  createOrder: body => post("/orders", body),
  updateOrder: (id, body) => put(`/orders/${id}`, body),
  setStatus: (id, body) => patch(`/orders/${id}/status`, body),
  deleteOrder: id => del(`/orders/${id}`),
  photos: orderId => get(`/orders/${orderId}/photos`),
  addPhoto: (orderId, body) => http.post(`/orders/${orderId}/photos`, body, { timeout: 120000 }).then(r => r.data),
  deletePhoto: (orderId, photoId) => del(`/orders/${orderId}/photos/${photoId}`),

  accounts: () => get("/accounts"),
  createAccount: body => post("/accounts", body),
  updateAccount: (id, body) => put(`/accounts/${id}`, body),
  deleteAccount: id => del(`/accounts/${id}`),
  accountReport: (id, month) => get(`/accounts/${id}/report`, { month }),
  settlementSummary: () => get("/accounts/settlements/summary"),
  settlement: id => get(`/accounts/${id}/settlement`),
  addSettlement: (id, body) => post(`/accounts/${id}/settlement`, body),
  deleteSettlement: (id, entryId) => del(`/accounts/${id}/settlement/${entryId}`),

  reports: year => get("/reports", { year }),

  team: () => get("/team"),
  createTeam: body => post("/team", body),
  joinTeam: body => post("/team/join", body),
  updateTeam: body => put("/team", body),
  updateTeamMe: body => put("/team/me", body),
  removeTeamMember: userId => del(`/team/members/${userId}`),
  leaveTeam: () => post("/team/leave", {}),
  teamOrders: params => get("/team/orders", params),
  saveStatement: (id, body) => put(`/accounts/${id}/statement`, body),
  deleteStatement: (id, month) => http.delete(`/accounts/${id}/statement`, { params: { month } }).then(r => r.data),

  manufacturers: () => get("/manufacturers"),
  createManufacturer: body => post("/manufacturers", body),
  updateManufacturer: (id, body) => put(`/manufacturers/${id}`, body),
  deleteManufacturer: id => del(`/manufacturers/${id}`),
  ledger: id => get(`/manufacturers/${id}/ledger`),
  addPayment: (id, body) => post(`/manufacturers/${id}/payments`, body),
  deletePayment: (id, paymentId) => del(`/manufacturers/${id}/payments/${paymentId}`),

  ebayStatus: () => get("/ebay/status"),
  ebayConnect: id => post(`/ebay/accounts/${id}/connect`),
  ebaySync: id => post(`/ebay/accounts/${id}/sync`),
  ebayDisconnect: id => post(`/ebay/accounts/${id}/disconnect`),

  logSession: event => post("/activity/session", { event }),
  activityLink: () => get("/activity/link"),
  createActivityLink: () => post("/activity/link"),
  revokeActivityLink: () => del("/activity/link"),
  sharedActivity: (token, before) =>
    http.get("/activity/shared", { params: { before }, headers: { "X-Share-Token": token } }).then(r => r.data),

  settings: () => get("/settings"),
  saveSettings: body => put("/settings", body)
};
