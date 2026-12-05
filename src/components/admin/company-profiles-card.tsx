'use client';

import { useEffect, useState, useTransition } from 'react';
import { Building, Edit, Loader2, Plus, Trash2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { CompanyProfileForm } from '@/components/invoices/company-profile-form';
import { deleteCompanyProfile, getCompanyProfiles } from '@/lib/server-actions-invoices';
import { useToast } from '@/hooks/use-toast';
import type { CompanyProfile } from '@/lib/types';

export function CompanyProfilesCard() {
  const { toast } = useToast();
  const [profiles, setProfiles] = useState<CompanyProfile[]>([]);
  const [isLoading, startLoading] = useTransition();

  const [isProfileDialogOpen, setIsProfileDialogOpen] = useState(false);
  const [profileToEdit, setProfileToEdit] = useState<CompanyProfile | null>(null);
  const [profileToDelete, setProfileToDelete] = useState<CompanyProfile | null>(null);

  const fetchProfiles = () => {
    startLoading(async () => {
      const data = await getCompanyProfiles();
      setProfiles(data);
    });
  };

  useEffect(() => {
    fetchProfiles();
  }, []);

  const handleProfileSaved = () => {
    setIsProfileDialogOpen(false);
    setProfileToEdit(null);
    toast({ title: 'Success', description: 'Company profile saved.' });
    fetchProfiles();
  };

  const handleEditProfile = (profile: CompanyProfile) => {
    setProfileToEdit(profile);
    setIsProfileDialogOpen(true);
  };

  const handleDeleteProfile = async () => {
    if (!profileToDelete) return;
    const result = await deleteCompanyProfile(profileToDelete.id!);
    if (result.success) {
      toast({ title: 'Success', description: 'Company profile deleted.' });
      fetchProfiles();
    } else {
      toast({ variant: 'destructive', title: 'Error', description: result.message });
    }
    setProfileToDelete(null);
  };

  return (
    <>
      <Dialog open={isProfileDialogOpen} onOpenChange={setIsProfileDialogOpen}>
        <DialogContent className="max-w-3xl w-[96vw] max-h-[92dvh] p-0 flex flex-col overflow-hidden gap-0">
          <DialogHeader className="px-4 sm:px-6 py-4 border-b shrink-0">
            <DialogTitle>{profileToEdit ? 'Edit' : 'Add'} Company Profile</DialogTitle>
            <DialogDescription>
              Manage company tax details, bank transfer info, and Stripe online payments (Apple Pay, Google Pay, Card).
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4">
            <CompanyProfileForm
              companyProfile={profileToEdit}
              onSuccess={handleProfileSaved}
              onCancel={() => setIsProfileDialogOpen(false)}
            />
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!profileToDelete} onOpenChange={() => setProfileToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the <span className="font-bold">{profileToDelete?.name}</span> profile. Any
              existing invoices, quotations, or expenses referencing this profile will remain in the database.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteProfile}>Continue</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Card className="border-primary/20 overflow-hidden shadow-sm">
        <CardHeader className="bg-gradient-to-r from-primary/10 to-accent/10 flex flex-row items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Building className="h-5 w-5 text-primary" />
            <div>
              <CardTitle>Company Profiles</CardTitle>
              <CardDescription>
                Manage the companies you invoice, quote, and track expenses under.
              </CardDescription>
            </div>
          </div>
          <Button
            size="sm"
            onClick={() => {
              setProfileToEdit(null);
              setIsProfileDialogOpen(true);
            }}
          >
            <Plus className="mr-2 h-4 w-4" /> Add Profile
          </Button>
        </CardHeader>
        <CardContent className="pt-6">
          {isLoading ? (
            <div className="flex justify-center p-4">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : profiles.length === 0 ? (
            <div className="text-center text-muted-foreground py-6">
              No company profiles created yet.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-3">
              {profiles.map((profile) => (
                <Card key={profile.id} className="flex flex-col border-border/80">
                  <CardHeader className="flex-1 pb-3">
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Building className="h-4 w-4 text-indigo-600 shrink-0" />
                      <span className="truncate">{profile.name}</span>
                    </CardTitle>
                    {profile.invoicePrefix && (
                      <CardDescription className="text-xs font-mono">
                        Prefix: {profile.invoicePrefix}
                      </CardDescription>
                    )}
                    <div className="pt-2 flex flex-wrap gap-1.5">
                      {profile.vatNumber && (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-muted text-muted-foreground">
                          VAT: {profile.vatNumber}
                        </span>
                      )}
                      {profile.onlinePaymentsEnabled && profile.stripeConfigured ? (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                          Stripe {profile.stripeMode === 'test' ? 'Test' : 'Live'} Active ({profile.stripeEnvSlot || 'PT'})
                        </span>
                      ) : profile.onlinePaymentsEnabled ? (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                          Env Key Missing ({profile.stripeEnvSlot || 'PT'})
                        </span>
                      ) : (
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-amber-50 text-amber-700">
                          Online Pay Off
                        </span>
                      )}
                    </div>
                  </CardHeader>
                  <CardFooter className="bg-muted/40 p-2 flex justify-end gap-1.5 border-t">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleEditProfile(profile)}
                      title="Edit profile"
                    >
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setProfileToDelete(profile)}
                      title="Delete profile"
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </CardFooter>
                </Card>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}
