import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { localApiPlugin } from './scripts/local-api.mjs';
export default defineConfig({ plugins: [react(), localApiPlugin()], server: { host:'127.0.0.1' } });
