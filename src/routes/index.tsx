import { useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/shell";
import { useLibrary } from "@/lib/music/library";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  useEffect(() => {
    void useLibrary.persist.rehydrate();
  }, []);
  return <AppShell />;
}