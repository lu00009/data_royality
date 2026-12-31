import { expect, test } from "@playwright/test";
import { getDeployment } from "@dataroyalty/shared";
import { payFor } from "./chain";

const { datasetFiles } = getDeployment(31337);
const recipes = BigInt(datasetFiles["home-recipes.json"]!);
const clinic = BigInt(datasetFiles["clinic-notes.json"]!);

test("a new payment appears within seconds, without a wallet or a reload", async ({ page }) => {
  await page.goto("/explorer");
  const feed = page.getByTestId("feed");
  await expect(feed.getByText("Technical details").first()).toBeVisible();

  const { queryHash } = await payFor([recipes, clinic], 1);
  const item = feed.locator("> li").filter({ hasText: queryHash });
  await expect(item).toHaveCount(1, { timeout: 10_000 });
  await expect(item).toContainText("$1.00");
  await expect(item).toContainText("OpenModel$0.57");
  await expect(item).toContainText("Home Recipes$0.19");
  await expect(item).toContainText("Clinic Notes$0.19");
  await expect(item).toContainText("Protocol fee$0.05");

  await expect(page.getByRole("listitem").filter({ hasText: "OpenModel" }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Top datasets" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test("the landing page explains the split and its limits", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("img", { name: /\$0\.57 for Model provider/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Honest limits" })).toBeVisible();
  await expect(page.getByText("The contract can’t prove which data shaped an answer.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole("link", { name: "Try the demo" }).click();
  await expect(page.getByRole("heading", { name: "Ask, pay, see who gets paid" })).toBeVisible();
});
