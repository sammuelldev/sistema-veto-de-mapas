export default {
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    proxy: {'/api': 'http://127.0.0.1:3001'},
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          firebase: ['firebase/app', 'firebase/auth', 'firebase/firestore'],
          react: ['react', 'react-dom/client'],
        },
      },
    },
  },
};
