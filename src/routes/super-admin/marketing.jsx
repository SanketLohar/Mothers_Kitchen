import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo, useEffect, useCallback } from "react";
import { Shell } from "@/components/dashboard/Shell";
import {
  Megaphone,
  Search,
  CheckCircle2,
  Clock,
  Eye,
  Trash2,
  RefreshCw,
  Plus,
  Send,
  FileText,
  XCircle,
  Edit2,
  Loader2,
  UploadCloud,
  Sparkles,
  AlertTriangle,
  BookOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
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
import { toast } from "sonner";
import { toTitleCase } from "@/lib/utils";
import { doesCustomerMatchSocieties, isSuperAdminSession } from "@/lib/adminSession";
import { subscribeToSocieties } from "@/services/societyService";
import { subscribeToCustomers } from "@/services/customerService";
import {
  listItplTemplates,
  createItplTemplate,
  updateItplTemplate,
  submitItplTemplate,
  syncItplTemplates,
  deleteItplTemplate,
  sendItplTemplateMessage,
  normalizeWhatsAppPhone,
  extractTemplateVariables,
  subscribeToWhatsAppCampaigns,
  saveWhatsAppCampaign,
} from "@/services/itplService";

export const Route = createFileRoute("/super-admin/marketing")({
  component: MarketingPage,
});

const INITIAL_TEMPLATE_FORM = {
  name: "",
  category: "utility",
  language: "en",
  headerType: "none",
  headerText: "",
  headerMediaUrl: "",
  body: "",
  footer: "",
  buttons: [],
};

function formatTemplateName(val) {
  return String(val || "")
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "");
}

function getTemplateStatusBadge(status) {
  const s = String(status || "").toLowerCase();
  if (s === "approved") {
    return (
      <Badge variant="success" className="text-[10px] gap-1">
        <CheckCircle2 className="size-3" />
        Approved
      </Badge>
    );
  }
  if (s === "rejected") {
    return (
      <Badge variant="destructive" className="text-[10px] gap-1">
        <XCircle className="size-3" />
        Rejected
      </Badge>
    );
  }
  return (
    <Badge variant="warning" className="text-[10px] gap-1 bg-amber-500/15 text-amber-700 border-amber-500/30">
      <Clock className="size-3" />
      In Review
    </Badge>
  );
}

function renderBodyWithVariables(body, varsMap = {}, sampleCustomer = {}) {
  const custName = sampleCustomer.name || "Amit";
  const custSoc = sampleCustomer.society || "Pearl Society";
  const custArea = sampleCustomer.area || "Vishrambag";
  const custCity = sampleCustomer.city || "Sangli";

  return String(body || "").replace(/\{\{\s*(\d+)\s*\}\}/g, (_, num) => {
    const val = varsMap[num];
    if (val === "__CUSTOMER_NAME__") return custName;
    if (val === "__CUSTOMER_SOCIETY__") return custSoc;
    if (val === "__CUSTOMER_AREA__") return custArea;
    if (val === "__CUSTOMER_CITY__") return custCity;
    return val ? String(val) : `{{${num}}}`;
  });
}

const PROMOTIONAL_KEYWORDS = [
  "offer",
  "discount",
  "sale",
  "% off",
  "flat ",
  "free",
  "coupon",
  "promo",
  "limited time",
  "order now",
  "book now",
  "special menu",
  "new chef",
  "deal",
];

function validateTemplateBeforeSubmit(form) {
  const body = String(form.body || "").trim();
  const errors = [];

  if (!body) {
    errors.push("Template body text is required.");
    return { errors, categoryWarning: "" };
  }

  // Detect single curly braces like {1} or {2} (ignoring valid {{1}})
  const withoutDouble = body.replace(/\{\{\s*\d+\s*\}\}/g, "");
  if (/\{\s*\d+\s*\}/.test(withoutDouble)) {
    errors.push("Use double curly braces like {{1}}, {{2}} instead of single braces {1}.");
  }

  // Check sequential numbering starting at {{1}}
  const matches = Array.from(body.matchAll(/\{\{\s*(\d+)\s*\}\}/g)).map((m) => parseInt(m[1], 10));
  if (matches.length > 0) {
    const uniqueSorted = Array.from(new Set(matches)).sort((a, b) => a - b);
    for (let i = 0; i < uniqueSorted.length; i++) {
      if (uniqueSorted[i] !== i + 1) {
        errors.push(`Variables must be sequential starting from {{1}} (missing {{${i + 1}}}).`);
        break;
      }
    }
  }

  // Meta rejects body starting or ending directly with a variable
  if (/^\{\{\s*\d+\s*\}\}/.test(body)) {
    errors.push("Message body cannot start directly with a variable like {{1}}. Add text before it.");
  }
  if (/\{\{\s*\d+\s*\}\}$/.test(body)) {
    errors.push("Message body cannot end directly with a variable like {{1}}. Add text or punctuation after it (e.g. 'today.').");
  }

  // Category warning (Utility vs Marketing)
  let categoryWarning = "";
  if (String(form.category || "").toLowerCase() === "utility") {
    const lowerBody = body.toLowerCase();
    const matched = PROMOTIONAL_KEYWORDS.filter((kw) => lowerBody.includes(kw));
    if (matched.length > 0) {
      categoryWarning = `Promotional words detected (${matched.slice(0, 3).join(", ")}). Meta may reclassify or reject this under Utility — consider selecting Marketing.`;
    }
  }

  return { errors, categoryWarning };
}

