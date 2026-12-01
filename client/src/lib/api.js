import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000",
});

export async function getDashboard(accessToken) {
  const response = await api.get("/api/dashboard", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return response.data;
}
