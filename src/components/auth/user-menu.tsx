"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, LogOut } from "lucide-react";

import type { AuthUser } from "@/lib/auth/types";

function initials(user: AuthUser): string {
  const source = user.name.trim() || user.email.split("@")[0] || "?";
  const words = source.split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ""}${words[words.length - 1]![0] ?? ""}`.toUpperCase();
}

export function UserMenu({ user }: { user: AuthUser }) {
  const [open, setOpen] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    setImageFailed(false);
  }, [user.picture]);

  const displayName = user.name || user.email;

  return (
    <div className="user-menu" ref={rootRef}>
      <button
        type="button"
        className="user-menu-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${displayName}`}
        title={user.email}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="user-avatar" aria-hidden="true">
          {user.picture && !imageFailed ? (
            <img
              src={user.picture}
              alt=""
              width={26}
              height={26}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImageFailed(true)}
            />
          ) : (
            <span>{initials(user)}</span>
          )}
        </span>
        <span className="user-menu-name">
          {user.name || user.email.split("@")[0]}
        </span>
        <ChevronDown
          size={12}
          className="user-menu-chevron"
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div className="user-menu-popover" role="menu" aria-label="Account">
          <div className="user-menu-identity">
            <span className="user-menu-identity-name">{displayName}</span>
            <span className="user-menu-identity-email">{user.email}</span>
          </div>
          <form action="/api/auth/signout" method="post">
            <button type="submit" className="signout-button" role="menuitem">
              <LogOut size={12} aria-hidden="true" />
              Sign out
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
