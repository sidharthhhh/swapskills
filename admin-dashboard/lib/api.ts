import axios from 'axios';

const serverBackendUrl =
  process.env.BACKEND_API_URL || process.env.NEXT_PUBLIC_BACKEND_API_URL || 'http://localhost:3000';

const api = axios.create({
  baseURL: typeof window !== 'undefined' ? '/api/proxy' : serverBackendUrl,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 30000,
});

let isSigningOut = false;

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const requestUrl = String(error.config?.url || '');
    const isAdminLogin = requestUrl.includes('/api/v1/admin/auth/login');

    if (
      error.response?.status === 401 &&
      !isAdminLogin &&
      typeof window !== 'undefined' &&
      !isSigningOut
    ) {
      isSigningOut = true;
      try {
        const { signOut } = await import('next-auth/react');
        await signOut({ callbackUrl: '/login' });
      } catch {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
