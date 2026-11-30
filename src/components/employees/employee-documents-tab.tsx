'use client';

import React, { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { enGB } from 'date-fns/locale';
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileCheck2,
  FileText,
  Loader2,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { useSession } from '@/components/auth/session-provider';
import { deleteEmployeeDocument, saveEmployeeDocument } from '@/lib/server-actions-employees';
import { ExpenseA4Preview } from '@/components/expenses/expense-a4-preview';
import type { EmployeeDocument, EmployeeProfile, HrDocumentType } from '@/lib/types';

type EmployeeDocumentsTabProps = {
  profile: EmployeeProfile;
  documents: EmployeeDocument[];
  isAdmin: boolean;
  showAllOperators: boolean;
  onUpdated: () => void;
};

const DOC_TYPE_LABELS: Record<HrDocumentType, string> = {
  starter_checklist: 'Starter Checklist',
  passport: 'Passport',
  work_permit: 'Work Permit / Visa',
  contract: 'Employment Contract',
  other: 'Other HR Document',
};

const REQUIRED_CHECKLIST_TYPES: HrDocumentType[] = [
  'starter_checklist',
  'passport',
  'work_permit',
];

export function EmployeeDocumentsTab({
  profile,
  documents,
  isAdmin,
  showAllOperators,
  onUpdated,
}: EmployeeDocumentsTabProps) {
  const { operator } = useSession();
  const { toast } = useToast();

  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [docType, setDocType] = useState<HrDocumentType>('starter_checklist');
  const [title, setTitle] = useState('');
  const [expiryDate, setExpiryDate] = useState<Date | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [notes, setNotes] = useState('');
  const [isUploading, setIsUploading] = useState(false);

  const [previewDoc, setPreviewDoc] = useState<EmployeeDocument | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const visibleDocs = useMemo(() => {
    if (showAllOperators && isAdmin) return documents;
    return documents.filter((d) => d.operatorId === profile.operatorId);
  }, [documents, profile.operatorId, showAllOperators, isAdmin]);

  const checklistStatus = useMemo(() => {
    const empDocs = documents.filter((d) => d.operatorId === profile.operatorId);
    return REQUIRED_CHECKLIST_TYPES.map((type) => {
      const match = empDocs.find((d) => d.docType === type);
      return {
        type,
        label: DOC_TYPE_LABELS[type],
        uploaded: Boolean(match),
        doc: match || null,
      };
    });
  }, [documents, profile.operatorId]);

  const canUpload = !showAllOperators && (isAdmin || profile.operatorId === operator);

  const openUploadForType = (type: HrDocumentType) => {
    if (!canUpload) return;
    setDocType(type);
    setTitle(`${DOC_TYPE_LABELS[type]} — ${profile.fullName || profile.operatorId}`);
    setExpiryDate(null);
    setSelectedFile(null);
    setNotes('');
    setIsUploadOpen(true);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canUpload) return;
    if (!selectedFile) {
      toast({
        variant: 'destructive',
        title: 'File Required',
        description: 'Please choose a PDF, JPG, JPEG, or PNG document.',
      });
      return;
    }

    setIsUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      fd.append('operatorId', profile.operatorId);

      const uploadRes = await fetch('/api/employees/upload', {
        method: 'POST',
        body: fd,
      });
      const uploadJson = await uploadRes.json();

      if (!uploadRes.ok || !uploadJson.success) {
        toast({
          variant: 'destructive',
          title: 'Upload Failed',
          description: uploadJson.message || 'Could not upload document.',
        });
        setIsUploading(false);
        return;
      }

      const saveRes = await saveEmployeeDocument({
        operatorId: profile.operatorId,
        docType,
        title: title.trim() || DOC_TYPE_LABELS[docType],
        expiryDate,
        fileUrl: uploadJson.url,
        fileKey: uploadJson.key,
        fileName: uploadJson.fileName,
        fileType: uploadJson.contentType,
        uploadedBy: operator || 'Admin',
        notes: notes.trim() || null,
      });

      if (!saveRes.success) {
        toast({
          variant: 'destructive',
          title: 'Save Failed',
          description: saveRes.message,
        });
        return;
      }

      toast({ title: 'Document Uploaded', description: saveRes.message });
      setIsUploadOpen(false);
      onUpdated();
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: error instanceof Error ? error.message : 'Unexpected upload error.',
      });
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteDoc = async (docItem: EmployeeDocument) => {
    if (!isAdmin || !docItem.id) return;
    setDeletingId(docItem.id);
    const res = await deleteEmployeeDocument(docItem.id);
    setDeletingId(null);

    if (res.success) {
      toast({ title: 'Document Deleted', description: res.message });
      onUpdated();
    } else {
      toast({ variant: 'destructive', title: 'Delete Failed', description: res.message });
    }
  };

  return (
    <div className="space-y-5">
      {/* Compliance Checklist Banner */}
      {!showAllOperators && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          {checklistStatus.map((item) => (
            <Card
              key={item.type}
              className={cn(
                'transition-colors',
                item.uploaded
                  ? 'border-emerald-300/80 bg-emerald-50/30 dark:bg-emerald-950/15'
                  : 'border-amber-300/80 bg-amber-50/30 dark:bg-amber-950/15'
              )}
            >
              <CardContent className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate">{item.label}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {item.uploaded ? 'On file & verified' : 'Not uploaded yet'}
                  </p>
                </div>
                {item.uploaded && item.doc ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setPreviewDoc(item.doc)}
                    className="min-h-[40px] rounded-xl border-emerald-300 text-emerald-700 font-semibold shrink-0"
                  >
                    <CheckCircle2 className="mr-1.5 h-4 w-4" /> View
                  </Button>
                ) : canUpload ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => openUploadForType(item.type)}
                    className="min-h-[40px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold shrink-0"
                  >
                    <Upload className="mr-1.5 h-4 w-4" /> Upload
                  </Button>
                ) : (
                  <Badge variant="outline" className="border-amber-300 text-amber-700 shrink-0">
                    Missing
                  </Badge>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Documents List */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base sm:text-lg">
              {showAllOperators && isAdmin ? 'All Employee Documents' : 'HR Documents Archive'}
            </CardTitle>
            <CardDescription className="text-xs">
              Starter Checklist, Passport, Work Permit / Visa, and Contracts stored securely in Amazon S3.
            </CardDescription>
          </div>
          {canUpload && (
            <Button
              type="button"
              onClick={() => openUploadForType('starter_checklist')}
              className="w-full sm:w-auto min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
            >
              <Plus className="mr-2 h-4 w-4" /> Upload HR Document
            </Button>
          )}
        </CardHeader>

        <CardContent className="p-0">
          {visibleDocs.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">
              No HR documents uploaded yet.
            </div>
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="md:hidden p-3 space-y-3">
                {visibleDocs.map((d) => (
                  <div key={d.id} className="rounded-2xl border bg-background p-4 space-y-3 shadow-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge variant="secondary" className="text-[11px]">
                            {DOC_TYPE_LABELS[d.docType]}
                          </Badge>
                          {showAllOperators && (
                            <span className="font-mono text-xs font-bold text-indigo-700">
                              {d.operatorId}
                            </span>
                          )}
                        </div>
                        <p className="font-bold text-sm mt-1 break-words">{d.title}</p>
                        <p className="text-xs text-muted-foreground truncate">{d.fileName}</p>
                        {d.expiryDate && (
                          <p className="text-xs text-amber-700 font-medium mt-0.5">
                            Expires: {format(new Date(d.expiryDate), 'dd/MM/yyyy')}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setPreviewDoc(d)}
                        className="flex-1 min-h-[44px] rounded-xl text-xs font-semibold"
                      >
                        <Eye className="mr-1.5 h-4 w-4 text-indigo-600" /> Preview Doc
                      </Button>
                      {isAdmin && (
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          disabled={deletingId === d.id}
                          onClick={() => handleDeleteDoc(d)}
                          className="min-h-[44px] min-w-[44px] rounded-xl text-destructive shrink-0"
                        >
                          {deletingId === d.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
                          )}
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <Table>
                  <TableHeader className="bg-muted/20">
                    <TableRow>
                      {showAllOperators && <TableHead>Employee</TableHead>}
                      <TableHead>Category</TableHead>
                      <TableHead>Title</TableHead>
                      <TableHead>File</TableHead>
                      <TableHead>Expiry</TableHead>
                      <TableHead>Uploaded</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visibleDocs.map((d) => (
                      <TableRow key={d.id}>
                        {showAllOperators && (
                          <TableCell className="font-mono font-bold text-xs">
                            {d.operatorId}
                          </TableCell>
                        )}
                        <TableCell>
                          <Badge variant="secondary">{DOC_TYPE_LABELS[d.docType]}</Badge>
                        </TableCell>
                        <TableCell className="font-semibold">{d.title}</TableCell>
                        <TableCell className="text-xs text-muted-foreground max-w-[180px] truncate">
                          {d.fileName}
                        </TableCell>
                        <TableCell className="text-xs whitespace-nowrap">
                          {d.expiryDate ? format(new Date(d.expiryDate), 'dd/MM/yyyy') : '—'}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                          {d.createdAt ? format(new Date(d.createdAt), 'dd/MM/yyyy') : '—'}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setPreviewDoc(d)}
                              className="h-8 rounded-lg text-xs"
                            >
                              <Eye className="mr-1 h-3.5 w-3.5 text-indigo-600" /> View
                            </Button>
                            {isAdmin && (
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                disabled={deletingId === d.id}
                                onClick={() => handleDeleteDoc(d)}
                                className="h-8 w-8 text-destructive"
                              >
                                {deletingId === d.id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Trash2 className="h-4 w-4" />
                                )}
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Upload Document Dialog */}
      <Dialog open={isUploadOpen} onOpenChange={setIsUploadOpen}>
        <DialogContent className="max-w-md w-[95vw] rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-bold">
              Upload HR Document — {profile.fullName || profile.operatorId}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleUploadSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Document Category
              </Label>
              <Select
                value={docType}
                onValueChange={(v) => {
                  const nextType = v as HrDocumentType;
                  setDocType(nextType);
                  setTitle(`${DOC_TYPE_LABELS[nextType]} — ${profile.fullName || profile.operatorId}`);
                }}
              >
                <SelectTrigger className="rounded-xl min-h-[44px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(DOC_TYPE_LABELS).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Document Title
              </Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="rounded-xl min-h-[44px]"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Expiry Date (Optional)
              </Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full justify-start rounded-xl min-h-[44px]"
                  >
                    <CalendarIcon className="mr-2 h-4 w-4 text-indigo-600" />
                    {expiryDate ? format(expiryDate, 'dd/MM/yyyy', { locale: enGB }) : 'No expiry date'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={expiryDate || undefined}
                    onSelect={(d) => setExpiryDate(d || null)}
                  />
                </PopoverContent>
              </Popover>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Attachment (PDF / JPG / PNG)
              </Label>
              <label
                htmlFor="hr-doc-upload"
                className="flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-indigo-300 bg-indigo-50/40 px-4 py-3 text-xs font-semibold text-indigo-700 cursor-pointer min-h-[48px]"
              >
                {selectedFile ? (
                  <>
                    <FileCheck2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span className="truncate">{selectedFile.name}</span>
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4 shrink-0" />
                    <span>Select PDF or JPG/PNG file</span>
                  </>
                )}
              </label>
              <input
                id="hr-doc-upload"
                type="file"
                accept="application/pdf,image/jpeg,image/jpg,image/png,.pdf,.jpg,.jpeg,.png"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                className="hidden"
              />
            </div>

            <div className="flex items-center gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsUploadOpen(false)}
                className="min-h-[44px] rounded-xl"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isUploading}
                className="flex-1 min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
              >
                {isUploading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Uploading...
                  </>
                ) : (
                  <>
                    <Upload className="mr-2 h-4 w-4" /> Save Document
                  </>
                )}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Preview Document Modal */}
      <Dialog open={!!previewDoc} onOpenChange={() => setPreviewDoc(null)}>
        <DialogContent className="max-w-4xl w-[96vw] h-[90dvh] p-0 flex flex-col overflow-hidden gap-0">
          <DialogHeader className="px-4 sm:px-6 py-3.5 border-b bg-background shrink-0 flex flex-row items-center justify-between">
            <div className="flex items-center gap-2 min-w-0 pr-8">
              <FileText className="h-5 w-5 text-indigo-600 shrink-0" />
              <DialogTitle className="text-base font-bold truncate">
                {previewDoc?.title}
              </DialogTitle>
            </div>
          </DialogHeader>
          <div className="flex-1 min-h-0 overflow-auto bg-slate-200/80 dark:bg-slate-900/70 p-3 sm:p-6">
            {previewDoc && (
              <ExpenseA4Preview
                previewUrl={previewDoc.fileUrl}
                fileName={previewDoc.fileName}
                fileType={previewDoc.fileType}
              />
            )}
          </div>
          {previewDoc && (
            <div className="px-4 py-3 border-t bg-background flex justify-end shrink-0">
              <Button asChild variant="outline" className="min-h-[44px] rounded-xl">
                <a href={previewDoc.fileUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="mr-2 h-4 w-4" /> Open Original File
                </a>
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
