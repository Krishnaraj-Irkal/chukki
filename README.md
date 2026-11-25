# Chukki

Chukki is a small drawing app built with React, TypeScript, Vite, and RoughJS. Pick **Line** or **Rectangle** and drag to draw. Pick **Selection** to move a shape, drag a rectangle corner, or move a line endpoint. Drawings live in the current tab and clear on reload.

## Run locally

Use Node 22.21 or a compatible newer version and npm. From the directory containing `package-lock.json`, run the following commands.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. To check the source and produce a production build, run the following.

```sh
npm run lint
npm run build
```

## Project background

This portfolio app began by following Redhwan Nacef’s drawing-app lessons. The canvas drawing and manipulation code follows that series. [Video playlist](https://www.youtube.com/playlist?list=PLSxgVLtIB0IFmQGuVMSE_wDHPW5rq4Ik7) · [Tutorial companion source](https://github.com/redhwannacef/youtube-tutorials/tree/main/excalidraw-tutorial)
