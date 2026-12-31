import { expect, test, type Page } from "@playwright/test";
import { getDeployment } from "@dataroyalty/shared";
import { lastDatasetId, payFor } from "./chain";
import { anvilAccount, installWallet } from "./wallet";

async function open(page: Page, path: string, accountIndex: number) {
  await installWallet(page, accountIndex);
  await page.goto(path);
  await page.getByRole("main").getByRole("button", { name: "Connect MetaMask" }).click();
  await expect(page.getByRole("heading", { name: "Earnings" })).toBeVisible();
}

const expectNoSidewaysScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

const dollarsIn = async (page: Page, testId: string) => Number((await page.getByTestId(testId).innerText()).replace(/[$,]/g, ""));

test("a contributor registers data, sees it earn, and withdraws to their wallet", async ({ page }) => {
  await open(page, "/contribute", 3); // Contract Clauses owner
  const name = `Test data ${Date.now()}`;
  const file = { name: "data.txt", mimeType: "text/plain", buffer: Buffer.from(name) };

  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Category").fill("Testing");
  await page.getByLabel("File").setInputFiles(file);
  await expect(page.getByText(/Fingerprint: 0x[0-9a-f]{64}/)).toBeVisible();
  await page.getByRole("button", { name: "Register dataset" }).click();
  await expect(page.getByText("Saved permanently. Your dataset is registered.")).toBeVisible();

  const item = page.getByRole("listitem").filter({ hasText: name });
  await expect(item).toContainText("used 0 times");
  await expect(item).toContainText("$0.00");

  await payFor([await lastDatasetId()], 5);
  await expect(item).toContainText("used 1 time", { timeout: 15_000 }); // appears without a reload
  await expect(item).toContainText("$0.38");

  await page.getByRole("button", { name: "Withdraw to my wallet" }).click();
  await expect(page.getByText("Your earnings are in your wallet.")).toBeVisible();
  await expect(page.getByTestId("ready")).toHaveText("$0.00");
  await expect(page.getByRole("button", { name: "Withdraw to my wallet" })).toBeDisabled();
  await expect(page.getByTestId("balance")).toHaveText(/^\$(?!0\.00)/);
  await expect(item).toContainText("$0.38"); // the record of past earnings stays

  await page.getByRole("button", { name: `Turn off ${name}` }).click();
  await expect(item).toContainText("Off for new questions");
  await page.getByRole("button", { name: `Turn on ${name}` }).click();
  await expect(page.getByRole("button", { name: `Turn off ${name}` })).toBeVisible();

  await page.getByLabel("File").setInputFiles(file);
  await expect(page.getByText(`already registered as “${name}”`)).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test("a provider registers a model, previews the split, edits it and withdraws", async ({ page }) => {
  const recipes = BigInt(getDeployment(31337).datasetFiles["home-recipes.json"]!);
  await payFor([recipes], 2); // so there is something to withdraw
  await open(page, "/provider", 4); // OpenModel owner
  await expect(page.getByRole("listitem").filter({ hasText: "OpenModel" })).toContainText("$1.00 per question, 40%");

  const name = `Test model ${Date.now()}`;
  await page.getByLabel("Model name").fill(name);
  const preview = page.getByTestId("share-preview");
  await expect(preview).toContainText("$0.57");
  await page.getByLabel(/Share for data contributors/).fill("90");
  await expect(preview).toContainText("$0.095");
  await expect(preview).toContainText("$0.855");
  await expect(preview).toContainText("$0.05");

  const register = page.getByRole("button", { name: "Register model" });
  await page.getByLabel("Signing address").fill("0x123");
  await expect(page.getByText("This isn’t a valid address.")).toBeVisible();
  await expect(register).toBeDisabled();
  await page.getByLabel("Signing address").fill(anvilAccount(6).address);
  await page.getByLabel("Price per question, in dollars").fill("0");
  await expect(register).toBeDisabled();
  await page.getByLabel("Price per question, in dollars").fill("0.25");
  await register.click();
  await expect(page.getByText("Saved permanently. Your model is registered.")).toBeVisible();

  const item = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name }) });
  await expect(item).toContainText("$0.25 per question, 90%");
  await item.getByRole("button", { name: `Edit ${name}` }).click();
  await item.getByLabel("Price per question, in dollars").fill("0.5");
  await item.getByRole("button", { name: "Save changes" }).click();
  await expect(item).toContainText("$0.50 per question, 90%");
  await expectNoSidewaysScroll(page);

  await expect.poll(() => dollarsIn(page, "ready")).toBeGreaterThan(0);
  const before = await dollarsIn(page, "balance");
  await page.getByRole("button", { name: "Withdraw to my wallet" }).click();
  await expect(page.getByText("Your earnings are in your wallet.")).toBeVisible();
  await expect.poll(() => dollarsIn(page, "balance")).toBeGreaterThan(before);
});
