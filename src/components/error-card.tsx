"use client";

import { AlertTriangle, ArrowLeft, RotateCcw } from "lucide-react";

export interface AppError {
  code: string;
  message: string;
}

export function ErrorCard({
  error,
  onRetry,
  onDismiss,
}: {
  error: AppError;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  return (
    <section className="panel error-card" role="alert">
      <div className="error-head">
        <div className="error-icon">
          <AlertTriangle size={16} />
        </div>
        <div>
          <h2>Analysis could not start</h2>
          <div className="error-code">{error.code.replaceAll("_", " ")}</div>
        </div>
      </div>
      <p className="error-message">{error.message}</p>
      <div className="error-actions">
        <button type="button" className="button-secondary" onClick={onRetry}>
          <RotateCcw size={12} />
          Try again
        </button>
        <button type="button" className="button-secondary" onClick={onDismiss}>
          <ArrowLeft size={12} />
          Back to start
        </button>
      </div>
    </section>
  );
}
