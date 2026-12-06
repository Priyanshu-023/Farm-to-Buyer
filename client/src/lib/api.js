// Axios client for the Farm-to-Buyer API. Adds the JWT and turns API errors into readable messages.
import axios from 'axios';

export const API_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

const memory = {};
export const storage = {
  get(k) { try { return window.localStorage.getItem(k); } catch { return memory[k] ?? null; } },
  set(k, v) { try { window.localStorage.setItem(k, v); } catch { memory[k] = v; } },
  remove(k) { try { window.localStorage.removeItem(k); } catch { delete memory[k]; } },
};

export const tokenStore = {
  get: () => storage.get('ftb_token'),
  set: (t) => (t ? storage.set('ftb_token', t) : storage.remove('ftb_token')),
};

export const http = axios.create({ baseURL: `${API_URL}/api`, timeout: 20000 });

http.interceptors.request.use((config) => {
  const t = tokenStore.get();
  if (t) config.headers.Authorization = `Bearer ${t}`;
  return config;
});

http.interceptors.response.use(
  (res) => res.data,
  (err) => {
    const e = new Error(err.response?.data?.error || (err.code === 'ECONNABORTED' ? 'The server took too long to reply' : 'Network error. Check your connection.'));
    e.status = err.response?.status;
    if (e.status === 401 && tokenStore.get()) {
      tokenStore.set(null);
      window.dispatchEvent(new Event('ftb:logout'));
    }
    return Promise.reject(e);
  },
);

export const api = {
  get: (url, params) => http.get(url, { params }),
  post: (url, body) => http.post(url, body),
  patch: (url, body) => http.patch(url, body),
  upload: (url, file, onProgress) => {
    const fd = new FormData();
    fd.append('image', file);
    return http.post(url, fd, { onUploadProgress: (p) => onProgress?.(Math.round((p.loaded / (p.total || 1)) * 100)), timeout: 60000 });
  },
};
