import {expect,test} from "@playwright/test";
import {expectInk,rectangle} from "../e2e/canvas.js";

test("the production build ignores room links and still allows solo drawing", async ( {page}) => {
  await page.goto("/#room=11111111-1111-4111-8111-111111111111");
  await expect(page.getByRole("button",{name:"Open example"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Share",exact:true})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Return to my board"})).toHaveCount(0);
  await rectangle(page);
  await expectInk(page,350,260);
  await page.reload();
  await expectInk(page,350,260);
})