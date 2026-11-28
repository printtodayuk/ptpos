'use client';

import { useEffect, useState } from 'react';
import { Eye, EyeOff, Info, Loader2, Mail, Save, Send, ShieldAlert, Sparkles } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { getSmtpSettings, saveSmtpSettings, testSmtpConnection } from '@/lib/server-actions-smtp';
import type { SmtpSettings } from '@/lib/types';

type SmtpSettingsCardProps = {
  operatorId?: string;
};

const EMPTY_SMTP: SmtpSettings = {
  host: '',
  port: 587,
  secure: false,
  username: '',
  password: '',
  fromName: 'Print Today',
  fromEmail: '',
  replyTo: '',
};

export function SmtpSettingsCard({ operatorId }: SmtpSettingsCardProps) {
  const { toast } = useToast();
  const [form, setForm] = useState<SmtpSettings>(EMPTY_SMTP);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [testRecipient, setTestRecipient] = useState('');

  useEffect(() => {
    let active = true;
    getSmtpSettings().then((data) => {
      if (!active) return;
      if (data) {
        setForm({
          host: data.host || '',
          port: Number(data.port) || 587,
          secure: Boolean(data.secure),
          username: data.username || '',
          password: data.password || '',
          fromName: data.fromName || 'Print Today',
          fromEmail: data.fromEmail || '',
          replyTo: data.replyTo || '',
        });
      }
      setIsLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const applyMs365Preset = () => {
    setForm((prev) => ({
      ...prev,
      host: 'smtp.office365.com',
      port: 587,
      secure: false,
    }));
    toast({
      title: 'Microsoft 365 Preset Applied',
      description: 'Host set to smtp.office365.com, Port 587, STARTTLS (SSL off).',
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    const res = await saveSmtpSettings(form, operatorId);
    setIsSaving(false);

    if (res.success) {
      toast({ title: 'SMTP Saved', description: res.message });
    } else {
      toast({ variant: 'destructive', title: 'Validation / Save Error', description: res.message });
    }
  };

  const handleTest = async () => {
    setIsTesting(true);
    const res = await testSmtpConnection(form, testRecipient);
    setIsTesting(false);

    if (res.success) {
      toast({ title: 'SMTP Verified', description: res.message });
    } else {
      toast({ variant: 'destructive', title: 'SMTP Test Failed', description: res.message });
    }
  };

  return (
    <Card className="border-primary/20 overflow-hidden shadow-sm">
      <CardHeader className="bg-gradient-to-r from-indigo-500/10 via-primary/10 to-purple-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Mail className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
          <div>
            <CardTitle>SMTP Email Configuration</CardTitle>
            <CardDescription>
              Configure outgoing SMTP credentials (e.g. Microsoft 365) used to email invoices to clients.
            </CardDescription>
          </div>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={applyMs365Preset} className="shrink-0 bg-background">
          <Sparkles className="mr-1.5 h-3.5 w-3.5 text-indigo-600" />
          Use Microsoft 365 Preset
        </Button>
      </CardHeader>

      <CardContent className="pt-6 space-y-6">
        {isLoading ? (
          <div className="flex justify-center p-6">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2 md:col-span-1">
                <Label htmlFor="smtp-host">SMTP Host</Label>
                <Input
                  id="smtp-host"
                  placeholder="smtp.office365.com"
                  value={form.host}
                  onChange={(e) => setForm({ ...form, host: e.target.value })}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="smtp-port">SMTP Port</Label>
                <Input
                  id="smtp-port"
                  type="number"
                  placeholder="587"
                  value={form.port}
                  onChange={(e) => setForm({ ...form, port: Number(e.target.value) || 587 })}
                  required
                />
              </div>

              <div className="flex items-center justify-between rounded-lg border px-4 py-2.5 bg-muted/30">
                <div className="space-y-0.5 pr-2">
                  <Label htmlFor="smtp-secure" className="text-sm font-medium">
                    Implicit SSL/TLS (Port 465)
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Keep OFF for MS365 Port 587 (STARTTLS)
                  </p>
                </div>
                <Switch
                  id="smtp-secure"
                  checked={form.secure}
                  onCheckedChange={(checked) => setForm({ ...form, secure: checked })}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="smtp-username">SMTP Username (Full Email)</Label>
                <Input
                  id="smtp-username"
                  type="email"
                  placeholder="accounts@yourdomain.co.uk"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="smtp-password">SMTP Password / App Password</Label>
                <div className="relative">
                  <Input
                    id="smtp-password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Enter password or 16-char MS365 App Password"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    className="pr-10"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="smtp-from-name">Sender Display Name</Label>
                <Input
                  id="smtp-from-name"
                  placeholder="Print Today"
                  value={form.fromName || ''}
                  onChange={(e) => setForm({ ...form, fromName: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="smtp-from-email">From Email (Must match MS365 mailbox)</Label>
                <Input
                  id="smtp-from-email"
                  type="email"
                  placeholder="accounts@yourdomain.co.uk"
                  value={form.fromEmail}
                  onChange={(e) => setForm({ ...form, fromEmail: e.target.value })}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="smtp-reply-to">Reply-To Email (Optional)</Label>
                <Input
                  id="smtp-reply-to"
                  type="email"
                  placeholder="info@yourdomain.co.uk"
                  value={form.replyTo || ''}
                  onChange={(e) => setForm({ ...form, replyTo: e.target.value })}
                />
              </div>
            </div>

            {/* MS365 + Google Authenticator Info */}
            <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 dark:bg-amber-950/20 dark:border-amber-800/50 p-4 text-xs space-y-1.5 text-amber-950 dark:text-amber-200">
              <div className="flex items-center gap-2 font-bold text-sm">
                <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0" />
                <span>Microsoft 365 &amp; Google Authenticator (MFA) Notes</span>
              </div>
              <ul className="list-disc pl-5 space-y-1 leading-relaxed">
                <li>
                  Use <strong>Host:</strong> <code className="px-1 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50">smtp.office365.com</code>,{' '}
                  <strong>Port:</strong> <code className="px-1 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50">587</code>,{' '}
                  <strong>Implicit SSL/TLS:</strong> <code className="px-1 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50">OFF</code> (STARTTLS).
                </li>
                <li>
                  Enable <strong>Authenticated SMTP</strong> for the mailbox in Microsoft 365 Admin Center (Users &rarr; Mail &rarr; Manage email apps).
                </li>
                <li>
                  Because <strong>Google Authenticator (MFA)</strong> is enabled, create an <strong>App Password</strong> under{' '}
                  <code className="px-1 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50">mysignins.microsoft.com/security-info</code> and paste it above instead of your normal password (if Security Defaults blocks App Passwords, use Conditional Access / an SMTP relay).
                </li>
              </ul>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t">
              <div className="flex flex-1 items-center gap-2 max-w-md">
                <Input
                  type="email"
                  placeholder="Optional: send test email to..."
                  value={testRecipient}
                  onChange={(e) => setTestRecipient(e.target.value)}
                />
                <Button type="button" variant="outline" onClick={handleTest} disabled={isTesting || isSaving} className="shrink-0">
                  {isTesting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                  Test SMTP
                </Button>
              </div>

              <Button type="submit" disabled={isSaving || isTesting} className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold">
                {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Save SMTP Settings
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
