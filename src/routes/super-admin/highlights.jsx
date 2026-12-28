import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect, useMemo, useRef } from "react";
import { Shell } from "@/components/dashboard/Shell";
import {
  Sparkles,
  Upload,
  Trash2,
  Smartphone,
  Eye,
  Info,
  Save,
  Globe,
  Building2,
  Filter,
  ChevronDown,
  ChevronUp,
  UtensilsCrossed,
  ShoppingBag,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectGroup,
  SelectValue,
  SelectTrigger,
  SelectContent,
  SelectLabel,
  SelectItem,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { isFirebaseConfigured } from "@/lib/firebase";
import { isSuperAdminSession } from "@/lib/adminSession";
import {
  HIGHLIGHT_SECTIONS,
  subscribeToHighlights,
  saveHighlightSlot,
  subscribeToSocietyHighlights,
  saveSocietyHighlightSlot,
  subscribeToAllSocietyHighlights,
} from "@/services/highlightService";
import { uploadHighlightBanner } from "@/services/storageService";
import { subscribeToSocieties } from "@/services/societyService";

export const Route = createFileRoute("/super-admin/highlights")({
  component: HighlightsPage,
});

const createEmptySlots = () =>
  [1, 2, 3, 4].map((slot) => ({
    slotNumber: slot,
    title: "",
    subtitle: "",
    imageUrl: "",
    isActive: false,
  }));

const SECTION_META = {
  [HIGHLIGHT_SECTIONS.MOTHERS_KITCHEN]: {
    label: "Mother's Kitchen",
    storageKey: "mk_last_selected_society_highlights",
    globalHeading: "Global Customer Home Slider Configuration",
    globalDescription:
      "These 4 banners cycle globally for all customers across all societies. Recommended ratio: 2:1 (1080 x 540 px).",
    societyPrefix: "Managing Highlights for:",
    societyDescriptionSuffix: "Residents of this society will see these 4 banners in their home carousel.",
    previewPrefix: "Customer App",
    emptyCardLabel: "Global Banner",
  },
  [HIGHLIGHT_SECTIONS.MARKETPLACE]: {
    label: "Marketplace",
    storageKey: "mk_last_selected_society_marketplace_highlights",
    globalHeading: "Marketplace Global Home Slider Configuration",
    globalDescription:
      "These 4 Marketplace banners cycle globally across all societies. Recommended ratio: 2:1 (1080 x 540 px).",
    societyPrefix: "Managing Marketplace Highlights for:",
    societyDescriptionSuffix: "Residents of this society will see these 4 Marketplace banners in their carousel.",
    previewPrefix: "Marketplace",
    emptyCardLabel: "Marketplace Banner",
  },
};

function mergeRemoteWithDirtyLocal(remoteList, prevList) {
  return remoteList.map((remote) => {
    const local = prevList.find((p) => p.slotNumber === remote.slotNumber);
    if (local?.isDirty) {
      return { ...remote, ...local };
    }
    return { ...remote, isDirty: false };
  });
}

function compressBannerToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const maxW = 1080;
        const maxH = 540;
        let w = img.width;
        let h = img.height;
        if (w > maxW || h > maxH) {
          const ratio = Math.min(maxW / w, maxH / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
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
}

function HighlightSlotCard({
  slot,
  idPrefix,
  defaultTitle,
  uploadLabel,
  titlePlaceholder,
  subtitlePlaceholder,
  previewScope,
  isSaving,
  onToggleActive,
  onSelectImage,
  onRemoveImage,
  onUpdateText,
  onSave,
  onInspect,
}) {
  return (
    <Card className="border-border overflow-hidden flex flex-col justify-between shadow-xs hover:shadow-md transition-shadow">
      <CardHeader className="p-4 pb-3 border-b border-border/70 bg-card">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Badge className="bg-primary text-primary-foreground font-bold text-xs py-0.5 px-2 shrink-0 whitespace-nowrap">
              Slot #{slot.slotNumber}
            </Badge>
            <CardTitle
              className="text-sm font-bold truncate text-foreground min-w-0"
              title={slot.title || defaultTitle}
            >
              {slot.title || defaultTitle}
            </CardTitle>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-semibold text-muted-foreground select-none">Active</span>
            <Switch
              checked={slot.isActive}
              onCheckedChange={() => onToggleActive(slot.slotNumber)}
            />
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-4 sm:p-5 space-y-4 flex-1 flex flex-col justify-between">
        {/* Image Preview Box — 2:1 Aspect Ratio (1080 x 540) */}
        <div className="relative aspect-[2/1] w-full rounded-xl overflow-hidden border border-border bg-muted/60 flex items-center justify-center group shrink-0 shadow-inner">
          {slot.imageUrl ? (
            <>
              <img
                src={slot.imageUrl}
                alt={slot.title}
                className="size-full object-cover transition-transform duration-300 group-hover:scale-102"
              />
              <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 p-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    onInspect({
                      url: slot.imageUrl,
                      title: slot.title || `${defaultTitle}`,
                      subtitle: slot.subtitle || "",
                      slotNumber: slot.slotNumber,
                      scope: previewScope,
                    })
                  }
                  className="h-8 text-xs px-2.5 gap-1 shadow-sm cursor-pointer"
                >
                  <Eye className="size-3.5 text-primary" />
                  <span>Preview</span>
                </Button>

                <label className="cursor-pointer">
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => onSelectImage(slot.slotNumber, e)}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs px-2.5 gap-1 pointer-events-none bg-card/90 shadow-sm"
                  >
                    <Upload className="size-3.5" />
                    <span>Replace</span>
                  </Button>
                </label>

                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={() => onRemoveImage(slot.slotNumber)}
                  className="h-8 text-xs px-2.5 gap-1 shadow-sm cursor-pointer"
                >
                  <Trash2 className="size-3.5" />
                  <span>Clear</span>
                </Button>
              </div>
            </>
          ) : (
            <label className="flex flex-col items-center justify-center size-full cursor-pointer hover:bg-muted/80 transition-colors p-4 text-center">
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => onSelectImage(slot.slotNumber, e)}
              />
              <div className="size-11 rounded-full bg-primary/10 text-primary flex items-center justify-center mb-2 shadow-2xs">
                <Upload className="size-5" />
              </div>
              <span className="text-sm font-bold text-foreground">{uploadLabel}</span>
              <span className="text-xs text-muted-foreground mt-1">
                Recommended: 1080 x 540 px (PNG, JPG, WebP)
              </span>
            </label>
          )}
        </div>

        {/* Text Fields */}
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-title-${slot.slotNumber}`} className="text-xs font-semibold text-muted-foreground">
              Banner Title
            </Label>
            <Input
              id={`${idPrefix}-title-${slot.slotNumber}`}
              placeholder={titlePlaceholder}
              value={slot.title}
              onChange={(e) => onUpdateText(slot.slotNumber, "title", e.target.value)}
              className="h-9 text-xs sm:text-sm"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-sub-${slot.slotNumber}`} className="text-xs font-semibold text-muted-foreground">
              Subtitle / Promotional Caption
            </Label>
            <Input
              id={`${idPrefix}-sub-${slot.slotNumber}`}
              placeholder={subtitlePlaceholder}
              value={slot.subtitle}
              onChange={(e) => onUpdateText(slot.slotNumber, "subtitle", e.target.value)}
              className="h-9 text-xs sm:text-sm"
            />
          </div>
        </div>

        {/* Save Slot Button */}
        <div className="pt-2">
          <Button
            size="default"
            variant={slot.isDirty ? "default" : "outline"}
            disabled={!slot.isDirty || isSaving}
            onClick={() => onSave(slot.slotNumber)}
            className={`h-9 text-xs font-bold px-3 gap-2 rounded-xl w-full justify-center transition-all shadow-2xs ${
              slot.isDirty
                ? "bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm cursor-pointer"
                : "opacity-40 cursor-not-allowed bg-muted/20 text-muted-foreground border-border/50 pointer-events-auto"
            }`}
          >
            <Save className="size-3.5" />
            <span>
              {isSaving
                ? "Saving Slot..."
                : slot.isDirty
                ? "Save Banner Changes *"
                : "Save Banner Changes"}
            </span>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function HighlightsPage() {
  const isSuperAdmin = isSuperAdminSession();

  // Top Panel: "mothers_kitchen" | "marketplace"
  const [activeSection, setActiveSection] = useState(HIGHLIGHT_SECTIONS.MOTHERS_KITCHEN);
  // Scope Tabs: "global" | "society" (Regular admins only manage their own Society Specific Highlights)
  const [activeScopeTab, setActiveScopeTab] = useState(() => (isSuperAdmin ? "global" : "society"));

  // Global highlights per section
  const [globalBySection, setGlobalBySection] = useState({
    [HIGHLIGHT_SECTIONS.MOTHERS_KITCHEN]: createEmptySlots(),
    [HIGHLIGHT_SECTIONS.MARKETPLACE]: createEmptySlots(),
  });
  const [savingGlobalKey, setSavingGlobalKey] = useState(null);

  // Society cascading selectors & state per section
  const [societiesList, setSocietiesList] = useState([]);
  const [societySelectionBySection, setSocietySelectionBySection] = useState({
    [HIGHLIGHT_SECTIONS.MOTHERS_KITCHEN]: { city: "all", area: "all", societyId: "" },
    [HIGHLIGHT_SECTIONS.MARKETPLACE]: { city: "all", area: "all", societyId: "" },
  });
  const [societyBySection, setSocietyBySection] = useState({
    [HIGHLIGHT_SECTIONS.MOTHERS_KITCHEN]: createEmptySlots(),
    [HIGHLIGHT_SECTIONS.MARKETPLACE]: createEmptySlots(),
  });
  const [savingSocietyKey, setSavingSocietyKey] = useState(null);

  // All configured society highlights across the system per section: { [section]: { [societyId]: [slot1..4] } }
  const [configuredMapBySection, setConfiguredMapBySection] = useState({
    [HIGHLIGHT_SECTIONS.MOTHERS_KITCHEN]: {},
    [HIGHLIGHT_SECTIONS.MARKETPLACE]: {},
  });
  const autoSelectedRef = useRef({
    [HIGHLIGHT_SECTIONS.MOTHERS_KITCHEN]: false,
    [HIGHLIGHT_SECTIONS.MARKETPLACE]: false,
  });

  // Quick-access bar independent filters per section
  const [quickFilterBySection, setQuickFilterBySection] = useState({
    [HIGHLIGHT_SECTIONS.MOTHERS_KITCHEN]: { city: "all", area: "all" },
    [HIGHLIGHT_SECTIONS.MARKETPLACE]: { city: "all", area: "all" },
  });

  // Dropdown collapse/expand and Show More state for configured societies list
  const [isHighlightsListOpen, setIsHighlightsListOpen] = useState(false);
  const [showAllConfiguredSocieties, setShowAllConfiguredSocieties] = useState(false);

  // Mobile preview carousel dialog
  const [previewCarouselOpen, setPreviewCarouselOpen] = useState(false);
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);

  // Full-resolution single banner inspection dialog
  const [inspectingBanner, setInspectingBanner] = useState(null);

  // Convenience accessors for currently active section
  const sectionMeta = SECTION_META[activeSection];
  const highlights = globalBySection[activeSection];
  const societyHighlights = societyBySection[activeSection];
  const configuredSocietiesMap = configuredMapBySection[activeSection];
  const { city: selectedCity, area: selectedArea, societyId: selectedSocietyId } =
    societySelectionBySection[activeSection];
  const { city: quickFilterCity, area: quickFilterArea } = quickFilterBySection[activeSection];

  // Subscribe to Global highlights for BOTH Mother's Kitchen & Marketplace
  useEffect(() => {
    const sections = [HIGHLIGHT_SECTIONS.MOTHERS_KITCHEN, HIGHLIGHT_SECTIONS.MARKETPLACE];
    const unsubs = sections.map((section) =>
      subscribeToHighlights((list) => {
        if (list && list.length) {
          setGlobalBySection((prev) => ({
            ...prev,
            [section]: mergeRemoteWithDirtyLocal(list, prev[section]),
          }));
        }
      }, section)
    );
    return () => unsubs.forEach((u) => u());
  }, []);

  // Subscribe to societies for cascading filter dropdowns
  useEffect(() => {
    const unsubSocieties = subscribeToSocieties((list) => {
      setSocietiesList(list || []);
    });
    return () => unsubSocieties();
  }, []);

  // Subscribe to all society highlights system-wide for BOTH sections
  useEffect(() => {
    const sections = [HIGHLIGHT_SECTIONS.MOTHERS_KITCHEN, HIGHLIGHT_SECTIONS.MARKETPLACE];
    const unsubs = sections.map((section) =>
      subscribeToAllSocietyHighlights((map) => {
        setConfiguredMapBySection((prev) => ({
          ...prev,
          [section]: map || {},
        }));
      }, section)
    );
    return () => unsubs.forEach((u) => u());
  }, []);

  // Distinct cities from registered societies
  const availableCities = useMemo(() => {
    return Array.from(new Set(societiesList.map((s) => s.city).filter(Boolean))).sort();
  }, [societiesList]);

  // Distinct areas filtered by selected city
  const availableAreas = useMemo(() => {
    const filtered =
      selectedCity === "all"
        ? societiesList
        : societiesList.filter((s) => s.city === selectedCity);
    return Array.from(new Set(filtered.map((s) => s.area).filter(Boolean))).sort();
  }, [societiesList, selectedCity]);

  // Societies filtered by city and area
  const availableSocieties = useMemo(() => {
    return societiesList
      .filter((s) => {
        const matchCity = selectedCity === "all" || s.city === selectedCity;
        const matchArea = selectedArea === "all" || s.area === selectedArea;
        return matchCity && matchArea;
      })
      .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  }, [societiesList, selectedCity, selectedArea]);

  // Separate available societies into those with configured highlights vs others
  const { configuredSocieties, otherSocieties } = useMemo(() => {
    const configured = [];
    const others = [];
    availableSocieties.forEach((s) => {
      const slots = configuredSocietiesMap[s.id];
      const hasConfig = slots && slots.some((x) => x.imageUrl || x.title || x.isActive);
      if (hasConfig) {
        configured.push(s);
      } else {
        others.push(s);
      }
    });
    return { configuredSocieties: configured, otherSocieties: others };
  }, [availableSocieties, configuredSocietiesMap]);

  // Owned societies system-wide that have uploaded or live highlights in active section
  const societiesWithHighlights = useMemo(() => {
    const mergedMap = { ...configuredSocietiesMap };
    if (selectedSocietyId && Array.isArray(societyHighlights) && societyHighlights.some((x) => x.imageUrl || x.title)) {
      mergedMap[selectedSocietyId] = societyHighlights;
    }
    const configuredIds = Object.keys(mergedMap);
    return configuredIds
      .map((socId) => {
        const matchingSoc = societiesList.find((s) => s.id === socId || s.name === socId);
        if (!matchingSoc) return null;
        const slots = mergedMap[socId] || [];
        const liveSlots = slots.filter((x) => x.isActive && x.imageUrl);
        const uploadedSlots = slots.filter((x) => x.imageUrl || x.title);

        return {
          id: socId,
          name: matchingSoc.name || socId,
          city: matchingSoc.city || "",
          area: matchingSoc.area || "",
          liveCount: liveSlots.length,
          uploadedCount: uploadedSlots.length,
          hasLive: liveSlots.length > 0,
          hasUploaded: uploadedSlots.length > 0,
        };
      })
      .filter((s) => s && s.hasUploaded)
      .sort((a, b) => {
        if (b.liveCount !== a.liveCount) {
          return b.liveCount - a.liveCount;
        }
        return (a.name || "").localeCompare(b.name || "");
      });
  }, [societiesList, configuredSocietiesMap, selectedSocietyId, societyHighlights]);

  // Distinct areas for Quick-Access Bar filtered by quickFilterCity
  const quickFilterAvailableAreas = useMemo(() => {
    const filtered =
      quickFilterCity === "all"
        ? societiesList
        : societiesList.filter((s) => (s.city || "").toLowerCase() === quickFilterCity.toLowerCase());
    return Array.from(new Set(filtered.map((s) => s.area).filter(Boolean))).sort();
  }, [societiesList, quickFilterCity]);

  // Filter societies with highlights based on independent quick-access City and Area filters
  const filteredSocietiesWithHighlights = useMemo(() => {
    return societiesWithHighlights.filter((s) => {
      const matchCity =
        quickFilterCity === "all" || (s.city || "").toLowerCase() === quickFilterCity.toLowerCase();
      const matchArea =
        quickFilterArea === "all" || (s.area || "").toLowerCase() === quickFilterArea.toLowerCase();
      return matchCity && matchArea;
    });
  }, [societiesWithHighlights, quickFilterCity, quickFilterArea]);

  // Currently selected society object
  const activeSociety = useMemo(() => {
    return societiesList.find((s) => s.id === selectedSocietyId);
  }, [societiesList, selectedSocietyId]);

  // Selection helper for a given section
  const applySocietySelection = (section, societyId) => {
    const target = societiesList.find((s) => s.id === societyId);
    if (societyId) {
      localStorage.setItem(SECTION_META[section].storageKey, societyId);
    }
    setSocietySelectionBySection((prev) => ({
      ...prev,
      [section]: {
        city: target?.city || prev[section].city,
        area: target?.area || prev[section].area,
        societyId,
      },
    }));
  };

  // Auto-Select Logic per section
  useEffect(() => {
    if (!societiesList.length) return;
    [HIGHLIGHT_SECTIONS.MOTHERS_KITCHEN, HIGHLIGHT_SECTIONS.MARKETPLACE].forEach((section) => {
      if (autoSelectedRef.current[section]) return;

      const savedId = localStorage.getItem(SECTION_META[section].storageKey);
      if (savedId && societiesList.some((s) => s.id === savedId)) {
        applySocietySelection(section, savedId);
        autoSelectedRef.current[section] = true;
        return;
      }

      const configuredIds = Object.keys(configuredMapBySection[section] || {});
      if (configuredIds.length > 0) {
        const matchSoc = societiesList.find((s) => configuredIds.includes(s.id));
        if (matchSoc) {
          applySocietySelection(section, matchSoc.id);
          autoSelectedRef.current[section] = true;
        }
      }
    });
  }, [societiesList, configuredMapBySection]);

  // Subscribe to selected society's highlights when activeSection or its selectedSocietyId changes
  useEffect(() => {
    if (!selectedSocietyId) {
      setSocietyBySection((prev) => ({
        ...prev,
        [activeSection]: createEmptySlots(),
      }));
      return;
    }

    const sectionAtSubscribe = activeSection;
    const unsub = subscribeToSocietyHighlights(
      selectedSocietyId,
      (list) => {
        if (list && list.length) {
          setSocietyBySection((prev) => ({
            ...prev,
            [sectionAtSubscribe]: mergeRemoteWithDirtyLocal(list, prev[sectionAtSubscribe]),
          }));
        } else {
          setSocietyBySection((prev) => ({
            ...prev,
            [sectionAtSubscribe]: createEmptySlots(),
          }));
        }
      },
      sectionAtSubscribe
    );

    return () => unsub();
  }, [activeSection, selectedSocietyId]);

  // Quick-access bar change handlers
  const handleQuickCityChange = (city) => {
    setQuickFilterBySection((prev) => ({
      ...prev,
      [activeSection]: { city, area: "all" },
    }));
    setIsHighlightsListOpen(true);
  };

  const handleQuickAreaChange = (area) => {
    setQuickFilterBySection((prev) => ({
      ...prev,
      [activeSection]: { ...prev[activeSection], area },
    }));
    setIsHighlightsListOpen(true);
  };

  const handleResetQuickFilter = () => {
    setQuickFilterBySection((prev) => ({
      ...prev,
      [activeSection]: { city: "all", area: "all" },
    }));
  };

  // Cascading change handlers
  const handleCityChange = (city) => {
    setSocietySelectionBySection((prev) => ({
      ...prev,
      [activeSection]: { city, area: "all", societyId: "" },
    }));
  };

  const handleAreaChange = (area) => {
    setSocietySelectionBySection((prev) => ({
      ...prev,
      [activeSection]: { ...prev[activeSection], area, societyId: "" },
    }));
  };

  const handleSocietyChange = (societyId) => {
    applySocietySelection(activeSection, societyId);
  };

  // --- GLOBAL HIGHLIGHT HANDLERS ---
  const handleToggleGlobalActive = async (slotNumber) => {
    const section = activeSection;
    const target = globalBySection[section].find((h) => h.slotNumber === slotNumber);
    if (!target) return;

    if (target.isDirty || (target.imageUrl && target.imageUrl.startsWith("data:"))) {
      toast.error("Please click 'Save Banner Changes' first before toggling status.");
      return;
    }

    const next = !target.isActive;
    const updated = { ...target, isActive: next };

    setGlobalBySection((prev) => ({
      ...prev,
      [section]: prev[section].map((h) => (h.slotNumber === slotNumber ? updated : h)),
    }));

    if (isFirebaseConfigured) {
      try {
        await saveHighlightSlot(slotNumber, updated, section);
        toast.success(`Global Banner #${slotNumber} is now ${next ? "active" : "inactive"}.`);
      } catch (err) {
        console.error("Highlight toggle error:", err);
        toast.error("Failed to update banner status. Please try again.");
      }
    }
  };

  const handleSaveGlobalSlot = async (slotNumber) => {
    const section = activeSection;
    const target = globalBySection[section].find((h) => h.slotNumber === slotNumber);
    if (!target) return;

    const saveKey = `${section}:${slotNumber}`;
    setSavingGlobalKey(saveKey);

    if (isFirebaseConfigured) {
      try {
        let finalImageUrl = target.imageUrl || "";
        if (finalImageUrl.startsWith("data:") || finalImageUrl.startsWith("blob:")) {
          const toastId = `global-banner-${section}-${slotNumber}`;
          try {
            toast.loading("Uploading banner...", { id: toastId });
            finalImageUrl = await uploadHighlightBanner(finalImageUrl, {
              scope: "global",
              slotNumber,
              section,
            });
            toast.success("Banner uploaded successfully!", { id: toastId });
          } catch (uploadErr) {
            console.error("Storage banner upload error:", uploadErr);
            toast.dismiss(toastId);
            toast.error(
              "Failed to upload banner to Cloud Storage: " +
                (uploadErr.message || "Please check storage permissions.")
            );
            setSavingGlobalKey(null);
            return;
          }
        }

        if (finalImageUrl && finalImageUrl.startsWith("data:")) {
          toast.error("Image must be uploaded to Cloud Storage. Base64 is not permitted in the database.");
          setSavingGlobalKey(null);
          return;
        }

        const slotPayload = { ...target, imageUrl: finalImageUrl };
        await saveHighlightSlot(slotNumber, slotPayload, section);

        setGlobalBySection((prev) => ({
          ...prev,
          [section]: prev[section].map((h) =>
            h.slotNumber === slotNumber ? { ...slotPayload, isDirty: false } : h
          ),
        }));
        toast.success(`Global Banner #${slotNumber} saved successfully.`);
      } catch (err) {
        console.error("Save global banner error:", err);
        toast.error("Failed to save banner changes: " + (err.message || "Please try again."));
      } finally {
        setSavingGlobalKey(null);
      }
    } else {
      setTimeout(() => {
        setGlobalBySection((prev) => ({
          ...prev,
          [section]: prev[section].map((h) =>
            h.slotNumber === slotNumber ? { ...h, isDirty: false } : h
          ),
        }));
        setSavingGlobalKey(null);
        toast.success(`Global Banner #${slotNumber} saved successfully.`);
      }, 300);
    }
  };

  const handleUpdateGlobalText = (slotNumber, field, value) => {
    const section = activeSection;
    setGlobalBySection((prev) => ({
      ...prev,
      [section]: prev[section].map((h) =>
        h.slotNumber === slotNumber ? { ...h, [field]: value, isDirty: true } : h
      ),
    }));
  };

  const handleGlobalImageFileSelect = async (slotNumber, e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please upload a valid image file (JPEG, PNG, WebP).");
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      toast.error("Image file size exceeds the 15 MB limit.");
      return;
    }

    const section = activeSection;
    try {
      const dataUrl = await compressBannerToDataUrl(file);
      const target = globalBySection[section].find((h) => h.slotNumber === slotNumber) || { slotNumber };
      const updatedSlot = {
        ...target,
        slotNumber,
        imageUrl: dataUrl,
        isActive: true,
        isDirty: true,
        updatedAt: new Date().toISOString(),
      };

      setGlobalBySection((prev) => ({
        ...prev,
        [section]: prev[section].map((h) => (h.slotNumber === slotNumber ? updatedSlot : h)),
      }));

      toast.success(`Banner #${slotNumber} attached! Click Save to apply.`);
    } catch (err) {
      console.error("Banner upload error:", err);
      toast.error("Failed to process image. Please try again.");
    } finally {
      e.target.value = "";
    }
  };

  const handleRemoveGlobalImage = (slotNumber) => {
    const section = activeSection;
    const target = globalBySection[section].find((h) => h.slotNumber === slotNumber) || { slotNumber };
    const updated = { ...target, imageUrl: "", isDirty: true };
    setGlobalBySection((prev) => ({
      ...prev,
      [section]: prev[section].map((h) => (h.slotNumber === slotNumber ? updated : h)),
    }));
    toast.info(`Banner #${slotNumber} removed. Click Save to apply.`);
  };

  // --- SOCIETY SPECIFIC HIGHLIGHT HANDLERS ---
  const handleToggleSocietyActive = async (slotNumber) => {
    if (!selectedSocietyId) return;
    const section = activeSection;
    const societyId = selectedSocietyId;
    const target = societyBySection[section].find((h) => h.slotNumber === slotNumber);
    if (!target) return;

    if (target.isDirty || (target.imageUrl && target.imageUrl.startsWith("data:"))) {
      toast.error("Please click 'Save Banner Changes' first before toggling status.");
      return;
    }

    const next = !target.isActive;
    const updated = { ...target, isActive: next };

    setSocietyBySection((prev) => ({
      ...prev,
      [section]: prev[section].map((h) => (h.slotNumber === slotNumber ? updated : h)),
    }));

    if (isFirebaseConfigured) {
      try {
        await saveSocietyHighlightSlot(societyId, slotNumber, updated, section);
        toast.success(
          `Banner #${slotNumber} for ${activeSociety?.name || "Society"} is now ${next ? "active" : "inactive"}.`
        );
      } catch (err) {
        console.error("Society highlight toggle error:", err);
        toast.error("Failed to update banner status. Please try again.");
      }
    }
  };

  const handleSaveSocietySlot = async (slotNumber) => {
    if (!selectedSocietyId) {
      toast.error("Please select a society first.");
      return;
    }

    const section = activeSection;
    const societyId = selectedSocietyId;
    const target = societyBySection[section].find((h) => h.slotNumber === slotNumber);
    if (!target) return;

    const saveKey = `${section}:${slotNumber}`;
    setSavingSocietyKey(saveKey);

    if (isFirebaseConfigured) {
      try {
        let finalImageUrl = target.imageUrl || "";
        if (finalImageUrl.startsWith("data:") || finalImageUrl.startsWith("blob:")) {
          const toastId = `soc-banner-${section}-${slotNumber}`;
          try {
            toast.loading("Uploading banner...", { id: toastId });
            finalImageUrl = await uploadHighlightBanner(finalImageUrl, {
              scope: "society",
              societyId,
              slotNumber,
              section,
            });
            toast.success("Banner uploaded successfully!", { id: toastId });
          } catch (uploadErr) {
            console.error("Storage banner upload error:", uploadErr);
            toast.dismiss(toastId);
            toast.error(
              "Failed to upload banner to Cloud Storage: " +
                (uploadErr.message || "Please check storage permissions.")
            );
            setSavingSocietyKey(null);
            return;
          }
        }

        if (finalImageUrl && finalImageUrl.startsWith("data:")) {
          toast.error("Image must be uploaded to Cloud Storage. Base64 is not permitted in the database.");
          setSavingSocietyKey(null);
          return;
        }

        const slotPayload = { ...target, imageUrl: finalImageUrl, societyId };
        await saveSocietyHighlightSlot(societyId, slotNumber, slotPayload, section);

        setSocietyBySection((prev) => ({
          ...prev,
          [section]: prev[section].map((h) =>
            h.slotNumber === slotNumber ? { ...slotPayload, isDirty: false } : h
          ),
        }));
        toast.success(`Banner #${slotNumber} for ${activeSociety?.name || "Society"} saved successfully.`);
      } catch (err) {
        console.error("Save society banner error:", err);
        toast.error("Failed to save banner changes: " + (err.message || "Please try again."));
      } finally {
        setSavingSocietyKey(null);
      }
    } else {
      setTimeout(() => {
        setSocietyBySection((prev) => ({
          ...prev,
          [section]: prev[section].map((h) =>
            h.slotNumber === slotNumber ? { ...h, isDirty: false } : h
          ),
        }));
        setSavingSocietyKey(null);
        toast.success(`Banner #${slotNumber} for ${activeSociety?.name || "Society"} saved successfully.`);
      }, 300);
    }
  };

  const handleUpdateSocietyText = (slotNumber, field, value) => {
    const section = activeSection;
    setSocietyBySection((prev) => ({
      ...prev,
      [section]: prev[section].map((h) =>
        h.slotNumber === slotNumber ? { ...h, [field]: value, isDirty: true } : h
      ),
    }));
  };

  const handleSocietyImageFileSelect = async (slotNumber, e) => {
    if (!selectedSocietyId) {
      toast.error("Please select a society first.");
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please upload a valid image file (JPEG, PNG, WebP).");
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      toast.error("Image file size exceeds the 15 MB limit.");
      return;
    }

    const section = activeSection;
    try {
      const dataUrl = await compressBannerToDataUrl(file);
      const target = societyBySection[section].find((h) => h.slotNumber === slotNumber) || { slotNumber };
      const updatedSlot = {
        ...target,
        slotNumber,
        societyId: selectedSocietyId,
        imageUrl: dataUrl,
        isActive: true,
        isDirty: true,
        updatedAt: new Date().toISOString(),
      };

      setSocietyBySection((prev) => ({
        ...prev,
        [section]: prev[section].map((h) => (h.slotNumber === slotNumber ? updatedSlot : h)),
      }));

      toast.success(`Banner #${slotNumber} attached! Click Save to apply.`);
    } catch (err) {
      console.error("Society banner upload error:", err);
      toast.error("Failed to process image. Please try again.");
    } finally {
      e.target.value = "";
    }
  };

  const handleRemoveSocietyImage = (slotNumber) => {
    if (!selectedSocietyId) return;
    const section = activeSection;
    const target = societyBySection[section].find((h) => h.slotNumber === slotNumber) || { slotNumber };
    const updated = { ...target, imageUrl: "", isDirty: true };
    setSocietyBySection((prev) => ({
      ...prev,
      [section]: prev[section].map((h) => (h.slotNumber === slotNumber ? updated : h)),
    }));
    toast.info(`Banner #${slotNumber} removed. Click Save to apply.`);
  };

  // Active highlights list for mobile preview based on selected section and scope
  const activePreviewList =
    activeScopeTab === "society" && selectedSocietyId ? societyHighlights : highlights;

  const isMarketplace = activeSection === HIGHLIGHT_SECTIONS.MARKETPLACE;

  return (
    <Shell
      title="Customer App Highlights"
      subtitle="Manage promotional banners displayed on the Customer Mobile App home carousel (Global & Society-targeted)."
      headerAction={
        <Button
          onClick={() => {
            setActiveSlideIndex(0);
            setPreviewCarouselOpen(true);
          }}
          variant="outline"
          className="gap-2 rounded-xl cursor-pointer"
        >
          <Smartphone className="size-4 text-primary" />
          <span>Preview Mobile Slider</span>
        </Button>
      }
    >
      {/* Top Bar: App Panel Switcher (Mother's Kitchen | Marketplace) + Scope Tabs (Global | Society Specific) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
        {/* Section Switcher: Mother's Kitchen vs Marketplace */}
        <div className="flex items-center gap-2 bg-muted/60 p-1 rounded-2xl border border-border/60 w-fit">
          <button
            type="button"
            onClick={() => {
              if (activeSection !== HIGHLIGHT_SECTIONS.MOTHERS_KITCHEN) {
                setActiveSection(HIGHLIGHT_SECTIONS.MOTHERS_KITCHEN);
                setActiveScopeTab(isSuperAdmin ? "global" : "society");
                setShowAllConfiguredSocieties(false);
              }
            }}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
              activeSection === HIGHLIGHT_SECTIONS.MOTHERS_KITCHEN
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <UtensilsCrossed className="size-4" />
            <span>Mother&apos;s Kitchen</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (activeSection !== HIGHLIGHT_SECTIONS.MARKETPLACE) {
                setActiveSection(HIGHLIGHT_SECTIONS.MARKETPLACE);
                setActiveScopeTab(isSuperAdmin ? "global" : "society");
                setShowAllConfiguredSocieties(false);
              }
            }}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
              activeSection === HIGHLIGHT_SECTIONS.MARKETPLACE
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <ShoppingBag className="size-4" />
            <span>Marketplace</span>
          </button>
        </div>

        {/* Scope Tabs: Global (Super Admin only) | Society Specific */}
        <div className="flex items-center gap-2 bg-muted/60 p-1 rounded-2xl border border-border/60 w-fit">
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => setActiveScopeTab("global")}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                activeScopeTab === "global"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <Globe className="size-4" />
              <span>Global Highlights</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveScopeTab("society")}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
              activeScopeTab === "society"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <Building2 className="size-4" />
            <span>Society Specific Highlights</span>
          </button>
        </div>
      </div>

      {/* ======================= TAB 1: GLOBAL HIGHLIGHTS (Super Admin Only) ======================= */}
      {isSuperAdmin && activeScopeTab === "global" && (
        <div className="space-y-6">
          {/* Information Banner */}
          <div className="p-3.5 rounded-xl bg-primary/5 border border-primary/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Globe className="size-4.5" />
              </div>
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-foreground">
                  {sectionMeta.globalHeading}
                </h4>
                <p className="text-[11px] text-muted-foreground">{sectionMeta.globalDescription}</p>
              </div>
            </div>
            <Badge variant="outline" className="text-[11px] font-semibold shrink-0">
              Max File Size: 15 MB
            </Badge>
          </div>

          {/* 4 Image Slots Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {highlights.map((slot) => (
              <HighlightSlotCard
                key={`${activeSection}-global-${slot.slotNumber}`}
                slot={slot}
                idPrefix={`${activeSection}-global`}
                defaultTitle={`${sectionMeta.emptyCardLabel} ${slot.slotNumber}`}
                uploadLabel="Upload Promotional Banner"
                titlePlaceholder={
                  isMarketplace ? "e.g. Fresh Homemade Pickles & Snacks" : "e.g. Fresh Homemade Breakfast"
                }
                subtitlePlaceholder={
                  isMarketplace
                    ? "e.g. Handcrafted artisanal treats from trusted local sellers"
                    : "e.g. Crafted with mother's touch & daily fresh ingredients"
                }
                previewScope={isMarketplace ? "Marketplace Global" : "Global"}
                isSaving={savingGlobalKey === `${activeSection}:${slot.slotNumber}`}
                onToggleActive={handleToggleGlobalActive}
                onSelectImage={handleGlobalImageFileSelect}
                onRemoveImage={handleRemoveGlobalImage}
                onUpdateText={handleUpdateGlobalText}
                onSave={handleSaveGlobalSlot}
                onInspect={setInspectingBanner}
              />
            ))}
          </div>
        </div>
      )}

      {/* ======================= TAB 2: SOCIETY SPECIFIC HIGHLIGHTS ======================= */}
      {activeScopeTab === "society" && (
        <div className="space-y-6">
          {/* Quick-Access Bar: Societies with Uploaded / Live Highlights */}
          <Card className="border-border shadow-xs bg-card/60 backdrop-blur-sm transition-all overflow-hidden">
            <CardHeader
              onClick={() => setIsHighlightsListOpen((prev) => !prev)}
              className={`p-4 transition-colors cursor-pointer select-none hover:bg-muted/30 ${
                isHighlightsListOpen ? "pb-3 border-b border-border/60" : ""
              }`}
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="size-8 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Sparkles className="size-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <CardTitle className="text-sm font-bold truncate">
                        {isMarketplace ? "Societies with Marketplace Highlights" : "Societies with Highlights"}
                      </CardTitle>
                      {societiesWithHighlights.length > 0 && (
                        <Badge
                          variant="outline"
                          className="text-[11px] px-2 py-0 border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 font-semibold"
                        >
                          {filteredSocietiesWithHighlights.filter((s) => s.hasLive).length} Live
                        </Badge>
                      )}
                      <span className="text-[11px] text-muted-foreground font-medium">
                        ({filteredSocietiesWithHighlights.length}
                        {filteredSocietiesWithHighlights.length !== societiesWithHighlights.length
                          ? ` of ${societiesWithHighlights.length}`
                          : ""}{" "}
                        total)
                      </span>
                    </div>
                    <CardDescription className="text-xs truncate hidden sm:block">
                      Click to {isHighlightsListOpen ? "hide" : "view"} societies with custom promotional banners.
                    </CardDescription>
                  </div>
                </div>

                {/* City & Area Filters */}
                <div
                  className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="w-32 sm:w-36">
                    <Select value={quickFilterCity} onValueChange={handleQuickCityChange}>
                      <SelectTrigger className="h-8 text-xs bg-background/80 border-border">
                        <SelectValue placeholder="All Cities" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Cities</SelectItem>
                        {availableCities.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="w-32 sm:w-36">
                    <Select value={quickFilterArea} onValueChange={handleQuickAreaChange}>
                      <SelectTrigger className="h-8 text-xs bg-background/80 border-border">
                        <SelectValue placeholder="All Areas" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Areas</SelectItem>
                        {quickFilterAvailableAreas.map((a) => (
                          <SelectItem key={a} value={a}>
                            {a}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {(quickFilterCity !== "all" || quickFilterArea !== "all") && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleResetQuickFilter}
                      className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                      title="Reset filters"
                    >
                      Clear
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>

            {isHighlightsListOpen && (
              <CardContent className="p-4 pt-3">
                {societiesWithHighlights.length > 0 ? (
                  filteredSocietiesWithHighlights.length > 0 ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap gap-2.5">
                        {(showAllConfiguredSocieties
                          ? filteredSocietiesWithHighlights
                          : filteredSocietiesWithHighlights.slice(0, 8)
                        ).map((soc) => {
                          const isSelected = selectedSocietyId === soc.id;
                          return (
                            <button
                              key={soc.id}
                              type="button"
                              onClick={() => handleSocietyChange(soc.id)}
                              className={`group flex items-center gap-2.5 px-3.5 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                                isSelected
                                  ? "bg-primary text-primary-foreground border-primary shadow-sm ring-2 ring-primary/20"
                                  : "bg-background/80 hover:bg-muted/80 border-border hover:border-primary/50 text-foreground"
                              }`}
                            >
                              <Building2
                                className={`size-4 shrink-0 ${
                                  isSelected ? "text-primary-foreground" : "text-muted-foreground group-hover:text-primary"
                                }`}
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-bold truncate max-w-[150px] sm:max-w-[200px]">
                                    {soc.name}
                                  </span>
                                  {soc.hasLive ? (
                                    <span
                                      className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                                        isSelected
                                          ? "bg-white/20 text-white"
                                          : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                                      }`}
                                    >
                                      ● {soc.liveCount} Live
                                    </span>
                                  ) : (
                                    <span
                                      className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold ${
                                        isSelected
                                          ? "bg-white/20 text-white"
                                          : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                                      }`}
                                    >
                                      Paused
                                    </span>
                                  )}
                                </div>
                                <span
                                  className={`text-[10px] block truncate ${
                                    isSelected ? "text-primary-foreground/80" : "text-muted-foreground"
                                  }`}
                                >
                                  {soc.area ? `${soc.area}, ${soc.city || ""}` : soc.city || "Society"}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {filteredSocietiesWithHighlights.length > 8 && (
                        <div className="pt-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setShowAllConfiguredSocieties((prev) => !prev)}
                            className="h-8 text-xs font-semibold gap-1.5 rounded-lg border-dashed hover:border-primary cursor-pointer text-muted-foreground hover:text-foreground"
                          >
                            {showAllConfiguredSocieties ? (
                              <>
                                <span>Show Less</span>
                                <ChevronUp className="size-3.5" />
                              </>
                            ) : (
                              <>
                                <span>Show More (+{filteredSocietiesWithHighlights.length - 8} more societies)</span>
                                <ChevronDown className="size-3.5" />
                              </>
                            )}
                          </Button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3 rounded-xl bg-muted/30 border border-dashed border-border/80 text-xs text-muted-foreground">
                      <div className="flex items-center gap-2">
                        <Info className="size-4 shrink-0 text-muted-foreground" />
                        <span>
                          No societies with highlights found for{" "}
                          {quickFilterArea !== "all" ? quickFilterArea : quickFilterCity}.
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleResetQuickFilter}
                        className="h-7 text-xs text-primary hover:text-primary/80 font-semibold px-2.5 cursor-pointer"
                      >
                        Reset Filter
                      </Button>
                    </div>
                  )
                ) : (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground py-1">
                    <Info className="size-4 shrink-0 text-muted-foreground" />
                    <span>
                      No societies have uploaded {isMarketplace ? "Marketplace " : ""}highlights yet. Use the dropdown
                      filters below to pick a society and upload banners.
                    </span>
                  </div>
                )}
              </CardContent>
            )}
          </Card>

          {/* Cascading Filter Bar: City -> Area -> Society */}
          <Card className="border-border shadow-xs bg-card/60 backdrop-blur-sm">
            <CardHeader className="p-4 pb-3 border-b border-border/60">
              <div className="flex items-center gap-2">
                <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <Filter className="size-4" />
                </div>
                <div>
                  <CardTitle className="text-sm font-bold">Select Society to Manage Highlights</CardTitle>
                  <CardDescription className="text-xs">
                    Choose a society from the dropdown below to view, edit, or configure its 4 promotional highlight
                    banners.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-muted-foreground">1. City</Label>
                  <Select value={selectedCity} onValueChange={handleCityChange}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="All Cities" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Cities</SelectItem>
                      {availableCities.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-muted-foreground">2. Area</Label>
                  <Select value={selectedArea} onValueChange={handleAreaChange}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="All Areas" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Areas</SelectItem>
                      {availableAreas.map((a) => (
                        <SelectItem key={a} value={a}>
                          {a}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-primary">3. Target Society *</Label>
                  <Select
                    value={selectedSocietyId || "none"}
                    onValueChange={(val) => {
                      if (val !== "none") handleSocietyChange(val);
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs border-primary/40 bg-primary/5 font-semibold">
                      <SelectValue placeholder="-- Choose Society --" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none" disabled>
                        -- Choose Society ({availableSocieties.length} available) --
                      </SelectItem>

                      {configuredSocieties.length > 0 && (
                        <SelectGroup>
                          <SelectLabel>Configured Society Highlights</SelectLabel>
                          {configuredSocieties.map((s) => {
                            const slots = configuredSocietiesMap[s.id] || [];
                            const liveCount = slots.filter((x) => x.isActive).length;
                            return (
                              <SelectItem key={s.id} value={s.id} className="font-semibold text-primary">
                                ⭐ {s.name} ({s.area || s.city}) — {liveCount}/4 Live
                              </SelectItem>
                            );
                          })}
                        </SelectGroup>
                      )}

                      <SelectGroup>
                        {configuredSocieties.length > 0 && <SelectLabel>All Other Societies</SelectLabel>}
                        {otherSocieties.map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.name} ({s.area || s.city})
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Conditional Display: Prompt when none selected, or Slot Cards when selected */}
          {!selectedSocietyId ? (
            <Card className="border-dashed border-2 border-border/80 bg-muted/20 py-12 text-center">
              <CardContent className="flex flex-col items-center justify-center space-y-3">
                <div className="size-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shadow-inner">
                  <Building2 className="size-7" />
                </div>
                <div className="space-y-1 max-w-md">
                  <h3 className="text-sm sm:text-base font-bold text-foreground">
                    Select a Society to Manage Highlights
                  </h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Choose any society from the dropdown above to view, edit, or configure its 4 promotional highlight
                    banners.
                  </p>
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-6">
              {/* Active Society Header Banner */}
              <div className="p-3.5 rounded-xl bg-primary/5 border border-primary/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    <Building2 className="size-4.5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs sm:text-sm font-bold text-foreground">
                        {sectionMeta.societyPrefix} {activeSociety?.name}
                      </h4>
                      <Badge className="bg-primary text-primary-foreground text-[10px] font-bold">
                        Society Active
                      </Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Located in {activeSociety?.area}, {activeSociety?.city}. {sectionMeta.societyDescriptionSuffix}
                    </p>
                  </div>
                </div>

                <Badge variant="outline" className="text-[11px] font-semibold shrink-0">
                  Ratio: 2:1 (1080 x 540 px)
                </Badge>
              </div>

              {/* 4 Society Image Slots Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {societyHighlights.map((slot) => (
                  <HighlightSlotCard
                    key={`${activeSection}-soc-${selectedSocietyId}-${slot.slotNumber}`}
                    slot={slot}
                    idPrefix={`${activeSection}-soc`}
                    defaultTitle={`Society Banner ${slot.slotNumber}`}
                    uploadLabel="Upload Society Banner"
                    titlePlaceholder="e.g. Society Special Festival Offer"
                    subtitlePlaceholder={
                      isMarketplace
                        ? "e.g. Exclusive local marketplace deals for your society"
                        : "e.g. Exclusive homemade delicacies from your neighbors"
                    }
                    previewScope={
                      isMarketplace
                        ? `Marketplace • ${activeSociety?.name || "Society"}`
                        : activeSociety?.name || "Society"
                    }
                    isSaving={savingSocietyKey === `${activeSection}:${slot.slotNumber}`}
                    onToggleActive={handleToggleSocietyActive}
                    onSelectImage={handleSocietyImageFileSelect}
                    onRemoveImage={handleRemoveSocietyImage}
                    onUpdateText={handleUpdateSocietyText}
                    onSave={handleSaveSocietySlot}
                    onInspect={setInspectingBanner}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Customer Mobile App Preview Modal */}
      <Dialog open={previewCarouselOpen} onOpenChange={setPreviewCarouselOpen}>
        <DialogContent className="max-w-sm p-4">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2">
              <Smartphone className="size-4 text-primary" />
              <span>
                {activeScopeTab === "society" && activeSociety
                  ? `${sectionMeta.previewPrefix}: ${activeSociety.name}`
                  : `${sectionMeta.previewPrefix}: Global Carousel`}
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Preview of how active promotional banners render on the customer home screen.
            </DialogDescription>
          </DialogHeader>

          <div className="py-2">
            <div className="rounded-2xl border-4 border-slate-800 bg-background overflow-hidden shadow-xl">
              {/* Fake status bar */}
              <div className="h-6 bg-slate-900 text-white flex items-center justify-between px-4 text-[10px]">
                <span>9:41</span>
                <span>5G</span>
              </div>

              {/* Mobile Home Carousel Frame */}
              <div className="p-3 bg-muted/30">
                <div className="relative aspect-[2/1] rounded-xl overflow-hidden shadow-sm">
                  <img
                    src={
                      activePreviewList[activeSlideIndex]?.imageUrl ||
                      "https://images.unsplash.com/photo-1589301760014-d929f3979dbc?auto=format&fit=crop&w=1080&h=540&q=80"
                    }
                    alt="Slider Preview"
                    className="size-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent flex flex-col justify-end p-2.5 text-white">
                    <span className="text-[11px] font-bold leading-tight line-clamp-1">
                      {activePreviewList[activeSlideIndex]?.title || "Promotional Title"}
                    </span>
                    <span className="text-[9px] text-white/80 line-clamp-1 mt-0.5">
                      {activePreviewList[activeSlideIndex]?.subtitle || "Promotional subtitle caption"}
                    </span>
                  </div>
                </div>

                {/* Dot Indicators */}
                <div className="flex items-center justify-center gap-1.5 mt-2.5">
                  {activePreviewList.map((_, i) => (
                    <button
                      key={i}
                      onClick={() => setActiveSlideIndex(i)}
                      className={`size-2 rounded-full transition-all cursor-pointer ${
                        activeSlideIndex === i ? "bg-primary w-5" : "bg-muted-foreground/40"
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="p-3 text-center text-xs text-muted-foreground bg-card">
                Slide {activeSlideIndex + 1} of 4 •{" "}
                {activePreviewList[activeSlideIndex]?.isActive ? (
                  <span className="text-primary font-semibold">Live</span>
                ) : (
                  <span className="text-muted-foreground">Inactive</span>
                )}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setPreviewCarouselOpen(false)}>
              Close Preview
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Full-resolution Single Banner Inspection Dialog */}
      <Dialog open={Boolean(inspectingBanner)} onOpenChange={(open) => !open && setInspectingBanner(null)}>
        <DialogContent className="max-w-2xl p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <Sparkles className="size-4 text-primary" />
                <span>{inspectingBanner?.title || `Banner #${inspectingBanner?.slotNumber} Preview`}</span>
              </span>
              <Badge variant="outline" className="text-[10px] font-mono">
                {inspectingBanner?.scope ? `${inspectingBanner.scope} • ` : ""}Slot #{inspectingBanner?.slotNumber}
              </Badge>
            </DialogTitle>
            {inspectingBanner?.subtitle && (
              <DialogDescription className="text-xs text-muted-foreground">
                {inspectingBanner.subtitle}
              </DialogDescription>
            )}
          </DialogHeader>

          <div className="relative aspect-[2/1] w-full rounded-xl overflow-hidden border border-border bg-black/5 shadow-inner my-2">
            <img
              src={inspectingBanner?.url}
              alt={inspectingBanner?.title || "Banner Preview"}
              className="size-full object-cover"
            />
          </div>

          <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
            <span className="text-[11px]">Recommended display: 1080 x 540 px</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setInspectingBanner(null)}
              className="h-8 text-xs font-semibold rounded-lg"
            >
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Shell>
  );
}
