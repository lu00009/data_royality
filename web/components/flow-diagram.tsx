"use client";

import { computeSplit, dollars } from "@dataroyalty/shared";
import { useState } from "react";
import { Button } from "./button";

const split = computeSplit(1_000_000n, 500, 4_000, 2); // the demo's settings: 5% fee, 40% share

const targets = [
  { name: "Model provider", amount: split.providerAmount, fill: "fill-provider", y: 0 },
  { name: "Recipe author", amount: split.perDataset, fill: "fill-dataset", y: 140 },
  { name: "Clinic", amount: split.perDataset, fill: "fill-dataset", y: 200 },
  { name: "Protocol fee", amount: split.protocolAmount, fill: "fill-protocol", y: 262 },
];
const SCALE = 200; // height of $1.00 in the drawing
const LEFT = 14;
const RIGHT = 180;

/** One $1.00 payment flowing to each party. Every band is as thick as its share. */
export function FlowDiagram() {
  const [run, setRun] = useState(0);
  let sourceY = 40;
  return (
    <figure className="w-full max-w-md">
      <svg key={run} viewBox="0 0 330 290" role="img" aria-labelledby="flow-title" className="w-full">
        <title id="flow-title">
          {`A $1.00 question splits into ${targets.map((t) => `${dollars(t.amount)} for ${t.name}`).join(", ")}.`}
        </title>
        <text x={0} y={278} className="fill-ink text-[15px] font-semibold">
          $1.00 question
        </text>
        <rect x={0} y={40} width={LEFT} height={SCALE} rx={2} className="fill-ink" />
        <g className="animate-flow">
          {targets.map(({ name, amount, fill, y }) => {
            const height = (Number(amount) / 1_000_000) * SCALE;
            const top = sourceY;
            sourceY += height;
            const mid = (LEFT + RIGHT) / 2;
            const band =
              `M${LEFT},${top} C${mid},${top} ${mid},${y} ${RIGHT},${y} V${y + height} ` +
              `C${mid},${y + height} ${mid},${top + height} ${LEFT},${top + height} Z`;
            // Thin bands are shorter than their two lines of text, so centre the text on the band.
            const textY = Math.max(y + height / 2, 14);
            return (
              <g key={name}>
                <path d={band} className={fill} opacity={0.28} />
                <rect x={RIGHT} y={y} width={12} height={height} rx={2} className={fill} />
                <text x={RIGHT + 22} y={textY - 3} className="fill-ink text-[14px]">
                  {name}
                </text>
                <text x={RIGHT + 22} y={textY + 15} className="fill-ink text-[15px] font-semibold">
                  {dollars(amount)}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
      <figcaption className="mt-3 flex flex-wrap items-center gap-3 text-sm text-muted">
        <Button look="secondary" onClick={() => setRun(run + 1)}>
          Play again
        </Button>
        Example: two datasets used, 40% contributor share, 5% protocol fee.
      </figcaption>
    </figure>
  );
}
