import {defineConfig} from "@playwright/test";
import base from "./playwright.config.js";

const baseURL = "http://127.0.0.1:4187";

export default defineConfig({
  ...base,
  testDir:"./e2e-preview",
  use:{...base.use,baseURL},
  webServer:{
    command:"npm run preview -- --host 127.0.0.1 --port 4187 --strictPort",
    url:baseURL,
    reuseExistingServer:false,
  }
})