import { expect, test} from "@playwright/test";
import {expectInk,rectangle} from "./canvas.js";

test("a guest draws in the room and the host can return to a private board", async({
  page:host,
  browser,
}) => {
  await host.goto("/");
  await host.getByRole("button",{name:"Share",exact:true}).click();
  await host.getByRole("button",{name:"Start live room"}).click();
  const field = host.getByRole("textbox",{name:"Room link"});
  await expect(field).toHaveValue(/#room=[a-f0-9-]{36}\.[\w-]{43}$/);
  const url = await field.inputValue();
  await host.getByRole("button",{name:"Close", exact:true}).click();

  const guest = await browser.newPage({viewport:{width:1200,height:800}});
  try {
    await guest.goto(url);
    await expect(host.getByText("2 online",{exact:true})).toBeVisible();
    await expect(guest.getByText("2 online",{exact:true})).toBeVisible();
    await expectInk(host,350,260,false);
    await rectangle(guest);
    await expectInk(host,350,260);
    await host.getByRole("button", {name:"Return to my board"}).click();
    await expect(host.getByRole("button",{name:"Open example"})).toBeVisible();
    await expectInk(host,350,260,false);
    await expectInk(guest,350,260)
  } finally {
    await guest.close();
  }
})

test("a dropped connection comes back by itself and sends the unsaved edit", async ({
  page,
}) => {
  let drop = () => {};
  let deaf = false;
  await page.routeWebSocket(/chukki-live/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((message) => {
      if (!deaf) server.send(message);
    });
    drop = () => {
      deaf = false;
      server.close();
      ws.close({ code: 1011 });
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("button", { name: "Start live room" }).click();
  await expect(page.getByText("1 online", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();

  deaf = true;
  await rectangle(page);
  await expect(page.getByText("Syncing...")).toBeVisible();
  drop();
  await expect(page.getByRole("alert")).toContainText("Reconnecting");
  await expect(page.getByRole("alert")).toBeHidden();
  await expect(page.getByText(/^\d online$/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/^\d online$/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Export" })).toBeVisible();
  await page.getByRole("button", { name: "Export" }).click();
  await expect(page.getByRole("button", { name: "PNG image" })).toBeEnabled();
});

test("an expired link explains what happened", async ({ page }) => {
  await page.goto("/#room=" + crypto.randomUUID() + "." + "a".repeat(43));
  await expect(page.getByRole("alert")).toContainText("Room expired or not found");
  await page.getByRole("button", { name: "Return to my board" }).click();
  await expect(page.getByRole("button", { name: "Open example" })).toBeVisible();
});

test("a view-only guest can watch and move around but not edit", async ({
  page: host,
  browser,
}) => {
  await host.goto("/");
  await host.getByRole("button", { name: "Share", exact: true }).click();
  await host.getByRole("button", { name: "Start live room" }).click();
  const field = host.getByRole("textbox", { name: "View-only link" });
  await expect(field).toHaveValue(/#view=[a-f0-9]{64}\.[\w-]{43}$/);
  const url = await field.inputValue();
  await host.getByRole("button", { name: "Close", exact: true }).click();

  const guest = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  try {
    await guest.goto(url);
    await expect(guest.getByText("View only", { exact: true })).toBeVisible();
    await expect(host.getByText("2 online", { exact: true })).toBeVisible();
    await expect(guest.getByRole("group", { name: "Drawing tools" })).toBeHidden();
    await rectangle(host);
    await expectInk(guest, 350, 260);

    await guest.keyboard.press("Control+a");
    await guest.keyboard.press("Delete");
    await guest.getByRole("button", { name: /^Board options/ }).click();
    await expect(guest.getByRole("button", { name: "Clear board" })).toBeDisabled();
    await expect(guest.getByRole("button", { name: "Rename board" })).toBeDisabled();
    await guest.keyboard.press("Escape");
    await guest.mouse.move(700, 600);
    await guest.mouse.down();
    await guest.mouse.move(700, 680, { steps: 4 });
    await guest.mouse.up();
    await expectInk(guest, 350, 340);
    await expectInk(host, 350, 260);

    await guest.getByRole("button", { name: "Share", exact: true }).click();
    await expect(guest.getByRole("textbox", { name: "View-only link" })).toHaveValue(url);
    await expect(guest.getByRole("textbox", { name: "Room link" })).toHaveCount(0);
  } finally {
    await guest.close();
  }
});

test("the server never receives the board or the secret in readable form", async ({
  page: host,
  browser,
}) => {
  const sent: string[] = [];
  host.on("websocket", (ws) => {
    sent.push(ws.url());
    ws.on("framesent", (frame) => sent.push(String(frame.payload)));
  });
  host.on("request", (request) => sent.push(request.url()));
  await host.goto("/");
  await host.getByRole("button", { name: "Share", exact: true }).click();
  await host.getByRole("button", { name: "Start live room" }).click();
  const field = host.getByRole("textbox", { name: "Room link" });
  await expect(field).toHaveValue(/#room=/);
  const url = await field.inputValue();
  await host.getByRole("button", { name: "Close", exact: true }).click();
  await rectangle(host);
  await expect(host.getByText("1 online", { exact: true })).toBeVisible();

  const all = sent.join("\n");
  expect(all).toContain('"type":"edit"');
  expect(all).not.toContain(url.split(".").at(-1));
  expect(all).not.toMatch(/Untitled board|rectangle|shapes|"put"/);

  const guest = await browser.newPage();
  try {
    await guest.goto(url.slice(0, -43) + "b".repeat(43));
    await expect(guest.getByRole("alert")).toContainText("Could not unlock this room");
    await guest.goto("about:blank");
    await guest.goto(url.slice(0, -44));
    await expect(guest.getByRole("alert")).toContainText("This link is incomplete");
  } finally {
    await guest.close();
  }
});

test("a used-up free limit is explained and the drawing can be exported", async ({
  page,
}) => {
  let pause = () => {};
  await page.routeWebSocket(/chukki-live/, (ws) => {
    ws.connectToServer();
    pause = () => ws.close({ code: 4001 });
  });
  await page.goto("/");
  await rectangle(page);
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("button", { name: "Start live room" }).click();
  await expect(page.getByText("1 online", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  pause();
  await expect(page.getByRole("alert")).toContainText("Live rooms are paused until");
  await page.getByRole("button", { name: "Export" }).click();
  await expect(page.getByRole("button", { name: "PNG image" })).toBeEnabled();
  await page.getByRole("button", { name: "Return to my board" }).click();
  await expect(page.getByText("Saved locally")).toBeVisible();
  await expectInk(page, 350, 260);
});
