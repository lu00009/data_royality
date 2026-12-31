import { expect, test, type Page } from "@playwright/test";
import { resetProtocol } from "./chain";
import { installWallet } from "./wallet";

test.describe.configure({ mode: "serial" });
test.afterEach(resetProtocol);

async function open(page: Page, accountIndex: number) {
  await installWallet(page, accountIndex);
  await page.goto("/admin");
  await page.getByRole("main").getByRole("button", { name: "Connect MetaMask" }).click();
}

test("the admin changes the fee, pauses payments, and withdraws the protocol's share", async ({ page, context }) => {
  await open(page, 0);
  const settings = page.getByTestId("settings");
  await expect(settings).toContainText("Protocol fee: 5%");

  await page.getByLabel("Protocol fee, in percent").fill("5.01");
  await expect(page.getByRole("button", { name: "Save fee" })).toBeDisabled();
  await page.getByLabel("Protocol fee, in percent").fill("2.5");
  await page.getByRole("button", { name: "Save fee" }).click();
  await expect(settings).toContainText("Protocol fee: 2.5%");

  await page.getByRole("button", { name: "Pause payments" }).click();
  await expect(settings).toContainText("Payments are paused");

  // While paused: no prices for new questions, but withdrawals still work.
  const asker = await context.newPage();
  await installWallet(asker, 8);
  await asker.goto("/ask");
  await asker.getByRole("main").getByRole("button", { name: "Connect MetaMask" }).click();
  await asker.getByRole("button", { name: "Give me an easy lentil recipe" }).click();
  await asker.getByRole("button", { name: "See the price" }).click();
  await expect(asker.getByText("Payments are paused right now.")).toBeVisible();

  await page.getByRole("button", { name: "Withdraw to my wallet" }).click();
  await expect(page.getByText("Your earnings are in your wallet.")).toBeVisible();

  await page.getByRole("button", { name: "Turn payments on" }).click();
  await expect(settings).toContainText("Payments are on");
});

test("other accounts can look but not change anything", async ({ page }) => {
  await open(page, 1);
  await expect(page.getByTestId("settings")).toContainText("Payments are on");
  await expect(page.getByText("This wallet isn’t the admin")).toBeVisible();
  await expect(page.getByRole("button", { name: "Pause payments" })).toHaveCount(0);
});
