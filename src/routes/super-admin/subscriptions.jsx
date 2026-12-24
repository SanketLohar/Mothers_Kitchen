import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect, useMemo } from "react";
import { Shell } from "@/components/dashboard/Shell";
import {
  CreditCard,
  Save,
  Loader2,
  Edit2,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  IndianRupee,
  Calendar,
  TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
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
import { getAcceptedOrderRevenue } from "@/lib/orderMetrics";
import { subscribeToChefs } from "@/services/chefService";
import { subscribeToOrders } from "@/services/orderService";
import {
  subscribeToSubscriptionConfig,
  updateSubscriptionConfig,
  subscribeToRestaurantSubscriptions,
  upsertRestaurantSubscription,
  renewRestaurantCycle,
} from "@/services/subscriptionService";

export const Route = createFileRoute("/super-admin/subscriptions")({
  component: RestaurantSubscriptionsPage,
});

function parseTimestamp(val) {
  if (!val) return null;
  if (typeof val.toDate === "function") return val.toDate();
  if (val.seconds) return new Date(val.seconds * 1000);
  const d = new Date(val);
  return isNaN(d.getTime()) ? null : d;
}

function formatDateTime(d) {
  if (!d) return "—";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function doesOrderBelongToRestaurant(order, restaurant) {
  const restId = String(restaurant.chefId || restaurant.id || "").toUpperCase();
  const restIdClean = restId.replace(/[^A-Z0-9_]/gi, "");
  const orderChefId = String(order.chefId || order.sellerId || order.vendorId || "").toUpperCase();
  if (orderChefId && (orderChefId === restId || orderChefId === restIdClean)) return true;

  const subOrders = order.subOrders || order.chefSubOrders || {};
  if (
    Object.keys(subOrders).some((k) => {
      const ku = k.toUpperCase();
      return ku === restId || ku === restIdClean;
    })
  ) {
    return true;
  }

  const items = Array.isArray(order.items) ? order.items : [];
  return items.some((it) => {
    const itId = String(it.chefId || "").toUpperCase();
    return itId === restId || itId === restIdClean;
  });
}

function RestaurantSubscriptionsPage() {
  const [config, setConfig] = useState({
    planName: "Standard Restaurant Plan",
    subscriptionPrice: 499,
    orderQuota: 30,
    commissionPercent: 10,
  });
  const [configForm, setConfigForm] = useState({
    planName: "Standard Restaurant Plan",
    subscriptionPrice: "499",
    orderQuota: "30",
    commissionPercent: "10",
  });
  const [isSavingConfig, setIsSavingConfig] = useState(false);

  const [restaurants, setRestaurants] = useState([]);
  const [subRecords, setSubRecords] = useState([]);
  const [orders, setOrders] = useState([]);

  const [editingRow, setEditingRow] = useState(null);
  const [editForm, setEditForm] = useState({
    subscriptionPrice: "",
    orderQuota: "",
    commissionPercent: "",
    cycleStartDate: "",
    cycleEndDate: "",
  });
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  useEffect(() => {
    const unsubCfg = subscribeToSubscriptionConfig((cfg) => {
      setConfig(cfg);
      setConfigForm({
        planName: cfg.planName || "Standard Restaurant Plan",
        subscriptionPrice: String(cfg.subscriptionPrice ?? 499),
        orderQuota: String(cfg.orderQuota ?? 30),
        commissionPercent: String(cfg.commissionPercent ?? 10),
      });
    });

    const unsubChefs = subscribeToChefs(
      (list) => {
        const onlyRestaurants = (list || []).filter(
          (u) => u.role === "chef" && u.chefType === "restaurant"
        );
        setRestaurants(onlyRestaurants);
      },
      undefined,
      { includeAllForSuperAdmin: true }
    );

    const unsubSubs = subscribeToRestaurantSubscriptions((list) => {
      setSubRecords(list || []);
    });

    const unsubOrders = subscribeToOrders((list) => {
      setOrders(list || []);
    });

    return () => {
      unsubCfg();
      unsubChefs();
      unsubSubs();
      unsubOrders();
    };
  }, []);

  const handleSaveGlobalConfig = async (e) => {
    e.preventDefault();
    setIsSavingConfig(true);
    try {
      await updateSubscriptionConfig(configForm);
      toast.success("Global restaurant subscription plan updated.");
    } catch (err) {
      toast.error(err.message || "Failed to update plan settings.");
    } finally {
      setIsSavingConfig(false);
    }
  };

  const restaurantRows = useMemo(() => {
    const subMap = new Map(subRecords.map((s) => [s.id, s]));

    return restaurants.map((rest) => {
      const sub = subMap.get(rest.id) || {};
      const planPrice = Number(sub.subscriptionPrice ?? config.subscriptionPrice ?? 499);
      const orderQuota = Number(sub.orderQuota ?? config.orderQuota ?? 30);
      const commissionPercent = Number(sub.commissionPercent ?? config.commissionPercent ?? 10);

      const cycleStartDate = sub.cycleStartDate || rest.subscriptionStartDate || "";
      const cycleEndDate = sub.cycleEndDate || rest.subscriptionEndDate || "";

      const cycleStart =
        parseTimestamp(sub.cycleStartAt) ||
        (cycleStartDate ? new Date(`${cycleStartDate}T00:00:00`) : null);
      const cycleEnd =
        parseTimestamp(sub.cycleEndAt) ||
        (cycleEndDate ? new Date(`${cycleEndDate}T23:59:59`) : null);

      const matchingOrders = orders
        .filter((o) => {
          if (!doesOrderBelongToRestaurant(o, rest)) return false;
          if (getAcceptedOrderRevenue(o) <= 0) return false;
          const od = parseTimestamp(o.createdAt || o.timestamp || o.date);
          if (!od) return true;
          if (cycleStart && od < cycleStart) return false;
          if (cycleEnd && od > cycleEnd) return false;
          return true;
        })
        .sort((a, b) => {
          const da = parseTimestamp(a.createdAt || a.timestamp || a.date)?.getTime() || 0;
          const db = parseTimestamp(b.createdAt || b.timestamp || b.date)?.getTime() || 0;
          return da - db;
        });

      const currentOrderCount = matchingOrders.length;
      const quotaExceeded = currentOrderCount > orderQuota;
      const crossingOrder = quotaExceeded ? matchingOrders[orderQuota] : null;
      const quotaExceededAt = crossingOrder
        ? parseTimestamp(crossingOrder.createdAt || crossingOrder.timestamp || crossingOrder.date)
        : null;

      const postQuotaOrders = quotaExceeded ? matchingOrders.slice(orderQuota) : [];
      const totalCommissionEarned = postQuotaOrders.reduce((sum, o) => {
        if (Number(o.platformCommissionAmount) > 0) {
          return sum + Number(o.platformCommissionAmount);
        }
        return sum + (getAcceptedOrderRevenue(o) * commissionPercent) / 100;
      }, 0);

      return {
        ...rest,
        planPrice,
        orderQuota,
        commissionPercent,
        cycleStartDate,
        cycleEndDate,
        currentOrderCount,
        quotaExceeded,
        quotaExceededAt,
        commissionOrdersCount: postQuotaOrders.length,
        totalCommissionEarned,
      };
    });
  }, [restaurants, subRecords, orders, config]);

  const handleOpenEdit = (row) => {
    setEditingRow(row);
    setEditForm({
      subscriptionPrice: String(row.planPrice),
      orderQuota: String(row.orderQuota),
      commissionPercent: String(row.commissionPercent),
      cycleStartDate: row.cycleStartDate || new Date().toISOString().slice(0, 10),
      cycleEndDate:
        row.cycleEndDate ||
        new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    });
  };

  const handleSaveRestaurantEdit = async (e) => {
    e.preventDefault();
    if (!editingRow) return;
    setIsSavingEdit(true);
    try {
      await upsertRestaurantSubscription(editingRow.id, {
        restaurantName: editingRow.fullName || editingRow.name,
        ...editForm,
      });
      toast.success(`Subscription updated for ${toTitleCase(editingRow.fullName)}.`);
      setEditingRow(null);
    } catch (err) {
      toast.error(err.message || "Failed to update restaurant subscription.");
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleRenewCycle = async (row) => {
    const today = new Date().toISOString().slice(0, 10);
    const next30 = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    try {
      await renewRestaurantCycle(row.id, {
        restaurantName: row.fullName || row.name,
        previousSummary: {
          cycleStartDate: row.cycleStartDate,
          cycleEndDate: row.cycleEndDate,
          orderCount: row.currentOrderCount,
          orderQuota: row.orderQuota,
          commissionPercent: row.commissionPercent,
          totalCommissionEarned: row.totalCommissionEarned,
          quotaExceededAt: row.quotaExceededAt || null,
        },
        subscriptionPrice: config.subscriptionPrice,
        orderQuota: config.orderQuota,
        commissionPercent: config.commissionPercent,
        cycleStartDate: today,
        cycleEndDate: next30,
      });
      toast.success(`New 30-day cycle started for ${toTitleCase(row.fullName)}.`);
    } catch (err) {
      toast.error(err.message || "Failed to renew cycle.");
    }
  };

  return (
    <Shell
      title="Restaurant Subscriptions"
      subtitle="Manage dynamic restaurant subscription plans, live order quotas, and post-quota platform commission."
      requireSuperAdmin
    >
      <div className="space-y-6">
        {/* Global Dynamic Plan Settings */}
        <Card className="border-border">
          <CardHeader className="pb-3 border-b border-border/70">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <CreditCard className="size-4.5 text-primary" />
              Global Restaurant Plan Settings
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4">
            <form onSubmit={handleSaveGlobalConfig} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Subscription Price (₹)</Label>
                <div className="relative">
                  <IndianRupee className="size-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    type="number"
                    min={0}
                    value={configForm.subscriptionPrice}
                    onChange={(e) => setConfigForm({ ...configForm, subscriptionPrice: e.target.value })}
                    className="pl-8 h-9 text-sm font-semibold"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Free Order Quota</Label>
                <Input
                  type="number"
                  min={0}
                  value={configForm.orderQuota}
                  onChange={(e) => setConfigForm({ ...configForm, orderQuota: e.target.value })}
                  className="h-9 text-sm font-semibold"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Commission After Quota (%)</Label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={configForm.commissionPercent}
                  onChange={(e) => setConfigForm({ ...configForm, commissionPercent: e.target.value })}
                  className="h-9 text-sm font-semibold"
                />
              </div>
              <Button type="submit" disabled={isSavingConfig} className="h-9 gap-1.5">
                {isSavingConfig ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                Save Plan Settings
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Live Restaurants Table */}
        <Card className="border-border overflow-hidden">
          <CardHeader className="pb-3 border-b border-border/70 flex flex-row items-center justify-between">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <TrendingUp className="size-4.5 text-primary" />
              Live Restaurant Order Quotas &amp; Commission
              <Badge variant="secondary" className="text-xs">{restaurantRows.length}</Badge>
            </CardTitle>
          </CardHeader>

          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 text-xs uppercase tracking-wide">
                <TableHead>Restaurant</TableHead>
                <TableHead>Cycle Dates</TableHead>
                <TableHead>Live Orders / Quota</TableHead>
                <TableHead>Status &amp; Crossed At</TableHead>
                <TableHead>Commission</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {restaurantRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-24 text-center text-sm text-muted-foreground">
                    No restaurants registered yet. Add one under User Management → Chef (Restaurant).
                  </TableCell>
                </TableRow>
              ) : (
                restaurantRows.map((row) => (
                  <TableRow key={row.id} className="text-sm">
                    <TableCell>
                      <div className="font-bold text-foreground">{toTitleCase(row.fullName || row.name)}</div>
                      <div className="text-xs text-muted-foreground">
                        Plan: {formatCurrency(row.planPrice)} • {row.orderQuota} orders
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      <div className="flex items-center gap-1">
                        <Calendar className="size-3.5 text-primary" />
                        <span>
                          {row.cycleStartDate || "—"} → {row.cycleEndDate || "—"}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="font-bold text-foreground">
                        {row.currentOrderCount} / {row.orderQuota}
                      </div>
                      <div className="w-28 h-1.5 rounded-full bg-muted overflow-hidden mt-1">
                        <div
                          className={`h-full ${row.quotaExceeded ? "bg-rose-600" : "bg-emerald-600"}`}
                          style={{
                            width: `${Math.min(100, row.orderQuota > 0 ? (row.currentOrderCount / row.orderQuota) * 100 : 100)}%`,
                          }}
                        />
                      </div>
                    </TableCell>
                    <TableCell>
                      {row.quotaExceeded ? (
                        <div className="space-y-0.5">
                          <Badge variant="destructive" className="text-xs gap-1">
                            <AlertTriangle className="size-3" />
                            Quota Exceeded ({row.commissionOrdersCount} extra)
                          </Badge>
                          <div className="text-[11px] text-muted-foreground">
                            Crossed: {formatDateTime(row.quotaExceededAt)}
                          </div>
                        </div>
                      ) : (
                        <Badge variant="success" className="text-xs gap-1">
                          <CheckCircle2 className="size-3" />
                          Within Quota
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="font-bold text-emerald-700">
                        {formatCurrency(row.totalCommissionEarned)}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {row.quotaExceeded ? `${row.commissionPercent}% active` : `0% (${row.commissionPercent}% after quota)`}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleOpenEdit(row)}
                          title="Edit restaurant plan & dates"
                        >
                          <Edit2 className="size-4 text-muted-foreground" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleRenewCycle(row)}
                          title="Archive & start new 30-day cycle"
                        >
                          <RefreshCw className="size-4 text-primary" />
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

      {/* Edit Per-Restaurant Plan Modal */}
      <Dialog open={Boolean(editingRow)} onOpenChange={(open) => !open && setEditingRow(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Edit Subscription: {toTitleCase(editingRow?.fullName || "")}
            </DialogTitle>
            <DialogDescription>
              Customize plan price, order quota, commission %, or cycle dates for this restaurant.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveRestaurantEdit} className="space-y-3 py-2">
            <div className="grid grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs">Price (₹)</Label>
                <Input
                  type="number"
                  min={0}
                  value={editForm.subscriptionPrice}
                  onChange={(e) => setEditForm({ ...editForm, subscriptionPrice: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Quota</Label>
                <Input
                  type="number"
                  min={0}
                  value={editForm.orderQuota}
                  onChange={(e) => setEditForm({ ...editForm, orderQuota: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Comm. (%)</Label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={editForm.commissionPercent}
                  onChange={(e) => setEditForm({ ...editForm, commissionPercent: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs">Start Date</Label>
                <Input
                  type="date"
                  value={editForm.cycleStartDate}
                  onChange={(e) => setEditForm({ ...editForm, cycleStartDate: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">End Date</Label>
                <Input
                  type="date"
                  value={editForm.cycleEndDate}
                  onChange={(e) => setEditForm({ ...editForm, cycleEndDate: e.target.value })}
                />
              </div>
            </div>
            <DialogFooter className="gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditingRow(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSavingEdit}>
                {isSavingEdit ? "Saving..." : "Save Changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Shell>
  );
}
