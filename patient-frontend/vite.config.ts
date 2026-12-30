import { defineConfig, loadEnv } from "vite";
import uni from "@dcloudio/vite-plugin-uni";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd());
  const target = env.VITE_API_BASE_URL || "http://127.0.0.1:8080";

  return {
    plugins: [uni()],
    // Explicit replacement also applies to the WeChat mini-program compiler.
    define: {
      'import.meta.env.VITE_TEMP_24H_CHECK_IN_UNTIL_MS': JSON.stringify(env.VITE_TEMP_24H_CHECK_IN_UNTIL_MS || '0'),
    },
    server: {
      port: 5177,
      proxy: {
        "/v1": { target: process.env.EXAM_GATEWAY_PROXY_URL || target, changeOrigin: true },
        "/api": { target, changeOrigin: true },
        "/upload": { target, changeOrigin: true },
      },
    },
  };
});
