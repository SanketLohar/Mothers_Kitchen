import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { Shell } from "@/components/dashboard/Shell";
import {
  Truck,
  Ticket,
  Plus,
  Edit2,
  Trash2,
  Save,
  Loader2,
  IndianRupee,
  Calendar,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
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
  subscribeToDeliveryConfig,
  updateSingleDeliveryCharge,
  saveDeliveryPasses,
} from "@/services/deliveryConfigService";

export const Route = createFileRoute("/super-admin/delivery-passes")({
  component: DeliveryPassesPage,
});

const INITIAL_PASS_FORM = {
  name: "",
  days: "",
  price: "",
  isActive: true,
};

function DeliveryPassesPage() {
  const [singleChargeInput, setSingleChargeInput] = useState("0");
  const [passes, setPasses] = useState([]);
  const [isSavingCharge, setIsSavingCharge] = useState(false);

  const [isPassModalOpen, setIsPassModalOpen] = useState(false);
  const [editingPass, setEditingPass] = useState(null);
  const [passForm, setPassForm] = useState({ ...INITIAL_PASS_FORM });
  const [isSavingPass, setIsSavingPass] = useState(false);
  const [deletePassTarget, setDeletePassTarget] = useState(null);

  useEffect(() => {
    const unsub = subscribeToDeliveryConfig((cfg) => {
      setSingleChargeInput(String(cfg.singleDeliveryCharge ?? 0));
      setPasses(Array.isArray(cfg.passes) ? cfg.passes : []);
    });
    return () => unsub();
  }, []);

  const handleSaveSingleCharge = async (e) => {
    e.preventDefault();
    const numeric = Number(singleChargeInput);
    if (singleChargeInput === "" || Number.isNaN(numeric) || numeric < 0) {
      toast.error("Enter a valid non-negative delivery charge.");
      return;
    }

    setIsSavingCharge(true);
    try {
      await updateSingleDeliveryCharge(numeric);
      toast.success(`Single delivery charge updated to ${formatCurrency(numeric)}.`);
    } catch (err) {
      toast.error(err.message || "Failed to update delivery charge.");
    } finally {
      setIsSavingCharge(false);
    }
  };

  const handleOpenAddPass = () => {
    setEditingPass(null);
    setPassForm({ ...INITIAL_PASS_FORM });
    setIsPassModalOpen(true);
  };

  const handleOpenEditPass = (pass) => {
    setEditingPass(pass);
    setPassForm({
      name: pass.name || "",
      days: String(pass.days ?? ""),
      price: String(pass.price ?? ""),
      isActive: pass.isActive !== false,
    });
    setIsPassModalOpen(true);
  };

  const handleSavePass = async (e) => {
    e.preventDefault();
    const name = toTitleCase(passForm.name.trim());
    const days = parseInt(passForm.days, 10);
    const price = Number(passForm.price);

    if (!name) {
      toast.error("Pass name is required.");
      return;
    }
    if (!Number.isInteger(days) || days < 1) {
      toast.error("Validity days must be at least 1.");
      return;
    }
    if (passForm.price === "" || Number.isNaN(price) || price < 0) {
      toast.error("Enter a valid pass price.");
      return;
    }

    setIsSavingPass(true);
    try {
      let updatedPasses;
      if (editingPass) {
        updatedPasses = passes.map((p) =>
          p.id === editingPass.id
            ? { ...p, name, days, price, isActive: Boolean(passForm.isActive) }
            : p
        );
      } else {
        const newPass = {
          id: `pass_${days}d_${Date.now()}`,
          name,
          days,
          price,
          isActive: Boolean(passForm.isActive),
        };
        updatedPasses = [...passes, newPass];
      }

      await saveDeliveryPasses(updatedPasses);
      toast.success(editingPass ? `Pass "${name}" updated.` : `Pass "${name}" added.`);
      setIsPassModalOpen(false);
    } catch (err) {
      toast.error(err.message || "Failed to save delivery pass.");
    } finally {
      setIsSavingPass(false);
    }
  };

  const handleTogglePassActive = async (pass) => {
    const updatedPasses = passes.map((p) =>
      p.id === pass.id ? { ...p, isActive: !(p.isActive !== false) } : p
    );
    try {
      await saveDeliveryPasses(updatedPasses);
      toast.success(
        `"${pass.name}" ${pass.isActive !== false ? "disabled" : "enabled"}.`
      );
    } catch (err) {
      toast.error(err.message || "Failed to update pass status.");
    }
  };

  const handleConfirmDeletePass = async () => {
    if (!deletePassTarget) return;
    const updatedPasses = passes.filter((p) => p.id !== deletePassTarget.id);
    try {
      await saveDeliveryPasses(updatedPasses);
      toast.success(`Pass "${deletePassTarget.name}" deleted.`);
      setDeletePassTarget(null);
    } catch (err) {
      toast.error(err.message || "Failed to delete pass.");
    }
  };

  return (
    <Shell
      title="Delivery & Passes"
      subtitle="Configure single-order delivery charges and dynamic customer delivery passes."
      requireSuperAdmin
    >
      <div className="space-y-6">
        {/* 1. Single Delivery Charge */}
        <Card className="border-border">
          <CardHeader className="pb-3 border-b border-border/70">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <Truck className="size-4.5 text-primary" />
              Single Delivery Charge
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4">
            <form
              onSubmit={handleSaveSingleCharge}
              className="flex flex-col sm:flex-row sm:items-end gap-3 max-w-md"
            >
              <div className="flex-1 space-y-1.5">
                <Label htmlFor="singleDeliveryCharge" className="text-xs font-semibold">
                  Price for One Delivery (₹) *
                </Label>
                <div className="relative">
                  <IndianRupee className="size-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    id="singleDeliveryCharge"
                    type="number"
                    min={0}
                    step="1"
                    value={singleChargeInput}
                    onChange={(e) => setSingleChargeInput(e.target.value)}
                    placeholder="e.g. 25"
                    className="pl-8 h-10 text-sm font-semibold"
                  />
                </div>
              </div>
              <Button
                type="submit"
                disabled={isSavingCharge}
                className="h-10 gap-1.5"
              >
                {isSavingCharge ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="size-4" />
                    Save Charge
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* 2. Delivery Passes */}
        <Card className="border-border overflow-hidden">
          <CardHeader className="pb-3 border-b border-border/70 flex flex-row items-center justify-between gap-3">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <Ticket className="size-4.5 text-primary" />
              Delivery Passes
              <Badge variant="secondary" className="text-xs">
                {passes.length}
              </Badge>
            </CardTitle>
            <Button size="sm" onClick={handleOpenAddPass} className="h-9 gap-1.5">
              <Plus className="size-4" />
              Add Delivery Pass
            </Button>
          </CardHeader>

          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 text-xs uppercase tracking-wide">
                <TableHead>Pass Name</TableHead>
                <TableHead>Validity</TableHead>
                <TableHead>Price</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {passes.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-24 text-center text-sm text-muted-foreground">
                    No delivery passes configured yet. Click &quot;Add Delivery Pass&quot; to create one.
                  </TableCell>
                </TableRow>
              ) : (
                passes.map((pass) => {
                  const isActive = pass.isActive !== false;
                  return (
                    <TableRow key={pass.id} className="text-sm">
                      <TableCell className="font-bold text-foreground">{pass.name}</TableCell>
                      <TableCell>
                        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                          <Calendar className="size-3.5 text-primary" />
                          <span>{pass.days} {Number(pass.days) === 1 ? "Day" : "Days"}</span>
                        </div>
                      </TableCell>
                      <TableCell className="font-bold text-emerald-700">
                        {formatCurrency(pass.price || 0)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Switch
                            checked={isActive}
                            onCheckedChange={() => handleTogglePassActive(pass)}
                          />
                          <Badge variant={isActive ? "success" : "secondary"} className="text-xs">
                            {isActive ? "Active" : "Inactive"}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleOpenEditPass(pass)}
                            title="Edit pass"
                          >
                            <Edit2 className="size-4 text-muted-foreground" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeletePassTarget(pass)}
                            title="Delete pass"
                          >
                            <Trash2 className="size-4 text-destructive" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </Card>
      </div>

      {/* Add / Edit Pass Modal */}
      <Dialog open={isPassModalOpen} onOpenChange={(open) => !open && setIsPassModalOpen(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {editingPass ? "Edit Delivery Pass" : "Add Delivery Pass"}
            </DialogTitle>
            <DialogDescription>
              Set pass name, validity days, and price for customers.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSavePass} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="passName">Pass Name *</Label>
              <Input
                id="passName"
                placeholder="e.g. Monthly Delivery Pass"
                value={passForm.name}
                onChange={(e) => setPassForm({ ...passForm, name: toTitleCase(e.target.value) })}
                onBlur={() => setPassForm((prev) => ({ ...prev, name: toTitleCase(prev.name.trim()) }))}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="passDays">Days *</Label>
                <Input
                  id="passDays"
                  type="number"
                  min={1}
                  placeholder="e.g. 30"
                  value={passForm.days}
                  onChange={(e) => setPassForm({ ...passForm, days: e.target.value })}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="passPrice">Price (₹) *</Label>
                <Input
                  id="passPrice"
                  type="number"
                  min={0}
                  step="1"
                  placeholder="e.g. 299"
                  value={passForm.price}
                  onChange={(e) => setPassForm({ ...passForm, price: e.target.value })}
                  required
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border p-3 bg-muted/30">
              <Label htmlFor="passActive" className="text-xs font-semibold cursor-pointer">
                Active for Customers
              </Label>
              <Switch
                id="passActive"
                checked={Boolean(passForm.isActive)}
                onCheckedChange={(checked) => setPassForm({ ...passForm, isActive: checked })}
              />
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsPassModalOpen(false)}
                disabled={isSavingPass}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSavingPass}>
                {isSavingPass ? "Saving..." : editingPass ? "Save Changes" : "Add Pass"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Pass Confirmation */}
      <Dialog
        open={Boolean(deletePassTarget)}
        onOpenChange={(open) => !open && setDeletePassTarget(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-destructive">
              Delete Delivery Pass
            </DialogTitle>
            <DialogDescription>
              Are you sure you want to delete <strong>{deletePassTarget?.name}</strong>?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setDeletePassTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={handleConfirmDeletePass}>
              Delete Pass
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Shell>
  );
}
