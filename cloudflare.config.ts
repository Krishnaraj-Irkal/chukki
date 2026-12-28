import { bindings, defineConfig, exports } from "cf/config";

export default defineConfig({
  worker: {
    name: "chukki",
    compatibilityDate: "2026-12-01",
    entrypoint: "worker/index.ts",
    workersDev: true,
    previewUrls: false,
    observability: { enabled: false },
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/chukki-live/*"],
    },
    env: {
      JOIN_LIMIT: bindings.rateLimit({
        namespace: "1001",
        simple: { limit: 30, period: 60 },
      }),
      CREATE_LIMIT: bindings.rateLimit({
        namespace: "1002",
        simple: { limit: 5, period: 60 },
      }),
      EDIT_LIMIT: bindings.rateLimit({
        namespace: "1003",
        simple: { limit: 600, period: 60 },
        simple: { limit: 10, period: 60 },
      }),
    },
    exports: {
      Room: exports.durableObject({ storage: "sqlite" }),
    },
  },
});