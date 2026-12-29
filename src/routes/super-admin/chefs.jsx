import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { Shell } from "@/components/dashboard/Shell";
import {
  ChefHat,
  Plus,
  Search,
  Edit2,
  Trash2,
  Phone,
  Mail,
  MapPin,
  Shield,
  Eye,
  AlertTriangle,
  Upload,
  CheckCircle2,
  Lock,
  CloudUpload,
  Copy,
  Loader2,
  Building2,
  FileSpreadsheet,
  Filter,
  ZoomIn,
  ExternalLink,
  X,
  Store,
  Truck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent } from "@/components/ui/card";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/ui/popover";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { isFirebaseConfigured } from "@/lib/firebase";
import { exportToExcel } from "@/lib/excel-export";
import { formatCurrency, toTitleCase } from "@/lib/utils";
import {
  validateChefForm,
  sanitizeMobileInput,
  formatAadharInput,
  formatFssaiInput,
} from "@/lib/validation";
import {
  subscribeToChefs,
  createChef,
  updateChef,
  updateChefStatus,
  clearChefPromotion,
  toggleAdminDeactivation,
  deleteChef,
  getNextUserId,
} from "@/services/chefService";
import { uploadChefProfilePhoto } from "@/services/storageService";
import { subscribeToSocieties } from "@/services/societyService";
import { createAdminNotification } from "@/services/notificationService";
import { subscribeToAdmins } from "@/services/adminService";
import {
  isSuperAdminSession,
  getCurrentAdminOwner,
  getAdminAssignedTerritory,
  isLocationInAdminTerritory,
  isRecordOwnedByCurrentAdmin,
  matchesAdminScopeFilter,
  getRecordOwnerName,
} from "@/lib/adminSession";

export const Route = createFileRoute("/super-admin/chefs")({
  component: ChefManagementPage,
});

export const isSellerRole = (role) => role === "seller" || role === "marketplace";
export const isDeliveryRole = (role) => role === "delivery";

function ChefAvatar({ photoUrl, name, role = "chef", size = "size-11", textSize = "text-xs", onClick, className = "" }) {
  const [hasError, setHasError] = useState(false);
  const initials = (name || "C")
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const isValidUrl = Boolean(
    photoUrl &&
    typeof photoUrl === "string" &&
    photoUrl.trim() &&
    !hasError
  );

  if (isValidUrl) {
    return (
      <img
        src={photoUrl.trim()}
        alt={name || (isSellerRole(role) ? "Seller" : "Chef")}
        onClick={onClick}
        className={`${size} rounded-full object-cover border border-border bg-muted ${onClick ? "cursor-pointer" : ""} ${className}`}
        onError={() => setHasError(true)}
      />
    );
  }

  return (
    <div
      onClick={onClick}
      className={`${size} rounded-full border border-primary/25 bg-primary/10 text-primary font-bold ${textSize} flex items-center justify-center shrink-0 uppercase tracking-wider select-none shadow-2xs ${onClick ? "cursor-pointer" : ""} ${className}`}
    >
      {initials || (isSellerRole(role) ? <Store className="size-4" /> : <ChefHat className="size-4" />)}
    </div>
  );
}

/**
 * Formats complete chef address in format: Flat no, Floor number, Wing name, Society Name, Area, City
 */
function formatChefAddress(chef) {
  if (!chef) return "—";
  if (typeof chef.address === "string" && chef.address.trim()) return chef.address.trim();
  const parts = [];
  if (chef.flatNumber) parts.push(`Flat ${chef.flatNumber}`);
  if (chef.floor) parts.push(`Floor ${chef.floor}`);
  if (chef.wing) parts.push(`Wing ${toTitleCase(chef.wing)}`);
  if (chef.baseSociety) parts.push(toTitleCase(chef.baseSociety));
  if (chef.area) parts.push(toTitleCase(chef.area));
  if (chef.city) parts.push(toTitleCase(chef.city));
  if (parts.length > 0) return parts.join(", ");
  if (typeof chef.address === "object" && chef.address !== null) {
    const addrParts = [
      chef.address.flatNumber ? `Flat ${chef.address.flatNumber}` : "",
      chef.address.floor ? `Floor ${chef.address.floor}` : "",
      chef.address.wing ? `Wing ${chef.address.wing}` : "",
      chef.address.societyName || chef.address.society || "",
      chef.address.area || "",
      chef.address.city || "",
    ].filter(Boolean);
    if (addrParts.length > 0) return addrParts.join(", ");
  }
  return "—";
}

