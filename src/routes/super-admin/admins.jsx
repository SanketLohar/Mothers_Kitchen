import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useEffect, useMemo } from "react";
import { Shell } from "@/components/dashboard/Shell";
import {
  ShieldCheck,
  UserPlus,
  Search,
  Mail,
  Phone,
  MapPin,
  Edit2,
  Trash2,
  Loader2,
  Eye,
  EyeOff,
  Lock,
  AlertTriangle,
  Users,
  CheckCircle2,
  Ban,
  Building2,
  ChefHat,
  Store,
  ExternalLink,
  ChevronDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { isFirebaseConfigured } from "@/lib/firebase";
import { toTitleCase } from "@/lib/utils";
import {
  getCurrentAdminOwner,
  matchesAdminScopeFilter,
} from "@/lib/adminSession";
import { validateAdminForm, sanitizeMobileInput } from "@/lib/validation";
import {
  subscribeToAdmins,
  createSubAdmin,
  updateSubAdmin,
  toggleSubAdminStatus,
  deleteSubAdmin,
} from "@/services/adminService";
import { subscribeToSocieties } from "@/services/societyService";
import { subscribeToChefs } from "@/services/chefService";

export const Route = createFileRoute("/super-admin/admins")({
  component: AdminManagementPage,
});

const INITIAL_ADMIN_FORM = {
  name: "",
  email: "",
  mobileNumber: "",
  city: "",
  area: "",
  password: "",
};

function formatCreatedDate(val) {
  if (!val) return "—";
  const d = typeof val.toDate === "function" ? val.toDate() : val.seconds ? new Date(val.seconds * 1000) : new Date(val);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export function AdminManagementPage() {
  const navigate = useNavigate();
  const [admins, setAdmins] = useState([]);
  const [allSocieties, setAllSocieties] = useState([]);
  const [allUsers, setAllUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  // Modal & Action states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState(null);
  const [viewingAdmin, setViewingAdmin] = useState(null);
  const [viewDataTab, setViewDataTab] = useState("societies");
  const [deleteAdminTarget, setDeleteAdminTarget] = useState(null);
  const [formData, setFormData] = useState({ ...INITIAL_ADMIN_FORM });
  const [formErrors, setFormErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [showCitySuggestions, setShowCitySuggestions] = useState(false);
  const [showAreaSuggestions, setShowAreaSuggestions] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const unsubAdmins = subscribeToAdmins((list) => {
      setAdmins(list || []);
      setLoading(false);
    });
    const unsubSocieties = subscribeToSocieties(
      (list) => setAllSocieties(list || []),
      undefined,
      { includeAllForSuperAdmin: true }
    );
    const unsubUsers = subscribeToChefs(
      (list) => setAllUsers(list || []),
      undefined,
      { includeAllForSuperAdmin: true }
    );
    return () => {
      unsubAdmins();
      unsubSocieties();
      unsubUsers();
    };
  }, []);

  const clearFieldError = (...fields) => {
    setFormErrors((prev) => {
      if (!fields.some((f) => prev[f])) return prev;
      const next = { ...prev };
      fields.forEach((f) => delete next[f]);
      return next;
    });
  };

  // Precompute societies, chefs, and sellers owned by each Admin account
  const adminDataMap = useMemo(() => {
    const owner = getCurrentAdminOwner();
    const map = {};

    admins.forEach((adm) => {
      const uid = adm.uid || adm.id;
      const scopeKey = adm.role === "super-admin" ? "mine" : uid;

      const socs = allSocieties.filter((s) =>
        matchesAdminScopeFilter(s, scopeKey, owner, admins)
      );
      const users = allUsers.filter((u) =>
        matchesAdminScopeFilter(u, scopeKey, owner, admins)
      );
      const chefs = users.filter((u) => u.role !== "seller" && u.role !== "marketplace");
      const sellers = users.filter((u) => u.role === "seller" || u.role === "marketplace");

      map[uid] = {
        societies: socs,
        chefs,
        sellers,
        users,
      };
    });

    return map;
  }, [admins, allSocieties, allUsers]);

  const subAdmins = useMemo(
    () => admins.filter((a) => a.role !== "super-admin"),
    [admins]
  );

  const stats = useMemo(() => {
    const total = subAdmins.length;
    const enabled = subAdmins.filter((a) => a.status !== "disabled").length;
    const disabled = total - enabled;
    return { total, enabled, disabled };
  }, [subAdmins]);

  const knownCities = useMemo(() => {
    const citySet = new Set();
    allSocieties.forEach((soc) => {
      const c = toTitleCase(soc.city || "").trim();
      if (c) citySet.add(c);
    });
    return Array.from(citySet).sort((a, b) => a.localeCompare(b));
  }, [allSocieties]);

  const areasForSelectedCity = useMemo(() => {
    const selectedCityLower = String(formData.city || "").trim().toLowerCase();
    const areaSet = new Set();
    allSocieties.forEach((soc) => {
      const socCity = String(soc.city || "").trim().toLowerCase();
      const areaVal = toTitleCase(soc.area || "").trim();
      if (!areaVal) return;
      if (!selectedCityLower || socCity === selectedCityLower) {
        areaSet.add(areaVal);
      }
    });
    return Array.from(areaSet).sort((a, b) => a.localeCompare(b));
  }, [allSocieties, formData.city]);

  const filteredCitySuggestions = useMemo(() => {
    const q = String(formData.city || "").trim().toLowerCase();
    if (!q) return knownCities;
    return knownCities.filter((c) => c.toLowerCase().includes(q) && c.toLowerCase() !== q);
  }, [knownCities, formData.city]);

  const filteredAreaSuggestions = useMemo(() => {
    const q = String(formData.area || "").trim().toLowerCase();
    if (!q) return areasForSelectedCity;
    return areasForSelectedCity.filter((a) => a.toLowerCase().includes(q) && a.toLowerCase() !== q);
  }, [areasForSelectedCity, formData.area]);

  const filteredAdmins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return admins.filter((a) => {
      const matchesSearch =
        !q ||
        String(a.name || "").toLowerCase().includes(q) ||
        String(a.email || "").toLowerCase().includes(q) ||
        String(a.mobileNumber || "").toLowerCase().includes(q) ||
        String(a.city || "").toLowerCase().includes(q) ||
        String(a.area || "").toLowerCase().includes(q);

      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "enabled" && a.status !== "disabled") ||
        (statusFilter === "disabled" && a.status === "disabled");

      return matchesSearch && matchesStatus;
    });
  }, [admins, searchQuery, statusFilter]);

  const viewingAdminData = useMemo(() => {
    if (!viewingAdmin) return { societies: [], chefs: [], sellers: [], users: [] };
    const uid = viewingAdmin.uid || viewingAdmin.id;
    return adminDataMap[uid] || { societies: [], chefs: [], sellers: [], users: [] };
  }, [viewingAdmin, adminDataMap]);

  const handleOpenAddModal = () => {
    setEditingAdmin(null);
    setFormData({ ...INITIAL_ADMIN_FORM });
    setFormErrors({});
    setShowPassword(false);
    setShowCitySuggestions(false);
    setShowAreaSuggestions(false);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (admin) => {
    setEditingAdmin(admin);
    setFormData({
      name: toTitleCase(admin.name || ""),
      email: admin.email || "",
      mobileNumber: sanitizeMobileInput(admin.mobileNumber || ""),
      city: toTitleCase(admin.city || ""),
      area: toTitleCase(admin.area || ""),
      password: "",
    });
    setFormErrors({});
    setShowPassword(false);
    setShowCitySuggestions(false);
    setShowAreaSuggestions(false);
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingAdmin(null);
    setFormData({ ...INITIAL_ADMIN_FORM });
    setFormErrors({});
    setShowPassword(false);
    setShowCitySuggestions(false);
    setShowAreaSuggestions(false);
  };

  const handleSaveAdmin = async (e) => {
    e.preventDefault();

    const validation = validateAdminForm(formData, {
      editingAdmin,
      existingAdmins: admins,
    });

    if (!validation.isValid) {
      setFormErrors(validation.errors);
      const firstErr = Object.values(validation.errors)[0];
      toast.error(firstErr || "Please fix the highlighted fields.");
      return;
    }

    setFormErrors({});
    setIsSubmitting(true);

    try {
      if (editingAdmin) {
        if (isFirebaseConfigured) {
          await updateSubAdmin(editingAdmin.uid || editingAdmin.id, validation.normalized);
        } else {
          setAdmins((prev) =>
            prev.map((a) =>
              (a.uid || a.id) === (editingAdmin.uid || editingAdmin.id)
                ? { ...a, ...validation.normalized }
                : a
            )
          );
        }
        toast.success(`Admin "${validation.normalized.name}" updated successfully.`);
      } else {
        const owner = getCurrentAdminOwner();
        if (isFirebaseConfigured) {
          await createSubAdmin({
            ...validation.normalized,
            password: formData.password,
            createdByUid: owner.uid,
            createdByEmail: owner.email,
          });
        } else {
          const demoId = `demo-admin-${Date.now()}`;
          setAdmins((prev) => [
            {
              id: demoId,
              uid: demoId,
              ...validation.normalized,
              role: "admin",
              status: "enabled",
              isEnabled: true,
              createdBy: owner.uid,
              createdAt: new Date().toISOString(),
            },
            ...prev,
          ]);
        }
        toast.success(`Admin "${validation.normalized.name}" created! They can now sign in with ${validation.normalized.email}.`);
      }
      handleCloseModal();
    } catch (err) {
      console.error("Save admin error:", err);
      toast.error(err.message || "Failed to save admin.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (admin) => {
    if (admin.role === "super-admin") return;
    const nextStatus = admin.status === "disabled" ? "enabled" : "disabled";
    const targetId = admin.uid || admin.id;

    setAdmins((prev) =>
      prev.map((a) => ((a.uid || a.id) === targetId ? { ...a, status: nextStatus, isEnabled: nextStatus === "enabled" } : a))
    );

    if (isFirebaseConfigured) {
      try {
        await toggleSubAdminStatus(targetId, nextStatus);
      } catch (err) {
        console.error("Admin status toggle error:", err);
        toast.error("Failed to update admin status.");
        return;
      }
    }

    toast.success(
      `${admin.name} is now ${nextStatus.toUpperCase()}.${
        nextStatus === "disabled" ? " Login and portal access blocked immediately." : " Portal access restored."
      }`
    );
  };

  const handleDeleteAdmin = async () => {
    if (!deleteAdminTarget) return;
    const targetId = deleteAdminTarget.uid || deleteAdminTarget.id;

    setAdmins((prev) => prev.filter((a) => (a.uid || a.id) !== targetId));

    if (isFirebaseConfigured) {
      try {
        await deleteSubAdmin(targetId);
      } catch (err) {
        console.error("Delete admin error:", err);
        toast.error("Failed to revoke admin access.");
      }
    }

    toast.info(`Portal access removed for ${deleteAdminTarget.name || deleteAdminTarget.email}.`);
    setDeleteAdminTarget(null);
  };

  return (
    <Shell
      requireSuperAdmin
      title="Admin Management"
      subtitle="Create and manage regional Admin accounts. Inspect their added societies, chefs, and sellers anytime."
      headerAction={
        <Button onClick={handleOpenAddModal} className="gap-2 rounded-xl cursor-pointer shadow-xs">
          <UserPlus className="size-4" />
          <span>Create Admin</span>
        </Button>
      }
    >
      {/* Summary KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="border-border shadow-2xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Created Admins</p>
              <p className="text-2xl font-extrabold text-foreground mt-0.5">{stats.total}</p>
            </div>
            <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <Users className="size-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border shadow-2xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Active Admins</p>
              <p className="text-2xl font-extrabold text-emerald-600 mt-0.5">{stats.enabled}</p>
            </div>
            <div className="size-10 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="size-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border shadow-2xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Disabled Admins</p>
              <p className="text-2xl font-extrabold text-rose-600 mt-0.5">{stats.disabled}</p>
            </div>
            <div className="size-10 rounded-xl bg-rose-500/10 text-rose-600 flex items-center justify-center">
              <Ban className="size-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Search & Status Filter */}
      <Card className="border-border shadow-xs">
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                placeholder="Search by admin name, email, mobile, city, or area..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 rounded-xl"
              />
            </div>

            <div className="w-full sm:w-44">
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="rounded-xl">
                  <SelectValue placeholder="All Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="enabled">Enabled Only</SelectItem>
                  <SelectItem value="disabled">Disabled Only</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Admins Table */}
      <Card className="border-border shadow-xs overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead className="w-14 text-center">Sr.No</TableHead>
              <TableHead>Admin</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead>Assigned Territory</TableHead>
              <TableHead>Data Added</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Created On</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={8} className="text-center py-10 text-xs text-muted-foreground">
                  Loading admin accounts...
                </TableCell>
              </TableRow>
            ) : filteredAdmins.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="text-center py-12">
                  <div className="flex flex-col items-center gap-2 text-muted-foreground">
                    <ShieldCheck className="size-8 text-primary/40" />
                    <p className="text-sm font-semibold text-foreground">No admin accounts found</p>
                    <p className="text-xs">
                      Click <strong>Create Admin</strong> to provision a new admin login account.
                    </p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredAdmins.map((adm, index) => {
                const isSuper = adm.role === "super-admin";
                const isEnabled = adm.status !== "disabled";
                const uid = adm.uid || adm.id;
                const admData = adminDataMap[uid] || { societies: [], chefs: [], sellers: [] };

                return (
                  <TableRow key={uid} className="hover:bg-muted/30">
                    <TableCell className="text-center text-xs font-medium text-muted-foreground">
                      {index + 1}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`size-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                            isSuper
                              ? "bg-primary text-primary-foreground"
                              : "bg-primary/10 text-primary border border-primary/20"
                          }`}
                        >
                          {(adm.name || "A")
                            .split(/\s+/)
                            .map((w) => w[0])
                            .filter(Boolean)
                            .slice(0, 2)
                            .join("")
                            .toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-foreground truncate">
                            {adm.name || "Admin"}
                          </div>
                          <div className="text-[11px] text-muted-foreground truncate">
                            {isEnabled ? "Portal Active" : "Access Disabled"}
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="space-y-0.5 text-xs">
                        <div className="flex items-center gap-1.5 text-foreground font-medium">
                          <Mail className="size-3 text-muted-foreground shrink-0" />
                          <span>{adm.email || "—"}</span>
                        </div>
                        {adm.mobileNumber && (
                          <div className="flex items-center gap-1.5 text-muted-foreground">
                            <Phone className="size-3 shrink-0" />
                            <span>{adm.mobileNumber}</span>
                          </div>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      {isSuper ? (
                        <div className="flex items-center gap-1.5 text-xs font-medium text-primary">
                          <MapPin className="size-3 shrink-0" />
                          <span>All Regions</span>
                        </div>
                      ) : adm.area || adm.city ? (
                        <div className="flex items-center gap-1.5 text-xs text-foreground">
                          <MapPin className="size-3 text-primary shrink-0" />
                          <span>
                            {adm.area && adm.city
                              ? `${toTitleCase(adm.area)}, ${toTitleCase(adm.city)}`
                              : toTitleCase(adm.city || adm.area || "")}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs font-medium text-amber-600">Not Assigned</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="text-[10px] gap-1 font-semibold bg-sky-500/5 text-sky-700 border-sky-200">
                          <Building2 className="size-3" />
                          <span>{admData.societies.length} Soc</span>
                        </Badge>
                        <Badge variant="outline" className="text-[10px] gap-1 font-semibold bg-emerald-500/5 text-emerald-700 border-emerald-200">
                          <ChefHat className="size-3" />
                          <span>{admData.chefs.length} Chefs</span>
                        </Badge>
                        <Badge variant="outline" className="text-[10px] gap-1 font-semibold bg-amber-500/5 text-amber-700 border-amber-200">
                          <Store className="size-3" />
                          <span>{admData.sellers.length} Sellers</span>
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={isSuper ? "default" : "outline"} className="text-[11px] font-semibold">
                        {isSuper ? "Super Admin" : "Admin"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatCreatedDate(adm.createdAt)}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            setViewDataTab("societies");
                            setViewingAdmin(adm);
                          }}
                          className="size-8 rounded-lg cursor-pointer text-primary hover:bg-primary/10"
                          title="Inspect data added by this admin"
                        >
                          <Eye className="size-4" />
                        </Button>

                        {isSuper ? (
                          <Badge variant="outline" className="text-[10px] text-primary border-primary/30 bg-primary/5">
                            Root Owner
                          </Badge>
                        ) : (
                          <>
                            <Switch
                              checked={isEnabled}
                              onCheckedChange={() => handleToggleStatus(adm)}
                              title={isEnabled ? "Disable admin access" : "Enable admin access"}
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => handleOpenEditModal(adm)}
                              className="size-8 rounded-lg cursor-pointer"
                              title="Edit admin details"
                            >
                              <Edit2 className="size-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => setDeleteAdminTarget(adm)}
                              className="size-8 rounded-lg text-muted-foreground hover:text-destructive cursor-pointer"
                              title="Revoke admin access"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Inspect Admin Data Modal (Societies, Chefs & Sellers added by Admin) */}
      <Dialog open={Boolean(viewingAdmin)} onOpenChange={(open) => !open && setViewingAdmin(null)}>
        <DialogContent className="w-[95vw] sm:max-w-2xl max-h-[88vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Eye className="size-5 text-primary" />
              <span>Data Added by {viewingAdmin?.name || "Admin"}</span>
            </DialogTitle>
            <DialogDescription>
              {viewingAdmin?.email}
              {viewingAdmin?.area && viewingAdmin?.city
                ? ` • ${toTitleCase(viewingAdmin.area)}, ${toTitleCase(viewingAdmin.city)}`
                : viewingAdmin?.city
                  ? ` • ${toTitleCase(viewingAdmin.city)}`
                  : ""}
            </DialogDescription>
          </DialogHeader>

          {/* Mini Counts */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-2.5 rounded-xl bg-sky-500/5 border border-sky-200/80 text-center">
              <div className="text-lg font-extrabold text-sky-700">{viewingAdminData.societies.length}</div>
              <div className="text-[11px] font-semibold text-muted-foreground">Societies</div>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-500/5 border border-emerald-200/80 text-center">
              <div className="text-lg font-extrabold text-emerald-700">{viewingAdminData.chefs.length}</div>
              <div className="text-[11px] font-semibold text-muted-foreground">Chefs</div>
            </div>
            <div className="p-2.5 rounded-xl bg-amber-500/5 border border-amber-200/80 text-center">
              <div className="text-lg font-extrabold text-amber-700">{viewingAdminData.sellers.length}</div>
              <div className="text-[11px] font-semibold text-muted-foreground">Sellers</div>
            </div>
          </div>

          {/* Modal Inner Tabs */}
          <div className="flex items-center gap-2 border-b border-border">
            <button
              type="button"
              onClick={() => setViewDataTab("societies")}
              className={`px-3 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                viewDataTab === "societies"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Societies ({viewingAdminData.societies.length})
            </button>
            <button
              type="button"
              onClick={() => setViewDataTab("users")}
              className={`px-3 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                viewDataTab === "users"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Chefs &amp; Sellers ({viewingAdminData.users.length})
            </button>
          </div>

          {/* Scrollable List */}
          <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-[180px] max-h-[340px]">
            {viewDataTab === "societies" ? (
              viewingAdminData.societies.length === 0 ? (
                <div className="py-10 text-center text-xs text-muted-foreground">
                  This admin has not added any societies yet.
                </div>
              ) : (
                viewingAdminData.societies.map((soc) => (
                  <div
                    key={soc.id}
                    className="p-3 rounded-xl border border-border bg-muted/20 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-foreground truncate">
                        {toTitleCase(soc.name)}
                      </div>
                      <div className="text-[11px] text-muted-foreground truncate">
                        {toTitleCase(soc.area)}, {toTitleCase(soc.city)} • {soc.wings?.length || 1} Wings
                      </div>
                    </div>
                    <Badge variant={soc.status === "disabled" ? "destructive" : "success"} className="text-[10px] shrink-0">
                      {soc.status === "disabled" ? "Disabled" : "Enabled"}
                    </Badge>
                  </div>
                ))
              )
            ) : viewingAdminData.users.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                This admin has not registered any chefs or sellers yet.
              </div>
            ) : (
              viewingAdminData.users.map((u) => {
                const isSeller = u.role === "seller" || u.role === "marketplace";
                return (
                  <div
                    key={u.id}
                    className="p-3 rounded-xl border border-border bg-muted/20 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-foreground truncate">
                          {toTitleCase(u.fullName || u.name)}
                        </span>
                        <Badge variant="outline" className="text-[10px] py-0 px-1.5">
                          {isSeller ? "Seller" : "Chef"}
                        </Badge>
                      </div>
                      <div className="text-[11px] text-muted-foreground truncate mt-0.5">
                        {u.mobileNumber || "—"} • {toTitleCase(u.baseSociety || "No Base Society")}
                      </div>
                    </div>
                    <Badge variant={u.isDeactivatedByAdmin ? "destructive" : "success"} className="text-[10px] shrink-0">
                      {u.isDeactivatedByAdmin ? "Blocked" : "Enabled"}
                    </Badge>
                  </div>
                );
              })
            )}
          </div>

          <DialogFooter className="flex-col sm:flex-row gap-2 pt-2 border-t border-border">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs cursor-pointer"
              onClick={() => {
                const uid = viewingAdmin?.role === "super-admin" ? "mine" : (viewingAdmin?.uid || viewingAdmin?.id);
                setViewingAdmin(null);
                navigate({ to: "/super-admin/society", search: { admin: uid } });
              }}
            >
              <ExternalLink className="size-3.5" />
              <span>Open in Society Management</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs cursor-pointer"
              onClick={() => {
                const uid = viewingAdmin?.role === "super-admin" ? "mine" : (viewingAdmin?.uid || viewingAdmin?.id);
                setViewingAdmin(null);
                navigate({ to: "/super-admin/chefs", search: { admin: uid } });
              }}
            >
              <ExternalLink className="size-3.5" />
              <span>Open in User Management</span>
            </Button>
            <Button type="button" size="sm" onClick={() => setViewingAdmin(null)} className="cursor-pointer">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create / Edit Admin Modal */}
      <Dialog open={isModalOpen} onOpenChange={(open) => !open && handleCloseModal()}>
        <DialogContent className="w-[95vw] sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="size-5 text-primary" />
              <span>{editingAdmin ? "Edit Admin Details" : "Create New Admin Account"}</span>
            </DialogTitle>
            <DialogDescription>
              {editingAdmin
                ? "Update this admin's profile details."
                : "Provision a new regional Admin login. They will see the standard dashboard scoped strictly to their own added societies, chefs, and sellers."}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveAdmin} noValidate className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="adminName">Full Name *</Label>
              <Input
                id="adminName"
                placeholder="e.g. Rahul Patil"
                value={formData.name}
                maxLength={60}
                onChange={(e) => {
                  clearFieldError("name");
                  setFormData({ ...formData, name: toTitleCase(e.target.value) });
                }}
                onBlur={() => setFormData((prev) => ({ ...prev, name: toTitleCase(prev.name.trim()) }))}
                className={formErrors.name ? "border-destructive focus-visible:ring-destructive" : ""}
              />
              {formErrors.name && (
                <p className="text-[11px] font-medium text-destructive">{formErrors.name}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="adminEmail">Login Email ID *</Label>
                <Input
                  id="adminEmail"
                  type="email"
                  placeholder="rahul@motherskitchen.com"
                  value={formData.email}
                  disabled={Boolean(editingAdmin)}
                  onChange={(e) => {
                    clearFieldError("email");
                    setFormData({ ...formData, email: e.target.value });
                  }}
                  className={formErrors.email ? "border-destructive focus-visible:ring-destructive" : ""}
                />
                {formErrors.email && (
                  <p className="text-[11px] font-medium text-destructive">{formErrors.email}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="adminMobile">Mobile Number *</Label>
                <Input
                  id="adminMobile"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="9876543210"
                  value={formData.mobileNumber}
                  onChange={(e) => {
                    clearFieldError("mobileNumber");
                    setFormData({ ...formData, mobileNumber: sanitizeMobileInput(e.target.value) });
                  }}
                  className={formErrors.mobileNumber ? "border-destructive focus-visible:ring-destructive" : ""}
                />
                {formErrors.mobileNumber && (
                  <p className="text-[11px] font-medium text-destructive">{formErrors.mobileNumber}</p>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-primary/15 bg-primary/5 p-3 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <MapPin className="size-3.5 text-primary" />
                <span>Assigned Operating Territory *</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Assigned City */}
                <div className="space-y-1.5 relative">
                  <Label htmlFor="adminCity">City *</Label>
                  <div className="relative">
                    <Input
                      id="adminCity"
                      placeholder="e.g. Pune, Sangli"
                      value={formData.city}
                      maxLength={50}
                      autoComplete="off"
                      onFocus={() => setShowCitySuggestions(true)}
                      onBlur={() => setTimeout(() => setShowCitySuggestions(false), 120)}
                      onChange={(e) => {
                        clearFieldError("city");
                        clearFieldError("area");
                        setFormData({ ...formData, city: toTitleCase(e.target.value) });
                        setShowCitySuggestions(true);
                      }}
                      className={`pr-8 ${formErrors.city ? "border-destructive focus-visible:ring-destructive" : ""}`}
                    />
                    {knownCities.length > 0 && (
                      <button
                        type="button"
                        tabIndex={-1}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setShowCitySuggestions((prev) => !prev);
                        }}
                        className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
                        title="Show existing cities"
                      >
                        <ChevronDown className="size-4" />
                      </button>
                    )}
                  </div>
                  {showCitySuggestions && filteredCitySuggestions.length > 0 && (
                    <div className="absolute z-30 left-0 right-0 mt-1 max-h-40 overflow-y-auto rounded-xl border border-border bg-card shadow-lg p-1">
                      {filteredCitySuggestions.map((cityOption) => (
                        <button
                          key={cityOption}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            clearFieldError("city");
                            setFormData((prev) => ({
                              ...prev,
                              city: cityOption,
                              area:
                                prev.city.trim().toLowerCase() === cityOption.toLowerCase()
                                  ? prev.area
                                  : "",
                            }));
                            setShowCitySuggestions(false);
                          }}
                          className="w-full text-left px-2.5 py-1.5 text-xs rounded-lg hover:bg-primary/10 hover:text-primary transition-colors flex items-center justify-between"
                        >
                          <span>{cityOption}</span>
                          <span className="text-[10px] text-muted-foreground">Existing</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {formErrors.city && (
                    <p className="text-[11px] font-medium text-destructive">{formErrors.city}</p>
                  )}
                </div>

                {/* Assigned Area */}
                <div className="space-y-1.5 relative">
                  <Label htmlFor="adminArea">Area *</Label>
                  <div className="relative">
                    <Input
                      id="adminArea"
                      placeholder="e.g. Vishrambag, Wakad"
                      value={formData.area}
                      maxLength={80}
                      autoComplete="off"
                      onFocus={() => setShowAreaSuggestions(true)}
                      onBlur={() => setTimeout(() => setShowAreaSuggestions(false), 120)}
                      onChange={(e) => {
                        clearFieldError("area");
                        setFormData({ ...formData, area: toTitleCase(e.target.value) });
                        setShowAreaSuggestions(true);
                      }}
                      className={`pr-8 ${formErrors.area ? "border-destructive focus-visible:ring-destructive" : ""}`}
                    />
                    {areasForSelectedCity.length > 0 && (
                      <button
                        type="button"
                        tabIndex={-1}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setShowAreaSuggestions((prev) => !prev);
                        }}
                        className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
                        title="Show existing areas"
                      >
                        <ChevronDown className="size-4" />
                      </button>
                    )}
                  </div>
                  {showAreaSuggestions && filteredAreaSuggestions.length > 0 && (
                    <div className="absolute z-30 left-0 right-0 mt-1 max-h-40 overflow-y-auto rounded-xl border border-border bg-card shadow-lg p-1">
                      {filteredAreaSuggestions.map((areaOption) => (
                        <button
                          key={areaOption}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            clearFieldError("area");
                            setFormData((prev) => ({ ...prev, area: areaOption }));
                            setShowAreaSuggestions(false);
                          }}
                          className="w-full text-left px-2.5 py-1.5 text-xs rounded-lg hover:bg-primary/10 hover:text-primary transition-colors flex items-center justify-between"
                        >
                          <span>{areaOption}</span>
                          <span className="text-[10px] text-muted-foreground">Existing</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {formErrors.area && (
                    <p className="text-[11px] font-medium text-destructive">{formErrors.area}</p>
                  )}
                </div>
              </div>

              <p className="text-[11px] text-muted-foreground leading-relaxed">
                This admin will be strictly restricted to adding and managing societies, chefs, sellers, and highlights inside{" "}
                <strong className="text-foreground">
                  {formData.area && formData.city
                    ? `${formData.area}, ${formData.city}`
                    : "their assigned Area & City"}
                </strong>
                . You can edit this assignment anytime.
              </p>
            </div>

            {!editingAdmin && (
              <div className="space-y-1.5 p-3 rounded-xl bg-primary/5 border border-primary/20">
                <Label htmlFor="adminPassword" className="text-xs font-bold flex items-center gap-1.5">
                  <Lock className="size-3.5 text-primary" />
                  <span>Login Password *</span>
                </Label>
                <div className="relative">
                  <Input
                    id="adminPassword"
                    type={showPassword ? "text" : "password"}
                    placeholder="Minimum 6 characters"
                    value={formData.password}
                    maxLength={32}
                    onChange={(e) => {
                      clearFieldError("password");
                      setFormData({ ...formData, password: e.target.value });
                    }}
                    className={`pr-10 bg-background font-mono text-xs ${
                      formErrors.password ? "border-destructive focus-visible:ring-destructive" : ""
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                    title={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
                {formErrors.password ? (
                  <p className="text-[11px] font-medium text-destructive">{formErrors.password}</p>
                ) : (
                  <p className="text-[11px] text-muted-foreground">
                    Share these credentials with the Admin to log in.
                  </p>
                )}
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={handleCloseModal} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting} className="gap-2">
                {isSubmitting && <Loader2 className="size-4 animate-spin" />}
                <span>{editingAdmin ? "Save Details" : "Create Admin"}</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete / Revoke Confirmation */}
      <AlertDialog
        open={Boolean(deleteAdminTarget)}
        onOpenChange={(open) => !open && setDeleteAdminTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="size-5" />
              <span>Remove Admin Access?</span>
            </AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to remove{" "}
              <strong>{deleteAdminTarget?.name || deleteAdminTarget?.email}</strong> from the `admins` collection? They will immediately lose portal access (societies or users they created remain intact in the database).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteAdmin}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              Remove Access
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Shell>
  );
}
