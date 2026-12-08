import ts from "typescript";
import project from "./vite.config.ts";

export default (env) => {
  const config = project(env);
  return {
    ...config,
    resolve: { preserveSymlinks: true },
    keepProcessEnv: true,
    plugins: [
      ...config.plugins,
      {
        name: "verify-production-defines",
        apply: "build",
        enforce: "pre",
        transform(code, id) {
          if (!/\.[cm]?[jt]sx?$/.test(id)) return;
          return code
            .replaceAll("process.env.NODE_ENV", '"production"')
            .replaceAll("process.env", "({})")
            .replace(/import\.meta\.env\.(\w+)/g, (_, key) =>
              JSON.stringify(this.environment.config.env[key]) ?? "undefined")
            .replaceAll("import.meta.hot", "undefined");
        },
      },
      {
        name: "verify-with-typescript",
        enforce: "post",
        config: () => ({ esbuild: false }),
        transform(code, id) {
          if (!/\.tsx?$/.test(id)) return;
          return ts.transpileModule(code, {
            fileName: id,
            compilerOptions: {
              target: ts.ScriptTarget.ES2022,
              module: ts.ModuleKind.ESNext,
              jsx: ts.JsxEmit.ReactJSX,
            },
          }).outputText;
        },
      },
    ],
    build: { minify: false, cssMinify: false, target: "esnext", write: false },
  };
};
