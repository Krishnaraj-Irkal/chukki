import { expect, test } from "@playwright/test";
import { expectInk, rectangle } from "../e2e/canvas.js";

test("the production build saves, shares and passes its security policy", async ({
  page,
  browser,
}) => {
  const problems: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(m.text());
  });
  const response = await page.goto("/");
  expect(response?.headers()["content-security-policy"]).toContain(
    "default-src 'none'",
  );
  await rectangle(page);
  await expectInk(page, 350, 260);
  await page.reload();
  await expectInk(page, 350, 260);

  await page.getByRole("button", { name: "Text", exact: true }).click();
  await page.mouse.click(580, 440);
  await page.getByRole("textbox", { name: "Edit text" }).fill("hello");
  await page.mouse.click(800, 600);
  for (const format of ["PNG image", "SVG vector"]) {
    await page.getByRole("button", { name: "Export" }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: format }).click();
    await download;
  }

  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("button", { name: "Start live room" }).click();
  const link = page.getByRole("textbox", { name: "Room link" });
  const guest = await browser.newPage();
  try {
    await guest.goto(await link.inputValue());
    await expect(guest.getByText("2 online", { exact: true })).toBeVisible();
  } finally {
    await guest.close();
  }
  await expect(page.getByText("1 online", { exact: true })).toBeVisible();
  expect(problems).toEqual([]);
});
