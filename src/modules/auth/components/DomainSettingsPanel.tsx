import React, { useEffect, useState } from 'react';
import { Globe } from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { getEnvAllowedDomains, parseDomainList } from '../../../shared/utils';
import { getReadableErrorMessage } from '../../../shared/firebase';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, useToast } from '../../../shared/ui';
import { saveAuthDomainSettings } from '../services/userService';

export function DomainSettingsPanel() {
  const { profile, domainSettings, reloadDomainSettings } = useAuth();
  const { success, error } = useToast();
  const envDomains = getEnvAllowedDomains();

  const [universityName, setUniversityName] = useState(domainSettings?.universityName || 'UniPulse University');
  const [domainsInput, setDomainsInput] = useState((domainSettings?.allowedDomains ?? []).join(', '));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (domainSettings) {
      setUniversityName(domainSettings.universityName);
      setDomainsInput(domainSettings.allowedDomains.join(', '));
    }
  }, [domainSettings]);

  if (profile?.role !== 'admin') return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      const parsed = parseDomainList(domainsInput);
      await saveAuthDomainSettings(profile.uid, universityName || 'UniPulse University', parsed);
      await reloadDomainSettings();
      success(
        'Domain policy updated',
        parsed.length > 0
          ? `Restricted sign-ups to ${parsed.map((d) => `@${d}`).join(', ')}.`
          : 'Email domain restriction cleared (open mode).'
      );
    } catch (err) {
      error('Could not save domain policy', getReadableErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>University Email Domain Policy</span>
          </CardTitle>
          <CardDescription>
            Restrict sign-ups and Google Sign-In to official university email domains.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        {envDomains.length > 0 && (
          <div className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            Environment variable <code className="font-mono font-semibold">VITE_UNIVERSITY_EMAIL_DOMAIN</code> is
            currently set to <span className="font-mono font-semibold">{envDomains.join(', ')}</span> and takes
            precedence over Firestore domain settings.
          </div>
        )}

        <form onSubmit={(e) => void handleSave(e)} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4">
            <Input
              label="Institution Display Name"
              value={universityName}
              onChange={(e) => setUniversityName(e.target.value)}
              required
              minLength={2}
              maxLength={120}
            />
          </div>
          <div className="md:col-span-5">
            <Input
              label="Allowed Email Domains (comma-separated)"
              value={domainsInput}
              onChange={(e) => setDomainsInput(e.target.value)}
              placeholder="e.g. gmail.com, students.university.edu.pk"
              hint="Defaults to gmail.com when left empty and no environment override is set."
            />
          </div>
          <div className="md:col-span-3 flex md:justify-end">
            <Button type="submit" variant="secondary" isLoading={saving} className="w-full md:w-auto">
              Save Policy
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
