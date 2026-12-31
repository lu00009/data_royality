"use client";

import { friendlyError } from "@/lib/errors";
import { useRegistryWrite } from "@/lib/registry";
import { Button } from "./button";
import { Icon } from "./icon";
import { Notice } from "./notice";

/** Shows whether a dataset or model is on, and lets its owner change that. */
export function ActiveToggle(props: {
  id: bigint;
  name: string;
  active: boolean;
  functionName: "setDatasetActive" | "setProviderActive";
  offText: string;
}) {
  const { id, name, active } = props;
  const write = useRegistryWrite(props.functionName);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className={`flex items-center gap-1.5 text-sm ${active ? "text-dataset" : "text-muted"}`}>
          <Icon name={active ? "check" : "circle"} />
          {active ? "On" : props.offText}
        </span>
        <Button
          look="secondary"
          aria-label={`Turn ${active ? "off" : "on"} ${name}`}
          disabled={write.isPending}
          onClick={() => write.mutate([id, !active])}
        >
          {write.isPending ? "Saving…" : active ? "Turn off" : "Turn on"}
        </Button>
      </div>
      {write.error && <Notice kind="error">{friendlyError(write.error)}</Notice>}
    </div>
  );
}
