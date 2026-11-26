import { workdayHours } from "@track/core";
import type { Metadata } from "next";
import { Instrument_Sans } from "next/font/google";
import type { ReactNode } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { AutoRefresh } from "@/components/auto-refresh";
import { ClientEditorProvider } from "@/components/client-editor";
import { EntryEditorProvider } from "@/components/entry-editor";
import { ProjectEditorProvider } from "@/components/project-editor";
import { StartTimer } from "@/components/start-timer";
import { StatusBar } from "@/components/status-bar";
import { ThemeProvider } from "@/components/theme-provider";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getClientChoices, getClientPalette, getMergeTargets, getTrackableProjects } from "@/lib/data";
import "./globals.css";
import { cn } from "@/lib/utils";

// Self-hosted by Next at build time; the preset's `--font-sans` in globals.css reads this variable.
const instrumentSans = Instrument_Sans({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = { title: "track" };

// The status bar reads the database, so never prerender the layout.
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={cn("font-sans", instrumentSans.variable)} suppressHydrationWarning>
      <body>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <TooltipProvider>
            <EntryEditorProvider projects={getTrackableProjects()}>
              <ClientEditorProvider palette={getClientPalette()}>
                <ProjectEditorProvider
                  clients={getClientChoices()}
                  targets={getMergeTargets()}
                  hoursPerDay={workdayHours()}
                >
                  <SidebarProvider>
                    <AppSidebar>
                      <StartTimer />
                    </AppSidebar>
                    <SidebarInset>
                      <div className="flex-1">{children}</div>
                      <AutoRefresh />
                      <StatusBar />
                    </SidebarInset>
                  </SidebarProvider>
                </ProjectEditorProvider>
              </ClientEditorProvider>
            </EntryEditorProvider>
            <Toaster />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
