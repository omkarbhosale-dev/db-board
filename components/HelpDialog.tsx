"use client";

import { useEffect } from "react";
import { Keyboard, Link2, MousePointer2, X } from "lucide-react";

interface Props {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ["Ctrl", "K"], label: "Open the command palette" },
  { keys: ["Ctrl", "Z"], label: "Undo the last change" },
  { keys: ["Ctrl", "Shift", "Z"], label: "Redo a change" },
  { keys: ["Ctrl", "D"], label: "Duplicate the selected table" },
  { keys: ["Delete"], label: "Delete the selected table or relation" },
  { keys: ["Esc"], label: "Cancel linking or clear the selection" },
  { keys: ["Double-click"], label: "Add a table at that point" },
];

export function HelpDialog({ open, onClose }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onPointerDown={onClose}>
      <div
        className="modal help-modal"
        onPointerDown={(event) => event.stopPropagation()}
        role="dialog"
        aria-label="Keyboard shortcuts"
      >
        <header className="modal-head">
          <div className="modal-title">
            <span className="modal-icon">
              <Keyboard size={16} />
            </span>
            <div>
              <strong>How to move fast</strong>
              <span>Shortcuts, camera and linking</span>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} title="Close">
            <X size={16} />
          </button>
        </header>

        <div className="help-body">
          <div className="help-column">
            <h4>
              <Keyboard size={13} /> Keyboard
            </h4>
            <ul className="shortcut-list">
              {SHORTCUTS.map((shortcut) => (
                <li key={shortcut.label}>
                  <span>{shortcut.label}</span>
                  <span className="keys">
                    {shortcut.keys.map((key) => (
                      <kbd key={key}>{key}</kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="help-column">
            <h4>
              <MousePointer2 size={13} /> Camera
            </h4>
            <ul className="shortcut-list">
              <li>
                <span>Pan the board</span>
                <span className="keys">
                  <kbd>Drag</kbd>
                </span>
              </li>
              <li>
                <span>Scroll vertically / horizontally</span>
                <span className="keys">
                  <kbd>Wheel</kbd>
                </span>
              </li>
              <li>
                <span>Zoom around the cursor</span>
                <span className="keys">
                  <kbd>Ctrl</kbd>
                  <kbd>Wheel</kbd>
                </span>
              </li>
              <li>
                <span>Fit everything on screen</span>
                <span className="keys">
                  <kbd>Fit</kbd>
                </span>
              </li>
            </ul>
            <h4>
              <Link2 size={13} /> Relations
            </h4>
            <p className="help-copy">
              Hover a column and press the link icon, then pick any column in
              the same database. Relations stay inside one database, just like a
              real foreign key.
            </p>
          </div>
        </div>

        <footer className="modal-foot">
          <span className="modal-foot-note">
            The board is stored in this browser. Export JSON to move it.
          </span>
          <button type="button" className="wide-btn primary" onClick={onClose}>
            Got it
          </button>
        </footer>
      </div>
    </div>
  );
}
