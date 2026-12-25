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
  await expect(field).toHaveValue(/#room=[a-f0-9-]{36}$/);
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