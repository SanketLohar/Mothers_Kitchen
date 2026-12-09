import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { isFirebaseConfigured, auth, db } from "@/lib/firebase";
import { signOut } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { toast } from "sonner";
import {
  getCurrentAdminSession,
  clearAdminSession,
  isValidPortalSession,
  isSuperAdminSession,
  saveAdminSession,
} from "@/lib/adminSession";

export function Shell({ title, subtitle, headerAction, requireSuperAdmin = false, children }) {
  const navigate = useNavigate();
  const [session, setSession] = useState(() => getCurrentAdminSession());

  useEffect(() => {
    const syncSession = () => setSession(getCurrentAdminSession());
    window.addEventListener("mk-admin-session-changed", syncSession);
    window.addEventListener("storage", syncSession);
    return () => {
      window.removeEventListener("mk-admin-session-changed", syncSession);
      window.removeEventListener("storage", syncSession);
    };
  }, []);

  useEffect(() => {
    const current = getCurrentAdminSession();
    if (!isValidPortalSession(current)) {
      clearAdminSession();
      navigate({ to: "/login" });
      return;
    }

    if (requireSuperAdmin && !isSuperAdminSession(current)) {
      toast.error("Access denied: Only Super Admin can open Admin Management.");
      navigate({ to: "/super-admin" });
      return;
    }

    // Live check for Sub-Admins: if disabled or removed from `admins`, sign out immediately
    if (isFirebaseConfigured && db && current?.uid && !isSuperAdminSession(current)) {
      const unsub = onSnapshot(
        doc(db, "admins", current.uid),
        async (snap) => {
          if (!snap.exists()) {
            await signOut(auth).catch(() => {});
            clearAdminSession();
            toast.error("Your admin access was revoked.");
            navigate({ to: "/login" });
            return;
          }
          const data = snap.data();
          if (data.status === "disabled" || data.isEnabled === false) {
            await signOut(auth).catch(() => {});
            clearAdminSession();
            toast.error("Your admin account has been disabled by Super Admin.");
            navigate({ to: "/login" });
            return;
          }
          // Keep display name & assigned City/Area synced live if edited by Super Admin
          const nextName = data.name || current.name;
          const nextCity = data.city || "";
          const nextArea = data.area || "";
          if (
            nextName !== current.name ||
            nextCity !== (current.assignedCity || "") ||
            nextArea !== (current.assignedArea || "")
          ) {
            saveAdminSession({
              ...current,
              name: nextName,
              assignedCity: nextCity,
              assignedArea: nextArea,
            });
          }
        },
        () => {}
      );
      return () => unsub();
    }
  }, [navigate, requireSuperAdmin]);

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Sidebar Navigation */}
      <Sidebar session={session} />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <Topbar title={title} subtitle={subtitle} headerAction={headerAction} session={session} />
        <main className="flex-1 p-6 lg:p-8 space-y-6 max-w-7xl w-full mx-auto animate-fade-in">
          {children}
        </main>
      </div>
    </div>
  );
}
