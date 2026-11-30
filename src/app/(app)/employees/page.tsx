import { FeatureGuard } from '@/components/features/feature-guard';
import { EmployeesClient } from '@/components/employees/employees-client';

export default function EmployeesPage() {
  return (
    <FeatureGuard featureKey="employees">
      <EmployeesClient />
    </FeatureGuard>
  );
}
