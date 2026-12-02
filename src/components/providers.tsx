"use client";
import { useEffect, type ReactNode } from "react";
import { AuthProvider } from "@/lib/auth";
import { FactoryProvider } from "@/lib/store";
import { ThemeProvider } from "@/lib/theme";
import { ToastProvider } from "./ui/toast";

export function Providers({ children }: { children: ReactNode }) {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <FactoryProvider>{children}</FactoryProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
