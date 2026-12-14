import React, { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import "./MessageModal.css";

// Small inline icons - emoji render differently on every phone
const ICONS = {
  info: (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="10" fill="currentColor" />
      <rect x="11" y="10" width="2" height="7" rx="1" fill="#fff" />
      <circle cx="12" cy="7.2" r="1.3" fill="#fff" />
    </svg>
  ),
  success: (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="10" fill="currentColor" />
      <path
        d="M7.5 12.5l3 3 6-6.5"
        fill="none"
        stroke="#fff"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  warning: (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M10.3 3.4L1.9 18a2 2 0 001.7 3h16.8a2 2 0 001.7-3L13.7 3.4a2 2 0 00-3.4 0z"
        fill="currentColor"
      />
      <rect x="11" y="8.5" width="2" height="6.5" rx="1" fill="#fff" />
      <circle cx="12" cy="17.6" r="1.25" fill="#fff" />
    </svg>
  ),
  error: (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="10" fill="currentColor" />
      <path
        d="M8.5 8.5l7 7M15.5 8.5l-7 7"
        stroke="#fff"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  ),
};

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Number of open modals - the page scroll stays locked until the last closes
let openModalCount = 0;

const lockPageScroll = () => {
  openModalCount += 1;
  document.documentElement.classList.add("quiz-modal-open");
  document.body.classList.add("quiz-modal-open");
};

const unlockPageScroll = () => {
  openModalCount = Math.max(0, openModalCount - 1);
  if (openModalCount === 0) {
    document.documentElement.classList.remove("quiz-modal-open");
    document.body.classList.remove("quiz-modal-open");
  }
};

/**
 * Accessible message / confirm dialog.
 *
 * - variant: "info" | "success" | "warning" | "error"
 * - onClose: called by the x button, Esc and (info / success only) a
 *   backdrop click
 * - primaryLabel / onPrimary: main button (defaults to "OK" -> onClose)
 * - secondaryLabel / onSecondary: optional second button (e.g. "Cancel")
 *
 * Rendered into document.body so it is centred on the viewport whatever
 * the page layout does.
 */
const MessageModal = ({
  variant = "info",
  title,
  children,
  onClose,
  primaryLabel = "OK",
  onPrimary,
  primaryDisabled = false,
  secondaryLabel,
  onSecondary,
  closeLabel = "Close",
}) => {
  const titleId = useId();
  const bodyId = useId();
  const dialogRef = useRef(null);
  const closeBtnRef = useRef(null);
  // Latest onClose without re-running the keyboard effect on every render
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const closeOnBackdrop = variant === "info" || variant === "success";

  // Lock page scroll, move focus in, restore it on close
  useEffect(() => {
    const previouslyFocused = document.activeElement;
    lockPageScroll();
    if (closeBtnRef.current) closeBtnRef.current.focus({ preventScroll: true });

    return () => {
      unlockPageScroll();
      if (
        previouslyFocused &&
        typeof previouslyFocused.focus === "function" &&
        document.contains(previouslyFocused)
      ) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, []);

  // Esc closes, Tab stays inside the dialog
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (onCloseRef.current) onCloseRef.current();
        return;
      }
      if (e.key !== "Tab" || !dialogRef.current) return;
      const items = Array.from(
        dialogRef.current.querySelectorAll(FOCUSABLE),
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (
        !e.shiftKey &&
        (document.activeElement === last ||
          !dialogRef.current.contains(document.activeElement))
      ) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleBackdropMouseDown = (e) => {
    if (closeOnBackdrop && e.target === e.currentTarget && onClose) onClose();
  };

  return createPortal(
    <div
      className="msg-modal-backdrop"
      onMouseDown={handleBackdropMouseDown}
      data-variant={variant}
    >
      <div
        ref={dialogRef}
        className={`msg-modal msg-modal-${variant}`}
        role={variant === "error" || variant === "warning" ? "alertdialog" : "dialog"}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
      >
        <div className="msg-modal-header">
          <span className="msg-modal-icon">{ICONS[variant] || ICONS.info}</span>
          <h2 id={titleId} className="msg-modal-title">
            {title}
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            className="msg-modal-x"
            onClick={onClose}
            aria-label={closeLabel}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path
                d="M6 6l12 12M18 6L6 18"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        <div id={bodyId} className="msg-modal-body">
          {children}
        </div>

        <div className="msg-modal-actions">
          {secondaryLabel && (
            <button
              type="button"
              className="msg-modal-btn msg-modal-btn-secondary"
              onClick={onSecondary || onClose}
            >
              {secondaryLabel}
            </button>
          )}
          <button
            type="button"
            className="msg-modal-btn msg-modal-btn-primary"
            onClick={onPrimary || onClose}
            disabled={primaryDisabled}
          >
            {primaryLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default MessageModal;
