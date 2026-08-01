import { defineConfig } from "vite";

export default defineConfig({
  // .env 는 저장소 루트 한 곳에서 관리한다.
  envDir: "../../",
  server: {
    port: 5173,
    strictPort: true
  },
  build: {
    target: "es2022"
  }
});
