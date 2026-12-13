"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, FileJson, Share2 } from "lucide-react";
import type { BoardDoc } from "@/lib/types";
import {
  decodeShare,
  mergeSharedDoc,
  readShareHash,
  ShareLinkError,
  shareStats,
} from "@/lib/share";
import { emptyDoc } from "@/lib/model";
import { downloadFile, loadDocument, saveDocument } from "@/lib/storage";
import { SharedBoard } from "./SharedBoard";

type Phase = "loading" | "ready" | "error";

export function ShareApp() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [doc, setDoc] = useState<BoardDoc | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;

    const readLink = async () => {
      const code = readShareHash(window.location.hash);
      if (!code) {
        if (!cancelled) {
          setPhase("error");
          setMessage("This link does not contain a shared board.");
        }
        return;
      }
      setPhase("loading");
      try {
        const next = await decodeShare(code);
        if (cancelled) return;
        setDoc(next);
        setPhase("ready");
      } catch (error) {
        if (cancelled) return;
        setMessage(
          error instanceof ShareLinkError
            ? error.message
            : "This share link could not be opened.",
        );
        setPhase("error");
      }
    };

    readLink();
    window.addEventListener("hashchange", readLink);
    return () => {
      cancelled = true;
      window.removeEventListener("hashchange", readLink);
    };
  }, []);

  const stats = useMemo(() => (doc ? shareStats(doc) : null), [doc]);

  useEffect(() => {
    if (!doc) return;
    document.title = `${doc.name} — shared board`;
  }, [doc]);

  const download = () => {
    if (!doc) return;
    const filename = `${slug(doc.name)}.json`;
    downloadFile(filename, JSON.stringify(doc, null, 2), "application/json");
  };

  const addToBoard = () => {
    if (!doc) return;
    const base = loadDocument() ?? emptyDoc();
    const merged = mergeSharedDoc(base, doc);
    saveDocument(merged);
    window.location.assign("/");
  };

  const replaceBoard = () => {
    if (!doc) return;
    const confirmed = window.confirm(
      "Replace the board saved in this browser with this shared board?",
    );
    if (!confirmed) return;
    saveDocument(doc);
    window.location.assign("/");
  };

  return (
    <main className="share-shell">
      <header className="share-bar">
        <div className="share-brand">
          <span className="share-logo" aria-hidden="true">
            <Share2 size={16} />
          </span>
          <div className="share-brand-copy">
            <strong>{phase === "ready" && doc ? doc.name : "Shared board"}</strong>
            <span>
              {phase === "ready" && stats
                ? `${stats.tables} ${
                    stats.tables === 1 ? "table" : "tables"
                  } · ${stats.refs} ${
                    stats.refs === 1 ? "relation" : "relations"
                  } · read-only snapshot`
                : "Shared with Schema Board"}
            </span>
          </div>
        </div>

        {phase === "ready" && doc ? (
          <div className="share-bar-actions">
            <button type="button" className="wide-btn" onClick={download}>
              <Download size={14} />
              JSON
            </button>
            <button type="button" className="wide-btn" onClick={addToBoard}>
              <FileJson size={14} />
              Add to my board
            </button>
            <button
              type="button"
              className="wide-btn primary"
              onClick={replaceBoard}
            >
              Import &amp; edit
            </button>
          </div>
        ) : null}
      </header>

      {phase === "ready" && doc ? (
        <div className="share-canvas">
          <SharedBoard doc={doc} />
          <div className="share-floating">
            <span>Read-only.</span> Import to make it yours — the link stays a
            snapshot.
          </div>
        </div>
      ) : null}

      {phase === "loading" ? (
        <div className="share-state">
          <div className="share-state-card">
            <span className="share-spinner" aria-hidden="true" />
            <h1>Reading the shared board…</h1>
            <p>The design is being unpacked from this link.</p>
          </div>
        </div>
      ) : null}

      {phase === "error" ? (
        <div className="share-state">
          <div className="share-state-card">
            <span className="share-state-icon" aria-hidden="true">
              <Share2 size={18} />
            </span>
            <h1>This link can&apos;t be opened</h1>
            <p>{message}</p>
            <p className="share-state-hint">
              Ask the sender for a fresh link, or open your own board.
            </p>
            <a className="wide-btn primary" href="/">
              Open Schema Board
            </a>
          </div>
        </div>
      ) : null}
    </main>
  );
}

function slug(value: string) {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "shared-schema";
}
