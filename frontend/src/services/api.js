import axios from 'axios';

// In dev, Vite proxies /api to the backend. For production set VITE_API_URL.
const baseURL = import.meta.env.VITE_API_URL ? `${import.meta.env.VITE_API_URL.replace(/\/+$/, '')}/api` : '/api';

const api = axios.create({ baseURL, timeout: 20000 });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('btbms_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (error) => {
    const status = error.response?.status;
    if (status === 401) {
      localStorage.removeItem('btbms_token');
      localStorage.removeItem('btbms_user');
      // Only bounce to login when we were on a protected page with a token
      if (window.location.pathname.startsWith('/app') || window.location.pathname.startsWith('/admin') || window.location.pathname.startsWith('/officer')) {
        window.location.href = '/login?expired=1';
      }
    }
    return Promise.reject(error);
  }
);

export const apiErrorMessage = (err, fallback = 'Something went wrong. Please try again.') =>
  err?.response?.data?.message || err?.message || fallback;

export default api;
