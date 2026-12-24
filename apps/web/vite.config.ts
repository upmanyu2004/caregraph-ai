import { defineConfig } from "vite";
export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const path = id.replaceAll("\\", "/");
          if (!path.includes("/node_modules/")) return;
          if (/\/node_modules\/(react|react-dom|scheduler)\//.test(path))
            return "react";
          if (path.includes("/recharts/")) return "charts";
          if (path.includes("/zod/")) return "validation";
          if (path.includes("/jsbarcode/")) return "barcode";
          if (path.includes("/lucide-react/")) return "icons";
          return "dependencies";
        },
      },
    },
  },
});
