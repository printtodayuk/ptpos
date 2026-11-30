import { FeatureGuard } from '@/components/features/feature-guard';
import { PurchaseOrdersClient } from '@/components/purchase-orders/purchase-orders-client';

export default function PurchaseOrdersPage() {
  return (
    <FeatureGuard featureKey="purchaseOrders">
      <PurchaseOrdersClient />
    </FeatureGuard>
  );
}
