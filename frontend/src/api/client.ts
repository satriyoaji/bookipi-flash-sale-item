import axios from 'axios';

// In dev, Vite proxies /api to the backend; in prod, nginx proxies it.
const baseURL = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';

export const apiClient = axios.create({
  baseURL,
  timeout: 10000,
  headers: { 'Content-Type': 'application/json' },
});
