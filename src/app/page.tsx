import { redirect } from "next/navigation";

import { LegacyLensApp } from "@/components/legacy-lens-app";
import { getSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function HomePage() {
  const session = await getSession();
  if (!session) redirect("/login?next=%2F");

  return <LegacyLensApp user={session.user} />;
}
