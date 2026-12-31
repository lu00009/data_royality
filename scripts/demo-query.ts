// Runs one paid query end to end: quote -> refused without payment -> pay -> answer.
// Usage: pnpm demo:query "your question"
import { dollars } from "@dataroyalty/shared";
import { approve, deployment, pay, requestAnswer, requestQuote } from "./client";
import { printSplit } from "./lib";

const question = process.argv[2] ?? "Which soup recipe suits a patient with high blood pressure?";
console.log(`Question: ${question}\n`);

const quoted = await requestQuote(question);
if (quoted.status !== 200) throw new Error(quoted.body.error.message);
const { quote, datasetIds, datasetNames } = quoted.body;
console.log(`1. Quote: ${dollars(BigInt(quote.price))}, using ${datasetNames.join(" and ")}`);

// The approval is a real transaction, but it is not a payment.
const approvalHash = await approve(BigInt(quote.price));
const early = await requestAnswer(question, quoted.body, approvalHash);
if (early.status !== 402) throw new Error(`Expected a refusal before payment, got ${early.status}`);
console.log(`2. Asked before paying: refused (${early.status}) "${early.body.error.message}"`);

const receipt = await pay(quoted.body);
console.log(`3. Paid in transaction ${receipt.transactionHash}`);
const names = Object.fromEntries(datasetIds.map((id, i) => [id, datasetNames[i]!]));
printSplit(receipt.logs, deployment.registry, quote.queryHash, names);

const answered = await requestAnswer(question, quoted.body, receipt.transactionHash);
if (answered.status !== 200) throw new Error(answered.body.error.message);
console.log(`4. Answer:\n\n${answered.body.answer}\n`);
console.log("Sources used:");
for (const source of answered.body.sources) {
  console.log(`  ${source.name} (${source.category}) earned ${dollars(BigInt(source.amount))}`);
}
