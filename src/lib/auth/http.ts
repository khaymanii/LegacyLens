export function unauthorizedResponse(): Response {
  return Response.json(
    {
      error: {
        code: "unauthorized",
        message: "Sign in with Google to continue.",
      },
    },
    {
      status: 401,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
