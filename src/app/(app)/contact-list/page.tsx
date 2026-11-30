'use client';

import { useEffect, useState } from 'react';
import { Contact, Truck, Users } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ContactList } from '@/components/contacts/contact-list';
import { SupplierList } from '@/components/contacts/supplier-list';
import { BulkUploadDialog } from '@/components/contacts/bulk-upload-dialog';
import { FeatureGuard } from '@/components/features/feature-guard';

export default function ContactListPage() {
  const [activeTab, setActiveTab] = useState<'customers' | 'suppliers'>('customers');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('tab') === 'suppliers') {
        setActiveTab('suppliers');
      }
    }
  }, []);

  return (
    <FeatureGuard featureKey="manageContacts">
      <div className="flex flex-col gap-5">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-2xl bg-gradient-to-tr from-indigo-600 to-purple-600 text-white shadow-md shrink-0">
                <Contact className="h-6 w-6" />
              </div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight">Contacts</h1>
            </div>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              Manage your Customer contact directory and Suppliers directory linked to Purchase Orders.
            </p>
          </div>
          {activeTab === 'customers' && <BulkUploadDialog />}
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as 'customers' | 'suppliers')}
          className="w-full space-y-4"
        >
          <div className="w-full overflow-x-auto pb-1">
            <TabsList className="grid grid-cols-2 w-full sm:w-auto sm:inline-grid h-auto p-1 rounded-2xl bg-muted/70">
              <TabsTrigger
                value="customers"
                className="min-h-[44px] rounded-xl px-5 text-xs sm:text-sm font-bold gap-2 data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm"
              >
                <Users className="h-4 w-4 shrink-0" />
                <span>Customers</span>
              </TabsTrigger>
              <TabsTrigger
                value="suppliers"
                className="min-h-[44px] rounded-xl px-5 text-xs sm:text-sm font-bold gap-2 data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm"
              >
                <Truck className="h-4 w-4 shrink-0" />
                <span>Suppliers</span>
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="customers" className="mt-0">
            <ContactList />
          </TabsContent>

          <TabsContent value="suppliers" className="mt-0">
            <SupplierList />
          </TabsContent>
        </Tabs>
      </div>
    </FeatureGuard>
  );
}
