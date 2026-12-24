import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
export default defineConfig({
  envDir: false,
  server: {
    fs: {
      allow: ["showcase", "docs", "apps/web/public", "node_modules"].map(
        (path) => root + path,
      ),
    },
  },
  plugins: [
    {
      name: "third-party-notices",
      generateBundle() {
        const notices = [
          "react",
          "react-dom",
          "scheduler",
          "lucide-react",
          "@fontsource-variable/inter",
        ].map(
          (lib) =>
            lib +
            "\n" +
            readFileSync(root + "node_modules/" + lib + "/LICENSE", "utf8"),
        );
        this.emitFile({
          type: "asset",
          fileName: "licenses.txt",
          source: notices.join("\n\n"),
        });
        this.emitFile({ type: "asset", fileName: ".nojekyll", source: "" });
      },
    },
  ],
});
