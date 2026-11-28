import { FeatureGuard } from '@/components/features/feature-guard';
import { ExpensesClient } from '@/components/expenses/expenses-client';

export default function ExpensedPage() {
  return (
    <FeatureGuard featureKey="expenses">
      <ExpensesClient />
    </FeatureGuard>
  );
}