function formatTimestamp(ts) {
  if (!ts) return "Just now";
  const d = typeof ts.toDate === "function" ? ts.toDate() : ts.seconds ? new Date(ts.seconds * 1000) : new Date(ts);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function MarketingPage() {
  const [isSuperAdmin, setIsSuperAdmin] = useState(() => isSuperAdminSession());
  const [activeTab, setActiveTab] = useState(() => {
    if (typeof window === "undefined" || !isSuperAdminSession()) return "campaign";
    const params = new URLSearchParams(window.location.search);
    return params.get("tab") === "templates" ? "templates" : "campaign";
  });

  const handleTabChange = (nextTab) => {
    setActiveTab(nextTab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (nextTab === "templates") {
        url.searchParams.set("tab", "templates");
      } else {
        url.searchParams.delete("tab");
      }
      window.history.replaceState({}, "", url.toString());
    }
  };

  // Societies & Customers
  const [societiesList, setSocietiesList] = useState([]);
  const [customersList, setCustomersList] = useState([]);
  const [selectedCity, setSelectedCity] = useState("all");
  const [selectedArea, setSelectedArea] = useState("all");
  const [selectedSociety, setSelectedSociety] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCustomerIds, setSelectedCustomerIds] = useState(new Set());

  // Campaign History
  const [campaigns, setCampaigns] = useState([]);
  const [viewingCampaign, setViewingCampaign] = useState(null);

  // ITPL Templates State
  const [templates, setTemplates] = useState([]);
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [templatesError, setTemplatesError] = useState("");
  const [isSyncingTemplates, setIsSyncingTemplates] = useState(false);

  // Template Filters
  const [tplSearch, setTplSearch] = useState("");
  const [tplStatusFilter, setTplStatusFilter] = useState("all");
  const [tplCategoryFilter, setTplCategoryFilter] = useState("all");

  // Create / Edit / View Template Modals
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [viewingTemplate, setViewingTemplate] = useState(null);
  const [deleteTemplateTarget, setDeleteTemplateTarget] = useState(null);
  const [isDeletingTemplate, setIsDeletingTemplate] = useState(false);
  const [isRulesModalOpen, setIsRulesModalOpen] = useState(false);
  const [templateForm, setTemplateForm] = useState({ ...INITIAL_TEMPLATE_FORM });
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);

  // Send Campaign State
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [campaignVars, setCampaignVars] = useState({ 1: "__CUSTOMER_NAME__" });
  const [headerMediaUrl, setHeaderMediaUrl] = useState("");
  const [isSendingCampaign, setIsSendingCampaign] = useState(false);
  const [sendProgress, setSendProgress] = useState({ sent: 0, total: 0 });

  useEffect(() => {
    const unsubSocs = subscribeToSocieties((list) => setSocietiesList(list || []));
    const unsubCusts = subscribeToCustomers((list) => setCustomersList(list || []));
    const unsubCamps = subscribeToWhatsAppCampaigns((list) => setCampaigns(list || []));

    const handleSessionChange = () => setIsSuperAdmin(isSuperAdminSession());
    if (typeof window !== "undefined") {
      window.addEventListener("mk-admin-session-changed", handleSessionChange);
    }

    return () => {
      unsubSocs();
      unsubCusts();
      unsubCamps();
      if (typeof window !== "undefined") {
        window.removeEventListener("mk-admin-session-changed", handleSessionChange);
      }
    };
  }, []);

  const loadTemplates = useCallback(async () => {
    setTemplatesLoading(true);
    setTemplatesError("");
    try {
      const list = await listItplTemplates({ limit: 500 });
      setTemplates(list);
    } catch (err) {
      setTemplatesError(err.message || "Failed to load ITPL templates.");
    } finally {
      setTemplatesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);

  const approvedTemplates = useMemo(
    () => templates.filter((t) => String(t.status || "").toLowerCase() === "approved"),
    [templates]
  );

  const selectedTemplate = useMemo(
    () => approvedTemplates.find((t) => (t._id || t.id || t.name) === selectedTemplateId) || null,
    [approvedTemplates, selectedTemplateId]
  );

  const selectedTemplateVarIndices = useMemo(
    () => extractTemplateVariables(selectedTemplate),
    [selectedTemplate]
  );

  const templateCounts = useMemo(() => {
    const total = templates.length;
    const approved = templates.filter((t) => String(t.status || "").toLowerCase() === "approved").length;
    const pending = templates.filter((t) => String(t.status || "").toLowerCase() === "pending").length;
    const rejected = templates.filter((t) => String(t.status || "").toLowerCase() === "rejected").length;
    return { total, approved, pending, rejected };
  }, [templates]);

  const filteredTemplates = useMemo(() => {
    const q = tplSearch.trim().toLowerCase();
    return templates.filter((t) => {
      const st = String(t.status || "").toLowerCase();
      const cat = String(t.category || "").toLowerCase();
      const matchesSearch =
        !q ||
        String(t.name || "").toLowerCase().includes(q) ||
        String(t.body || "").toLowerCase().includes(q);
      const matchesStatus = tplStatusFilter === "all" || st === tplStatusFilter;
      const matchesCat = tplCategoryFilter === "all" || cat === tplCategoryFilter;
      return matchesSearch && matchesStatus && matchesCat;
    });
  }, [templates, tplSearch, tplStatusFilter, tplCategoryFilter]);

  // Cascading customer location filters
  const filterOptions = useMemo(() => {
    const list = societiesList;
    const cities = Array.from(new Set(list.map((s) => s.city))).filter(Boolean).sort();

    const filteredForArea =
      selectedCity === "all"
        ? list
        : list.filter((s) => (s.city || "").toLowerCase() === selectedCity.toLowerCase());
    const areas = Array.from(new Set(filteredForArea.map((s) => s.area))).filter(Boolean).sort();

    const filteredForSociety = list.filter((s) => {
      const matchCity =
        selectedCity === "all" || (s.city || "").toLowerCase() === selectedCity.toLowerCase();
      const matchArea =
        selectedArea === "all" || (s.area || "").toLowerCase() === selectedArea.toLowerCase();
      return matchCity && matchArea;
    });
    const societies = Array.from(new Set(filteredForSociety.map((s) => s.name))).filter(Boolean).sort();

    return { cities, areas, societies };
  }, [societiesList, selectedCity, selectedArea]);

  const handleCityChange = (city) => {
    setSelectedCity(city);
    setSelectedArea("all");
    setSelectedSociety("all");
  };

  const handleAreaChange = (area) => {
    setSelectedArea(area);
    setSelectedSociety("all");
  };

  useEffect(() => {
    if (selectedArea !== "all" && !filterOptions.areas.includes(selectedArea)) {
      setSelectedArea("all");
    }
  }, [filterOptions.areas, selectedArea]);

  useEffect(() => {
    if (selectedSociety !== "all" && !filterOptions.societies.includes(selectedSociety)) {
      setSelectedSociety("all");
    }
  }, [filterOptions.societies, selectedSociety]);

  const filteredCustomers = useMemo(() => {
    const pool = customersList.filter((cust) => doesCustomerMatchSocieties(cust, societiesList));
    return pool.filter((cust) => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        (cust.fullName || cust.name || "").toLowerCase().includes(q) ||
        (cust.mobileNumber || cust.mobile || "").includes(q);
      const matchesCity = selectedCity === "all" || cust.city === selectedCity;
      const matchesArea = selectedArea === "all" || cust.area === selectedArea;
      const matchesSociety = selectedSociety === "all" || cust.society === selectedSociety;
      return matchesSearch && matchesCity && matchesArea && matchesSociety;
    });
  }, [customersList, societiesList, searchQuery, selectedCity, selectedArea, selectedSociety]);

  const handleSelectAll = (checked) => {
    if (checked) {
      setSelectedCustomerIds(new Set(filteredCustomers.map((c) => c.id)));
    } else {
      setSelectedCustomerIds(new Set());
    }
  };

  const handleToggleCustomer = (id) => {
    setSelectedCustomerIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Template Actions
  const handleSyncWithMeta = async () => {
    setIsSyncingTemplates(true);
    try {
      await syncItplTemplates();
      await loadTemplates();
      toast.success("Templates synced with Meta successfully.");
    } catch (err) {
      toast.error(err.message || "Failed to sync templates.");
    } finally {
      setIsSyncingTemplates(false);
    }
  };

  const handleOpenCreateTemplate = () => {
    setEditingTemplate(null);
    setTemplateForm({ ...INITIAL_TEMPLATE_FORM });
    setIsTemplateModalOpen(true);
  };

  const handleOpenEditTemplate = (tpl) => {
    setEditingTemplate(tpl);
    let headerType = "none";
    let headerText = "";
    let headerMediaUrl = "";
    if (typeof tpl.header === "string" && tpl.header.trim()) {
      headerType = "text";
      headerText = tpl.header;
    } else if (tpl.header && typeof tpl.header === "object") {
      headerType = tpl.header.type || "none";
      headerText = tpl.header.text || "";
      headerMediaUrl = tpl.header.media_url || "";
    }
    setTemplateForm({
      name: tpl.name || "",
      category: String(tpl.category || "utility").toLowerCase(),
      language: tpl.language || "en",
      headerType,
      headerText,
      headerMediaUrl,
      body: tpl.body || "",
      footer: tpl.footer || "",
      buttons: Array.isArray(tpl.buttons) ? tpl.buttons.map((b) => ({ ...b })) : [],
    });
    setIsTemplateModalOpen(true);
  };

  const handleAddTemplateVariable = () => {
    const existing = extractTemplateVariables({ body: templateForm.body });
    const nextIdx = existing.length > 0 ? Math.max(...existing) + 1 : 1;
    setTemplateForm((prev) => ({
      ...prev,
      body: `${prev.body}${prev.body && !prev.body.endsWith(" ") ? " " : ""}{{${nextIdx}}}`,
    }));
  };

  const handleAddButton = (type) => {
    if (templateForm.buttons.length >= 10) {
      toast.error("Maximum 10 buttons allowed.");
      return;
    }
    setTemplateForm((prev) => ({
      ...prev,
      buttons: [...prev.buttons, { type, text: "", value: "" }],
    }));
  };

  const handleSaveTemplate = async (submitAfterEdit = true) => {
    const cleanName = formatTemplateName(templateForm.name);
    if (!editingTemplate && !cleanName) {
      toast.error("Template name is required (lowercase letters, digits, underscores).");
      return;
    }
    if (!templateForm.body.trim()) {
      toast.error("Template body text is required.");
      return;
    }

    const { errors: formatErrors } = validateTemplateBeforeSubmit(templateForm);
    if (formatErrors.length > 0) {
      toast.error(formatErrors[0]);
      return;
    }

    const payload = {
      ...(editingTemplate ? {} : { name: cleanName, category: templateForm.category, language: templateForm.language }),
      body: templateForm.body.trim(),
      ...(templateForm.footer.trim() ? { footer: templateForm.footer.trim() } : {}),
    };

    if (templateForm.headerType === "text" && templateForm.headerText.trim()) {
      payload.header = templateForm.headerText.trim();
    } else if (["image", "video", "document"].includes(templateForm.headerType)) {
      if (!templateForm.headerMediaUrl.trim()) {
        toast.error(`Please provide a public https sample URL for the ${templateForm.headerType} header.`);
        return;
      }
      payload.header = {
        type: templateForm.headerType,
        media_url: templateForm.headerMediaUrl.trim(),
      };
    }

    const cleanButtons = templateForm.buttons
      .filter((b) => b.text && b.text.trim())
      .map((b) => ({
        type: b.type,
        text: b.text.trim(),
        ...(b.value?.trim() ? { value: b.value.trim() } : {}),
      }));
    if (cleanButtons.length > 0) {
      payload.buttons = cleanButtons;
    }

    setIsSavingTemplate(true);
    try {
      if (editingTemplate) {
        const tplId = editingTemplate._id || editingTemplate.id;
        await updateItplTemplate(tplId, payload);
        if (submitAfterEdit) {
          await submitItplTemplate(tplId, {});
          toast.success(`Template "${editingTemplate.name}" updated & submitted to Meta for review.`);
        } else {
          toast.success(`Template "${editingTemplate.name}" saved.`);
        }
      } else {
        await createItplTemplate(payload);
        toast.success(`Template "${cleanName}" created and submitted to Meta for review.`);
      }
      setIsTemplateModalOpen(false);
      await loadTemplates();
    } catch (err) {
      toast.error(err.message || "Failed to save template.");
    } finally {
      setIsSavingTemplate(false);
    }
  };

  const handleResubmitTemplate = async (tpl) => {
    try {
      await submitItplTemplate(tpl._id || tpl.id, {});
      toast.success(`Template "${tpl.name}" submitted to Meta for review.`);
      await loadTemplates();
    } catch (err) {
      toast.error(err.message || "Resubmit failed.");
    }
  };

  const handleConfirmDeleteTemplate = async () => {
    if (!deleteTemplateTarget) return;
    setIsDeletingTemplate(true);
    try {
      await deleteItplTemplate(deleteTemplateTarget._id || deleteTemplateTarget.id);
      toast.success(`Template "${deleteTemplateTarget.name}" deleted.`);
      setDeleteTemplateTarget(null);
      await loadTemplates();
    } catch (err) {
      toast.error(err.message || "Delete failed.");
    } finally {
      setIsDeletingTemplate(false);
    }
  };

  // Send Campaign via ITPL POST /messages/template
  const handleSendCampaign = async () => {
    if (!selectedTemplate) {
      toast.error("Please select an approved WhatsApp template.");
      return;
    }
    const recipients = filteredCustomers.filter((c) => selectedCustomerIds.has(c.id));
    if (recipients.length === 0) {
      toast.error("Select at least one customer to send the campaign.");
      return;
    }

    // Validate required variables
    const AUTO_TOKENS = ["__CUSTOMER_NAME__", "__CUSTOMER_SOCIETY__", "__CUSTOMER_AREA__", "__CUSTOMER_CITY__"];
    for (const idx of selectedTemplateVarIndices) {
      const val = campaignVars[idx];
      if (!val || (!AUTO_TOKENS.includes(val) && !String(val).trim())) {
        toast.error(`Please fill or map Variable {{${idx}}}.`);
        return;
      }
    }

    const mediaHeaderType =
      selectedTemplate.header && typeof selectedTemplate.header === "object"
        ? selectedTemplate.header.type
        : "";
    if (["image", "video", "document"].includes(mediaHeaderType) && !headerMediaUrl.trim()) {
      toast.error(`This template requires a ${mediaHeaderType} header_media URL.`);
      return;
    }

    setIsSendingCampaign(true);
    setSendProgress({ sent: 0, total: recipients.length });

    let sentCount = 0;
    let failedCount = 0;

    for (let i = 0; i < recipients.length; i++) {
      const cust = recipients[i];
      const phone = normalizeWhatsAppPhone(cust.mobileNumber || cust.mobile || "");
      const custName = toTitleCase(cust.name || cust.fullName || "Customer");
      const custSoc = toTitleCase(cust.society || cust.societyName || "your society");
      const custArea = toTitleCase(cust.area || "your area");
      const custCity = toTitleCase(cust.city || "your city");

      if (!phone || phone.length < 10) {
        failedCount++;
        setSendProgress({ sent: i + 1, total: recipients.length });
        continue;
      }

      const variables = selectedTemplateVarIndices.map((idx) => {
        const raw = campaignVars[idx];
        if (raw === "__CUSTOMER_NAME__") return custName;
        if (raw === "__CUSTOMER_SOCIETY__") return custSoc;
        if (raw === "__CUSTOMER_AREA__") return custArea;
        if (raw === "__CUSTOMER_CITY__") return custCity;
        return String(raw || "").trim();
      });

      const payload = {
        phone,
        template_name: selectedTemplate.name,
        language: selectedTemplate.language || "en",
        ...(variables.length > 0 ? { variables } : {}),
        ...(headerMediaUrl.trim() ? { header_media: headerMediaUrl.trim() } : {}),
      };

      try {
        await sendItplTemplateMessage(payload);
        sentCount++;
      } catch {
        failedCount++;
      }
      setSendProgress({ sent: i + 1, total: recipients.length });
    }

    const targetLabel =
      selectedSociety !== "all"
        ? selectedSociety
        : selectedArea !== "all"
          ? `${selectedArea} (${selectedCity === "all" ? "All" : selectedCity})`
          : selectedCity !== "all"
            ? selectedCity
            : "All Societies";

    await saveWhatsAppCampaign({
      templateId: selectedTemplate._id || selectedTemplate.id || "",
      templateName: selectedTemplate.name,
      category: selectedTemplate.category || "utility",
      messageText: renderBodyWithVariables(selectedTemplate.body, campaignVars, "{Customer Name}"),
      imageUrl: headerMediaUrl.trim() || "",
      targetSociety: targetLabel,
      customerCount: recipients.length,
      sentCount,
      failedCount,
      status: failedCount === 0 ? "Sent" : sentCount > 0 ? "Partial" : "Failed",
    });

    setIsSendingCampaign(false);
    setSendProgress({ sent: 0, total: 0 });

    if (sentCount > 0 && failedCount === 0) {
      toast.success(`Campaign sent to ${sentCount} customer(s)!`);
      setSelectedCustomerIds(new Set());
    } else if (sentCount > 0) {
      toast.warning(`Sent to ${sentCount} customer(s), ${failedCount} failed.`);
    } else {
      toast.error("Failed to send campaign. Check ITPL API key or customer phone numbers.");
    }
  };

  return (
    <Shell
      title="WhatsApp Marketing"
      subtitle="Create Meta-approved WhatsApp templates and send targeted campaigns to society customers."
    >
      {/* Top Mode Switcher (Templates tab strictly for Super Admin) */}
      {isSuperAdmin && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex p-1 rounded-xl bg-muted border border-border">
            <button
              type="button"
              onClick={() => handleTabChange("campaign")}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all flex items-center gap-1.5 ${
                activeTab === "campaign"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Send className="size-4" />
              Send Campaign
            </button>
            <button
              type="button"
              onClick={() => handleTabChange("templates")}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all flex items-center gap-1.5 ${
                activeTab === "templates"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <FileText className="size-4" />
              Message Templates
              <Badge variant="secondary" className="text-xs px-1.5 py-0 ml-0.5">
                {templates.length}
              </Badge>
            </button>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsRulesModalOpen(true)}
            className="h-9.5 rounded-xl text-sm font-semibold gap-1.5 bg-card"
          >
            <BookOpen className="size-4 text-primary" />
            Template Rules &amp; Guide
          </Button>
        </div>
      )}

      {/* ==================== TAB 1: SEND CAMPAIGN ==================== */}
      {activeTab === "campaign" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Left: Customer Selection */}
            <Card className="border-border xl:col-span-7">
              <CardHeader className="pb-3 border-b border-border/70">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Megaphone className="size-5 text-primary" />
                    <CardTitle className="text-base font-bold">1. Select Customers</CardTitle>
                  </div>
                  <Badge variant="outline" className="font-semibold text-xs">
                    {selectedCustomerIds.size} of {filteredCustomers.length} Selected
                  </Badge>
                </div>
              </CardHeader>

              <CardContent className="p-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground">City</label>
                    <Select value={selectedCity} onValueChange={handleCityChange}>
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue placeholder="City" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Cities</SelectItem>
                        {filterOptions.cities.map((c) => (
                          <SelectItem key={c} value={c}>{c}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground">Area</label>
                    <Select value={selectedArea} onValueChange={handleAreaChange}>
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue placeholder="Area" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Areas</SelectItem>
                        {filterOptions.areas.map((a) => (
                          <SelectItem key={a} value={a}>{a}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground">Society</label>
                    <Select value={selectedSociety} onValueChange={setSelectedSociety}>
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue placeholder="Society" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Societies</SelectItem>
                        {filterOptions.societies.map((s) => (
                          <SelectItem key={s} value={s}>{s}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="relative">
                  <Search className="size-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    placeholder="Filter customers by name or phone..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-8.5 h-9 text-xs"
                  />
                </div>

                <div className="border border-border rounded-xl overflow-hidden max-h-96 overflow-y-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="h-9 text-xs bg-muted/40">
                        <TableHead className="w-10 text-center">
                          <Checkbox
                            checked={
                              filteredCustomers.length > 0 &&
                              filteredCustomers.every((c) => selectedCustomerIds.has(c.id))
                            }
                            onCheckedChange={handleSelectAll}
                          />
                        </TableHead>
                        <TableHead>Customer</TableHead>
                        <TableHead>Mobile</TableHead>
                        <TableHead>Society</TableHead>
                        <TableHead>Area / City</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredCustomers.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={5} className="h-24 text-center text-xs text-muted-foreground">
                            No customers found in this society filter.
                          </TableCell>
                        </TableRow>
                      ) : (
                        filteredCustomers.map((c) => (
                          <TableRow key={c.id} className="h-10 text-xs hover:bg-muted/30">
                            <TableCell className="text-center">
                              <Checkbox
                                checked={selectedCustomerIds.has(c.id)}
                                onCheckedChange={() => handleToggleCustomer(c.id)}
                              />
                            </TableCell>
                            <TableCell className="font-semibold text-foreground">
                              {toTitleCase(c.name || c.fullName || "Resident")}
                            </TableCell>
                            <TableCell className="font-mono text-muted-foreground">
                              {c.mobileNumber || c.mobile || "—"}
                            </TableCell>
                            <TableCell className="font-medium text-foreground">
                              {toTitleCase(c.society || "—")}
                            </TableCell>
                            <TableCell className="text-muted-foreground">
                              {[toTitleCase(c.area || ""), toTitleCase(c.city || "")].filter(Boolean).join(", ") || "—"}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>

            {/* Right: Select Approved Template & Send */}
            <Card className="border-border xl:col-span-5">
              <CardHeader className="pb-3 border-b border-border/70">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base font-bold flex items-center gap-2">
                    <Sparkles className="size-4 text-primary" />
                    2. Choose Approved Template
                  </CardTitle>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={loadTemplates}
                    disabled={templatesLoading}
                    className="h-8 text-xs gap-1"
                  >
                    <RefreshCw className={`size-3.5 ${templatesLoading ? "animate-spin" : ""}`} />
                    Refresh
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="p-4 space-y-4">
                {templatesError && (
                  <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-xs text-destructive flex items-start gap-2">
                    <AlertTriangle className="size-4 shrink-0 mt-0.5" />
                    <span>{templatesError}</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Approved WhatsApp Template *</Label>
                  <Select
                    value={selectedTemplateId}
                    onValueChange={(val) => {
                      setSelectedTemplateId(val);
                      setCampaignVars({ 1: "__CUSTOMER_NAME__" });
                      setHeaderMediaUrl("");
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue
                        placeholder={
                          approvedTemplates.length === 0
                            ? "No approved templates found"
                            : "Select an approved template..."
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {approvedTemplates.map((t) => {
                        const id = t._id || t.id || t.name;
                        return (
                          <SelectItem key={id} value={id}>
                            {t.name} ({toTitleCase(t.category || "utility")} • {t.language || "en"})
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                </div>

                {selectedTemplate && (
                  <>
                    {/* Dynamic Variables */}
                    {selectedTemplateVarIndices.length > 0 && (
                      <div className="space-y-2.5 p-3 rounded-xl bg-muted/40 border border-border">
                        <div className="text-xs font-semibold text-foreground">
                          Template Variables (Auto-filled per Customer or Custom Text)
                        </div>
                        {selectedTemplateVarIndices.map((idx) => {
                          const currentVal = campaignVars[idx] ?? "";
                          const isAutoField = [
                            "__CUSTOMER_NAME__",
                            "__CUSTOMER_SOCIETY__",
                            "__CUSTOMER_AREA__",
                            "__CUSTOMER_CITY__",
                          ].includes(currentVal);
                          return (
                            <div key={idx} className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <Label className="text-[11px] font-medium">Variable {`{{${idx}}}`}</Label>
                                <Select
                                  value={isAutoField ? currentVal : "__CUSTOM__"}
                                  onValueChange={(mode) =>
                                    setCampaignVars((prev) => ({
                                      ...prev,
                                      [idx]: mode === "__CUSTOM__" ? "" : mode,
                                    }))
                                  }
                                >
                                  <SelectTrigger className="h-7 w-44 text-[11px]">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="__CUSTOMER_NAME__">Auto: Customer Name</SelectItem>
                                    <SelectItem value="__CUSTOMER_SOCIETY__">Auto: Society Name</SelectItem>
                                    <SelectItem value="__CUSTOMER_AREA__">Auto: Area</SelectItem>
                                    <SelectItem value="__CUSTOMER_CITY__">Auto: City</SelectItem>
                                    <SelectItem value="__CUSTOM__">Custom Text</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                              {!isAutoField && (
                                <Input
                                  placeholder={`Enter custom value for {{${idx}}} (e.g. Chef Sunita)`}
                                  value={currentVal}
                                  onChange={(e) =>
                                    setCampaignVars((prev) => ({ ...prev, [idx]: e.target.value }))
                                  }
                                  className="h-8 text-xs"
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Media Header URL if template uses media */}
                    {selectedTemplate.header &&
                      typeof selectedTemplate.header === "object" &&
                      ["image", "video", "document"].includes(selectedTemplate.header.type) && (
                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold">
                            Header {toTitleCase(selectedTemplate.header.type)} URL *
                          </Label>
                          <Input
                            placeholder="https://... (public media URL)"
                            value={headerMediaUrl}
                            onChange={(e) => setHeaderMediaUrl(e.target.value)}
                            className="h-9 text-xs"
                          />
                        </div>
                      )}

                    {/* Live WhatsApp Bubble Preview */}
                    <div className="rounded-xl bg-[#efeae2] p-3.5 border border-border">
                      <div className="text-[10px] font-semibold text-emerald-800 mb-1.5">
                        WhatsApp Preview
                      </div>
                      <div className="bg-white rounded-xl p-3 shadow-xs space-y-1.5 text-xs text-slate-800">
                        {typeof selectedTemplate.header === "string" && selectedTemplate.header && (
                          <div className="font-bold text-slate-900">{selectedTemplate.header}</div>
                        )}
                        <div className="whitespace-pre-wrap leading-relaxed">
                          {renderBodyWithVariables(selectedTemplate.body, campaignVars, "Amit")}
                        </div>
                        {selectedTemplate.footer && (
                          <div className="text-[10px] text-slate-500 pt-1">{selectedTemplate.footer}</div>
                        )}
                      </div>
                    </div>
                  </>
                )}

                <Button
                  type="button"
                  onClick={handleSendCampaign}
                  disabled={isSendingCampaign || !selectedTemplate || selectedCustomerIds.size === 0}
                  className="w-full h-10 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-xl gap-2"
                >
                  {isSendingCampaign ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Sending {sendProgress.sent}/{sendProgress.total}...
                    </>
                  ) : (
                    <>
                      <Send className="size-4" />
                      Send WhatsApp Campaign ({selectedCustomerIds.size} recipients)
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>
          </div>

          {/* Message History Table */}
          <Card className="border-border overflow-hidden">
            <CardHeader className="pb-3 border-b border-border/70">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Clock className="size-4 text-primary" />
                <span>Campaign History</span>
              </CardTitle>
            </CardHeader>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-40">Sent On</TableHead>
                  <TableHead>Template</TableHead>
                  <TableHead>Message</TableHead>
                  <TableHead>Target Society</TableHead>
                  <TableHead className="text-center w-28">Recipients</TableHead>
                  <TableHead className="w-28 text-center">Status</TableHead>
                  <TableHead className="w-20 text-right">View</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {campaigns.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="h-20 text-center text-xs text-muted-foreground">
                      No WhatsApp campaigns sent yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  campaigns.map((camp) => (
                    <TableRow key={camp.id}>
                      <TableCell className="text-xs font-mono text-muted-foreground whitespace-nowrap">
                        {camp.sentOn || formatTimestamp(camp.createdAt)}
                      </TableCell>
                      <TableCell className="text-xs font-semibold text-foreground">
                        {camp.templateName || "—"}
                      </TableCell>
                      <TableCell className="text-xs text-foreground max-w-md truncate">
                        {camp.messageText}
                      </TableCell>
                      <TableCell className="text-xs font-semibold text-primary">
                        {camp.targetSociety}
                      </TableCell>
                      <TableCell className="text-center font-bold text-xs text-foreground">
                        {camp.sentCount ?? camp.customerCount ?? 0}/{camp.customerCount ?? 0}
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge
                          variant={camp.status === "Failed" ? "destructive" : "success"}
                          className="text-[10px]"
                        >
                          {camp.status || "Sent"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setViewingCampaign(camp)}
                          title="View details"
                        >
                          <Eye className="size-4 text-muted-foreground" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </Card>
        </div>
      )}

      {/* ==================== TAB 2: MESSAGE TEMPLATES (SUPER ADMIN ONLY) ==================== */}
      {isSuperAdmin && activeTab === "templates" && (
        <div className="space-y-5">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="border-border p-4">
              <div className="text-xs font-semibold text-muted-foreground uppercase">Total Templates</div>
              <div className="text-3xl font-bold mt-1">{templateCounts.total}</div>
            </Card>
            <Card className="border-border p-4 bg-emerald-500/5">
              <div className="text-xs font-semibold text-emerald-700 uppercase">Approved</div>
              <div className="text-3xl font-bold text-emerald-700 mt-1">{templateCounts.approved}</div>
            </Card>
            <Card className="border-border p-4 bg-amber-500/5">
              <div className="text-xs font-semibold text-amber-700 uppercase">In Review</div>
              <div className="text-3xl font-bold text-amber-700 mt-1">{templateCounts.pending}</div>
            </Card>
            <Card className="border-border p-4 bg-rose-500/5">
              <div className="text-xs font-semibold text-rose-700 uppercase">Rejected</div>
              <div className="text-3xl font-bold text-rose-700 mt-1">{templateCounts.rejected}</div>
            </Card>
          </div>

          {/* Filters & Actions */}
          <Card className="border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
                <div className="relative flex-1 min-w-[200px] max-w-xs">
                  <Search className="size-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    placeholder="Search template name or body..."
                    value={tplSearch}
                    onChange={(e) => setTplSearch(e.target.value)}
                    className="pl-8.5 h-9 text-xs"
                  />
                </div>
                <Select value={tplStatusFilter} onValueChange={setTplStatusFilter}>
                  <SelectTrigger className="w-32 h-9 text-xs">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="approved">Approved</SelectItem>
                    <SelectItem value="pending">In Review</SelectItem>
                    <SelectItem value="rejected">Rejected</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={tplCategoryFilter} onValueChange={setTplCategoryFilter}>
                  <SelectTrigger className="w-32 h-9 text-xs">
                    <SelectValue placeholder="Category" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Categories</SelectItem>
                    <SelectItem value="utility">Utility</SelectItem>
                    <SelectItem value="marketing">Marketing</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleSyncWithMeta}
                  disabled={isSyncingTemplates}
                  className="h-9 text-xs gap-1.5"
                >
                  <RefreshCw className={`size-3.5 ${isSyncingTemplates ? "animate-spin" : ""}`} />
                  Sync with Meta
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleOpenCreateTemplate}
                  className="h-9 text-xs gap-1.5"
                >
                  <Plus className="size-3.5" />
                  Add Template
                </Button>
              </div>
            </div>
          </Card>

          {/* Templates Table */}
          <Card className="border-border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 text-xs uppercase tracking-wide">
                  <TableHead>Template</TableHead>
                  <TableHead className="w-32">Category</TableHead>
                  <TableHead className="w-24">Language</TableHead>
                  <TableHead className="w-32">Status</TableHead>
                  <TableHead className="w-40 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {templatesLoading ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-24 text-center text-sm text-muted-foreground">
                      <Loader2 className="size-4 animate-spin inline mr-2" />
                      Loading templates from ITPL Connect...
                    </TableCell>
                  </TableRow>
                ) : filteredTemplates.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-24 text-center text-sm text-muted-foreground">
                      No templates found. Click &quot;Add Template&quot; or &quot;Sync with Meta&quot;.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredTemplates.map((tpl) => (
                    <TableRow key={tpl._id || tpl.id || tpl.name} className="text-sm">
                      <TableCell>
                        <div className="font-bold text-foreground text-sm">{tpl.name}</div>
                        <div className="text-xs text-muted-foreground truncate max-w-lg mt-0.5">
                          {tpl.body || "—"}
                        </div>
                        {tpl.rejection_reason && (
                          <div className="text-xs text-destructive mt-0.5">
                            Reason: {tpl.rejection_reason}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-xs">
                          {toTitleCase(tpl.category || "utility")}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {tpl.language || "en"}
                      </TableCell>
                      <TableCell>{getTemplateStatusBadge(tpl.status)}</TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setViewingTemplate(tpl)}
                            title="View template"
                          >
                            <Eye className="size-4 text-muted-foreground" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleOpenEditTemplate(tpl)}
                            title="Edit template"
                          >
                            <Edit2 className="size-4 text-muted-foreground" />
                          </Button>
                          {String(tpl.status || "").toLowerCase() !== "approved" && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleResubmitTemplate(tpl)}
                              title="Submit to Meta for review"
                            >
                              <UploadCloud className="size-4 text-primary" />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeleteTemplateTarget(tpl)}
                            title="Delete template"
                          >
                            <Trash2 className="size-4 text-destructive" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </Card>
        </div>
      )}

      {/* ==================== CREATE / EDIT TEMPLATE MODAL ==================== */}
      <Dialog open={isTemplateModalOpen} onOpenChange={(open) => !open && setIsTemplateModalOpen(false)}>
        <DialogContent className="w-[95vw] max-w-5xl sm:max-w-5xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {editingTemplate ? `Edit Template: ${editingTemplate.name}` : "Create WhatsApp Template"}
            </DialogTitle>
            <DialogDescription>
              Saved & submitted to Meta for approval. Body variables use {`{{1}}`}, {`{{2}}`}.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 py-2">
            <div className="md:col-span-7 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="space-y-1 sm:col-span-1">
                  <Label className="text-xs font-semibold">Template Name *</Label>
                  <Input
                    placeholder="e.g. weekend_offer"
                    disabled={Boolean(editingTemplate)}
                    value={templateForm.name}
                    onChange={(e) =>
                      setTemplateForm({ ...templateForm, name: formatTemplateName(e.target.value) })
                    }
                    className="h-9 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Category</Label>
                  <Select
                    disabled={Boolean(editingTemplate)}
                    value={templateForm.category}
                    onValueChange={(val) => setTemplateForm({ ...templateForm, category: val })}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="utility">Utility</SelectItem>
                      <SelectItem value="marketing">Marketing</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Language</Label>
                  <Select
                    disabled={Boolean(editingTemplate)}
                    value={templateForm.language}
                    onValueChange={(val) => setTemplateForm({ ...templateForm, language: val })}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="en">English (en)</SelectItem>
                      <SelectItem value="en_US">English US (en_US)</SelectItem>
                      <SelectItem value="hi">Hindi (hi)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Header */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Header (Optional)</Label>
                <div className="flex flex-wrap gap-1.5">
                  {["none", "text", "image", "video", "document"].map((ht) => (
                    <button
                      key={ht}
                      type="button"
                      onClick={() => setTemplateForm({ ...templateForm, headerType: ht })}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                        templateForm.headerType === ht
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-card text-muted-foreground border-border"
                      }`}
                    >
                      {toTitleCase(ht)}
                    </button>
                  ))}
                </div>
                {templateForm.headerType === "text" && (
                  <Input
                    placeholder="Header text (max 60 chars)"
                    maxLength={60}
                    value={templateForm.headerText}
                    onChange={(e) => setTemplateForm({ ...templateForm, headerText: e.target.value })}
                    className="h-9 text-xs mt-1.5"
                  />
                )}
                {["image", "video", "document"].includes(templateForm.headerType) && (
                  <Input
                    placeholder={`Public https sample ${templateForm.headerType} URL`}
                    value={templateForm.headerMediaUrl}
                    onChange={(e) => setTemplateForm({ ...templateForm, headerMediaUrl: e.target.value })}
                    className="h-9 text-xs mt-1.5"
                  />
                )}
              </div>

              {/* Body */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold">Body *</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddTemplateVariable}
                    className="h-6 text-[11px] px-2"
                  >
                    + Add Variable
                  </Button>
                </div>
                <textarea
                  rows={4}
                  maxLength={1024}
                  placeholder="Hi {{1}}, fresh homemade tiffins are ready in your society!"
                  value={templateForm.body}
                  onChange={(e) => setTemplateForm({ ...templateForm, body: e.target.value })}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
                {(() => {
                  const { errors: liveErrors, categoryWarning } = validateTemplateBeforeSubmit(templateForm);
                  if (!templateForm.body.trim()) return null;
                  return (
                    <div className="space-y-1.5">
                      {liveErrors.map((err, i) => (
                        <div key={i} className="text-[11px] text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-2.5 py-1.5">
                          {err}
                        </div>
                      ))}
                      {categoryWarning && (
                        <div className="text-[11px] text-amber-800 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                          {categoryWarning}
                        </div>
                      )}
                    </div>
                  );
                })()}
                <div className="rounded-xl bg-muted/50 border border-border p-2.5 text-[11px] text-muted-foreground space-y-1">
                  <div className="font-semibold text-foreground">Meta Template Rules:</div>
                  <ul className="list-disc pl-4 space-y-0.5">
                    <li>Use double braces sequentially: <code className="text-foreground">{`{{1}}`}</code>, <code className="text-foreground">{`{{2}}`}</code> (never <code className="text-foreground">{`{1}`}</code>).</li>
                    <li>Do not start or end the message directly with a variable — add text after the last <code className="text-foreground">{`{{n}}`}</code>.</li>
                    <li>Promotional offers/discounts/new chef announcements belong in <strong>Marketing</strong>, not <strong>Utility</strong>.</li>
                  </ul>
                </div>
              </div>

              {/* Footer */}
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Footer (Optional, max 60 chars)</Label>
                <Input
                  placeholder="e.g. Mother's Kitchen"
                  maxLength={60}
                  value={templateForm.footer}
                  onChange={(e) => setTemplateForm({ ...templateForm, footer: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>

              {/* Buttons */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold">Buttons (Optional)</Label>
                  <div className="flex gap-1">
                    <Button type="button" variant="outline" size="sm" className="h-6 text-[10px] px-2" onClick={() => handleAddButton("quick_reply")}>
                      + Quick Reply
                    </Button>
                    <Button type="button" variant="outline" size="sm" className="h-6 text-[10px] px-2" onClick={() => handleAddButton("url")}>
                      + URL
                    </Button>
                    <Button type="button" variant="outline" size="sm" className="h-6 text-[10px] px-2" onClick={() => handleAddButton("phone")}>
                      + Phone
                    </Button>
                  </div>
                </div>
                {templateForm.buttons.map((btn, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                    <Badge variant="outline" className="col-span-3 justify-center text-[10px] h-8">
                      {btn.type}
                    </Badge>
                    <Input
                      placeholder="Button text"
                      maxLength={25}
                      value={btn.text}
                      onChange={(e) => {
                        const next = [...templateForm.buttons];
                        next[idx] = { ...next[idx], text: e.target.value };
                        setTemplateForm({ ...templateForm, buttons: next });
                      }}
                      className="col-span-4 h-8 text-xs"
                    />
                    <Input
                      placeholder={btn.type === "url" ? "https://..." : btn.type === "phone" ? "+91..." : "Optional"}
                      value={btn.value || ""}
                      onChange={(e) => {
                        const next = [...templateForm.buttons];
                        next[idx] = { ...next[idx], value: e.target.value };
                        setTemplateForm({ ...templateForm, buttons: next });
                      }}
                      className="col-span-4 h-8 text-xs"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="col-span-1 h-8 w-8"
                      onClick={() =>
                        setTemplateForm({
                          ...templateForm,
                          buttons: templateForm.buttons.filter((_, i) => i !== idx),
                        })
                      }
                    >
                      <Trash2 className="size-3.5 text-destructive" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            {/* Live Phone Preview */}
            <div className="md:col-span-5">
              <div className="rounded-2xl bg-[#efeae2] p-4 border border-border h-full flex flex-col justify-between">
                <div>
                  <div className="text-[11px] font-bold text-emerald-800 mb-2">Live WhatsApp Preview</div>
                  <div className="bg-white rounded-xl p-3 shadow-xs space-y-1.5 text-xs text-slate-800">
                    {templateForm.headerType === "text" && templateForm.headerText && (
                      <div className="font-bold text-slate-900">{templateForm.headerText}</div>
                    )}
                    {["image", "video", "document"].includes(templateForm.headerType) && (
                      <div className="rounded-lg bg-slate-100 p-2 text-[11px] text-slate-500 text-center">
                        [{toTitleCase(templateForm.headerType)} Header]
                      </div>
                    )}
                    <div className="whitespace-pre-wrap leading-relaxed">
                      {templateForm.body || "Your message will appear here..."}
                    </div>
                    {templateForm.footer && (
                      <div className="text-[10px] text-slate-500 pt-1">{templateForm.footer}</div>
                    )}
                    {templateForm.buttons.length > 0 && (
                      <div className="pt-2 border-t space-y-1">
                        {templateForm.buttons.map((b, i) => (
                          <div
                            key={i}
                            className="text-center text-[11px] font-semibold text-sky-600 py-1 rounded bg-sky-50"
                          >
                            {b.text || `Button ${i + 1}`}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setIsTemplateModalOpen(false)}>
              Cancel
            </Button>
            {editingTemplate ? (
              <Button size="sm" onClick={() => handleSaveTemplate(true)} disabled={isSavingTemplate}>
                {isSavingTemplate ? "Saving..." : "Save & Submit to Meta"}
              </Button>
            ) : (
              <Button size="sm" onClick={() => handleSaveTemplate(true)} disabled={isSavingTemplate}>
                {isSavingTemplate ? "Submitting..." : "Create & Submit to Meta"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View Template Details Modal */}
      <Dialog open={Boolean(viewingTemplate)} onOpenChange={(open) => !open && setViewingTemplate(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">{viewingTemplate?.name}</DialogTitle>
            <DialogDescription>
              {toTitleCase(viewingTemplate?.category || "utility")} • {viewingTemplate?.language || "en"}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Status:</span>
              {getTemplateStatusBadge(viewingTemplate?.status)}
            </div>
            {viewingTemplate?.rejection_reason && (
              <div className="p-2.5 rounded-lg bg-destructive/10 text-destructive">
                <strong>Rejection Reason:</strong> {viewingTemplate.rejection_reason}
              </div>
            )}
            <div className="p-3 rounded-xl bg-muted border whitespace-pre-wrap leading-relaxed">
              {viewingTemplate?.body}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setViewingTemplate(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Document-Style Meta Template Rules & Guidelines Modal */}
      <Dialog open={isRulesModalOpen} onOpenChange={setIsRulesModalOpen}>
        <DialogContent className="w-[95vw] max-w-3xl sm:max-w-3xl max-h-[88vh] overflow-y-auto">
          <DialogHeader className="border-b pb-3">
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <BookOpen className="size-4.5 text-primary" />
              Meta WhatsApp Template Rules &amp; Guidelines
            </DialogTitle>
            <DialogDescription>
              Follow these rules before submitting templates so Meta approves them quickly without rejection.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs leading-relaxed">
            <div className="rounded-xl border border-border p-3.5 space-y-1.5 bg-card">
              <h4 className="font-bold text-foreground text-sm">1. Naming &amp; Character Limits</h4>
              <ul className="list-disc pl-5 space-y-1 text-muted-foreground">
                <li><strong>Template Name:</strong> Only lowercase letters, numbers, and underscores (<code className="text-foreground">order_confirmed_mk</code>). No spaces or capitals.</li>
                <li><strong>Header:</strong> Text up to <strong>60 characters</strong>, or Media (Image / Video / Document) via public <code className="text-foreground">https://</code> URL.</li>
                <li><strong>Body:</strong> Required, up to <strong>1,024 characters</strong>.</li>
                <li><strong>Footer:</strong> Optional, up to <strong>60 characters</strong> (no variables allowed).</li>
              </ul>
            </div>

            <div className="rounded-xl border border-border p-3.5 space-y-1.5 bg-card">
              <h4 className="font-bold text-foreground text-sm">2. Variable Rules ({`{{1}}`}, {`{{2}}`})</h4>
              <ul className="list-disc pl-5 space-y-1 text-muted-foreground">
                <li>Always use <strong>double curly braces</strong> (<code className="text-foreground">{`{{1}}`}</code>, <code className="text-foreground">{`{{2}}`}</code>) — single braces like <code className="text-destructive">{`{1}`}</code> are rejected (<code className="text-destructive">INVALID_FORMAT</code>).</li>
                <li>Variables must be <strong>sequential starting from {`{{1}}`}</strong>. Never skip <code className="text-foreground">{`{{1}}`}</code>.</li>
                <li><strong>Never start or end</strong> the body directly with a variable. Always include text before <code className="text-foreground">{`{{1}}`}</code> and after the last variable (e.g. <code className="text-foreground">...from {`{{2}}`} today.</code>).</li>
                <li>Keep enough surrounding text — messages made mostly of variables get rejected.</li>
              </ul>
            </div>

            <div className="rounded-xl border border-border p-3.5 space-y-1.5 bg-card">
              <h4 className="font-bold text-foreground text-sm">3. Utility vs Marketing Category</h4>
              <ul className="list-disc pl-5 space-y-1 text-muted-foreground">
                <li><strong>Utility:</strong> Strictly transactional/operational updates (order confirmation, delivery status, payment reminder). Avoid promotional words.</li>
                <li><strong>Marketing:</strong> Offers, discounts, new chef/menu announcements, festival promos, or re-engagement messages.</li>
              </ul>
            </div>

            <div className="rounded-xl border border-border p-3.5 space-y-1.5 bg-card">
              <h4 className="font-bold text-foreground text-sm">4. Buttons Limits</h4>
              <p className="text-muted-foreground">
                Up to <strong>10 buttons</strong> total per template: max <strong>3 Quick Replies</strong>, <strong>2 URL buttons</strong>, <strong>1 Phone button</strong>, and <strong>1 Copy Code</strong> button. Button text max <strong>25 characters</strong>.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-1">
                <div className="font-bold text-emerald-700">Utility Example</div>
                <p className="text-[11px] text-foreground whitespace-pre-wrap">
                  {`Hi {{1}}, your Mother's Kitchen order #{{2}} from {{3}} has been confirmed and is being freshly prepared. Thank you for ordering with us!`}
                </p>
              </div>
              <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 space-y-1">
                <div className="font-bold text-primary">Marketing Example</div>
                <p className="text-[11px] text-foreground whitespace-pre-wrap">
                  {`Hi {{1}}! Fresh homemade meals from {{2}} are now available in {{3}}. Order your tiffin today!`}
                </p>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setIsRulesModalOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Template Confirmation Dialog */}
      <Dialog open={Boolean(deleteTemplateTarget)} onOpenChange={(open) => !open && !isDeletingTemplate && setDeleteTemplateTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-destructive">
              <AlertTriangle className="size-5 shrink-0" />
              Delete WhatsApp Template
            </DialogTitle>
            <DialogDescription className="pt-1">
              Are you sure you want to permanently delete{" "}
              <span className="font-mono font-semibold text-foreground">{deleteTemplateTarget?.name}</span>{" "}
              from ITPL Connect and Meta? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              disabled={isDeletingTemplate}
              onClick={() => setDeleteTemplateTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={isDeletingTemplate}
              onClick={handleConfirmDeleteTemplate}
              className="gap-1.5"
            >
              {isDeletingTemplate ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  Deleting...
                </>
              ) : (
                <>
                  <Trash2 className="size-3.5" />
                  Delete Template
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View Campaign Details Modal */}
      <Dialog open={Boolean(viewingCampaign)} onOpenChange={(open) => !open && setViewingCampaign(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">Campaign Details</DialogTitle>
            <DialogDescription>
              {viewingCampaign?.templateName || viewingCampaign?.id} •{" "}
              {viewingCampaign?.sentOn || formatTimestamp(viewingCampaign?.createdAt)}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div className="flex justify-between border-b pb-2">
              <span className="text-muted-foreground">Target Society:</span>
              <span className="font-bold text-primary">{viewingCampaign?.targetSociety}</span>
            </div>
            <div className="flex justify-between border-b pb-2">
              <span className="text-muted-foreground">Delivered / Selected:</span>
              <span className="font-bold">
                {viewingCampaign?.sentCount ?? viewingCampaign?.customerCount ?? 0} /{" "}
                {viewingCampaign?.customerCount ?? 0} customers
              </span>
            </div>
            <div className="space-y-1">
              <span className="font-bold text-muted-foreground uppercase">Broadcast Message:</span>
              <p className="p-3 rounded-lg bg-muted border leading-relaxed">{viewingCampaign?.messageText}</p>
            </div>
            {viewingCampaign?.imageUrl && (
              <div className="space-y-1">
                <span className="font-bold text-muted-foreground uppercase">Attached Media:</span>
                <img
                  src={viewingCampaign?.imageUrl}
                  alt="Banner"
                  className="rounded-xl border max-h-48 w-full object-cover"
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setViewingCampaign(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Shell>
  );
}
