import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { StatusBar } from "@/components/status-bar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

export const metadata: Metadata = { title: "track" };

// The status bar reads the database, so never prerender the layout.
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <TooltipProvider>
          <SidebarProvider>
            <AppSidebar />
            <SidebarInset>
              <div className="flex-1">{children}</div>
              <StatusBar />
            </SidebarInset>
          </SidebarProvider>
        </TooltipProvider>
      </body>
    </html>
  );
}
