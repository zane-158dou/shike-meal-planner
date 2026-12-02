"use client";

import { useEffect, useRef, type ReactNode } from "react";

export function ShikeDialog({ titleId, className = "", onDismiss, children }: {
  titleId: string;
  className?: string;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const trigger = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    const viewport = window.visualViewport;
    const fitViewport = () => {
      if (viewport) dialog.style.setProperty("--usable-viewport", Math.floor(viewport.height) + "px");
    };
    document.body.style.overflow = "hidden";
    fitViewport();
    viewport?.addEventListener("resize", fitViewport);
    dialog.showModal();
    return () => {
      viewport?.removeEventListener("resize", fitViewport);
      dialog.close();
      document.body.style.overflow = previousOverflow;
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  return <dialog
    ref={dialogRef}
    className={`modal ${className}`}
    aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onDismiss(); }}
    onClick={event => { if (event.target === event.currentTarget) onDismiss(); }}
  ><div className="modal-inner">{children}</div></dialog>;
}
