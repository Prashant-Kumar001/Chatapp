import { Loader2 } from "lucide-react";
import { useEffect } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { AuthPage } from "@/pages/AuthPage";
import { ChatPage } from "@/pages/ChatPage";
import { ForgotPasswordPage, ResetPasswordPage } from "@/pages/RecoverPage";
import { useAuthStore } from "@/store/auth";
import { useThemeStore } from "@/store/theme";

export default function App() {
  const status = useAuthStore((s) => s.status);
  const init = useAuthStore((s) => s.init);
  const theme = useThemeStore((s) => s.theme);

  useEffect(() => {
    void init();
  }, [init]);

  return (
    <>
      {status === "loading" ? (
        <div
          className="flex h-full items-center justify-center text-muted-foreground"
          role="status"
        >
          <Loader2 className="h-6 w-6 animate-spin" />
          <span className="sr-only">Loading</span>
        </div>
      ) : (
        <Routes>
          <Route
            path="/login"
            element={
              status === "authed" ? <Navigate to="/" replace /> : <AuthPage />
            }
          />
          {/* Recovery pages work whether or not someone is signed in (the emailed link may open in any browser). */}
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          {/* ChatPage is a layout route so switching conversations never remounts it (or reconnects the socket). */}
          <Route
            path="/"
            element={
              status === "authed" ? (
                <ChatPage />
              ) : (
                <Navigate to="/login" replace />
              )
            }
          >
            <Route index element={null} />
            <Route path="c/:id" element={null} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      )}
      <Toaster position="top-right" theme={theme} richColors closeButton />
    </>
  );
}