export function ChefManagementPage() {
  const isSuperAdmin = isSuperAdminSession();
  const territory = getAdminAssignedTerritory();
  const isTerritoryLocked = Boolean(
    territory.isRestricted && territory.assignedCity && territory.assignedArea
  );
  const [chefs, setChefs] = useState([]);
  const [societiesList, setSocietiesList] = useState([]);
  const [adminsList, setAdminsList] = useState([]);
  const [selectedAdminFilter, setSelectedAdminFilter] = useState(() => {
    if (typeof window !== "undefined" && isSuperAdminSession()) {
      const param = new URLSearchParams(window.location.search).get("admin");
      if (param) return param;
    }
    return "mine";
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedCity, setSelectedCity] = useState("all");
  const [selectedArea, setSelectedArea] = useState("all");
  const [selectedBaseSociety, setSelectedBaseSociety] = useState("all");
  const [selectedDeliveringSociety, setSelectedDeliveringSociety] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  // Subscribe to live Firestore Chefs and Societies
  useEffect(() => {
    const subOpts = isSuperAdmin ? { includeAllForSuperAdmin: true } : {};

    const unsubChefs = subscribeToChefs(
      (list) => {
        setChefs(list || []);
        setLoading(false);
      },
      undefined,
      subOpts
    );

    const unsubSocieties = subscribeToSocieties(
      (socs) => {
        setSocietiesList(socs || []);
      },
      undefined,
      subOpts
    );

    const unsubAdmins = isSuperAdmin ? subscribeToAdmins((list) => setAdminsList(list || [])) : () => {};

    return () => {
      unsubChefs();
      unsubSocieties();
      unsubAdmins();
    };
  }, [isSuperAdmin]);

  const scopedChefs = useMemo(() => {
    const owner = getCurrentAdminOwner();
    return chefs.filter((c) => matchesAdminScopeFilter(c, selectedAdminFilter, owner, adminsList));
  }, [chefs, selectedAdminFilter, adminsList]);

  const scopedSocieties = useMemo(() => {
    const owner = getCurrentAdminOwner();
    return societiesList.filter((s) => matchesAdminScopeFilter(s, selectedAdminFilter, owner, adminsList));
  }, [societiesList, selectedAdminFilter, adminsList]);

  // Filter Popover Distinct Options
  const availableCities = useMemo(() => {
    return Array.from(new Set(scopedSocieties.map((s) => s.city).filter(Boolean)));
  }, [scopedSocieties]);

  const availableAreas = useMemo(() => {
    const relevant = selectedCity === "all"
      ? scopedSocieties
      : scopedSocieties.filter((s) => s.city === selectedCity);
    return Array.from(new Set(relevant.map((s) => s.area).filter(Boolean)));
  }, [scopedSocieties, selectedCity]);

  const availableSocieties = useMemo(() => {
    return scopedSocieties.filter((s) => {
      const matchCity = selectedCity === "all" || s.city === selectedCity;
      const matchArea = selectedArea === "all" || s.area === selectedArea;
      return matchCity && matchArea;
    });
  }, [scopedSocieties, selectedCity, selectedArea]);

  // Delivering Society dropdown options derived from societies in the selected City/Area
  // and active deliverable societies of the matching chefs
  const availableDeliveringSocieties = useMemo(() => {
    const societySet = new Set();

    // 1. Include societies physically located in the selected City & Area
    scopedSocieties.forEach((s) => {
      const matchCity = selectedCity === "all" || String(s.city || "").toLowerCase() === selectedCity.toLowerCase();
      const matchArea = selectedArea === "all" || String(s.area || "").toLowerCase() === selectedArea.toLowerCase();
      if (matchCity && matchArea && s.name) {
        societySet.add(s.name);
      }
    });

    // 2. Also include any societies matching chefs actively deliver to
    scopedChefs.forEach((c) => {
      const baseSoc = scopedSocieties.find(
        (s) =>
          (s.name && (c.baseSociety || "").toLowerCase() === s.name.toLowerCase()) ||
          (s.id && c.baseSociety === s.id)
      );
      const chefCity = (c.city || baseSoc?.city || "").toLowerCase();
      const chefArea = (c.area || baseSoc?.area || "").toLowerCase();
      const targetCity = selectedCity.toLowerCase();
      const targetArea = selectedArea.toLowerCase();

      const matchCity = selectedCity === "all" || chefCity === targetCity;
      const matchArea = selectedArea === "all" || chefArea === targetArea;
      const matchBase = selectedBaseSociety === "all" || String(c.baseSociety || "").toLowerCase() === selectedBaseSociety.toLowerCase();

      if (matchCity && matchArea && matchBase) {
        const activeList = Array.isArray(c.activeDeliverableSocieties) ? c.activeDeliverableSocieties : [];
        activeList.forEach((item) => {
          if (!item || typeof item !== "string") return;
          const matchedSoc = scopedSocieties.find((s) => s.id === item || s.name === item);
          if (matchedSoc && matchedSoc.name) {
            societySet.add(matchedSoc.name);
          } else if (!item.toLowerCase().startsWith("soc_")) {
            societySet.add(item);
          }
        });
      }
    });

    return Array.from(societySet).sort((a, b) => a.localeCompare(b));
  }, [scopedChefs, scopedSocieties, selectedCity, selectedArea, selectedBaseSociety]);

  const activeFilterCount =
    (selectedCity !== "all" ? 1 : 0) +
    (selectedArea !== "all" ? 1 : 0) +
    (selectedBaseSociety !== "all" ? 1 : 0) +
    (selectedDeliveringSociety !== "all" ? 1 : 0) +
    (statusFilter !== "all" ? 1 : 0);

  // Active Role Tab: 'chef' or 'marketplace'
  const [activeRoleTab, setActiveRoleTab] = useState("chef");

  // Modal States
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingChef, setEditingChef] = useState(null);
  const [deleteChefId, setDeleteChefId] = useState(null);
  const [viewingChef, setViewingChef] = useState(null);
  // Live reactive chef reference to ensure real-time updates inside the view modal without refresh
  const activeViewingChef = useMemo(() => {
    if (!viewingChef) return null;
    return chefs.find((c) => c.id === viewingChef.id) || viewingChef;
  }, [chefs, viewingChef]);
  const [previewImage, setPreviewImage] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingPhotoFile, setPendingPhotoFile] = useState(null);
  const [formErrors, setFormErrors] = useState({});

  const clearFieldError = (...fields) => {
    setFormErrors((prev) => {
      if (!fields.some((f) => prev[f])) return prev;
      const next = { ...prev };
      fields.forEach((f) => delete next[f]);
      return next;
    });
  };

  // Form State for Add / Edit Chef (BRD p. 20)
  const [formData, setFormData] = useState({
    role: "chef",
    fullName: "",
    email: "",
    mobileNumber: "",
    photoUrl: "",
    idCardNumber: "",
    fssaiNumber: "",
    subscriptionStartDate: "",
    subscriptionEndDate: "",
    promotionPriority: "",
    city: "",
    area: "",
    baseSociety: "",
    flatNumber: "",
    wing: "",
    street: "",
    address: "",
    assignedSocieties: [],
    defaultPassword: "123456",
  });

  // Societies pool for the Add/Edit modal (strictly owned by the active admin & inside assigned territory)
  const modalSocietiesPool = useMemo(() => {
    const owner = getCurrentAdminOwner();
    if (!owner.isSuperAdmin) {
      return societiesList.filter((s) => isLocationInAdminTerritory(s.city, s.area, owner));
    }
    return societiesList;
  }, [societiesList]);

  // Delivery Societies Allocation Filters
  const [assignFilterCity, setAssignFilterCity] = useState("all");
  const [assignFilterArea, setAssignFilterArea] = useState("all");

  const assignAvailableCities = useMemo(() => {
    return Array.from(new Set(modalSocietiesPool.map((s) => s.city).filter(Boolean))).sort();
  }, [modalSocietiesPool]);

  const assignAvailableAreas = useMemo(() => {
    const list = assignFilterCity === "all"
      ? modalSocietiesPool
      : modalSocietiesPool.filter((s) => (s.city || "").toLowerCase() === assignFilterCity.toLowerCase());
    return Array.from(new Set(list.map((s) => s.area).filter(Boolean))).sort();
  }, [modalSocietiesPool, assignFilterCity]);

  const filteredAssignableSocieties = useMemo(() => {
    return modalSocietiesPool.filter((s) => {
      const matchCity = assignFilterCity === "all" || (s.city || "").toLowerCase() === assignFilterCity.toLowerCase();
      const matchArea = assignFilterArea === "all" || (s.area || "").toLowerCase() === assignFilterArea.toLowerCase();
      return matchCity && matchArea;
    });
  }, [modalSocietiesPool, assignFilterCity, assignFilterArea]);

  // Sort assignable societies so that already allocated societies and base society appear first
  const sortedAssignableSocieties = useMemo(() => {
    return [...filteredAssignableSocieties].sort((a, b) => {
      const isBaseA = formData.baseSociety === a.name;
      const isBaseB = formData.baseSociety === b.name;
      if (isBaseA && !isBaseB) return -1;
      if (!isBaseA && isBaseB) return 1;

      const isAssignedA = formData.assignedSocieties.includes(a.name);
      const isAssignedB = formData.assignedSocieties.includes(b.name);
      if (isAssignedA && !isAssignedB) return -1;
      if (!isAssignedA && isAssignedB) return 1;

      return (a.name || "").localeCompare(b.name || "");
    });
  }, [filteredAssignableSocieties, formData.assignedSocieties, formData.baseSociety]);

  // Modal Form Location Options (cascading) - strictly from owner's societies
  const formAvailableCities = useMemo(() => {
    return Array.from(
      new Set(modalSocietiesPool.map((s) => toTitleCase(s.city?.trim())).filter(Boolean))
    ).sort();
  }, [modalSocietiesPool]);

  const formAvailableAreas = useMemo(() => {
    const list = formData.city
      ? modalSocietiesPool.filter((s) => (s.city || "").toLowerCase() === (formData.city || "").toLowerCase())
      : modalSocietiesPool;
    return Array.from(new Set(list.map((s) => toTitleCase(s.area)).filter(Boolean)));
  }, [modalSocietiesPool, formData.city]);

  const formAvailableSocieties = useMemo(() => {
    return modalSocietiesPool.filter((s) => {
      const matchCity = !formData.city || (s.city || "").toLowerCase() === (formData.city || "").toLowerCase();
      const matchArea = !formData.area || (s.area || "").toLowerCase() === (formData.area || "").toLowerCase();
      return matchCity && matchArea;
    });
  }, [modalSocietiesPool, formData.city, formData.area]);

  // Selected base society object from store
  const currentBaseSocietyObj = useMemo(() => {
    return modalSocietiesPool.find(
      (s) =>
        (s.name || "").toLowerCase() === (formData.baseSociety || "").toLowerCase() ||
        (s.id || "").toLowerCase() === (formData.baseSociety || "").toLowerCase()
    );
  }, [modalSocietiesPool, formData.baseSociety]);

  // Helper to extract clean wing letter/name without 'Wing' prefix
  const cleanWingTag = (wing) => {
    if (!wing) return "";
    return String(wing).replace(/^wing\s*/i, "").replace(/\s*wing$/i, "").trim().toUpperCase();
  };

  // Available wings under selected society with accurate floor count
  const availableWingsForSociety = useMemo(() => {
    if (!currentBaseSocietyObj) return [];
    if (currentBaseSocietyObj.wings && currentBaseSocietyObj.wings.length > 0) {
      return currentBaseSocietyObj.wings.map((w) => {
        if (typeof w === "string") {
          return {
            name: cleanWingTag(w) || "A",
            floors: Math.max(1, Number(currentBaseSocietyObj.numberOfFloors || currentBaseSocietyObj.floors || 4)),
          };
        }
        return {
          name: cleanWingTag(w?.name) || "A",
          floors: Math.max(1, Number(w?.floors || currentBaseSocietyObj.numberOfFloors || currentBaseSocietyObj.floors || 4)),
        };
      });
    }
    const defaultFloors = Math.max(1, Number(currentBaseSocietyObj.numberOfFloors || currentBaseSocietyObj.floors || 4));
    return [{ name: "A", floors: defaultFloors }];
  }, [currentBaseSocietyObj]);

  // Available floors dynamically calculated for selected wing & society
  const availableFloorsForWing = useMemo(() => {
    if (!formData.baseSociety || !availableWingsForSociety.length) return [];
    const targetClean = cleanWingTag(formData.wing);
    const selectedWing = availableWingsForSociety.find(
      (w) => w.name === targetClean
    ) || availableWingsForSociety[0];

    const count = Math.max(1, Number(selectedWing?.floors || currentBaseSocietyObj?.numberOfFloors || 4));
    return Array.from({ length: count }, (_, i) => i + 1);
  }, [formData.baseSociety, availableWingsForSociety, formData.wing, currentBaseSocietyObj]);

  const updateFormattedAddress = (flat, floor, wing, soc, area, city) => {
    const flatStr = flat ? `Flat ${flat}` : "";
    const floorStr = floor ? `Floor ${floor}` : "";
    const wingStr = wing ? (String(wing).toLowerCase().startsWith("wing") ? wing : `Wing ${wing}`) : "";
    const internalUnit = [flatStr, floorStr, wingStr].filter(Boolean).join(", ");
    return [internalUnit, soc, area, city].filter(Boolean).join(", ");
  };

  const handleFormCityChange = (newCity) => {
    clearFieldError("city", "area", "baseSociety", "wing", "floor", "address", "assignedSocieties");
    setFormData((prev) => ({
      ...prev,
      city: newCity,
      area: "",
      baseSociety: "",
      floor: "",
      wing: "",
      address: updateFormattedAddress(prev.flatNumber, "", "", "", "", newCity),
      assignedSocieties: [],
    }));
  };

  const handleFormAreaChange = (newArea) => {
    clearFieldError("area", "baseSociety", "wing", "floor", "address", "assignedSocieties");
    setFormData((prev) => ({
      ...prev,
      area: newArea,
      baseSociety: "",
      floor: "",
      wing: "",
      address: updateFormattedAddress(prev.flatNumber, "", "", "", newArea, prev.city),
      assignedSocieties: [],
    }));
  };

  const handleFormSocietyChange = (newSoc) => {
    clearFieldError("baseSociety", "wing", "floor", "address", "assignedSocieties");
    if (!newSoc || newSoc === "__none__") {
      setFormData((prev) => ({
        ...prev,
        baseSociety: "",
        wing: "",
        floor: "",
        address: updateFormattedAddress(prev.flatNumber, "", "", "", prev.area, prev.city),
      }));
      return;
    }

    const found = societiesList.find((s) => s.name === newSoc || s.id === newSoc);
    const city = found?.city || formData.city;
    const area = found?.area || formData.area;

    // Auto-select first available wing of this society if wings exist
    let defaultWingName = "";
    if (found?.wings && found.wings.length > 0) {
      const firstW = found.wings[0];
      defaultWingName = cleanWingTag(typeof firstW === "string" ? firstW : firstW?.name) || "";
    }

    const defaultWing = defaultWingName ? `Wing ${defaultWingName}` : "";
    const defaultFloor = defaultWingName ? "1" : "";

    setFormData((prev) => ({
      ...prev,
      city,
      area,
      baseSociety: newSoc,
      wing: defaultWing,
      floor: defaultFloor,
      address: updateFormattedAddress(prev.flatNumber, defaultFloor, defaultWing, newSoc, area, city),
      // Keep base society selected if newly chosen
      assignedSocieties: Array.from(new Set([...(prev.assignedSocieties || []), newSoc])),
    }));
  };

  const handleFormFlatChange = (flatNumber) => {
    clearFieldError("flatNumber", "address");
    const cleanNumber = flatNumber.replace(/\D/g, "");
    setFormData((prev) => ({
      ...prev,
      flatNumber: cleanNumber,
      address: updateFormattedAddress(cleanNumber, prev.floor, prev.wing, prev.baseSociety, prev.area, prev.city),
    }));
  };

  const handleFormFloorChange = (floor) => {
    clearFieldError("floor", "address");
    setFormData((prev) => ({
      ...prev,
      floor: String(floor),
      address: updateFormattedAddress(prev.flatNumber, String(floor), prev.wing, prev.baseSociety, prev.area, prev.city),
    }));
  };

  const handleFormWingChange = (wing) => {
    clearFieldError("wing", "floor", "address");
    const clean = cleanWingTag(wing);
    const formattedWing = clean ? `Wing ${clean}` : "";
    const selectedWing = availableWingsForSociety.find(
      (w) => w.name === clean
    ) || availableWingsForSociety[0];

    const maxFloors = Math.max(1, Number(selectedWing?.floors || 4));

    setFormData((prev) => {
      const currentFloorNum = parseInt(prev.floor, 10) || 1;
      const validFloor = currentFloorNum > maxFloors ? "1" : (prev.floor || "1");

      return {
        ...prev,
        wing: formattedWing,
        floor: validFloor,
        address: updateFormattedAddress(prev.flatNumber, validFloor, formattedWing, prev.baseSociety, prev.area, prev.city),
      };
    });
  };

  const handleFormStreetChange = (street) => {
    setFormData((prev) => ({
      ...prev,
      street,
      address: updateFormattedAddress(prev.flatNumber, prev.floor, prev.wing, prev.baseSociety, prev.area, prev.city),
    }));
  };

  const compressImage = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = (e) => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
          const maxDim = 480;
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > maxDim) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            }
          } else {
            if (height > maxDim) {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }

          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);

          // High efficiency WebP compression for crisp avatar preview ~20-35 KB
          try {
            resolve(canvas.toDataURL("image/webp", 0.85));
          } catch {
            resolve(canvas.toDataURL("image/jpeg", 0.85));
          }
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  };

  const handlePhotoSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please upload an image file (PNG, JPG, WebP).");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      toast.error("Image file size exceeds the 15 MB limit.");
      return;
    }

    try {
      setPendingPhotoFile(file);
      const compressedDataUrl = await compressImage(file);
      setFormData((prev) => ({ ...prev, photoUrl: compressedDataUrl }));
      clearFieldError("photoUrl");
      toast.success("Photo attached successfully!");
    } catch (err) {
      console.error("Error processing photo:", err);
      toast.error("Failed to process photo. Please try a different image.");
    } finally {
      e.target.value = "";
    }
  };

  const initialChefFormData = {
    role: "chef",
    fullName: "",
    email: "",
    mobileNumber: "",
    photoUrl: "",
    idCardNumber: "",
    fssaiNumber: "",
    subscriptionStartDate: "",
    subscriptionEndDate: "",
    promotionPriority: "",
    city: "",
    area: "",
    baseSociety: "",
    flatNumber: "",
    floor: "",
    wing: "",
    street: "",
    address: "",
    assignedSocieties: [],
    defaultPassword: "123456",
    isDeactivatedByAdmin: false,
    isActive: true,
  };

  const handleCloseModal = () => {
    setIsAddModalOpen(false);
    setEditingChef(null);
    setPendingPhotoFile(null);
    setFormErrors({});
    setFormData({
      ...initialChefFormData,
      city: isTerritoryLocked ? toTitleCase(territory.assignedCity) : "",
      area: isTerritoryLocked ? toTitleCase(territory.assignedArea) : "",
    });
    setAssignFilterCity("all");
    setAssignFilterArea("all");
  };

  const handleOpenAddModal = () => {
    setEditingChef(null);
    setPendingPhotoFile(null);
    setFormErrors({});
    setFormData({
      ...initialChefFormData,
      role: activeRoleTab,
      city: isTerritoryLocked ? toTitleCase(territory.assignedCity) : "",
      area: isTerritoryLocked ? toTitleCase(territory.assignedArea) : "",
    });
    setAssignFilterCity("all");
    setAssignFilterArea("all");
    setIsAddModalOpen(true);
  };

  const handleOpenEditModal = (chef) => {
    setEditingChef(chef);
    setPendingPhotoFile(null);
    setFormErrors({});
    const foundSoc = societiesList.find(
      (s) => s.name === chef.baseSociety || s.id === chef.baseSociety
    );
    const chefCity = toTitleCase(foundSoc?.city || chef.city || formAvailableCities[0] || "");
    const chefArea = toTitleCase(foundSoc?.area || chef.area || "");
    const chefBaseSoc = toTitleCase(chef.baseSociety || foundSoc?.name || "");
    const rawWing = chef.wing || "";
    const cleanW = cleanWingTag(rawWing);
    const chefWing = cleanW ? `Wing ${cleanW}` : "";
    const chefFloor = chef.floor ? String(chef.floor).replace(/\D/g, "") : "";
    const chefFlat = chef.flatNumber || "";

    const isDeactivated = Boolean(chef.isDeactivatedByAdmin);
    const isActive = isDeactivated ? false : (chef.isActive !== undefined ? Boolean(chef.isActive) : true);

    setFormData({
      role: chef.role === "seller" || chef.role === "marketplace"
        ? "seller"
        : chef.role === "delivery"
          ? "delivery"
          : chef.chefType === "restaurant"
            ? "chef_restaurant"
            : "chef",
      fullName: toTitleCase(chef.fullName || chef.name || ""),
      email: chef.email || "",
      mobileNumber: sanitizeMobileInput(chef.mobileNumber || "") || chef.mobileNumber || "",
      photoUrl: chef.photoUrl || "",
      idCardNumber: formatAadharInput(chef.idCardNumber || chef.aadharNumber || ""),
      fssaiNumber: formatFssaiInput(chef.fssaiNumber || ""),
      subscriptionStartDate: chef.subscriptionStartDate || "",
      subscriptionEndDate: chef.subscriptionEndDate || "",
      promotionPriority: chef.promotionPriority ? String(chef.promotionPriority) : "",
      city: chefCity,
      area: chefArea,
      baseSociety: chefBaseSoc,
      flatNumber: chefFlat,
      floor: chefFloor,
      wing: chefWing,
      street: chef.street || "",
      address: chef.address || updateFormattedAddress(chefFlat, chefFloor, chefWing, chefBaseSoc, chefArea, chefCity),
      assignedSocieties: chef.assignedSocieties || (chefBaseSoc ? [chefBaseSoc] : []),
      defaultPassword: "••••••••",
      isDeactivatedByAdmin: isDeactivated,
      isActive: isActive,
    });
    setAssignFilterCity("all");
    setAssignFilterArea("all");
    setIsAddModalOpen(true);
  };

  const handleToggleSocietyAssignment = (societyName) => {
    clearFieldError("assignedSocieties");
    setFormData((prev) => {
      const exists = prev.assignedSocieties.includes(societyName);
      if (exists) {
        return {
          ...prev,
          assignedSocieties: prev.assignedSocieties.filter((s) => s !== societyName),
        };
      } else {
        return {
          ...prev,
          assignedSocieties: [...prev.assignedSocieties, societyName],
        };
      }
    });
  };

  const handleToggleAdminAccess = async (enabled) => {
    const newDeactivated = !enabled;
    // When deactivating, isActive must strictly become false
    const newActive = newDeactivated ? false : Boolean(formData.isActive);

    setFormData((prev) => ({
      ...prev,
      isDeactivatedByAdmin: newDeactivated,
      isActive: newActive,
    }));

    if (editingChef && isFirebaseConfigured && !editingChef.id.startsWith("chef-")) {
      try {
        await updateChefStatus(editingChef.id, {
          isDeactivatedByAdmin: newDeactivated,
          isActive: newActive,
        });

        setChefs((prev) =>
          prev.map((c) =>
            c.id === editingChef.id
              ? {
                  ...c,
                  isDeactivatedByAdmin: newDeactivated,
                  isActive: newActive,
                  status: newDeactivated ? "disabled" : "enabled",
                }
              : c
          )
        );

        toast.success(
          newDeactivated
            ? `Admin Deactivated: isDeactivatedByAdmin = true, isActive = false`
            : `Admin Enabled: isDeactivatedByAdmin = false`
        );
      } catch (err) {
        console.error("Failed to update admin deactivation in Firestore:", err);
        toast.error("Failed to update status: " + err.message);
      }
    }
  };

  const handleToggleAppAvailability = async (active) => {
    const newActive = Boolean(active);
    // If setting active on app, chef cannot be deactivated by admin
    const newDeactivated = newActive ? false : Boolean(formData.isDeactivatedByAdmin);

    setFormData((prev) => ({
      ...prev,
      isActive: newActive,
      isDeactivatedByAdmin: newDeactivated,
    }));

    if (editingChef && isFirebaseConfigured && !editingChef.id.startsWith("chef-")) {
      try {
        await updateChefStatus(editingChef.id, {
          isActive: newActive,
          isDeactivatedByAdmin: newDeactivated,
        });

        setChefs((prev) =>
          prev.map((c) =>
            c.id === editingChef.id
              ? {
                  ...c,
                  isActive: newActive,
                  isDeactivatedByAdmin: newDeactivated,
                  status: newDeactivated ? "disabled" : "enabled",
                }
              : c
          )
        );

        toast.success(
          newActive
            ? `${formData.role === "marketplace" ? "Seller" : "Chef"} App Availability: isActive = true`
            : `${formData.role === "marketplace" ? "Seller" : "Chef"} App Availability: isActive = false (Offline)`
        );
      } catch (err) {
        console.error("Failed to update app availability in Firestore:", err);
        toast.error("Failed to update availability: " + err.message);
      }
    }
  };

  const handleToggleAdminDeactivation = async (chefId, explicitDeactivate) => {
    const target = chefs.find((c) => c.id === chefId);
    if (!target) return;

    const deactivate = explicitDeactivate !== undefined ? explicitDeactivate : !target.isDeactivatedByAdmin;

    // Optimistic UI update: when deactivating, isActive MUST become false!
    setChefs((prev) =>
      prev.map((c) =>
        c.id === chefId
          ? {
              ...c,
              isDeactivatedByAdmin: deactivate,
              isActive: deactivate ? false : c.isActive,
              status: deactivate ? "disabled" : "enabled",
            }
          : c
      )
    );

    if (isFirebaseConfigured && !chefId.startsWith("chef-")) {
      try {
        await toggleAdminDeactivation(chefId, deactivate);
        createAdminNotification({
          title: `${isSellerRole(target.role) ? "Seller" : "Chef"} ${deactivate ? "Deactivated" : "Activated"}: ${toTitleCase(target.fullName || target.name)}`,
          description: `${toTitleCase(target.fullName || target.name)} (${target.id}) was ${deactivate ? "deactivated by admin" : "re-activated and allowed to take orders"}.`,
          type: "chef",
          link: "/super-admin/chefs",
        });
      } catch (err) {
        console.error("Toggle error:", err);
        toast.error("Failed to update status in database.");
        // revert
        setChefs((prev) =>
          prev.map((c) =>
            c.id === chefId
              ? {
                  ...c,
                  isDeactivatedByAdmin: !deactivate,
                  isActive: !deactivate ? false : c.isActive,
                  status: !deactivate ? "disabled" : "enabled",
                }
              : c
          )
        );
        return;
      }
    }

    toast.success(
      deactivate
        ? `${target.fullName} has been Admin-Deactivated. They cannot log in and are offline.`
        : `${target.fullName} has been re-enabled by Admin. ${isSellerRole(target.role) ? "Seller" : "Chef"} can now take orders.`
    );
  };

  const [priorityConflict, setPriorityConflict] = useState(null);

  const areaPriorityOwners = useMemo(() => {
    const cCity = String(formData.city || "").trim().toLowerCase();
    const cArea = String(formData.area || "").trim().toLowerCase();
    const map = {};
    if (!cCity || !cArea) return map;
    chefs.forEach((c) => {
      if (c.role !== "chef" || c.chefType !== "restaurant") return;
      const p = Number(c.promotionPriority);
      if (![1, 2, 3].includes(p)) return;
      if (
        String(c.city || "").trim().toLowerCase() === cCity &&
        String(c.area || "").trim().toLowerCase() === cArea
      ) {
        map[p] = c;
      }
    });
    return map;
  }, [chefs, formData.city, formData.area]);

  const handleSaveChef = async (e) => {
    e.preventDefault();

    const validation = validateChefForm(formData, {
      editingChef,
      existingUsers: chefs,
    });

    if (!validation.isValid) {
      setFormErrors(validation.errors);
      const firstError = Object.values(validation.errors)[0];
      toast.error(firstError || "Please fix the highlighted form errors.");
      return;
    }

    setFormErrors({});
    if (
      isTerritoryLocked &&
      !isLocationInAdminTerritory(validation.normalized.city, validation.normalized.area)
    ) {
      toast.error(
        `You are only allowed to manage users in ${toTitleCase(territory.assignedArea)}, ${toTitleCase(territory.assignedCity)}.`
      );
      return;
    }

    const chosenPriority =
      formData.role === "chef_restaurant" && formData.promotionPriority
        ? Number(formData.promotionPriority)
        : null;
    const currentOwner = chosenPriority ? areaPriorityOwners[chosenPriority] : null;
    if (currentOwner && currentOwner.id !== editingChef?.id) {
      setPriorityConflict({
        existingChef: currentOwner,
        newPriority: chosenPriority,
      });
      return;
    }

    await executeSaveChef(null);
  };

  const executeSaveChef = async (replaceConflictChef = null) => {
    const validation = validateChefForm(formData, {
      editingChef,
      existingUsers: chefs,
    });
    if (!validation.isValid) return;

    const isSeller = validation.normalized.role === "seller";
    const isDelivery = validation.normalized.role === "delivery";
    const chefMob = validation.normalized.mobileNumber;
    const flatNumber = validation.normalized.flatNumber;
    const floor = validation.normalized.floor;
    const wing = String(validation.normalized.wing || "").trim();
    const assignedSocieties = validation.normalized.assignedSocieties;

    const isDeactivated = Boolean(formData.isDeactivatedByAdmin);
    const isActive = isDeactivated ? false : Boolean(formData.isActive);

    const payload = {
      ...formData,
      role: isSeller ? "seller" : isDelivery ? "delivery" : "chef",
      chefType: validation.normalized.chefType,
      isDeactivatedByAdmin: isDeactivated,
      // When deactivated by admin, isActive MUST be false!
      isActive: isActive,
      status: isDeactivated ? "disabled" : "enabled",
      fullName: validation.normalized.fullName,
      email: validation.normalized.email,
      mobileNumber: chefMob,
      city: validation.normalized.city,
      area: validation.normalized.area,
      baseSociety: validation.normalized.baseSociety,
      flatNumber,
      floor,
      wing,
      address: validation.normalized.address,
      street: toTitleCase(formData.street || ""),
      idCardNumber: validation.normalized.aadharDigits,
      aadharNumber: validation.normalized.aadharDigits,
      fssaiNumber: validation.normalized.fssaiNumber,
      subscriptionStartDate: validation.normalized.subscriptionStartDate,
      subscriptionEndDate: validation.normalized.subscriptionEndDate,
      promotionPriority: formData.role === "chef_restaurant" && formData.promotionPriority
        ? Number(formData.promotionPriority)
        : null,
      isPromoted: formData.role === "chef_restaurant" && Boolean(formData.promotionPriority),
      assignedSocieties,
    };

    setIsSubmitting(true);
    try {
      if (replaceConflictChef?.id) {
        if (isFirebaseConfigured) {
          await clearChefPromotion(replaceConflictChef.id);
        } else {
          setChefs((prev) =>
            prev.map((c) =>
              c.id === replaceConflictChef.id
                ? { ...c, promotionPriority: null, isPromoted: false }
                : c
            )
          );
        }
      }
      // If a new photo was selected (or photoUrl is local data/blob URL), compress to WebP & upload to Firebase Storage
      const shouldUploadPhoto = Boolean(
        pendingPhotoFile ||
        (formData.photoUrl && (formData.photoUrl.startsWith("data:") || formData.photoUrl.startsWith("blob:")))
      );

      if (shouldUploadPhoto && isFirebaseConfigured) {
        try {
          toast.loading("Uploading photo...", { id: "photo-upload" });
          const targetUserId = editingChef
            ? editingChef.id
            : (await getNextUserId(isSeller ? "seller" : "chef"));
          const photoInput = pendingPhotoFile || formData.photoUrl;
          const storageUrl = await uploadChefProfilePhoto(photoInput, targetUserId, isSeller);
          payload.photoUrl = storageUrl;
          setFormData((prev) => ({ ...prev, photoUrl: storageUrl }));
          setPendingPhotoFile(null);
          toast.success("Photo uploaded successfully!", { id: "photo-upload" });
        } catch (uploadErr) {
          console.error("Storage upload error:", uploadErr);
          toast.dismiss("photo-upload");
          toast.error("Failed to upload photo to Cloud Storage: " + (uploadErr.message || "Please check storage permissions."));
          setIsSubmitting(false);
          return;
        }
      }

      // Strict Invariant: Never allow base64 strings to be stored into Firestore
      if (payload.photoUrl && payload.photoUrl.startsWith("data:")) {
        toast.error("Image must be uploaded to Cloud Storage. Base64 is not permitted in the database.");
        setIsSubmitting(false);
        return;
      }

      if (editingChef) {
        if (isFirebaseConfigured && !editingChef.id.startsWith("chef-")) {
          await updateChef(editingChef.id, payload);
          // Reconcile active deliverable societies locally for instant UI update
          const updatedActive = (editingChef.activeDeliverableSocieties || []).filter((s) =>
            payload.assignedSocieties.some((as) => (as || "").trim().toLowerCase() === (s || "").trim().toLowerCase())
          );
          setChefs((prev) =>
            prev.map((c) =>
              c.id === editingChef.id
                ? {
                    ...c,
                    ...payload,
                    activeDeliverableSocieties: updatedActive,
                    isDeactivatedByAdmin: isDeactivated,
                    isActive: isActive,
                    status: isDeactivated ? "disabled" : "enabled",
                  }
                : c
            )
          );
          toast.success(`${isSeller ? "Seller" : "Chef"} "${payload.fullName}" profile updated successfully!`);
        } else {
          const updatedActive = (editingChef.activeDeliverableSocieties || []).filter((s) =>
            payload.assignedSocieties.some((as) => (as || "").trim().toLowerCase() === (s || "").trim().toLowerCase())
          );
          setChefs((prev) =>
            prev.map((c) =>
              c.id === editingChef.id
                ? {
                    ...c,
                    ...payload,
                    activeDeliverableSocieties: updatedActive,
                    isDeactivatedByAdmin: isDeactivated,
                    isActive: isActive,
                    status: isDeactivated ? "disabled" : "enabled",
                    idCardNumber: payload.idCardNumber,
                    aadharNumber: payload.aadharNumber,
                  }
                : c
            )
          );
          toast.success(`${isSeller ? "Seller" : "Chef"} "${payload.fullName}" profile updated successfully!`);
        }
      } else {
        if (isFirebaseConfigured) {
          const created = await createChef(payload);
          toast.success(`${isSeller ? "Marketplace Seller" : "Chef"} "${payload.fullName}" registered successfully with ID ${created.id}!`);
        } else {
          const cleanM = chefMob.replace(/\D/g, "");
          const newChef = {
            id: isSeller ? `seller-${Date.now()}` : `chef-${Date.now()}`,
            ...payload,
            email: payload.email.trim() || `${cleanM}@motherskitchen.com`,
            status: isDeactivated ? "disabled" : "enabled",
            isDailyActive: isActive,
          };
          setChefs((prev) => [newChef, ...prev]);
          toast.success(
            `${isSeller ? "Marketplace Seller" : "Chef"} "${payload.fullName}" registered. Credentials: ${chefMob} / ${formData.defaultPassword}`
          );
        }
      }
      handleCloseModal();
    } catch (err) {
      console.error("Save chef error:", err);
      toast.error(`Failed to save ${isSeller ? "seller" : "chef"}: ` + (err.message || "Unknown error"));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteChef = async () => {
    if (!deleteChefId) return;
    const target = chefs.find((c) => c.id === deleteChefId);
    setChefs((prev) => prev.filter((c) => c.id !== deleteChefId));

    if (isFirebaseConfigured && !deleteChefId.startsWith("chef-")) {
      try {
        await deleteChef(deleteChefId);
      } catch (err) {
        console.error("Delete error:", err);
      }
    }

    toast.success(`${isSellerRole(target?.role) ? "Marketplace Seller" : "Chef"} "${target?.fullName || ""}" deleted.`);
    setDeleteChefId(null);
  };

  // SheetJS Genuine Excel (.xlsx) Export
  const handleExportExcel = () => {
    if (!filteredChefs.length) {
      toast.error(`No ${activeRoleTab === "marketplace" ? "marketplace seller" : "chef"} records match the active filter criteria.`);
      return;
    }

    try {
      const exportRows = filteredChefs.map((c, i) => ({
        "Sr No": i + 1,
        "User ID": c.id,
        "Role": isSellerRole(c.role) ? "Marketplace Seller" : "Chef",
        "Name": toTitleCase(c.fullName || c.name || "User"),
        "Mobile Number": c.mobileNumber,
        "Auth Email": c.authEmail || c.email || "N/A",
        "Default Password": c.defaultPassword || c.password || "N/A",
        "Base Society": toTitleCase(c.baseSociety || "Not Set"),
        "Address": c.address || "",
        "Aadhar Card Number": c.idCardNumber || c.aadharNumber || "",
        "Admin Login Status": c.isDeactivatedByAdmin ? "Blocked by Admin" : "Enabled by Admin",
        "Mobile App Status": c.isActive ? "Active (Online)" : "Inactive (Offline)",
        "Rating": Number(c.rating || 5.0),
        "Total Orders": Number(c.totalOrders || 0),
      }));

      const dateStr = new Date().toISOString().slice(0, 10);
      const rolePrefix = activeRoleTab === "marketplace" ? "Marketplace" : "Chefs";
      const safeSoc = selectedSociety !== "all" ? `_${String(selectedSociety || "").replace(/\s+/g, "_")}` : "";
      exportToExcel(exportRows, `Mothers_Kitchen_${rolePrefix}${safeSoc}_${dateStr}`, rolePrefix);
      toast.success(`Exported ${exportRows.length} ${rolePrefix.toLowerCase()} records to Excel (.xlsx)!`);
    } catch (err) {
      console.error("Excel export error:", err);
      toast.error("Failed to generate Excel file: " + err.message);
    }
  };

  const filteredChefs = useMemo(() => {
    return scopedChefs.map((c) => ({
      ...c,
      fullName: toTitleCase(c.fullName || c.name || (isSellerRole(c.role) ? "Seller" : "Chef")),
      baseSociety: toTitleCase(c.baseSociety || ""),
    })).filter((c) => {
      const query = String(searchQuery || "").toLowerCase().trim();
      const cName = String(c.fullName || "").toLowerCase();
      const cMob = String(c.mobileNumber || "").toLowerCase();
      const cAddr = String(c.address || "").toLowerCase();
      const cBaseSoc = String(c.baseSociety || "").toLowerCase();
      const cId = String(c.id || "").toLowerCase();

      const matchesSearch =
        !query ||
        cName.includes(query) ||
        cMob.includes(query) ||
        cAddr.includes(query) ||
        cBaseSoc.includes(query) ||
        cId.includes(query);

      // Filter by admin status
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "enabled" && !c.isDeactivatedByAdmin) ||
        (statusFilter === "disabled" && c.isDeactivatedByAdmin);

      // Check Base Society match
      const matchesBaseSociety =
        selectedBaseSociety === "all" ||
        String(c.baseSociety || "").toLowerCase() === selectedBaseSociety.toLowerCase();

      // Check Delivering Society match (strictly uses activeDeliverableSocieties as single source of truth)
      const activeDeliverable = Array.isArray(c.activeDeliverableSocieties) ? c.activeDeliverableSocieties : [];
      const matchesDeliveringSociety =
        selectedDeliveringSociety === "all" ||
        activeDeliverable.some((ds) => {
          const dsLower = String(ds).toLowerCase();
          const targetLower = selectedDeliveringSociety.toLowerCase();
          if (dsLower === targetLower) return true;
          const matchedSoc = societiesList.find((s) => s.id === ds || s.name === ds);
          return matchedSoc && matchedSoc.name.toLowerCase() === targetLower;
        });

      // Check City & Area match:
      // If a Delivering Society is selected and the chef delivers to it, that delivering society's
      // location satisfies the filter. Otherwise, the chef's home base society location is verified.
      const baseSoc = societiesList.find(
        (s) =>
          (s.name && (c.baseSociety || "").toLowerCase() === s.name.toLowerCase()) ||
          (s.id && c.baseSociety === s.id)
      );
      const chefCity = (c.city || baseSoc?.city || "").toLowerCase();
      const chefArea = (c.area || baseSoc?.area || "").toLowerCase();

      const targetCity = selectedCity.toLowerCase();
      const targetArea = selectedArea.toLowerCase();

      let matchesCity = selectedCity === "all";
      if (!matchesCity) {
        if (selectedDeliveringSociety !== "all") {
          const delivSoc = societiesList.find(
            (s) => s.name?.toLowerCase() === selectedDeliveringSociety.toLowerCase() || s.id === selectedDeliveringSociety
          );
          if (delivSoc && String(delivSoc.city || "").toLowerCase() === targetCity) {
            matchesCity = true;
          }
        }
        if (!matchesCity) {
          matchesCity = chefCity === targetCity || (!chefCity && cAddr.includes(targetCity));
        }
      }

      let matchesArea = selectedArea === "all";
      if (!matchesArea) {
        if (selectedDeliveringSociety !== "all") {
          const delivSoc = societiesList.find(
            (s) => s.name?.toLowerCase() === selectedDeliveringSociety.toLowerCase() || s.id === selectedDeliveringSociety
          );
          if (delivSoc && String(delivSoc.area || "").toLowerCase() === targetArea) {
            matchesArea = true;
          }
        }
        if (!matchesArea) {
          matchesArea = chefArea === targetArea || (!chefArea && cAddr.includes(targetArea));
        }
      }

      // Filter by role tab (Chefs vs Marketplace)
      const userRole = c.role || "chef";
      const matchesRole =
        activeRoleTab === "marketplace"
          ? isSellerRole(userRole)
          : activeRoleTab === "delivery"
            ? isDeliveryRole(userRole)
            : !isSellerRole(userRole) && !isDeliveryRole(userRole);
      if (!matchesRole) return false;

      return matchesSearch && matchesStatus && matchesCity && matchesArea && matchesBaseSociety && matchesDeliveringSociety;
    });
  }, [scopedChefs, activeRoleTab, searchQuery, statusFilter, selectedCity, selectedArea, selectedBaseSociety, selectedDeliveringSociety, scopedSocieties]);

  // Pagination (10 rows per page)
  const totalChefs = filteredChefs.length;
  const totalPages = Math.ceil(totalChefs / pageSize) || 1;

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, selectedCity, selectedArea, selectedBaseSociety, selectedDeliveringSociety, selectedAdminFilter]);

  const paginatedChefs = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredChefs.slice(start, start + pageSize);
  }, [filteredChefs, currentPage, pageSize]);

  return (
    <Shell
      title="User Management"
      subtitle="Register chefs and marketplace sellers, provision mobile logins, manage deliverable societies and enable/disable access."
      headerAction={
        <Button onClick={handleOpenAddModal} className="gap-2 rounded-xl cursor-pointer">
          <Plus className="size-4" />
          <span>Add User</span>
        </Button>
      }
    >
      {/* Role Panels / Tabs: Chefs | Marketplace */}
      <div className="flex items-center gap-2 border-b border-border mb-4">
        <button
          type="button"
          onClick={() => {
            setActiveRoleTab("chef");
            setCurrentPage(1);
          }}
          className={`flex items-center gap-2 pb-3 px-3 text-sm font-bold border-b-2 transition-all cursor-pointer ${
            activeRoleTab === "chef"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <ChefHat className="size-4" />
          <span>Chefs</span>
          <Badge
            variant={activeRoleTab === "chef" ? "default" : "secondary"}
            className="text-xs px-2 py-0.5"
          >
            {scopedChefs.filter((c) => !isSellerRole(c.role) && !isDeliveryRole(c.role)).length}
          </Badge>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveRoleTab("marketplace");
            setCurrentPage(1);
          }}
          className={`flex items-center gap-2 pb-3 px-3 text-sm font-bold border-b-2 transition-all cursor-pointer ${
            activeRoleTab === "marketplace"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <Store className="size-4" />
          <span>Marketplace</span>
          <Badge
            variant={activeRoleTab === "marketplace" ? "default" : "secondary"}
            className="text-xs px-2 py-0.5"
          >
            {scopedChefs.filter((c) => isSellerRole(c.role)).length}
          </Badge>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveRoleTab("delivery");
            setCurrentPage(1);
          }}
          className={`flex items-center gap-2 pb-3 px-3 text-sm font-bold border-b-2 transition-all cursor-pointer ${
            activeRoleTab === "delivery"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <Truck className="size-4" />
          <span>Delivery Agents</span>
          <Badge
            variant={activeRoleTab === "delivery" ? "default" : "secondary"}
            className="text-xs px-2 py-0.5"
          >
            {scopedChefs.filter((c) => isDeliveryRole(c.role)).length}
          </Badge>
        </button>
      </div>

      {/* Search and Filters Bar (Laundrysta Style) */}
      <Card className="border-border">
        <CardContent className="p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          {/* Search Box with Clear Button */}
          <div className="relative flex-1 w-full">
            <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              placeholder="Search By Phone, Name Or Email..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 pr-9 h-10 w-full rounded-xl bg-card border-border"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground rounded-full hover:bg-muted transition-colors cursor-pointer"
                title="Clear text"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          {/* Action Buttons: Admin Owner Scope (Super Admin Only) + Filter Popover + Export Excel */}
          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto shrink-0 justify-end">
            {isSuperAdmin && (
              <div className="w-48">
                <Select
                  value={selectedAdminFilter}
                  onValueChange={(val) => {
                    setSelectedAdminFilter(val);
                    setSelectedCity("all");
                    setSelectedArea("all");
                    setSelectedBaseSociety("all");
                    setSelectedDeliveringSociety("all");
                  }}
                >
                  <SelectTrigger className="h-10 px-3 rounded-xl border border-input bg-card text-foreground text-xs font-semibold">
                    <SelectValue placeholder="My Data" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mine">My Data (Super Admin)</SelectItem>
                    <SelectItem value="all">All Admins (Combined)</SelectItem>
                    {adminsList
                      .filter((a) => a.role !== "super-admin")
                      .map((adm) => (
                        <SelectItem key={adm.uid || adm.id} value={adm.uid || adm.id}>
                          Admin: {adm.name || adm.email}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Laundrysta-style Filter Popover */}
            <Popover open={isFilterOpen} onOpenChange={setIsFilterOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={`gap-2 h-10 rounded-xl cursor-pointer ${
                    activeFilterCount > 0 ? "border-primary bg-primary/10 text-primary font-bold" : ""
                  }`}
                >
                  <Filter className="size-4" />
                  <span>Filter</span>
                  {activeFilterCount > 0 && (
                    <span className="size-5 rounded-full bg-primary text-white text-[10px] flex items-center justify-center font-bold">
                      {activeFilterCount}
                    </span>
                  )}
                </Button>
              </PopoverTrigger>

              <PopoverContent
                align="end"
                collisionPadding={12}
                sideOffset={8}
                className="w-[calc(100vw-32px)] sm:w-92 p-0 rounded-2xl shadow-2xl border-border bg-card max-h-[80vh] sm:max-h-[85vh] flex flex-col z-50 overflow-hidden"
              >
                {/* Fixed Popover Header */}
                <div className="flex items-center justify-between p-4 pb-3 border-b border-border shrink-0 bg-card">
                  <div className="flex items-center gap-2 font-bold text-foreground text-sm">
                    <Filter className="size-4 text-primary" />
                    <span>Filter {activeRoleTab === "marketplace" ? "Marketplace Sellers" : "Chefs"}</span>
                  </div>
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCity("all");
                        setSelectedArea("all");
                        setSelectedBaseSociety("all");
                        setSelectedDeliveringSociety("all");
                        setStatusFilter("all");
                      }}
                      className="text-xs text-primary font-semibold hover:underline cursor-pointer"
                    >
                      Reset All
                    </button>
                  )}
                </div>

                {/* Independently Scrollable Filters Body (Always scrollable on any screen size) */}
                <div className="p-4 space-y-3.5 overflow-y-auto flex-1 overscroll-contain">
                  {/* City Dropdown */}
                  <div className="space-y-1.5">
                    <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      City
                    </Label>
                    <Select
                      value={selectedCity}
                      onValueChange={(val) => {
                        setSelectedCity(val);
                        setSelectedArea("all");
                        setSelectedBaseSociety("all");
                        setSelectedDeliveringSociety("all");
                      }}
                    >
                      <SelectTrigger className="w-full h-10 px-3 rounded-xl border border-input bg-card text-foreground text-xs font-semibold">
                        <SelectValue placeholder="All Cities" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Cities</SelectItem>
                        {availableCities.map((ct, idx) => (
                          <SelectItem key={`filter-city-${ct}-${idx}`} value={ct}>
                            {toTitleCase(ct)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Area Dropdown (Cascading from City) */}
                  <div className="space-y-1.5">
                    <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Area
                    </Label>
                    <Select
                      value={selectedArea}
                      onValueChange={(val) => {
                        setSelectedArea(val);
                        setSelectedBaseSociety("all");
                        setSelectedDeliveringSociety("all");
                      }}
                    >
                      <SelectTrigger className="w-full h-10 px-3 rounded-xl border border-input bg-card text-foreground text-xs font-semibold">
                        <SelectValue placeholder="All Areas" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Areas</SelectItem>
                        {availableAreas.map((ar, idx) => (
                          <SelectItem key={`filter-area-${ar}-${idx}`} value={ar}>
                            {toTitleCase(ar)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* 1. Base Society Name Dropdown */}
                  <div className="space-y-1.5">
                    <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Base Society Name
                    </Label>
                    <Select
                      value={selectedBaseSociety}
                      onValueChange={(val) => setSelectedBaseSociety(val)}
                    >
                      <SelectTrigger className="w-full h-10 px-3 rounded-xl border border-input bg-card text-foreground text-xs font-semibold">
                        <SelectValue placeholder="All Base Societies" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Base Societies</SelectItem>
                        {availableSocieties.map((soc, idx) => (
                          <SelectItem key={`filter-base-soc-${soc.id || soc.name}-${idx}`} value={soc.name}>
                            {toTitleCase(soc.name)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* 2. Delivering Society Name Dropdown */}
                  <div className="space-y-1.5">
                    <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Delivering Society Name
                    </Label>
                    <Select
                      value={selectedDeliveringSociety}
                      onValueChange={(val) => setSelectedDeliveringSociety(val)}
                    >
                      <SelectTrigger className="w-full h-10 px-3 rounded-xl border border-input bg-card text-foreground text-xs font-semibold">
                        <SelectValue placeholder="All Delivering Societies" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Delivering Societies</SelectItem>
                        {availableDeliveringSocieties.map((socName, idx) => (
                          <SelectItem key={`filter-deliv-soc-${socName}-${idx}`} value={socName}>
                            {toTitleCase(socName)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Admin Status Dropdown */}
                  <div className="space-y-1.5">
                    <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Admin Status
                    </Label>
                    <Select
                      value={statusFilter}
                      onValueChange={(val) => setStatusFilter(val)}
                    >
                      <SelectTrigger className="w-full h-10 px-3 rounded-xl border border-input bg-card text-foreground text-xs font-semibold">
                        <SelectValue placeholder="All Statuses" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Statuses</SelectItem>
                        <SelectItem value="enabled">Admin Enabled</SelectItem>
                        <SelectItem value="disabled">Admin Blocked</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Fixed Popover Footer */}
                <div className="p-3.5 px-4 flex items-center justify-between border-t border-border shrink-0 bg-card">
                  <span className="text-xs text-muted-foreground font-medium">
                    {filteredChefs.length} {filteredChefs.length === 1 ? (activeRoleTab === "marketplace" ? "seller" : "chef") : (activeRoleTab === "marketplace" ? "sellers" : "chefs")} matched
                  </span>
                  <Button
                    size="sm"
                    onClick={() => setIsFilterOpen(false)}
                    className="px-5 rounded-xl cursor-pointer"
                  >
                    Apply
                  </Button>
                </div>
              </PopoverContent>
            </Popover>

            {/* Export Excel Button (Laundrysta placement) */}
            <Button
              variant="outline"
              onClick={handleExportExcel}
              className="gap-2 h-10 rounded-xl cursor-pointer font-semibold border-border hover:bg-muted"
              title="Download filtered chefs list as genuine Excel (.xlsx) file"
            >
              <FileSpreadsheet className="size-4 text-primary" />
              <span>Export Excel</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Chefs Table (BRD p. 20) */}
      <Card className="border-border overflow-hidden">
        <Table className="min-w-[780px]">
          <TableHeader>
            <TableRow>
              <TableHead className="w-16 text-center font-bold">Sr.No</TableHead>
              <TableHead className="min-w-[190px] text-center font-bold">Name</TableHead>
              <TableHead className="min-w-[200px] text-center font-bold">Contact Details</TableHead>
              <TableHead className="min-w-[220px] text-center font-bold">Address</TableHead>
              <TableHead className="w-28 text-center font-bold">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {paginatedChefs.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="h-32 text-center text-muted-foreground">
                  No {activeRoleTab === "marketplace" ? "marketplace sellers" : "chefs"} match your search criteria.
                </TableCell>
              </TableRow>
            ) : (
              paginatedChefs.map((chef, idx) => (
                <TableRow
                  key={chef.id}
                  className={`cursor-pointer transition-colors hover:bg-muted/60 ${
                    chef.isDeactivatedByAdmin ? "bg-rose-50/30" : ""
                  }`}
                  onClick={() => setViewingChef(chef)}
                >
                  <TableCell className="text-center font-bold text-muted-foreground">
                    {(currentPage - 1) * pageSize + idx + 1}
                  </TableCell>
                  <TableCell className="text-center min-w-[190px] py-3.5">
                    <div className="flex flex-col items-center justify-center gap-1.5 group/chef">
                      <div
                        className="relative shrink-0 transition-transform group-hover/chef:scale-105 cursor-pointer"
                        onClick={(e) => {
                          if (chef.photoUrl) {
                            e.stopPropagation();
                            setPreviewImage({
                              url: chef.photoUrl,
                              title: toTitleCase(chef.fullName),
                              subtitle: `${isSellerRole(chef.role) ? "Seller" : "Chef"} ID: ${chef.id} • ${toTitleCase(chef.baseSociety || "")}`
                            });
                          }
                        }}
                        title={chef.photoUrl ? "Click to view photo" : "Click to view profile"}
                      >
                        <ChefAvatar
                          photoUrl={chef.photoUrl}
                          name={chef.fullName}
                          role={chef.role}
                          size="size-11"
                        />
                        {/* Live Avatar Presence Badge */}
                        <span
                          className={`absolute bottom-0 right-0 size-3.5 rounded-full border-2 border-white shadow-xs ${
                            chef.isActive ? "bg-emerald-500" : "bg-zinc-400"
                          }`}
                          title={
                            chef.isActive
                              ? `${isSellerRole(chef.role) ? "Seller" : "Chef"} is Active (Taking orders on app)`
                              : chef.isDeactivatedByAdmin
                              ? `${isSellerRole(chef.role) ? "Seller" : "Chef"} is Deactivated by Admin`
                              : `${isSellerRole(chef.role) ? "Seller" : "Chef"} is Offline on app`
                          }
                        />
                      </div>
                      <div className="flex flex-col items-center text-center w-full px-1">
                        <span className="font-bold text-foreground text-sm leading-snug group-hover/chef:text-primary group-hover/chef:underline underline-offset-2 transition-colors break-words max-w-[180px] text-center">
                          {toTitleCase(chef.fullName)}
                        </span>
                        {/* Active on App Pill directly below Chef Name */}
                        <div className="flex items-center justify-center gap-2 mt-1">
                          {chef.isActive ? (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-800 text-[10px] font-bold shadow-2xs">
                              <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                              <span>Active on App</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-zinc-100 border border-zinc-300 text-zinc-700 text-[10px] font-medium">
                              <span className="size-1.5 rounded-full bg-zinc-400" />
                              <span>{chef.isDeactivatedByAdmin ? "Deactivated by Admin" : "Offline on App"}</span>
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-muted-foreground flex items-center justify-center gap-1 mt-1">
                          <MapPin className="size-3 shrink-0" />
                          <span className="truncate max-w-[170px]">{toTitleCase(chef.baseSociety) || "No base society"}</span>
                        </div>
                        {isSuperAdmin && selectedAdminFilter !== "mine" && (
                          <Badge variant="outline" className="text-[10px] py-0 px-1.5 mt-1 bg-primary/5 text-primary border-primary/25 font-semibold">
                            By: {getRecordOwnerName(chef, adminsList)}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-center min-w-[200px]">
                    <div className="flex flex-col items-center justify-center gap-0.5">
                      <div className="font-medium text-foreground flex items-center justify-center gap-1.5 text-xs sm:text-sm whitespace-nowrap">
                        <Phone className="size-3 text-muted-foreground shrink-0" />
                        <span>{chef.mobileNumber}</span>
                      </div>
                      <div className="text-[11px] text-muted-foreground flex items-center justify-center gap-1.5 truncate max-w-[200px] mt-0.5">
                        <Mail className="size-3 text-muted-foreground shrink-0" />
                        <span className="truncate">{chef.authEmail || chef.email || "No email"}</span>
                      </div>
                      {/* Chef ID / Seller ID Badge (Replacing password as requested) */}
                      <div className="mt-1.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-md bg-muted/80 text-foreground border border-border/70 shadow-2xs">
                          <span className="text-muted-foreground font-sans font-medium text-[10px]">
                            {isSellerRole(chef.role) ? "Seller ID:" : "Chef ID:"}
                          </span>
                          <span>{chef.id}</span>
                        </span>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-center text-xs text-foreground font-medium min-w-[220px] max-w-sm">
                    <span className="leading-relaxed block px-2">
                      {formatChefAddress(chef)}
                    </span>
                  </TableCell>
                  <TableCell className="text-center" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-center gap-1.5">
                      <div
                        title={chef.isDeactivatedByAdmin ? `${isSellerRole(chef.role) ? "Seller" : "Chef"} Disabled (Click to Enable)` : `${isSellerRole(chef.role) ? "Seller" : "Chef"} Enabled (Click to Disable)`}
                        className="flex items-center pr-1"
                      >
                        <Switch
                          checked={!chef.isDeactivatedByAdmin}
                          onCheckedChange={(checked) => handleToggleAdminDeactivation(chef.id, !checked)}
                          className="data-[state=checked]:bg-emerald-600 cursor-pointer scale-90"
                        />
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setViewingChef(chef)}
                        title="View profile"
                      >
                        <Eye className="size-4 text-muted-foreground" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleOpenEditModal(chef)}
                        title={isSellerRole(chef.role) ? "Edit seller" : "Edit chef"}
                      >
                        <Edit2 className="size-4 text-muted-foreground hover:text-primary" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setDeleteChefId(chef.id)}
                        title={isSellerRole(chef.role) ? "Delete seller" : "Delete chef"}
                      >
                        <Trash2 className="size-4 text-muted-foreground hover:text-destructive" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>

        {/* Pagination Bar (10 rows per page) */}
        <div className="p-4 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
          <div>
            Showing{" "}
            <span className="font-bold text-foreground">
              {totalChefs === 0 ? 0 : (currentPage - 1) * pageSize + 1}-
              {Math.min(currentPage * pageSize, totalChefs)}
            </span>{" "}
            out of <span className="font-bold text-foreground">{totalChefs}</span> {totalChefs === 1 ? "result" : "results"}
          </div>
          {totalPages > 1 && (
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="h-8 px-2.5 rounded-lg cursor-pointer"
              >
                Previous
              </Button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                <button
                  key={page}
                  onClick={() => setCurrentPage(page)}
                  className={`size-8 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    currentPage === page
                      ? "bg-primary text-primary-foreground"
                      : "border border-border hover:bg-muted text-foreground"
                  }`}
                >
                  {page}
                </button>
              ))}
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="h-8 px-2.5 rounded-lg cursor-pointer"
              >
                Next
              </Button>
            </div>
          )}
        </div>
      </Card>

      {/* Add / Edit Chef Modal (BRD p. 20) */}
      <Dialog
        open={isAddModalOpen}
        onOpenChange={(open) => {
          if (!open) handleCloseModal();
          else setIsAddModalOpen(true);
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <div className="flex items-start justify-between gap-3">
              <div>
                <DialogTitle>
                  {editingChef
                    ? isSellerRole(formData.role)
                      ? "Edit Marketplace Seller Profile"
                      : formData.role === "chef_restaurant"
                        ? "Edit Restaurant Profile"
                        : "Edit Chef Profile"
                    : isSellerRole(formData.role)
                      ? "Add Marketplace Seller & Provision Login"
                      : formData.role === "chef_restaurant"
                        ? "Add Restaurant & Provision Login"
                        : "Add Chef & Provision Login"}
                </DialogTitle>
                <DialogDescription>
                  Register a {isSellerRole(formData.role) ? "marketplace seller" : formData.role === "chef_restaurant" ? "restaurant" : "cook"}, allocate deliverable societies from the society directory, and configure login credentials.
                </DialogDescription>
              </div>
              {editingChef && (
                <div className="shrink-0 pt-0.5">
                  {formData.isActive ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-bold shadow-2xs">
                      <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
                      Active on App
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-100 border border-zinc-300 text-zinc-700 text-xs font-semibold">
                      <span className="size-2 rounded-full bg-zinc-400" />
                      Offline on App
                    </span>
                  )}
                </div>
              )}
            </div>
          </DialogHeader>

          <form onSubmit={handleSaveChef} noValidate className="space-y-4 py-2">
            {/* User Role Selection */}
            <div className="space-y-1.5 p-3 rounded-xl bg-muted/40 border border-border">
              <Label htmlFor="userRole" className="text-xs font-bold text-foreground">
                User Role *
              </Label>
              <Select
                value={
                  isSellerRole(formData.role)
                    ? "seller"
                    : isDeliveryRole(formData.role)
                      ? "delivery"
                      : formData.role === "chef_restaurant"
                        ? "chef_restaurant"
                        : "chef"
                }
                onValueChange={(val) => {
                  clearFieldError("fssaiNumber", "idCardNumber", "baseSociety", "wing", "floor", "flatNumber", "address", "subscriptionStartDate", "subscriptionEndDate");
                  const todayStr = new Date().toISOString().slice(0, 10);
                  const endStr = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
                  setFormData((prev) => ({
                    ...prev,
                    role: val,
                    ...(val === "chef_restaurant"
                      ? {
                          wing: "",
                          floor: "",
                          flatNumber: "",
                          subscriptionStartDate: prev.subscriptionStartDate || todayStr,
                          subscriptionEndDate: prev.subscriptionEndDate || endStr,
                        }
                      : {}),
                  }));
                }}
              >
                <SelectTrigger id="userRole" className="w-full h-10 rounded-xl bg-card">
                  <SelectValue placeholder="Select User Role" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="chef">Chef (Home Cook)</SelectItem>
                  <SelectItem value="chef_restaurant">Chef (Restaurant)</SelectItem>
                  <SelectItem value="seller">Seller (Marketplace / Products)</SelectItem>
                  <SelectItem value="delivery">Delivery Agent</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                Determines whether this account appears under Chefs or the Marketplace panel.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="chefName">
                  {formData.role === "chef_restaurant" ? "Restaurant Name *" : "Full Name *"}
                </Label>
                <Input
                  id="chefName"
                  placeholder={formData.role === "chef_restaurant" ? "e.g. Annapurna Kitchen" : "e.g. Sunita Patil"}
                  value={formData.fullName}
                  onChange={(e) => {
                    clearFieldError("fullName");
                    setFormData({ ...formData, fullName: toTitleCase(e.target.value) });
                  }}
                  onBlur={() => setFormData((prev) => ({ ...prev, fullName: toTitleCase(prev.fullName.trim()) }))}
                  maxLength={60}
                  required
                  autoComplete="off"
                  className={formErrors.fullName ? "border-destructive focus-visible:ring-destructive" : ""}
                />
                {formErrors.fullName && (
                  <p className="text-[11px] font-medium text-destructive">{formErrors.fullName}</p>
                )}
                {editingChef && (
                  <div className="flex items-center gap-2 pt-0.5">
                    {formData.isActive ? (
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-800 text-[11px] font-bold">
                        <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        <span>Active on App</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-zinc-100 border border-zinc-300 text-zinc-700 text-[11px] font-medium">
                        <span className="size-1.5 rounded-full bg-zinc-400" />
                        <span>Offline on App</span>
                      </span>
                    )}
                    {formData.isDeactivatedByAdmin && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 border border-rose-200 text-rose-800 text-[11px] font-semibold">
                        Admin Blocked
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="chefEmail">Email ID</Label>
                <Input
                  id="chefEmail"
                  type="email"
                  placeholder="sunita.patil@example.com"
                  value={formData.email}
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
                <Label htmlFor="chefMobile">Mobile Number (Login ID) *</Label>
                <Input
                  id="chefMobile"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="10-digit mobile (e.g. 9876543210)"
                  value={formData.mobileNumber}
                  onChange={(e) => {
                    clearFieldError("mobileNumber");
                    setFormData({ ...formData, mobileNumber: sanitizeMobileInput(e.target.value) });
                  }}
                  required
                  className={formErrors.mobileNumber ? "border-destructive focus-visible:ring-destructive" : ""}
                />
                {formErrors.mobileNumber && (
                  <p className="text-[11px] font-medium text-destructive">{formErrors.mobileNumber}</p>
                )}
              </div>

              {isSellerRole(formData.role) || isDeliveryRole(formData.role) ? (
                <div className="space-y-1.5">
                  <Label htmlFor="chefIdCard">Aadhar Card Number (12 Digits)</Label>
                  <Input
                    id="chefIdCard"
                    type="text"
                    inputMode="numeric"
                    maxLength={14}
                    placeholder="e.g. 1234 5678 9012"
                    value={formData.idCardNumber}
                    onChange={(e) => {
                      clearFieldError("idCardNumber");
                      setFormData({ ...formData, idCardNumber: formatAadharInput(e.target.value) });
                    }}
                    className={formErrors.idCardNumber ? "border-destructive focus-visible:ring-destructive" : ""}
                  />
                  {formErrors.idCardNumber && (
                    <p className="text-[11px] font-medium text-destructive">{formErrors.idCardNumber}</p>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="chefFssai">FSSAI License Number (14 Digits) *</Label>
                  <Input
                    id="chefFssai"
                    type="text"
                    inputMode="numeric"
                    maxLength={14}
                    placeholder="e.g. 11223344556677"
                    value={formData.fssaiNumber || ""}
                    onChange={(e) => {
                      clearFieldError("fssaiNumber");
                      setFormData({ ...formData, fssaiNumber: formatFssaiInput(e.target.value) });
                    }}
                    required
                    className={`font-mono ${formErrors.fssaiNumber ? "border-destructive focus-visible:ring-destructive" : ""}`}
                  />
                  {formErrors.fssaiNumber && (
                    <p className="text-[11px] font-medium text-destructive">{formErrors.fssaiNumber}</p>
                  )}
                </div>
              )}
            </div>

            {/* Photo Upload Option with Live Preview (Mandatory) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold">
                  {isSellerRole(formData.role)
                    ? "Seller / Store Photograph *"
                    : isDeliveryRole(formData.role)
                      ? "Delivery Agent Photograph *"
                      : formData.role === "chef_restaurant"
                        ? "Restaurant Photograph *"
                        : "Chef Photograph *"}
                </Label>
                <span className="text-[10px] text-destructive font-bold uppercase tracking-wider">
                  Mandatory for Registration
                </span>
              </div>
              <div
                className={`flex items-center gap-3 p-3 rounded-xl border transition-colors ${
                  formErrors.photoUrl
                    ? "bg-destructive/5 border-destructive"
                    : !formData.photoUrl
                    ? "bg-amber-500/5 border-amber-500/30"
                    : "bg-muted/40 border-border"
                }`}
              >
                <div
                  className={`relative size-14 rounded-full overflow-hidden border-2 border-primary/25 bg-card flex items-center justify-center shrink-0 shadow-2xs ${
                    formData.photoUrl && formData.photoUrl.trim()
                      ? "cursor-pointer hover:ring-2 hover:ring-primary hover:scale-105 transition-all group/avatar"
                      : ""
                  }`}
                  onClick={() => {
                    if (formData.photoUrl && formData.photoUrl.trim()) {
                      setPreviewImage({
                        url: formData.photoUrl,
                        title: formData.fullName ? toTitleCase(formData.fullName) : (isSellerRole(formData.role) ? "Seller Photograph" : "Chef Photograph"),
                        subtitle: `${isSellerRole(formData.role) ? "Seller" : "Chef"} Profile Photo • ${editingChef ? `ID: ${editingChef.id}` : "Registration"}`
                      });
                    }
                  }}
                  title={formData.photoUrl && formData.photoUrl.trim() ? "Click to view full photograph" : ""}
                >
                  {formData.photoUrl && formData.photoUrl.trim() ? (
                    <>
                      <img
                        src={formData.photoUrl}
                        alt={isSellerRole(formData.role) ? "Seller Preview" : "Chef Preview"}
                        className="size-full object-cover transition-transform group-hover/avatar:scale-110"
                      />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/avatar:opacity-100 transition-opacity flex items-center justify-center">
                        <Eye className="size-4 text-white drop-shadow-sm" />
                      </div>
                    </>
                  ) : (
                    isSellerRole(formData.role) ? (
                      <Store className="size-6 text-muted-foreground/60" />
                    ) : (
                      <ChefHat className="size-6 text-muted-foreground/60" />
                    )
                  )}
                </div>
                <div className="flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="cursor-pointer">
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handlePhotoSelect}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs gap-1.5 pointer-events-none rounded-lg"
                      >
                        <Upload className="size-3.5" />
                        <span>{formData.photoUrl ? "Change Photo" : "Upload Photo *"}</span>
                      </Button>
                    </label>

                    {formData.photoUrl && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setPreviewImage({
                            url: formData.photoUrl,
                            title: formData.fullName ? toTitleCase(formData.fullName) : (isSellerRole(formData.role) ? "Seller Photograph" : "Chef Photograph"),
                            subtitle: `${isSellerRole(formData.role) ? "Seller" : "Chef"} Profile Photo • ${editingChef ? `ID: ${editingChef.id}` : "Registration"}`
                          });
                        }}
                        className="h-8 text-xs gap-1.5 rounded-lg border bg-card hover:bg-muted cursor-pointer"
                      >
                        <Eye className="size-3.5 text-primary" />
                        <span>Inspect Full Photo</span>
                      </Button>
                    )}
                  </div>

                  <p className="text-[10px] text-muted-foreground">
                    PNG, JPG, or WebP up to 15 MB
                  </p>
                </div>
              </div>
              {formErrors.photoUrl && (
                <p className="text-[11px] font-medium text-destructive">{formErrors.photoUrl}</p>
              )}
            </div>

            {/* Location & Complete Address Hierarchy (Laundrysta Style) */}
            <div className="space-y-3 p-3.5 rounded-xl bg-muted/40 border border-border">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <MapPin className="size-3.5 text-primary" />
                  <span>Base Location & Society Selection</span>
                </Label>
                <span className="text-[11px] text-primary font-medium">Auto-populates complete address</span>
              </div>

              {/* City & Area Cascading Dropdowns */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">
                    City * {isTerritoryLocked ? "(Locked)" : ""}
                  </Label>
                  <Select
                    value={formData.city || ""}
                    onValueChange={(val) => !isTerritoryLocked && handleFormCityChange(val)}
                    disabled={isTerritoryLocked}
                  >
                    <SelectTrigger className={`w-full h-10 px-3 rounded-xl border bg-card text-foreground text-xs font-semibold disabled:opacity-75 disabled:cursor-not-allowed ${formErrors.city ? "border-destructive" : "border-input"}`}>
                      <SelectValue placeholder="Select City" />
                    </SelectTrigger>
                    <SelectContent>
                      {isTerritoryLocked && territory.assignedCity && !formAvailableCities.includes(toTitleCase(territory.assignedCity)) && (
                        <SelectItem value={toTitleCase(territory.assignedCity)}>
                          {toTitleCase(territory.assignedCity)}
                        </SelectItem>
                      )}
                      {formAvailableCities.map((ct, idx) => (
                        <SelectItem key={`opt-city-${ct}-${idx}`} value={ct}>
                          {toTitleCase(ct)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {formErrors.city && (
                    <p className="text-[11px] font-medium text-destructive">{formErrors.city}</p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold">
                    Area * {isTerritoryLocked ? "(Locked)" : ""}
                  </Label>
                  <Select
                    value={formData.area || ""}
                    onValueChange={(val) => !isTerritoryLocked && handleFormAreaChange(val)}
                    disabled={isTerritoryLocked || !formData.city}
                  >
                    <SelectTrigger className={`w-full h-10 px-3 rounded-xl border bg-card text-foreground text-xs font-semibold disabled:opacity-75 disabled:cursor-not-allowed ${formErrors.area ? "border-destructive" : "border-input"}`}>
                      <SelectValue placeholder={formData.city ? "Select Area" : "Select City First"} />
                    </SelectTrigger>
                    <SelectContent>
                      {isTerritoryLocked && territory.assignedArea && !formAvailableAreas.includes(toTitleCase(territory.assignedArea)) && (
                        <SelectItem value={toTitleCase(territory.assignedArea)}>
                          {toTitleCase(territory.assignedArea)}
                        </SelectItem>
                      )}
                      {formAvailableAreas.map((ar, idx) => (
                        <SelectItem key={`opt-area-${ar}-${idx}`} value={ar}>
                          {toTitleCase(ar)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {formErrors.area && (
                    <p className="text-[11px] font-medium text-destructive">{formErrors.area}</p>
                  )}
                </div>
              </div>

              {formData.role === "chef_restaurant" && (
                <div className="space-y-3 p-3 rounded-xl bg-primary/5 border border-primary/20">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="subStartDate" className="text-xs font-semibold">
                        Subscription Start Date *
                      </Label>
                      <Input
                        id="subStartDate"
                        type="date"
                        value={formData.subscriptionStartDate || ""}
                        onChange={(e) => {
                          clearFieldError("subscriptionStartDate", "subscriptionEndDate");
                          setFormData({ ...formData, subscriptionStartDate: e.target.value });
                        }}
                        className={`h-9 text-xs ${formErrors.subscriptionStartDate ? "border-destructive" : ""}`}
                      />
                      {formErrors.subscriptionStartDate && (
                        <p className="text-[11px] font-medium text-destructive">{formErrors.subscriptionStartDate}</p>
                      )}
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="subEndDate" className="text-xs font-semibold">
                        Subscription End Date *
                      </Label>
                      <Input
                        id="subEndDate"
                        type="date"
                        value={formData.subscriptionEndDate || ""}
                        onChange={(e) => {
                          clearFieldError("subscriptionEndDate");
                          setFormData({ ...formData, subscriptionEndDate: e.target.value });
                        }}
                        className={`h-9 text-xs ${formErrors.subscriptionEndDate ? "border-destructive" : ""}`}
                      />
                      {formErrors.subscriptionEndDate && (
                        <p className="text-[11px] font-medium text-destructive">{formErrors.subscriptionEndDate}</p>
                      )}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="promoPriority" className="text-xs font-semibold">
                      Promotion Priority (App Ranking)
                    </Label>
                    <Select
                      value={formData.promotionPriority ? String(formData.promotionPriority) : "none"}
                      onValueChange={(val) =>
                        setFormData({ ...formData, promotionPriority: val === "none" ? "" : val })
                      }
                    >
                      <SelectTrigger id="promoPriority" className="h-9 text-xs bg-card">
                        <SelectValue placeholder="Normal (Not Promoted)" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Normal (Not Promoted)</SelectItem>
                        {[1, 2, 3].map((p) => {
                          const owner = areaPriorityOwners[p];
                          const statusLabel = !owner
                            ? "(Available)"
                            : owner.id === editingChef?.id
                              ? "(Current)"
                              : `(Currently: ${toTitleCase(owner.fullName)})`;
                          return (
                            <SelectItem key={p} value={String(p)}>
                              Priority #{p} {statusLabel}
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              {/* Base Society (All roles) & Wing/Floor/Flat (Hidden for Restaurants) */}
              <div className="space-y-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">
                    {isSellerRole(formData.role) || formData.role === "chef_restaurant"
                      ? "Base Operating Society"
                      : "Base Residence Society"}{" "}
                    <span className="text-muted-foreground font-normal">(Optional)</span>
                  </Label>
                  <Select
                    value={formData.baseSociety || "__none__"}
                    onValueChange={(val) => handleFormSocietyChange(val)}
                    disabled={!formData.area}
                  >
                    <SelectTrigger className={`w-full h-10 px-3 rounded-xl border bg-card text-foreground text-xs font-semibold disabled:opacity-60 disabled:cursor-not-allowed ${formErrors.baseSociety ? "border-destructive" : "border-input"}`}>
                      <SelectValue placeholder={formData.area ? `Select Base ${isSellerRole(formData.role) ? "Operating" : "Residence"} Society (Optional)` : "Select Area First"} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">None (Optional)</SelectItem>
                      {formAvailableSocieties.map((soc, idx) => (
                        <SelectItem key={`opt-soc-${soc.id || soc.name}-${idx}`} value={soc.name}>
                          {toTitleCase(soc.name)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {formErrors.baseSociety && (
                    <p className="text-[11px] font-medium text-destructive">{formErrors.baseSociety}</p>
                  )}
                </div>

                {/* Wing/Building | Floor | Flat Number Fields (Hidden for Restaurants) */}
                {formData.role !== "chef_restaurant" && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* 1. Wing/Building : Dropdown from data stored under society option */}
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">
                      Wing / Building <span className="text-muted-foreground font-normal">(Optional)</span>
                    </Label>
                    <Select
                      value={formData.wing || ""}
                      onValueChange={(val) => handleFormWingChange(val)}
                      disabled={!formData.baseSociety}
                    >
                      <SelectTrigger className={`w-full h-10 px-3 rounded-xl border bg-card text-foreground text-xs font-semibold disabled:opacity-60 disabled:cursor-not-allowed ${formErrors.wing ? "border-destructive" : "border-input"}`}>
                        <SelectValue placeholder="Optional" />
                      </SelectTrigger>
                      <SelectContent>
                        {availableWingsForSociety.map((w, idx) => (
                          <SelectItem key={`opt-wing-${w.name || idx}-${idx}`} value={`Wing ${w.name}`}>
                            Wing {w.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {formErrors.wing && (
                      <p className="text-[11px] font-medium text-destructive">{formErrors.wing}</p>
                    )}
                  </div>

                  {/* 2. Floor : Dropdown dynamically loaded for the selected society & wing */}
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">
                      Floor <span className="text-muted-foreground font-normal">(Optional)</span>
                    </Label>
                    <Select
                      value={formData.floor ? String(formData.floor) : ""}
                      onValueChange={(val) => handleFormFloorChange(val)}
                      disabled={!formData.baseSociety}
                    >
                      <SelectTrigger className={`w-full h-10 px-3 rounded-xl border bg-card text-foreground text-xs font-semibold disabled:opacity-60 disabled:cursor-not-allowed ${formErrors.floor ? "border-destructive" : "border-input"}`}>
                        <SelectValue placeholder="Optional" />
                      </SelectTrigger>
                      <SelectContent>
                        {availableFloorsForWing.map((fl, idx) => (
                          <SelectItem key={`opt-floor-${fl}-${idx}`} value={String(fl)}>
                            Floor {fl}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {formErrors.floor && (
                      <p className="text-[11px] font-medium text-destructive">{formErrors.floor}</p>
                    )}
                  </div>

                  {/* 3. Flat Number : Text box accepting number */}
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">
                      Flat Number <span className="text-muted-foreground font-normal">(Optional)</span>
                    </Label>
                    <Input
                      type="number"
                      min={1}
                      placeholder="e.g. 402 (Optional)"
                      value={formData.flatNumber || ""}
                      onChange={(e) => handleFormFlatChange(e.target.value)}
                      className={`h-10 text-xs font-semibold ${formErrors.flatNumber ? "border-destructive focus-visible:ring-destructive" : ""}`}
                    />
                    {formErrors.flatNumber && (
                      <p className="text-[11px] font-medium text-destructive">{formErrors.flatNumber}</p>
                    )}
                  </div>
                </div>
                )}
              </div>

              {/* Formatted Complete Address Preview */}
              <div className="space-y-1 pt-1">
                <Label htmlFor="chefAddress" className="text-xs text-muted-foreground font-semibold">
                  {formData.role === "chef_restaurant" ? (
                    "Full Restaurant Address *"
                  ) : (
                    <>
                      Complete Address (Auto-Formatted) <span className="font-normal">(Optional)</span>
                    </>
                  )}
                </Label>
                <Input
                  id="chefAddress"
                  placeholder="e.g. Vishrambag, Sangli or full street address"
                  value={formData.address}
                  onChange={(e) => {
                    clearFieldError("address");
                    setFormData({ ...formData, address: e.target.value });
                  }}
                  className={`text-xs bg-muted/50 font-medium ${formErrors.address ? "border-destructive focus-visible:ring-destructive" : ""}`}
                />
                {formErrors.address && (
                  <p className="text-[11px] font-medium text-destructive">{formErrors.address}</p>
                )}
              </div>
            </div>

            {/* Allocate Delivery Societies with City & Area Filter Suggestions */}
            <div className={`space-y-2.5 p-3.5 rounded-xl bg-muted/40 border ${formErrors.assignedSocieties ? "border-destructive" : "border-border"}`}>
              <div className="flex items-center justify-between">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Allocate Delivery Societies *
                </Label>
                <span className="text-xs text-primary font-bold">
                  {formData.assignedSocieties.length} Societies Selected
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Filter by City & Area below to select societies where this {isSellerRole(formData.role) ? "marketplace seller" : "cook"} is approved to deliver.
              </p>
              {formErrors.assignedSocieties && (
                <p className="text-[11px] font-medium text-destructive">{formErrors.assignedSocieties}</p>
              )}

              {/* Quick Glance: Currently Allocated Societies at the top */}
              {formData.assignedSocieties.length > 0 && (
                <div className="p-2.5 rounded-xl bg-primary/5 border border-primary/25 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-primary flex items-center gap-1.5">
                      <CheckCircle2 className="size-3.5 text-primary" />
                      Currently Allocated Societies ({formData.assignedSocieties.length}):
                    </span>
                    {formData.assignedSocieties.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setFormData((prev) => ({
                            ...prev,
                            assignedSocieties: prev.baseSociety ? [prev.baseSociety] : [],
                          }))
                        }
                        className="text-[10px] text-muted-foreground hover:text-destructive hover:underline cursor-pointer"
                      >
                        Reset to Base
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pt-0.5">
                    {formData.assignedSocieties.map((socName) => {
                      const isBase = formData.baseSociety === socName;
                      return (
                        <span
                          key={`alloc-top-${socName}`}
                          className={`inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg text-xs font-bold transition-all shadow-2xs ${
                            isBase
                              ? "bg-primary text-primary-foreground border border-primary"
                              : "bg-card border border-primary/30 text-primary hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 group cursor-pointer"
                          }`}
                          onClick={() => {
                            if (!isBase) handleToggleSocietyAssignment(socName);
                          }}
                          title={isBase ? "Base society (cannot be unallocated)" : "Click to remove"}
                        >
                          <Building2 className="size-3 shrink-0" />
                          <span className="truncate max-w-[150px]">{toTitleCase(socName)}</span>
                          {isBase ? (
                            <span className="text-[9px] px-1 py-0.2 rounded bg-white/20 text-white font-mono uppercase">
                              Base
                            </span>
                          ) : (
                            <X className="size-3 shrink-0 text-muted-foreground group-hover:text-rose-600 ml-0.5" />
                          )}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* City and Area Filter Suggestions */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 pb-1">
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-muted-foreground">Select City</Label>
                  <Select
                    value={assignFilterCity}
                    onValueChange={(val) => {
                      setAssignFilterCity(val);
                      setAssignFilterArea("all");
                    }}
                  >
                    <SelectTrigger className="w-full h-9 px-2.5 rounded-xl border border-input bg-card text-foreground text-xs font-medium cursor-pointer">
                      <SelectValue placeholder="All Cities" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Cities</SelectItem>
                      {assignAvailableCities.map((c, idx) => (
                        <SelectItem key={`alloc-city-${c}-${idx}`} value={c}>{toTitleCase(c)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-muted-foreground">Select Area</Label>
                  <Select
                    value={assignFilterArea}
                    onValueChange={(val) => setAssignFilterArea(val)}
                  >
                    <SelectTrigger className="w-full h-9 px-2.5 rounded-xl border border-input bg-card text-foreground text-xs font-medium cursor-pointer">
                      <SelectValue placeholder="All Areas" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Areas</SelectItem>
                      {assignAvailableAreas.map((a, idx) => (
                        <SelectItem key={`alloc-area-${a}-${idx}`} value={a}>{toTitleCase(a)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Select / Deselect Filtered Buttons */}
              <div className="flex items-center justify-between pt-1 text-xs">
                <span className="text-[11px] text-muted-foreground">
                  Showing {sortedAssignableSocieties.length} societies
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const names = sortedAssignableSocieties.map((s) => s.name);
                      setFormData((prev) => ({
                        ...prev,
                        assignedSocieties: Array.from(new Set([...prev.assignedSocieties, ...names])),
                      }));
                    }}
                    className="text-[11px] text-primary font-bold hover:underline cursor-pointer"
                  >
                    Select All Filtered
                  </button>
                  <span className="text-muted-foreground">•</span>
                  <button
                    type="button"
                    onClick={() => {
                      const names = sortedAssignableSocieties.map((s) => s.name);
                      setFormData((prev) => ({
                        ...prev,
                        assignedSocieties: prev.assignedSocieties.filter((name) => !names.includes(name)),
                      }));
                    }}
                    className="text-[11px] text-muted-foreground hover:underline cursor-pointer"
                  >
                    Deselect Filtered
                  </button>
                </div>
              </div>

              {/* Filtered & Sorted Societies Multi-Select Grid (Allocated always at top) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto pt-1 pr-1">
                {sortedAssignableSocieties.map((soc) => {
                  const isChecked = formData.assignedSocieties.includes(soc.name);
                  const isBase = formData.baseSociety === soc.name;
                  return (
                    <button
                      key={soc.id}
                      type="button"
                      onClick={() => handleToggleSocietyAssignment(soc.name)}
                      className={`flex items-center justify-between p-2 rounded-lg border text-xs text-left transition-colors cursor-pointer ${
                        isChecked
                          ? "bg-primary/10 border-primary text-primary font-bold shadow-2xs"
                          : "bg-card border-border hover:bg-muted text-foreground"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        <span className="truncate">{toTitleCase(soc.name)}</span>
                        {isBase && (
                          <Badge variant="outline" className="text-[9px] py-0 px-1 bg-background shrink-0">
                            Base
                          </Badge>
                        )}
                      </div>
                      {isChecked && <CheckCircle2 className="size-3.5 text-primary shrink-0 ml-1" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Account Status & App Availability (BRD Login Control) */}
            <div className="p-3.5 rounded-xl bg-card border border-border space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-foreground font-bold text-xs uppercase tracking-wider">
                  <Shield className="size-4 text-primary" />
                  <span>Account Access & App Availability</span>
                </div>
                {editingChef && (
                  <span className="text-[10px] text-muted-foreground font-mono">
                    ID: {editingChef.id}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                {/* 1. Admin Login Access Toggle */}
                <div className="p-3 rounded-lg border bg-muted/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-foreground">Admin Account Access</Label>
                    <Badge variant={formData.isDeactivatedByAdmin ? "destructive" : "success"} className="text-[10px]">
                      {formData.isDeactivatedByAdmin ? "Admin Deactivated" : "Admin Enabled"}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-muted-foreground max-w-[180px] leading-tight">
                      {formData.isDeactivatedByAdmin
                        ? `${isSellerRole(formData.role) ? "Marketplace seller" : "Chef"} is deactivated/blocked by admin. App login blocked and offline.`
                        : `${isSellerRole(formData.role) ? "Marketplace seller" : "Chef"} account is active and allowed to take orders.`}
                    </span>
                    <Switch
                      checked={!formData.isDeactivatedByAdmin}
                      onCheckedChange={(enabled) => handleToggleAdminAccess(enabled)}
                    />
                  </div>
                </div>

                {/* 2. Active App Status Toggle */}
                <div className="p-3 rounded-lg border bg-muted/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-foreground">
                      {isSellerRole(formData.role) ? "Seller" : "Chef"} App Availability
                    </Label>
                    <Badge
                      variant={!formData.isDeactivatedByAdmin && formData.isActive ? "success" : "secondary"}
                      className={`text-[10px] gap-1 ${!formData.isDeactivatedByAdmin && formData.isActive ? "bg-emerald-500/15 text-emerald-800 border-emerald-300" : ""}`}
                    >
                      <span className={`size-1.5 rounded-full ${!formData.isDeactivatedByAdmin && formData.isActive ? "bg-emerald-500 animate-pulse" : "bg-zinc-400"}`} />
                      {formData.isDeactivatedByAdmin
                        ? "Deactivated by Admin"
                        : formData.isActive
                        ? "Active on App"
                        : "Offline on App"}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-muted-foreground max-w-[180px] leading-tight">
                      {formData.isDeactivatedByAdmin
                        ? `${isSellerRole(formData.role) ? "Marketplace seller" : "Chef"} is deactivated by admin. Cannot be active on app.`
                        : formData.isActive
                        ? `${isSellerRole(formData.role) ? "Marketplace seller" : "Chef"} is active and listing products on customer app.`
                        : `${isSellerRole(formData.role) ? "Marketplace seller" : "Chef"} is offline and unavailable for orders.`}
                    </span>
                    <Switch
                      checked={!formData.isDeactivatedByAdmin && Boolean(formData.isActive)}
                      disabled={formData.isDeactivatedByAdmin}
                      onCheckedChange={(active) => handleToggleAppAvailability(active)}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Initial Login Credentials (BRD p. 20) */}
            {(() => {
              const displayMobile = formData?.mobileNumber ? String(formData.mobileNumber).trim() : "";

              return (
                <div className="p-3.5 rounded-xl bg-primary/5 border border-primary/20 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-primary font-bold text-xs uppercase tracking-wider">
                      <Lock className="size-3.5" />
                      <span>{isSellerRole(formData.role) ? "Marketplace Seller" : "Chef"} Mobile App Login Credentials</span>
                    </div>
                    <Badge variant="outline" className="text-[10px] bg-background font-semibold">
                      Mobile Login
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs">{isSellerRole(formData.role) ? "Seller" : "Chef"} Mobile Login ID</Label>
                        <span className="text-[10px] text-primary font-semibold">
                          Mobile Number
                        </span>
                      </div>
                      <Input
                        value={displayMobile || "Enter mobile number above"}
                        disabled
                        className="text-xs bg-muted font-mono font-semibold"
                      />
                      <span className="text-[10px] text-muted-foreground block">
                        {isSellerRole(formData.role) ? "Seller" : "Chef"} logs into mobile app directly using their registered Mobile Number.
                      </span>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">{editingChef ? "Reset / Update Password" : "Default Password *"}</Label>
                      <Input
                        value={formData.defaultPassword}
                        onChange={(e) => {
                          clearFieldError("defaultPassword");
                          setFormData({ ...formData, defaultPassword: e.target.value });
                        }}
                        maxLength={32}
                        className={`text-xs font-mono ${formErrors.defaultPassword ? "border-destructive focus-visible:ring-destructive" : ""}`}
                        placeholder="Min 6 characters"
                        required={!editingChef}
                      />
                      {formErrors.defaultPassword ? (
                        <p className="text-[11px] font-medium text-destructive">{formErrors.defaultPassword}</p>
                      ) : (
                        <span className="text-[10px] text-muted-foreground block">
                          {isSellerRole(formData.role) ? "Seller" : "Chef"} enters this in the mobile app (6–32 chars).
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="rounded-lg bg-background/80 border p-2 text-[11px] text-muted-foreground space-y-1">
                    <div className="font-semibold text-foreground flex items-center gap-1.5">
                      <Shield className="size-3 text-primary" />
                      {isSellerRole(formData.role) ? "Seller" : "Chef"} Mobile Login Flow:
                    </div>
                    <p>
                      The {isSellerRole(formData.role) ? "marketplace seller" : "chef"} logs in directly using their registered <strong>Mobile Number</strong> and this <strong>Password</strong>.
                      The Super Admin session remains 100% active while credentials are saved in Firestore and provisioned in Firebase Auth.
                    </p>
                  </div>
                </div>
              );
            })()}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={handleCloseModal}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin mr-2" />
                    {editingChef
                      ? "Saving Profile..."
                      : isSellerRole(formData.role)
                        ? "Registering Seller..."
                        : formData.role === "chef_restaurant"
                          ? "Registering Restaurant..."
                          : "Registering Chef..."}
                  </>
                ) : (
                  editingChef
                    ? "Save Profile"
                    : isSellerRole(formData.role)
                      ? "Register Marketplace Seller"
                      : isDeliveryRole(formData.role)
                        ? "Register Delivery Agent"
                        : formData.role === "chef_restaurant"
                          ? "Register Restaurant"
                          : "Register Chef"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Priority Conflict Confirmation Dialog */}
      <Dialog open={Boolean(priorityConflict)} onOpenChange={(open) => !open && setPriorityConflict(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-amber-700">
              <AlertTriangle className="size-5 shrink-0" />
              Replace Priority #{priorityConflict?.newPriority} Restaurant?
            </DialogTitle>
            <DialogDescription className="pt-1">
              <strong>{toTitleCase(priorityConflict?.existingChef?.fullName || "")}</strong> is already at{" "}
              <strong>Priority #{priorityConflict?.newPriority}</strong> in{" "}
              <strong>{toTitleCase(formData.area)}, {toTitleCase(formData.city)}</strong>.
              <br />
              Are you sure you want to change it? The previous restaurant will become{" "}
              <strong>Normal (Not Promoted)</strong>, and other priorities will remain unchanged.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPriorityConflict(null)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={isSubmitting}
              onClick={async () => {
                const target = priorityConflict?.existingChef;
                setPriorityConflict(null);
                await executeSaveChef(target);
              }}
            >
              Confirm &amp; Replace
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Alert */}
      <AlertDialog open={Boolean(deleteChefId)} onOpenChange={(open) => !open && setDeleteChefId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="size-5" />
              <span>
                Delete {isSellerRole(chefs.find((c) => c.id === deleteChefId)?.role) ? "Marketplace Seller" : "Chef"}?
              </span>
            </AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this {isSellerRole(chefs.find((c) => c.id === deleteChefId)?.role) ? "marketplace seller" : "chef"}? Their listed items will be removed from all associated societies.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteChef} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* View Chef Profile Modal */}
      <Dialog open={Boolean(activeViewingChef)} onOpenChange={(open) => !open && setViewingChef(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-3.5">
              <div
                className="relative group cursor-pointer shrink-0"
                onClick={() => {
                  if (activeViewingChef?.photoUrl) {
                    setPreviewImage({
                      url: activeViewingChef.photoUrl,
                      title: toTitleCase(activeViewingChef.fullName),
                      subtitle: `${isSellerRole(activeViewingChef?.role) ? "Seller" : "Chef"} ID: ${activeViewingChef.id} • Aadhar / ID: ${activeViewingChef.aadharNumber || activeViewingChef.idCardNumber || "—"}`,
                    });
                  }
                }}
                title={activeViewingChef?.photoUrl ? "Click to view full photo" : "No photo uploaded"}
              >
                <ChefAvatar
                  photoUrl={activeViewingChef?.photoUrl}
                  name={activeViewingChef?.fullName}
                  role={activeViewingChef?.role}
                  size="size-14"
                  textSize="text-base"
                  className="ring-2 ring-primary/25 group-hover:ring-primary group-hover:scale-105 transition-all shadow-md"
                />
                {activeViewingChef?.photoUrl && (
                  <span className="absolute inset-0 rounded-full bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                    <ZoomIn className="size-4 drop-shadow" />
                  </span>
                )}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-base">{toTitleCase(activeViewingChef?.fullName)}</span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-muted text-muted-foreground font-semibold">
                    {activeViewingChef?.id}
                  </span>
                </div>
                <div className="text-xs text-muted-foreground font-normal">
                  {isSellerRole(activeViewingChef?.role)
                    ? `Aadhar / ID: ${activeViewingChef?.aadharNumber || activeViewingChef?.idCardNumber || "—"}`
                    : `FSSAI License: ${activeViewingChef?.fssaiNumber || "—"}`}
                </div>
                {activeViewingChef?.photoUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewImage({
                        url: activeViewingChef.photoUrl,
                        title: toTitleCase(activeViewingChef.fullName),
                        subtitle: `${isSellerRole(activeViewingChef?.role) ? "Seller" : "Chef"} ID: ${activeViewingChef.id} • Aadhar / ID: ${activeViewingChef.aadharNumber || activeViewingChef.idCardNumber || "—"}`,
                      });
                    }}
                    className="text-[11px] text-primary hover:underline font-semibold flex items-center gap-1 mt-1 cursor-pointer"
                  >
                    <ZoomIn className="size-3" />
                    <span>View full photo</span>
                  </button>
                )}
              </div>
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-sm">
            {/* Credentials Callout Card */}
            <div className="p-3 rounded-xl bg-primary/5 border border-primary/20 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold text-primary">
                  <Lock className="size-3.5" />
                  <span>{isSellerRole(activeViewingChef?.role) ? "Seller" : "Chef"} Mobile App Credentials</span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs gap-1"
                  onClick={() => {
                    const roleName = isSellerRole(activeViewingChef?.role) ? "Seller" : "Chef";
                    const text = `Hello ${activeViewingChef?.fullName || roleName}! Welcome to Mother's Kitchen.\n\nYour ${roleName} Mobile App Login:\n• Mobile Number: ${activeViewingChef?.mobileNumber}\n• Password: ${activeViewingChef?.defaultPassword || activeViewingChef?.password || "—"}\n\nPlease keep your credentials safe.`;
                    navigator.clipboard.writeText(text);
                    toast.success("Login details copied for WhatsApp!");
                  }}
                >
                  <Copy className="size-3" />
                  Copy for WhatsApp
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-muted-foreground block text-[10px] uppercase font-semibold">Login Mobile</span>
                  <span className="font-mono font-bold text-foreground">{activeViewingChef?.mobileNumber}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[10px] uppercase font-semibold">Password</span>
                  <span className="font-mono font-bold text-primary">
                    {activeViewingChef?.defaultPassword || activeViewingChef?.password || "—"}
                  </span>
                </div>
                <div className="col-span-2">
                  <span className="text-muted-foreground block text-[10px] uppercase font-semibold">Auth Email ID</span>
                  <span className="font-mono text-muted-foreground text-[11px]">
                    {activeViewingChef?.authEmail || `${(activeViewingChef?.mobileNumber || "").replace(/\D/g, "")}@motherskitchen.com`}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex justify-between border-b pb-2">
              <span className="text-muted-foreground">User Role:</span>
              <Badge variant="outline" className="font-semibold text-xs capitalize">
                {isSellerRole(activeViewingChef?.role)
                  ? "Marketplace Seller"
                  : activeViewingChef?.chefType === "restaurant"
                    ? "Chef (Restaurant)"
                    : "Chef (Home Cook)"}
              </Badge>
            </div>
            {activeViewingChef?.chefType === "restaurant" && (
              <>
                <div className="flex justify-between border-b pb-2">
                  <span className="text-muted-foreground">Subscription Start Date:</span>
                  <span className="font-semibold">{activeViewingChef?.subscriptionStartDate || "—"}</span>
                </div>
                <div className="flex justify-between border-b pb-2">
                  <span className="text-muted-foreground">Subscription End Date:</span>
                  <span className="font-semibold">{activeViewingChef?.subscriptionEndDate || "—"}</span>
                </div>
                <div className="flex justify-between border-b pb-2">
                  <span className="text-muted-foreground">Promotion Priority:</span>
                  <Badge variant={activeViewingChef?.promotionPriority ? "default" : "secondary"} className="text-xs">
                    {activeViewingChef?.promotionPriority
                      ? `Priority #${activeViewingChef.promotionPriority}${activeViewingChef?.area ? ` in ${toTitleCase(activeViewingChef.area)}` : ""}`
                      : "Normal (Not Promoted)"}
                  </Badge>
                </div>
              </>
            )}
            <div className="flex justify-between border-b pb-2">
              <span className="text-muted-foreground">Mobile:</span>
              <span className="font-semibold">{activeViewingChef?.mobileNumber}</span>
            </div>
            <div className="flex justify-between border-b pb-2">
              <span className="text-muted-foreground">Email:</span>
              <span className="font-semibold">{activeViewingChef?.email || "—"}</span>
            </div>
            <div className="flex justify-between border-b pb-2">
              <span className="text-muted-foreground">Status:</span>
              <div className="flex flex-col items-end gap-1">
                <Badge variant={!activeViewingChef?.isActive && activeViewingChef?.isDeactivatedByAdmin ? "destructive" : "success"}>
                  {!activeViewingChef?.isActive && activeViewingChef?.isDeactivatedByAdmin ? "Admin Deactivated" : "Admin Enabled"}
                </Badge>
                <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                  <span className={`size-1.5 rounded-full inline-block ${activeViewingChef?.isActive ? "bg-emerald-500" : "bg-zinc-400"}`} />
                  {activeViewingChef?.isActive
                    ? "Active on App"
                    : activeViewingChef?.isDeactivatedByAdmin
                    ? "Deactivated by Admin"
                    : "Offline on App"}
                </span>
              </div>
            </div>
            <div className="flex justify-between border-b pb-2">
              <span className="text-muted-foreground">Base Society:</span>
              <span className="font-semibold">{toTitleCase(activeViewingChef?.baseSociety)}</span>
            </div>
            {(activeViewingChef?.flatNumber || activeViewingChef?.wing || activeViewingChef?.floor) && (
              <div className="flex justify-between border-b pb-2">
                <span className="text-muted-foreground">
                  {isSellerRole(activeViewingChef?.role) ? "Store / Operating Unit:" : "Residence Flat / Wing:"}
                </span>
                <span className="font-semibold text-right">
                  {activeViewingChef?.flatNumber ? `Flat ${activeViewingChef.flatNumber}` : ""}
                  {activeViewingChef?.wing ? `, Wing ${toTitleCase(activeViewingChef.wing)}` : ""}
                  {activeViewingChef?.floor ? `, Floor ${activeViewingChef.floor}` : ""}
                </span>
              </div>
            )}
            <div className="flex justify-between border-b pb-2">
              <span className="text-muted-foreground">Complete Address:</span>
              <span className="text-xs text-right max-w-xs font-medium">{formatChefAddress(activeViewingChef)}</span>
            </div>
            <div className="space-y-1 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-muted-foreground uppercase">
                  Admin Allocated Delivery Societies ({activeViewingChef?.assignedSocieties?.length || 0}):
                </span>
                <span className="text-[10px] text-muted-foreground bg-muted/60 border border-border px-2 py-0.5 rounded-full font-medium">
                  Super Admin Approved
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {activeViewingChef?.assignedSocieties?.length ? (
                  activeViewingChef.assignedSocieties.map((s, i) => (
                    <Badge key={i} variant="outline" className="text-xs py-1 px-2 font-medium">
                      {toTitleCase(s)}
                    </Badge>
                  ))
                ) : (
                  <span className="text-xs text-muted-foreground italic">None allocated</span>
                )}
              </div>
            </div>

            {/* Chef Active Deliverable Societies (Chosen by Chef on Mobile App) */}
            <div className="space-y-1.5 pt-2 border-t">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-muted-foreground uppercase flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>{isSellerRole(activeViewingChef?.role) ? "Seller" : "Chef"} Active Deliverable Societies ({activeViewingChef?.activeDeliverableSocieties?.length || 0}):</span>
                </span>
                <span className="text-[10px] text-emerald-700 font-semibold bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                  Live on {isSellerRole(activeViewingChef?.role) ? "Seller" : "Chef"} App
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Societies where this {isSellerRole(activeViewingChef?.role) ? "seller" : "chef"} is actively delivering (chosen &amp; toggled by the {isSellerRole(activeViewingChef?.role) ? "seller" : "chef"} on mobile app).
              </p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {activeViewingChef?.activeDeliverableSocieties?.length ? (
                  activeViewingChef.activeDeliverableSocieties.map((s, i) => (
                    <Badge
                      key={i}
                      variant="success"
                      className="text-xs py-1 px-2.5 font-semibold bg-emerald-50 border-emerald-300 text-emerald-800 gap-1.5 shadow-2xs"
                    >
                      <span className="size-1.5 rounded-full bg-emerald-500" />
                      <span>{toTitleCase(s)}</span>
                    </Badge>
                  ))
                ) : (
                  <span className="text-xs text-muted-foreground italic">
                    None selected ({isSellerRole(activeViewingChef?.role) ? "Seller" : "Chef"} has not chosen any active delivery societies on app)
                  </span>
                )}
              </div>
            </div>
          </div>
          <DialogFooter className="flex sm:justify-between items-center gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                const target = activeViewingChef;
                setViewingChef(null);
                handleOpenEditModal(target);
              }}
              className="gap-1.5 rounded-xl text-xs font-semibold cursor-pointer"
            >
              <Edit2 className="size-3.5" />
              Edit Profile
            </Button>
            <Button
              variant="default"
              onClick={() => setViewingChef(null)}
              className="rounded-xl text-xs font-semibold px-5 cursor-pointer"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Full Size Photo Preview Lightbox Dialog */}
      <Dialog open={Boolean(previewImage)} onOpenChange={(open) => !open && setPreviewImage(null)}>
        <DialogContent className="max-w-md p-0 overflow-hidden bg-card border border-border shadow-2xl rounded-2xl z-[150]">
          <DialogHeader className="p-4 pb-2 border-b border-border">
            <DialogTitle className="flex items-center justify-between text-base">
              <span>{previewImage?.title || "Photograph"}</span>
            </DialogTitle>
            {previewImage?.subtitle && (
              <DialogDescription className="text-xs text-muted-foreground">
                {previewImage.subtitle}
              </DialogDescription>
            )}
          </DialogHeader>
          <div className="bg-zinc-950 flex items-center justify-center p-3 min-h-[280px] max-h-[65vh]">
            <img
              src={previewImage?.url}
              alt={previewImage?.title || "Photo"}
              className="max-h-[60vh] w-auto max-w-full object-contain rounded-xl shadow-lg"
            />
          </div>
          <DialogFooter className="p-3 border-t border-border flex sm:justify-between items-center gap-2">
            <a
              href={previewImage?.url}
              target="_blank"
              rel="noopener noreferrer"
              download={`${(previewImage?.title || "user").toLowerCase().replace(/\s+/g, "_")}_photo.jpg`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-input bg-background hover:bg-muted text-xs font-semibold text-foreground transition-colors cursor-pointer"
            >
              <ExternalLink className="size-3.5" />
              <span>Full View</span>
            </a>
            <Button
              size="sm"
              onClick={() => setPreviewImage(null)}
              className="rounded-xl px-5 text-xs font-semibold cursor-pointer"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Shell>
  );
}
