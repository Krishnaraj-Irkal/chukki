import { expect, test, type Page } from "@playwright/test";
import { drag, expectInk, rectangle } from "./canvas.js";

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("one undo moves both selected rectangles back", async ({ page }) => {
  await rectangle(page);
  await rectangle(page, 610, 260);
  await button(page, "Select").click();
  await page.keyboard.press("ControlOrMeta+a");
  await drag(page, 300, 300, 340, 400);
  for (const x of [350, 700]) {
    await expectInk(page, x, 360);
    await expectInk(page, x, 260, false);
  }
  await page.keyboard.press("ControlOrMeta+z");
  for (const x of [350, 700]) {
    await expectInk(page, x, 260);
    await expectInk(page, x, 360, false);
  }
});

test("undo in the text editor keeps the drawing", async ({ page }) => {
  await rectangle(page);
  await button(page, "Text").click();
  await page.mouse.click(580, 340);
  const editor = page.getByRole("textbox", { name: "Edit text" });
  await editor.pressSequentially("hello");
  await expect(editor).toHaveValue("hello");
  await editor.press("ControlOrMeta+z");
  await expect(editor).toHaveValue("");
  await editor.press("Escape");
  await expect(editor).toBeHidden();
  await expectInk(page, 350, 260);
});

test("pan moves the viewport and zoom reset keeps the pan", async ({ page }) => {
  await rectangle(page);
  await button(page, "Pan").click();
  await drag(page, 800, 400, 800, 480);
  await expectInk(page, 350, 340);
  await expectInk(page, 350, 260, false);
  await button(page, "Zoom in").click();
  await expect(button(page, "Reset zoom")).toHaveText("120%");
  // Zoom around the centre of the 1200 by 800 viewport.
  await expectInk(page, 300, 328);
  await button(page, "Reset zoom").click();
  await expectInk(page, 350, 340);
});

test("a reload restores the board title, shape and zoom", async ({ page }) => {
  await rectangle(page);
  await page.getByRole("button", { name: /^Board options,/ }).click();
  await button(page, "Rename board").click();
  const title = page.getByRole("textbox", { name: "Board title" });
  await title.fill("Sprint sketch");
  await title.press("Enter");
  await button(page, "Zoom in").click();
  await expectInk(page, 300, 232);
  await page.reload();
  await expect(button(page, "Board options, Sprint sketch")).toBeVisible();
  await expect(button(page, "Reset zoom")).toHaveText("120%");
  await expectInk(page, 300, 232);
});

test("grid snapping rounds the top edge to a 20 pixel line", async ({ page }) => {
  await button(page, "Snapping options").click();
  const grid = page.getByRole("checkbox", { name: "Grid" });
  await grid.click();
  await expect(grid).toBeChecked();
  await button(page, "Snapping options").click();
  await rectangle(page, 267, 269);
  await expectInk(page, 350, 260);
});

test("cancelling a clear keeps the example editable", async ({ page }) => {
  await button(page, "Open example").click();
  await page.getByRole("button", { name: /^Board options,/ }).click();
  await button(page, "Clear board").click();
  await button(page, "Cancel").click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(button(page, "Open example")).toBeHidden();
  await button(page, "Select").click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Delete");
  await expect(button(page, "Open example")).toBeVisible();
  await button(page, "Undo").click();
  await expect(button(page, "Open example")).toBeHidden();
});

test.describe("touch input", () => {
  test.use({ viewport: { width: 375, height: 770 }, hasTouch: true, isMobile: true });

  test("a tap makes a pencil mark on a phone-sized screen", async ({ page }) => {
    await button(page, "Pencil").tap();
    await page.touchscreen.tap(170, 350);
    await expectInk(page, 170, 350);
    await button(page, "Undo").tap();
    await expectInk(page, 170, 350, false);
  });
});