"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FormError, FormNotice } from "@/components/ui/form-error";

interface Org {
  name: string;
  email: string | null;
  phone: string | null;
  timezone: string;
  currency: string;
}

export default function OrganisationSettingsPage() {
  const [org, setOrg] = useState<Org | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<Org>("/organisation")
      .then(setOrg)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load"));
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!org) return;
    setError(null);
    setNotice(null);
    try {
      await api.patch("/organisation", org);
      setNotice("Organisation profile updated.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update");
    }
  }

  if (!org) return <FormError message={error} />;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="font-mono text-2xl font-bold uppercase tracking-wide text-fg">Organisation</h1>
      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="space-y-4">
            <div>
              <Label htmlFor="name">Name</Label>
              <Input id="name" value={org.name} onChange={(e) => setOrg({ ...org, name: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="timezone">Timezone</Label>
                <Input id="timezone" value={org.timezone} onChange={(e) => setOrg({ ...org, timezone: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="currency">Currency</Label>
                <Input id="currency" value={org.currency} maxLength={3} onChange={(e) => setOrg({ ...org, currency: e.target.value.toUpperCase() })} />
              </div>
            </div>
            <FormError message={error} />
            <FormNotice message={notice} />
            <Button type="submit">Save changes</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
