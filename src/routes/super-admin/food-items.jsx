import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect, useMemo } from "react";
import { Shell } from "@/components/dashboard/Shell";
import {
  UtensilsCrossed,
  Plus,
  Search,
  Edit2,
  Trash2,
  Upload,
  Loader2,
  Image as ImageIcon,
  Sparkles,
  Eye,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Card } from "@/components/ui/card";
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
import { formatCurrency, toTitleCase } from "@/lib/utils";
import {
  CANONICAL_CATEGORIES,
  generateFoodItemId,
  subscribeToCategories,
  subscribeToPreloadedFoodItems,
  uploadFoodItemImage,
  createPreloadedFoodItem,
  updatePreloadedFoodItem,
  deletePreloadedFoodItem,
  seedTraditionalFoodItems,
  autoFillStudioImages,
} from "@/services/foodCatalogService";

export const Route = createFileRoute("/super-admin/food-items")({
  component: FoodItemsPage,
});

const INITIAL_ITEM_FORM = {
  categoryId: "cat_breakfast",
  name: "",
  description: "",
  defaultPrice: "",
  isVeg: true,
  imageUrl: "",
};

function FoodItemsPage() {
  const [categories, setCategories] = useState(CANONICAL_CATEGORIES);
  const [items, setItems] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState("all");

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [formData, setFormData] = useState({ ...INITIAL_ITEM_FORM });
  const [pendingImageFile, setPendingImageFile] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [isFillingImages, setIsFillingImages] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [previewImage, setPreviewImage] = useState(null);

  useEffect(() => {
    const unsubCats = subscribeToCategories((list) => setCategories(list));
    const unsubItems = subscribeToPreloadedFoodItems((list) => setItems(list));
    return () => {
      unsubCats();
      unsubItems();
    };
  }, []);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const categoryCounts = useMemo(() => {
    const counts = {};
    items.forEach((it) => {
      const cid = it.categoryId || "";
      if (cid) counts[cid] = (counts[cid] || 0) + 1;
    });
    return counts;
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items
      .filter((item) => {
        const matchesCat =
          selectedCategoryFilter === "all" || item.categoryId === selectedCategoryFilter;
        const matchesSearch =
          !q ||
          String(item.name || "").toLowerCase().includes(q) ||
          String(item.description || "").toLowerCase().includes(q);
        return matchesCat && matchesSearch;
      })
      .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  }, [items, selectedCategoryFilter, searchQuery]);

  const handleOpenAdd = () => {
    setEditingItem(null);
    setPendingImageFile(null);
    setFormData({
      ...INITIAL_ITEM_FORM,
      categoryId: selectedCategoryFilter !== "all" ? selectedCategoryFilter : "cat_breakfast",
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (item) => {
    setEditingItem(item);
    setPendingImageFile(null);
    setFormData({
      categoryId: item.categoryId || "cat_breakfast",
      name: toTitleCase(item.name || ""),
      description: item.description || "",
      defaultPrice: String(item.defaultPrice ?? item.price ?? ""),
      isVeg: item.isVeg !== false,
      imageUrl: item.imageUrl || "",
    });
    setIsModalOpen(true);
  };

  const handleImageSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPendingImageFile(file);
    setFormData((prev) => ({ ...prev, imageUrl: URL.createObjectURL(file) }));
  };

  const handleSaveItem = async (e) => {
    e.preventDefault();
    const name = toTitleCase(formData.name.trim());
    if (!name) {
      toast.error("Food item name is required.");
      return;
    }
    if (!formData.categoryId) {
      toast.error("Please select a category.");
      return;
    }
    if (!formData.imageUrl && !pendingImageFile) {
      toast.error("Please upload a food item image.");
      return;
    }

    setIsSaving(true);
    try {
      const itemId = editingItem?.id || generateFoodItemId(name);
      let finalImageUrl = formData.imageUrl;
      if (pendingImageFile) {
        finalImageUrl = await uploadFoodItemImage(pendingImageFile, itemId);
      }

      const payload = {
        id: itemId,
        categoryId: formData.categoryId,
        name,
        description: formData.description.trim(),
        defaultPrice: Number(formData.defaultPrice || 0),
        isVeg: Boolean(formData.isVeg),
        imageUrl: finalImageUrl,
      };

      if (editingItem) {
        await updatePreloadedFoodItem(editingItem.id, payload);
        toast.success(`"${name}" updated in food catalog.`);
      } else {
        await createPreloadedFoodItem(payload);
        toast.success(`"${name}" added to food catalog.`);
      }
      setIsModalOpen(false);
    } catch (err) {
      toast.error(err.message || "Failed to save food item.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deletePreloadedFoodItem(deleteTarget.id);
      toast.success(`"${deleteTarget.name}" deleted.`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err.message || "Failed to delete item.");
    }
  };

  const handleAutoFillImages = async () => {
    setIsFillingImages(true);
    try {
      const updated = await autoFillStudioImages(items);
      if (updated > 0) {
        toast.success(`Updated studio images for ${updated} dish(es)!`);
      } else {
        toast.info("All matching dishes already have images.");
      }
    } catch (err) {
      toast.error(err.message || "Failed to auto-fill images.");
    } finally {
      setIsFillingImages(false);
    }
  };

  const handleSeedTraditional = async () => {
    setIsSeeding(true);
    try {
      const added = await seedTraditionalFoodItems(items);
      if (added > 0) {
        toast.success(`Added ${added} traditional go-to food items! You can now upload images for them.`);
      } else {
        toast.info("All traditional go-to items are already added.");
      }
    } catch (err) {
      toast.error(err.message || "Failed to seed traditional items.");
    } finally {
      setIsSeeding(false);
    }
  };

  return (
    <Shell
      title="Global Food Items"
      subtitle="Manage preloaded master dishes across categories. Chefs can publish these directly in their app."
      requireSuperAdmin
    >
      <div className="space-y-5">
        <Card className="border-border p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  placeholder="Search dish name or description..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 h-9 text-sm"
                />
              </div>

              <Select value={selectedCategoryFilter} onValueChange={setSelectedCategoryFilter}>
                <SelectTrigger className="w-52 h-9 text-sm">
                  <SelectValue placeholder="All Categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Categories ({items.length})</SelectItem>
                  {categories.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id}>
                      {cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center gap-2">
              <Button size="sm" onClick={handleOpenAdd} className="h-9 gap-1.5">
                <Plus className="size-4" />
                Add Food Item
              </Button>
            </div>
          </div>

          {/* Clickable Category Pills */}
          <div className="flex flex-wrap gap-1.5 pt-3 mt-3 border-t border-border/60">
            <button
              type="button"
              onClick={() => setSelectedCategoryFilter("all")}
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition-all ${
                selectedCategoryFilter === "all"
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-card text-muted-foreground border-border hover:text-foreground"
              }`}
            >
              All ({items.length})
            </button>
            {categories.map((cat) => {
              const count = categoryCounts[cat.id] || 0;
              const isActive = selectedCategoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategoryFilter(cat.id)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold border transition-all ${
                    isActive
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-card text-muted-foreground border-border hover:text-foreground"
                  }`}
                >
                  {cat.name} ({count})
                </button>
              );
            })}
          </div>
        </Card>

        <Card className="border-border overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 text-xs uppercase tracking-wide">
                <TableHead>Dish</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Default Price</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredItems.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-24 text-center text-sm text-muted-foreground">
                    No food items found. Click &quot;Add Food Item&quot; to add a dish.
                  </TableCell>
                </TableRow>
              ) : (
                filteredItems.map((item) => (
                  <TableRow key={item.id} className="text-sm">
                    <TableCell>
                      <div className="flex items-center gap-3">
                        {item.imageUrl ? (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewImage({
                                url: item.imageUrl,
                                title: item.name,
                                subtitle: categoryMap.get(item.categoryId) || item.categoryId,
                              })
                            }
                            className="shrink-0 rounded-lg overflow-hidden border hover:ring-2 hover:ring-primary transition-all cursor-pointer"
                            title="View full image"
                          >
                            <img
                              src={item.imageUrl}
                              alt={item.name}
                              className="size-11 object-cover"
                            />
                          </button>
                        ) : (
                          <div className="size-11 rounded-lg bg-muted flex items-center justify-center border shrink-0">
                            <ImageIcon className="size-4 text-muted-foreground" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-bold text-foreground truncate">{item.name}</div>
                          <div className="text-xs text-muted-foreground truncate max-w-md">
                            {item.description || "—"}
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-xs">
                        {categoryMap.get(item.categoryId) || item.categoryId}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={item.isVeg !== false ? "success" : "destructive"}
                        className="text-xs"
                      >
                        {item.isVeg !== false ? "Veg" : "Non-Veg"}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-bold text-foreground">
                      {formatCurrency(item.defaultPrice ?? item.price ?? 0)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleOpenEdit(item)}
                          title="Edit dish"
                        >
                          <Edit2 className="size-4 text-muted-foreground" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteTarget(item)}
                          title="Delete dish"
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

      {/* Add / Edit Food Item Modal */}
      <Dialog open={isModalOpen} onOpenChange={(open) => !open && setIsModalOpen(false)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <UtensilsCrossed className="size-4.5 text-primary" />
              {editingItem ? `Edit Food Item: ${editingItem.name}` : "Add Global Food Item"}
            </DialogTitle>
            <DialogDescription>
              Saved as a preloaded dish in <code className="text-foreground">food_items</code> for all chefs.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveItem} className="space-y-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Category *</Label>
                <Select
                  value={formData.categoryId}
                  onValueChange={(val) => setFormData({ ...formData, categoryId: val })}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((cat) => (
                      <SelectItem key={cat.id} value={cat.id}>
                        {cat.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Default Price (₹)</Label>
                <Input
                  type="number"
                  min={0}
                  placeholder="e.g. 80"
                  value={formData.defaultPrice}
                  onChange={(e) => setFormData({ ...formData, defaultPrice: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Dish Name *</Label>
              <Input
                placeholder="e.g. Masala Dosa"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: toTitleCase(e.target.value) })}
                onBlur={() => setFormData((prev) => ({ ...prev, name: toTitleCase(prev.name.trim()) }))}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Description</Label>
              <Input
                placeholder="e.g. Crispy rice crepe stuffed with spiced potato masala."
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border p-3 bg-muted/30">
              <Label className="text-xs font-semibold">Vegetarian Dish (Veg)</Label>
              <Switch
                checked={Boolean(formData.isVeg)}
                onCheckedChange={(checked) => setFormData({ ...formData, isVeg: checked })}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Dish Image *</Label>
              <div className="flex flex-wrap items-center gap-3">
                {formData.imageUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewImage({
                        url: formData.imageUrl,
                        title: formData.name || "Dish Image",
                        subtitle: categoryMap.get(formData.categoryId) || formData.categoryId,
                      })
                    }
                    className="rounded-xl overflow-hidden border hover:ring-2 hover:ring-primary transition-all cursor-pointer shrink-0"
                    title="View full image"
                  >
                    <img
                      src={formData.imageUrl}
                      alt="Preview"
                      className="size-16 object-cover"
                    />
                  </button>
                )}
                <label className="cursor-pointer">
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleImageSelect}
                  />
                  <Button type="button" variant="outline" size="sm" className="gap-1.5 pointer-events-none">
                    <Upload className="size-4" />
                    {formData.imageUrl ? "Change Image" : "Upload Image"}
                  </Button>
                </label>
                {formData.imageUrl && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      setPreviewImage({
                        url: formData.imageUrl,
                        title: formData.name || "Dish Image",
                        subtitle: categoryMap.get(formData.categoryId) || formData.categoryId,
                      })
                    }
                    className="gap-1.5"
                  >
                    <Eye className="size-4 text-primary" />
                    Inspect Full Photo
                  </Button>
                )}
              </div>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)} disabled={isSaving}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving}>
                {isSaving ? (
                  <>
                    <Loader2 className="size-4 animate-spin mr-1.5" />
                    Saving...
                  </>
                ) : editingItem ? (
                  "Save Changes"
                ) : (
                  "Add Food Item"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Full Image Preview Dialog */}
      <Dialog open={Boolean(previewImage)} onOpenChange={(open) => !open && setPreviewImage(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">{previewImage?.title}</DialogTitle>
            <DialogDescription>{previewImage?.subtitle}</DialogDescription>
          </DialogHeader>
          <div className="rounded-xl overflow-hidden border bg-muted/30 flex items-center justify-center">
            {previewImage?.url && (
              <img
                src={previewImage.url}
                alt={previewImage.title}
                className="w-full max-h-[65vh] object-contain"
              />
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setPreviewImage(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-destructive">Delete Food Item</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete <strong>{deleteTarget?.name}</strong> from{" "}
              <code className="text-foreground">food_items</code>?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={handleConfirmDelete}>
              Delete Item
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Shell>
  );
}
