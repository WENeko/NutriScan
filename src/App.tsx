import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ThemeProvider } from "@/components/ThemeProvider";
import DynamicColorsProvider from "@/components/DynamicColorsProvider";
import { authService } from "@/services/auth";
import { loadAiAccess, clearAiAccessCache } from "@/lib/aiAccess";
import { initBackNavigation } from "@/lib/backNavigation";
import AuthPage from "./pages/AuthPage";
import Dashboard from "./pages/Dashboard";
import NotFound from "./pages/NotFound";
import WeighinNotificationSync from "@/components/WeighinNotificationSync";
import { initOpportunisticBackup } from "@/services/local-db/backup-scheduler";
import { executeScheduledBackup } from "@/services/local-db/backup-service";
import { InitialSeedDialog } from "@/components/local-db/InitialSeedDialog";

const queryClient = new QueryClient();

function AuthGuard() {
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Initialiser le listener pour les deep links depuis le navigateur
    authService.initializeDeepLinkListener();
    // Bouton retour matériel → page précédente dans la navigation de l'app
    void initBackNavigation();
    // Sauvegarde automatique opportuniste (SQLite)
    initOpportunisticBackup(executeScheduledBackup);
    
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        console.log('Auth state changed:', _event, session?.user?.email);
        const uid = session?.user?.id ?? null;
        setUserId(uid);
        setLoading(false);
        if (uid) void loadAiAccess(uid);
        else clearAiAccessCache();
      }
    );

    supabase.auth.getSession().then(({ data: { session } }) => {
      const uid = session?.user?.id ?? null;
      setUserId(uid);
      setLoading(false);
      if (uid) void loadAiAccess(uid);
    });

    return () => subscription.unsubscribe();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-10 h-10 rounded-xl nutri-gradient animate-pulse-ring" />
      </div>
    );
  }

  return (
    <>
      <WeighinNotificationSync userId={userId} />
      <InitialSeedDialog key={userId ?? "signed-out"} userId={userId} />
      {userId ? <Dashboard userId={userId} /> : <AuthPage />}
    </>
  );
}

const App = () => (
  <ThemeProvider attribute="class" defaultTheme="system" enableSystem storageKey="nutriscan-theme" disableTransitionOnChange>
    <DynamicColorsProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<AuthGuard />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </BrowserRouter>
        </TooltipProvider>
      </QueryClientProvider>
    </DynamicColorsProvider>
  </ThemeProvider>
);

export default App;
