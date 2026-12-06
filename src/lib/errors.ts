export class LegacyLensError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.name = "LegacyLensError";
    this.code = code;
    this.status = status;
  }
}

export function toPublicError(error: unknown): {
  code: string;
  message: string;
  status: number;
} {
  if (error instanceof LegacyLensError) {
    return {
      code: error.code,
      message: error.message,
      status: error.status,
    };
  }

  if (error instanceof Error && error.name === "TimeoutError") {
    return {
      code: "timeout",
      message:
        "The repository took too long to respond. Try again, or try a smaller repository.",
      status: 504,
    };
  }

  if (error instanceof Error && error.name === "AbortError") {
    return {
      code: "cancelled",
      message: "Repository analysis was cancelled.",
      status: 499,
    };
  }

  console.error("[legacylens] unexpected error", error);
  return {
    code: "analysis_failed",
    message:
      "LegacyLens could not analyze this repository. Check that it is public and try again.",
    status: 500,
  };
}
