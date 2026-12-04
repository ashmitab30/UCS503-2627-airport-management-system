const RAW_API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

export const API_URL = RAW_API_URL.replace(/\/+$/, '');
export const SOCKET_URL = API_URL;
