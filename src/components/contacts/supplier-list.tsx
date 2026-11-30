'use client';

import { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import {
  Check,
  Copy,
  Edit,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Truck,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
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
import { SimplePagination } from '@/components/ui/pagination';
import { useToast } from '@/hooks/use-toast';
import { useDebounce } from '@/hooks/use-debounce';
import { deleteSupplier, getSuppliers } from '@/lib/server-actions-suppliers';
import { SupplierFormDialog } from './supplier-form-dialog';
import type { Supplier } from '@/lib/types';

export function SupplierList() {
  const { toast } = useToast();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [isLoading, startLoading] = useTransition();
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearch = useDebounce(searchTerm, 250);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [supplierToEdit, setSupplierToEdit] = useState<Supplier | null>(null);
  const [supplierToDelete, setSupplierToDelete] = useState<Supplier | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(20);

  const fetchSuppliers = useCallback(() => {
    startLoading(async () => {
      const data = await getSuppliers();
      setSuppliers(data);
    });
  }, []);

  useEffect(() => {
    fetchSuppliers();
  }, [fetchSuppliers]);

  const filteredSuppliers = useMemo(() => {
    if (!debouncedSearch.trim()) return suppliers;
    const term = debouncedSearch.toLowerCase().trim();
    return suppliers.filter(
      (s) =>
        s.supplierName.toLowerCase().includes(term) ||
        (s.contactPerson || '').toLowerCase().includes(term) ||
        (s.phone || '').toLowerCase().includes(term) ||
        (s.email || '').toLowerCase().includes(term) ||
        (s.accountNumber || '').toLowerCase().includes(term) ||
        (s.vatNumber || '').toLowerCase().includes(term)
    );
  }, [suppliers, debouncedSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredSuppliers.length / rowsPerPage));
  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(1);
  }, [currentPage, totalPages]);

  const paginatedSuppliers = useMemo(() => {
    const start = (currentPage - 1) * rowsPerPage;
    return filteredSuppliers.slice(start, start + rowsPerPage);
  }, [filteredSuppliers, currentPage, rowsPerPage]);

  const handleCopy = (sup: Supplier) => {
    const text = [
      sup.supplierName,
      sup.contactPerson,
      sup.phone,
      sup.email,
      sup.address,
      sup.accountNumber ? `Acc: ${sup.accountNumber}` : '',
      sup.vatNumber ? `VAT: ${sup.vatNumber}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    navigator.clipboard.writeText(text);
    setCopiedId(sup.id || null);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const confirmDelete = async () => {
    if (!supplierToDelete?.id) return;
    setIsDeleting(true);
    const res = await deleteSupplier(supplierToDelete.id);
    setIsDeleting(false);

    if (res.success) {
      toast({ title: 'Supplier Deleted', description: res.message });
      setSupplierToDelete(null);
      fetchSuppliers();
    } else {
      toast({ variant: 'destructive', title: 'Error', description: res.message });
    }
  };

  return (
    <>
      <SupplierFormDialog
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setSupplierToEdit(null);
        }}
        supplierToEdit={supplierToEdit}
        onSaved={() => fetchSuppliers()}
      />

      <AlertDialog open={!!supplierToDelete} onOpenChange={() => setSupplierToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Supplier?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove <strong>{supplierToDelete?.supplierName}</strong> from your
              Suppliers directory. Existing Purchase Orders keep their recorded supplier name.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={isDeleting}
              className="bg-destructive hover:bg-destructive/90 text-white"
            >
              {isDeleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Card>
        <CardContent className="p-3.5 sm:p-4 space-y-4">
          {/* Toolbar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search supplier name, contact, phone, email, VAT..."
                className="pl-9 rounded-xl min-h-[44px] md:h-10"
              />
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={fetchSuppliers}
                disabled={isLoading}
                className="rounded-xl min-h-[44px] min-w-[44px] md:h-10 md:w-10 shrink-0"
                title="Refresh suppliers"
              >
                <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setSupplierToEdit(null);
                  setIsFormOpen(true);
                }}
                className="flex-1 sm:flex-none rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold min-h-[44px] md:h-10 px-4"
              >
                <Plus className="mr-2 h-4 w-4" />
                Add Supplier
              </Button>
            </div>
          </div>

          <div className="border rounded-xl overflow-hidden">
            {isLoading && suppliers.length === 0 ? (
              <div className="flex justify-center p-10">
                <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
              </div>
            ) : filteredSuppliers.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Truck className="h-8 w-8 mx-auto text-muted-foreground/60" />
                <p className="text-sm text-muted-foreground">
                  {debouncedSearch ? 'No suppliers match your search.' : 'No suppliers added yet.'}
                </p>
              </div>
            ) : (
              <>
                {/* Mobile Stacked Cards */}
                <div className="md:hidden p-3 space-y-3">
                  {paginatedSuppliers.map((sup) => (
                    <div
                      key={sup.id}
                      className="rounded-2xl border bg-background p-4 shadow-sm space-y-2.5 overflow-hidden"
                    >
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0">
                          <p className="font-bold text-sm text-foreground break-words">
                            {sup.supplierName}
                          </p>
                          {sup.contactPerson && (
                            <p className="text-xs text-muted-foreground">{sup.contactPerson}</p>
                          )}
                        </div>
                        {sup.accountNumber && (
                          <Badge variant="outline" className="font-mono text-[10px] shrink-0">
                            Acc: {sup.accountNumber}
                          </Badge>
                        )}
                      </div>

                      <div className="rounded-xl bg-muted/40 p-2.5 text-xs space-y-1">
                        {sup.phone && (
                          <div>
                            <span className="text-muted-foreground">Phone: </span>
                            <span className="font-semibold">{sup.phone}</span>
                          </div>
                        )}
                        {sup.email && (
                          <div className="break-all">
                            <span className="text-muted-foreground">Email: </span>
                            <span className="font-semibold">{sup.email}</span>
                          </div>
                        )}
                        {sup.address && (
                          <div className="break-words text-muted-foreground">{sup.address}</div>
                        )}
                        {sup.vatNumber && (
                          <div className="font-mono text-[11px] text-indigo-700 dark:text-indigo-300">
                            VAT: {sup.vatNumber}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => handleCopy(sup)}
                          className="min-h-[44px] rounded-xl text-xs px-3"
                        >
                          {copiedId === sup.id ? (
                            <Check className="mr-1.5 h-4 w-4 text-emerald-600" />
                          ) : (
                            <Copy className="mr-1.5 h-4 w-4" />
                          )}
                          Copy
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            setSupplierToEdit(sup);
                            setIsFormOpen(true);
                          }}
                          className="flex-1 min-h-[44px] rounded-xl text-xs font-semibold"
                        >
                          <Edit className="mr-1.5 h-4 w-4 text-amber-600" /> Edit
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          onClick={() => setSupplierToDelete(sup)}
                          className="min-h-[44px] min-w-[44px] rounded-xl text-destructive shrink-0"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-muted/20">
                      <TableRow>
                        <TableHead className="font-bold">Supplier Name</TableHead>
                        <TableHead className="font-bold">Contact Person</TableHead>
                        <TableHead className="font-bold">Phone &amp; Email</TableHead>
                        <TableHead className="font-bold">Account / VAT</TableHead>
                        <TableHead className="font-bold">Address</TableHead>
                        <TableHead className="text-right font-bold">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedSuppliers.map((sup) => (
                        <TableRow key={sup.id} className="hover:bg-muted/30">
                          <TableCell className="font-bold">
                            <div>{sup.supplierName}</div>
                            {sup.website && (
                              <div className="text-[11px] text-muted-foreground truncate max-w-[180px]">
                                {sup.website}
                              </div>
                            )}
                          </TableCell>
                          <TableCell>{sup.contactPerson || '—'}</TableCell>
                          <TableCell className="text-xs space-y-0.5">
                            {sup.phone && <div className="font-medium">{sup.phone}</div>}
                            {sup.email && (
                              <div className="text-muted-foreground">{sup.email}</div>
                            )}
                            {!sup.phone && !sup.email && '—'}
                          </TableCell>
                          <TableCell className="text-xs space-y-0.5">
                            {sup.accountNumber && (
                              <Badge variant="outline" className="font-mono text-[11px] block w-fit">
                                Acc: {sup.accountNumber}
                              </Badge>
                            )}
                            {sup.vatNumber && (
                              <div className="font-mono text-[11px] text-muted-foreground">
                                VAT: {sup.vatNumber}
                              </div>
                            )}
                            {!sup.accountNumber && !sup.vatNumber && '—'}
                          </TableCell>
                          <TableCell className="max-w-[220px] truncate text-xs text-muted-foreground">
                            {sup.address || '—'}
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                onClick={() => handleCopy(sup)}
                                title="Copy supplier details"
                              >
                                {copiedId === sup.id ? (
                                  <Check className="h-4 w-4 text-emerald-600" />
                                ) : (
                                  <Copy className="h-4 w-4" />
                                )}
                              </Button>
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                onClick={() => {
                                  setSupplierToEdit(sup);
                                  setIsFormOpen(true);
                                }}
                                title="Edit supplier"
                              >
                                <Edit className="h-4 w-4 text-amber-600" />
                              </Button>
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                onClick={() => setSupplierToDelete(sup)}
                                className="text-destructive"
                                title="Delete supplier"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                <SimplePagination
                  currentPage={currentPage}
                  totalPages={totalPages}
                  onPageChange={setCurrentPage}
                  rowsPerPage={rowsPerPage}
                  onRowsPerPageChange={setRowsPerPage}
                  rowsPerPageOptions={[20, 50, 100]}
                  className="px-4 py-3 border-t bg-muted/10"
                />
              </>
            )}
          </div>
        </CardContent>
      </Card>
    </>
  );
}
