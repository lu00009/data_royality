import { expect, test, type Page } from "@playwright/test";
import { getDeployment, registryAbi } from "@dataroyalty/shared";
import { createWalletClient, http } from "viem";
import { foundry } from "viem/chains";
import { anvilAccount, installWallet } from "./wallet";

// Anvil accounts 0 to 6 are used by the seed script. Each paying test has its own account, so the
// tests can run at the same time.
const QUESTION = "Which soup recipe suits a patient with high blood pressure?";

async function connect(page: Page) {
  await page.goto("/ask");
  await page.getByRole("banner").getByRole("button", { name: "Connect MetaMask" }).click();
  await expect(page.getByRole("button", { name: "Disconnect" })).toBeVisible();
}

async function getPrice(page: Page) {
  await page.getByRole("button", { name: QUESTION }).click();
  await page.getByRole("button", { name: "See the price" }).click();
  await expect(page.getByText("This query will use 2 datasets and cost $1.00.")).toBeVisible();
}

async function getUsdc(page: Page) {
  await page.getByRole("banner").getByRole("button", { name: "Get test USDC" }).click();
  await expect(page.getByTestId("balance")).toHaveText(/^\$[1-9]/);
}

test("ask, pay and see the split and the answer", async ({ page }) => {
  await installWallet(page, 7, 1); // starts on the wrong network
  await connect(page);
  await page.getByRole("button", { name: /Wrong network, switch/ }).click();
  await expect(page.getByRole("banner").getByText("Anvil (local)")).toBeVisible();
  await getUsdc(page);
  await getPrice(page);

  const expectSplit = async () => {
    await expect(page.getByRole("listitem").filter({ hasText: "OpenModel" })).toContainText("$0.57");
    await expect(page.getByRole("listitem").filter({ hasText: "Data contributor" })).toContainText(["$0.19", "$0.19"]);
    await expect(page.getByRole("listitem").filter({ hasText: "Protocol fee" })).toContainText("$0.05");
  };
  await expectSplit(); // the preview, before paying
  await expect(page.getByTestId("answer")).toHaveCount(0);

  await page.getByRole("button", { name: "Pay $1.00" }).click();
  await expect(page.getByRole("heading", { name: "$1.00 paid and split" })).toBeInViewport();
  await expectSplit(); // the recorded split
  await expect(page.getByTestId("answer")).toContainText("chicken soup");
  await expect(page.getByTestId("sources")).toContainText("Home Recipes (cooking) earned $0.19");
  await page.getByText("Technical details").click();
  await expect(page.getByText(/^0x[0-9a-f]{64}$/)).toHaveCount(2);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow, "the page must not scroll sideways on a phone").toBeLessThanOrEqual(0);
});

test("cancelling in the wallet changes nothing and can be retried", async ({ page }) => {
  await installWallet(page, 8);
  await connect(page);
  await getUsdc(page);
  await getPrice(page);

  await page.evaluate(() => Object.assign(window, { rejectNext: true }));
  await page.getByRole("button", { name: "Pay $1.00" }).click();
  await expect(page.getByText("You cancelled this in your wallet.")).toBeVisible();

  await page.getByRole("button", { name: "Pay $1.00" }).click();
  await expect(page.getByTestId("answer")).toBeVisible();
});

test("a paid answer survives a failed request and a page reload", async ({ page }) => {
  await installWallet(page, 9);
  await connect(page);
  await getUsdc(page);
  await getPrice(page);

  await page.route("**/api/gateway/answer", (route) => route.abort());
  await page.getByRole("button", { name: "Pay $1.00" }).click();
  await expect(page.getByText("The gateway can't be reached.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Try getting the answer again" })).toBeVisible();

  await page.unroute("**/api/gateway/answer");
  await page.reload();
  await page.getByRole("button", { name: "Get my answer" }).click();
  await expect(page.getByTestId("answer")).toContainText("chicken soup");
  await page.reload();
  await expect(page.getByRole("button", { name: "Get my answer" })).toHaveCount(0);
});

test("a payment that failed on the blockchain is not shown as paid", async ({ page }) => {
  // Withdrawing with no earnings reverts. A fixed gas limit skips the check that would stop it.
  const wallet = createWalletClient({ account: anvilAccount(6), chain: foundry, transport: http() });
  const { registry } = getDeployment(foundry.id);
  const txHash = await wallet.writeContract({ address: registry, abi: registryAbi, functionName: "withdraw", gas: 100_000n });

  await page.goto("/ask");
  await page.evaluate((txHash) => {
    const quoted = { quote: { queryHash: txHash, price: "1000000", expiry: "0" }, datasetIds: [1], datasetNames: ["Home Recipes"] };
    localStorage.setItem("dataroyalty:paid-question", JSON.stringify({ question: "A question", quoted, txHash }));
  }, txHash);
  await page.reload();
  await page.getByRole("button", { name: "Get my answer" }).click();
  await expect(page.getByText("no test USDC was taken")).toBeVisible();
  await expect(page.getByText("You paid for")).toHaveCount(0);
});

test("an expired price must be renewed", async ({ page }) => {
  await page.clock.install();
  await installWallet(page, 6);
  await connect(page);
  await getPrice(page);
  await page.clock.fastForward("06:00");
  await expect(page.getByText("This price has expired.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Pay $1.00" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Get a new price" })).toBeVisible();
});

test("explains what to do without a wallet or without test USDC", async ({ page, context }) => {
  await page.goto("/ask");
  await page.getByRole("main").getByRole("button", { name: "Connect MetaMask" }).click();
  await expect(page.getByRole("main").getByRole("link", { name: "Install MetaMask" })).toBeVisible();

  const noMoney = await context.newPage();
  await installWallet(noMoney, 6); // the gateway's own account, which never holds USDC
  await connect(noMoney);
  await getPrice(noMoney);
  await expect(noMoney.getByText("You need $1.00 in test USDC to pay.")).toBeVisible();
  await expect(noMoney.getByRole("button", { name: "Pay $1.00" })).toBeDisabled();
});

test("a question outside the licensed data is not charged", async ({ page }) => {
  await installWallet(page, 6);
  await connect(page);
  await page.getByLabel(/This model answers from/).fill("Who won the football match?");
  await page.getByRole("button", { name: "See the price" }).click();
  await expect(page.getByText("No licensed dataset covers this question")).toBeVisible();
});
