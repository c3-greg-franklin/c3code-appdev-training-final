/**
 * Small icon button at the bottom of the left navigation that puts the app's data and model back to the base state
 * of the training (`AssetCareSetup.startReset` → `resetToBase`). Opens a confirmation modal first; while the reset
 * runs (about two minutes) the modal shows progress, and the page reloads when it is done.
 *
 * Only shown to users who may call `AssetCareSetup.startReset` (Admin / workspace owner); the server enforces it too.
 * It resets data, not code: the modal tells the attendee to reset their code from the Git menu first.
 */
import React, { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import { api, errorMessage } from "@/api/assetCareApi";
import { useAppInfo } from "@/contexts/AppInfoProvider";
import { Button } from "@/components/ui/button";
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalFooterActions,
  ModalHeader,
  ModalSubtitle,
  ModalTitle,
} from "@/components/ui/modal";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Spinner } from "@/components/ui/spinner";
import { ErrorMessage } from "./ErrorMessage";

type Phase = "confirm" | "running" | "done" | "failed";
const POLL_MS = 5000;

export function RestartAppButton() {
  const { info } = useAppInfo();
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("confirm");
  const [actionId, setActionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Poll the background reset every 5 s while it runs.
  useEffect(() => {
    if (phase !== "running" || !actionId) return;
    let cancelled = false;
    const timer = window.setInterval(() => {
      api
        .resetStatus(actionId)
        .then((status) => {
          if (cancelled) return;
          if (status.state === "done") {
            setPhase("done");
            window.setTimeout(() => window.location.reload(), 1500);
          } else if (status.state === "failed") {
            setError(status.error ?? "The reset failed.");
            setPhase("failed");
          }
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setError(errorMessage(err));
            setPhase("failed");
          }
        });
    }, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [phase, actionId]);

  if (!info?.user.canReset) return null;

  const start = async () => {
    setError(null);
    try {
      const id = await api.startReset();
      setActionId(id);
      setPhase("running");
    } catch (err: unknown) {
      setError(errorMessage(err));
      setPhase("failed");
    }
  };

  const onOpenChange = (next: boolean) => {
    if (phase === "running") return; // keep the modal up until the reset finishes
    setOpen(next);
    if (!next) {
      setPhase("confirm");
      setError(null);
    }
  };

  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            appearance="secondary"
            size="icon-sm"
            aria-label="Restart app"
            onClick={() => setOpen(true)}
          >
            <RotateCcw className="size-4" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="right">Restart app</TooltipContent>
      </Tooltip>
      <ModalContent width={460}>
        <ModalHeader hideClose={phase === "running"}>
          <ModalTitle>Restart the app?</ModalTitle>
          <ModalSubtitle>
            Are you sure you want to restart the app?
          </ModalSubtitle>
        </ModalHeader>
        <ModalBody>
          {phase === "confirm" && (
            <div className="flex flex-col gap-2 text-c3-regular-body-p2">
              <p>
                This puts the data and the risk model back to the start of the
                training:
              </p>
              <ul className="list-disc pl-5">
                <li>
                  records you added are deleted, including those of types you
                  created;
                </li>
                <li>
                  sites, assets, work orders, failures and sensor readings are
                  reloaded;
                </li>
                <li>
                  model versions after asset-risk-v1 are removed and every asset
                  is rescored.
                </li>
              </ul>
              <p className="text-[var(--c3-style-basic-fg-neutral)]">
                Your code is not changed. To start over completely, reset your
                code to the training base from the Git menu first, then restart
                the app.
              </p>
            </div>
          )}
          {phase === "running" && (
            <div className="flex items-center gap-3 text-c3-regular-body-p2">
              <Spinner size="md" /> Restarting… this takes about two minutes.
              Keep this tab open.
            </div>
          )}
          {phase === "done" && (
            <p className="text-c3-regular-body-p2">Done. Reloading the app…</p>
          )}
          {phase === "failed" && error && (
            <ErrorMessage title="Restart failed" message={error} />
          )}
        </ModalBody>
        {(phase === "confirm" || phase === "failed") && (
          <ModalFooter>
            <ModalFooterActions className="gap-2">
              <Button
                variant="outline"
                appearance="secondary"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button variant="solid" appearance="danger" onClick={start}>
                {phase === "failed" ? "Try again" : "Restart app"}
              </Button>
            </ModalFooterActions>
          </ModalFooter>
        )}
      </ModalContent>
    </Modal>
  );
}
