import { expect, type Page } from "@playwright/test";

export async function drag(
  page: Page,
  x: number,
  y: number,
  endX: number,
  endY: number,
) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(endX, endY, { steps: 12 });
  await page.mouse.up();
}

export async function rectangle(page: Page, x = 260, y = 260) {
  await page.getByLabel("Rectangle", { exact: true }).click();
  await drag(page, x, y, x + 180, y + 120);
}

export async function expectInk(
  page: Page,
  x: number,
  y: number,
  present = true,
) {
  const board = page.locator("canvas");
  await expect(board).toBeVisible();
  await expect
    .poll(
      () =>
        board.evaluate(
          (canvas: HTMLCanvasElement, point) => {
            const box = canvas.getBoundingClientRect();
            const px = ((point.x - box.left) * canvas.width) / box.width;
            const py = ((point.y - box.top) * canvas.height) / box.height;
            const ctx = canvas.getContext("2d");
            if (!ctx) throw new Error("Missing canvas context");
            const rgba = ctx.getImageData(
              Math.round(px) - 6,
              Math.round(py) - 6,
              13,
              13,
            ).data;
            for (let i = 0; i < rgba.length; i += 4) {
              if (
                rgba[i + 3] > 120 &&
                Math.max(rgba[i], rgba[i + 1], rgba[i + 2]) < 145
              )
                return true;
            }
            return false;
          },
          { x, y },
        ),
      { message: "Checking for a dark mark at (" + x + ", " + y + ")" },
    ).toBe(present);
}
