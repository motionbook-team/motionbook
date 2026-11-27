import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const apiProxyTarget =
  process.env.MOTIONBOOK_API_PROXY_TARGET || "http://127.0.0.1:8081";

// 개발 서버에서 /api 요청을 Spring Boot(기본 8081)로 전달합니다.
// Spring Boot 서버가 아직 없으면 UI는 시연 데이터를 사용하므로 호출되지 않습니다.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": { target: apiProxyTarget, changeOrigin: true },
    },
  },
});
