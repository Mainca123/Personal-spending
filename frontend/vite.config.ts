import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
export default defineConfig(({ mode }) => {
  const localDefaults = loadEnv("example", ".");
  const rootSettings = loadEnv(mode, "..");
  const localSettings = loadEnv(mode, ".");
  const settings = { ...rootSettings, ...localSettings };
  const defaults =
    mode === "development"
      ? Object.fromEntries(
          Object.entries(localDefaults)
            .filter(([name]) => settings[name] === undefined)
            .map(([name, value]) => [
              "import.meta.env." + name,
              JSON.stringify(value),
            ]),
        )
      : {};
  return { envDir: "..", plugins: [react(), tailwind()], define: defaults };
});
