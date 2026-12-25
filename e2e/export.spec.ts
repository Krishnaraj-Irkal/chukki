import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { rectangle } from "./canvas.js";

async function download(page: Page, format: "PNG image" | "SVG vector") {
  await page.getByRole("button", { name: "Export", exact: true }).click();
  // Start listening before clicking so we cannot miss a fast download.
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: format }).click();
  const file = await pending;
  expect(await file.failure()).toBeNull();
  return readFile(await file.path());
}

test("the PNG download has a PNG header and room for the whole rectangle", async ({ page }) => {
  await page.goto("/");
  await rectangle(page);
  const png = await download(page, "PNG image");
  expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  // The two integers in PNG's IHDR chunk give the width and height.
  expect(png.readUInt32BE(16)).toBeGreaterThanOrEqual(180);
  expect(png.readUInt32BE(20)).toBeGreaterThanOrEqual(120);
});

test("two text lines survive SVG download with special characters", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Text", exact: true }).click();
  await page.mouse.click(350, 300);
  const editor = page.getByRole("textbox", { name: "Edit text" });
  await editor.fill("Design & QA\nCost < 5");
  await editor.press("ControlOrMeta+Enter");
  await expect(editor).toBeHidden();
  const svg = (await download(page, "SVG vector")).toString("utf8");
  const lines = await page.evaluate((source) => {
    const doc = new DOMParser().parseFromString(source, "image/svg+xml");
    if (doc.querySelector("parsererror")) throw new Error("Invalid SVG");
    return Array.from(doc.querySelectorAll("text"), (el) => el.textContent);
  }, svg);
  expect(lines).toEqual(["Design & QA", "Cost < 5"]);
});

test("both exported formats decode and contain visible pixels", async ({ page }) => {
  await page.goto("/tests/export.html");
  await expect(page.getByText(/Passed\. Both PNG and SVG decoded/)).toBeVisible();
});