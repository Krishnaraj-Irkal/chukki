import { test } from "@playwright/test";
import { drag, expectInk, rectangle } from "./canvas.ts";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("once undo removes a whole rectangle, then redo restores it", async ({
  page,
}) => {
  await expectInk(page, 350, 260, false);
  await rectangle(page);
  await expectInk(page, 350, 260);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expectInk(page, 350, 260, false);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expectInk(page, 350, 260);
});

test("a line drawn backwards reaches its midpoint", async ({ page }) => {
  await page.getByLabel("Line", { exact: true }).click();
  await drag(page, 650, 440, 350, 300);
  await expectInk(page, 500, 370);
});

test("a single pencil click paints a dot", async ({ page }) => {
  await page.getByLabel("Pencil", { exact: true }).click();
  await page.mouse.click(355, 425);
  await expectInk(page, 355, 425);
});
