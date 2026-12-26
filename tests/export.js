import { example } from "../src/utils/example.ts";
import { exportBounds, toPng, toSvg } from "../src/utils/exportBoard.ts";
import "../src/index.css";
const result = document.querySelector("#result");
document.body.style.overflow = "auto";
async function check() {
  await document.fonts.load('24px "Inter Variable"');
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const board = example(ctx);
  const { width, height } = exportBounds(board.shapes);
  const png = await toPng(board);
  const svg = new Blob([toSvg(board)], { type: "image/svg+xml" });
  for (const [image, scale] of [
    [png, 2],
    [svg, 1],
  ]) {
    const img = new Image();
    img.src = URL.createObjectURL(image);
    await img.decode();
    if (img.naturalWidth !== width * scale || img.naturalHeight !== height * scale)
      throw new Error("Unexpected size for " + image.type);
    canvas.width = width;
    canvas.height = height;
    ctx.drawImage(img, 0, 0, width, height);
    const pixels = ctx.getImageData(0, 0, width, height).data;
    let ink = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i + 3] === 255 && pixels[i] < 235) ink++;
    if (ink < 5000) throw new Error("Missing drawing for " + image.type);
    img.width = 520;
    img.alt = image.type;
    document.body.append(img);
    URL.revokeObjectURL(img.src);
  }
  result.textContent =
    "Passed. Both PNG and SVG decoded with the expected dimensions and visible drawing.";
}
check().catch((e) => {
  result.textContent = "Failed. " + e.message;
});
