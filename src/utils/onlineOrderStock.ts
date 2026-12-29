import { BusinessProfile, ItemRecord, OnlineStoreOrder } from '../types';

/**
 * Applies a stock deduction ('deduct' => -) or restoration ('restore' => +)
 * for all physical product items inside an online order.
 * Service items are skipped. Godown stock is adjusted on the item's default location
 * when godownStock tracking is present.
 */
export function applyOnlineOrderStockDelta(
  items: ItemRecord[],
  order: Pick<OnlineStoreOrder, 'items'>,
  direction: 'deduct' | 'restore'
): ItemRecord[] {
  if (!order.items || order.items.length === 0) return items;
  const sign = direction === 'deduct' ? -1 : 1;

  const qtyByItemId = new Map<string, number>();
  for (const line of order.items) {
    const qty = Math.max(0, Number(line.qty) || 0);
    if (!line.itemId || qty <= 0) continue;
    qtyByItemId.set(line.itemId, (qtyByItemId.get(line.itemId) || 0) + qty);
  }
  if (qtyByItemId.size === 0) return items;

  return items.map((item) => {
    if (item.type === 'service') return item;
    const matchedQty = qtyByItemId.get(item.id) || 0;
    if (matchedQty <= 0) return item;

    const delta = sign * matchedQty;
    const nextStock = Number(((Number(item.stock) || 0) + delta).toFixed(4));

    let nextGodownStock = item.godownStock;
    if (item.godownStock && Object.keys(item.godownStock).length > 0) {
      const gKey = item.location?.trim() || Object.keys(item.godownStock)[0] || 'Main Godown';
      const prevQty = Number(item.godownStock[gKey]) || 0;
      nextGodownStock = {
        ...item.godownStock,
        [gKey]: Number((prevQty + delta).toFixed(4)),
      };
    }

    return {
      ...item,
      stock: nextStock,
      storeInStock: nextStock > 0,
      storeInStockManual: false,
      ...(nextGodownStock ? { godownStock: nextGodownStock } : {}),
    };
  });
}

/**
 * Merges cloud online orders into a business profile and automatically keeps stock in sync:
 * - Newly arriving Active (Open) / Delivered orders deduct stock (-) once (stockDeducted = true).
 * - Orders that transition to Cancelled (while stockDeducted and not converted to a Sale Invoice)
 *   restore stock (+) once (stockDeducted = false).
 * - Orders that reopen from Cancelled back to Open/Delivered (and not converted) deduct stock (-) again.
 */
export function mergeCloudOrdersWithStockSync(
  b: BusinessProfile,
  cloudOrders: OnlineStoreOrder[]
): { nextBiz: BusinessProfile; changed: boolean; stockChanged: boolean } {
  if (cloudOrders.length === 0) {
    return { nextBiz: b, changed: false, stockChanged: false };
  }

  const existing = b.onlineOrders || [];
  const byId = new Map<string, OnlineStoreOrder>();
  for (const o of existing) byId.set(o.id, o);

  let nextItems = b.items;
  let changed = false;
  let stockChanged = false;
  const prepended: OnlineStoreOrder[] = [];

  for (const co of cloudOrders) {
    const prev = byId.get(co.id);
    if (!prev) {
      let nextOrder: OnlineStoreOrder = { ...co };
      if (!nextOrder.convertedToSale && nextOrder.status !== 'Cancelled') {
        const deducted = applyOnlineOrderStockDelta(nextItems, nextOrder, 'deduct');
        if (deducted !== nextItems) {
          nextItems = deducted;
          stockChanged = true;
        }
        nextOrder = { ...nextOrder, stockDeducted: true };
      } else {
        nextOrder = { ...nextOrder, stockDeducted: false };
      }
      prepended.push(nextOrder);
      byId.set(co.id, nextOrder);
      changed = true;
      continue;
    }

    const fieldChanged =
      prev.status !== co.status ||
      prev.otherCharges !== co.otherCharges ||
      prev.discount !== co.discount ||
      prev.total !== co.total ||
      prev.totalWeightKg !== co.totalWeightKg ||
      Boolean(prev.weightEdited) !== Boolean(co.weightEdited) ||
      Boolean(prev.deliveryChargeEdited) !== Boolean(co.deliveryChargeEdited) ||
      (prev.couponCode || '') !== (co.couponCode || '') ||
      Boolean(prev.convertedToSale) !== Boolean(co.convertedToSale) ||
      (prev.convertedInvNo || '') !== (co.convertedInvNo || '') ||
      (prev.paymentSlip || '') !== (co.paymentSlip || '') ||
      (prev.paymentRef || '') !== (co.paymentRef || '');

    if (!fieldChanged) continue;

    // Respect newer updatedAt if both sides carry timestamps
    const prevTs = Number(prev.updatedAt) || 0;
    const coTs = Number(co.updatedAt) || 0;
    if (prevTs > 0 && coTs > 0 && prevTs > coTs) {
      continue;
    }

    let mergedOrder: OnlineStoreOrder = {
      ...prev,
      ...co,
      stockDeducted: prev.stockDeducted,
    };

    if (mergedOrder.status === 'Cancelled' && prev.stockDeducted && !prev.convertedToSale) {
      nextItems = applyOnlineOrderStockDelta(nextItems, mergedOrder, 'restore');
      mergedOrder = { ...mergedOrder, stockDeducted: false };
      stockChanged = true;
    } else if (
      prev.status === 'Cancelled' &&
      (mergedOrder.status === 'Open' || mergedOrder.status === 'Delivered') &&
      !prev.stockDeducted &&
      !mergedOrder.convertedToSale
    ) {
      nextItems = applyOnlineOrderStockDelta(nextItems, mergedOrder, 'deduct');
      mergedOrder = { ...mergedOrder, stockDeducted: true };
      stockChanged = true;
    }

    byId.set(co.id, mergedOrder);
    changed = true;
  }

  if (!changed) {
    return { nextBiz: b, changed: false, stockChanged: false };
  }

  const updatedExisting = existing.map((o) => byId.get(o.id) || o);
  return {
    nextBiz: {
      ...b,
      items: nextItems,
      onlineOrders: [...prepended, ...updatedExisting],
    },
    changed: true,
    stockChanged,
  };
}
