import { formatCurrency, nowTimeStr, todayStr, uid } from '../data/store';
import {
  BusinessProfile,
  ItemRecord,
  OnlineStoreFollower,
  OnlineStoreNotification,
} from '../types';
import {
  buildLiveStoreUrl,
  publishSingleNotificationToCloud,
  sanitizeStoreSlug,
} from '../services/publicStoreService';
import { fetchWaStatus, sendWaTextViaBackend } from '../utils/whatsapp';

export function buildNewProductNotification(params: {
  biz: BusinessProfile;
  item: ItemRecord;
  storeSlug?: string;
}): OnlineStoreNotification {
  const { biz, item } = params;
  const storeName = biz.onlineStore?.storeName || biz.name;
  const slug = sanitizeStoreSlug(params.storeSlug || biz.onlineStore?.slug || biz.name);
  const storeUrl = buildLiveStoreUrl(slug);
  const price = typeof item.storePrice === 'number' ? item.storePrice : item.sellPrice;
  const isService = item.type === 'service';
  const catName =
    (isService && item.serviceGroup?.trim()) ||
    biz.categories.find((c) => c.id === item.categoryId)?.name ||
    (isService ? 'Business Service' : 'New Arrival');
  const activeFollowers = (biz.onlineFollowers || []).filter((f) => f.active !== false);

  return {
    id: `ntf_${uid()}`,
    type: 'new_product',
    productId: item.id,
    productName: item.name,
    productPrice: Math.max(0, Number(price) || 0),
    productImage: item.image || '',
    categoryName: catName,
    title: isService
      ? `New Service Available: ${item.name}`
      : `New Product Added: ${item.name}`,
    message: isService
      ? `${storeName} added "${item.name}" (${catName} · ${formatCurrency(biz.currency, price)} / ${item.unit || 'SRV'}). Book or order online: ${storeUrl}`
      : `${storeName} uploaded "${item.name}" (${formatCurrency(biz.currency, price)} / ${item.unit || 'PCS'}). Order online: ${storeUrl}`,
    sentAt: `${todayStr()} · ${nowTimeStr()}`,
    date: todayStr(),
    followerCount: activeFollowers.length,
    whatsappSentCount: 0,
  };
}

export async function dispatchNewProductAlert(params: {
  biz: BusinessProfile;
  notif: OnlineStoreNotification;
  storeSlug?: string;
  isOwnerCloudSynced?: boolean;
}): Promise<{
  publishedToCloud: boolean;
  whatsappSentCount: number;
  whatsappConnected: boolean;
}> {
  const { biz, notif, isOwnerCloudSynced } = params;
  const slug = sanitizeStoreSlug(params.storeSlug || biz.onlineStore?.slug || biz.name);

  let publishedToCloud = false;
  if (isOwnerCloudSynced) {
    try {
      await publishSingleNotificationToCloud(slug, notif);
      publishedToCloud = true;
    } catch {
      publishedToCloud = false;
    }
  }

  // Send WhatsApp alerts in background if WhatsApp Linked Device is connected
  let whatsappSentCount = 0;
  let whatsappConnected = false;
  const targets = (biz.onlineFollowers || []).filter(
    (f: OnlineStoreFollower) =>
      f.active !== false && f.notifyWhatsApp !== false && Boolean(f.phone?.trim())
  );

  if (targets.length > 0) {
    try {
      const waStatus = await fetchWaStatus(biz.id);
      if (waStatus?.status === 'connected') {
        whatsappConnected = true;
        for (const fol of targets.slice(0, 40)) {
          const res = await sendWaTextViaBackend({
            bizId: biz.id,
            phone: fol.phone,
            country: biz.country || 'Pakistan',
            text: `Hello ${fol.name},\n\n*${notif.title}*\n${notif.message}`,
          });
          if (res.ok) {
            whatsappSentCount += 1;
          }
        }
      }
    } catch {
      // Ignore if WhatsApp server unavailable
    }
  }

  return { publishedToCloud, whatsappSentCount, whatsappConnected };
}
