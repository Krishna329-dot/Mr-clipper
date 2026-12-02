import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const BACKEND_TARGET = 'http://127.0.0.1:8000';
const PROXY_PATHS = [
  '/auth',
  '/health',
  '/stats',
  '/streams',
  '/jobs',
  '/clips',
  '/schedule',
  '/settings',
  '/billing',
  '/media',
  '/test-media',
  '/avatars',
];

const BACKEND_PROXY = Object.fromEntries(
  PROXY_PATHS.map((prefix) => [
    prefix,
    { target: BACKEND_TARGET, changeOrigin: true },
  ])
);

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: BACKEND_PROXY,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    proxy: BACKEND_PROXY,
  },
});
