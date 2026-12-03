"use client";
import { useEffect, type ReactNode } from "react";
import { AuthProvider } from "@/lib/auth";
import { LanguageProvider } from "@/lib/i18n";
import { FactoryProvider } from "@/lib/store";
import { ThemeProvider } from "@/lib/theme";
import { ToastProvider } from "./ui/toast";

export function Providers({ children }: { children: ReactNode }) {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
      navigator.serviceWorker.register(`${base}/sw.js`, { scope: `${base}/` }).catch(() => {});
    }
  }, []);
  return (
    <LanguageProvider>
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <FactoryProvider>{children}</FactoryProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
    </LanguageProvider>
  );
}
