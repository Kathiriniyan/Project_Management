"use client";

import { use, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { StatusChip } from "@/components/ui/status-chip";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Money } from "@/components/ui/money";
import { FormError } from "@/components/ui/form-error";

interface Phase {
  id: string;
  name: string;
  status: string;
  progressPct: string;
  estimatedCost: string;
  weight: string;
}

export default function ProjectPhasesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [phases, setPhases] = useState<Phase[]>([]);
  const [name, setName] = useState("");
  const [estimatedCost, setEstimatedCost] = useState("0");
  const [weight, setWeight] = useState("0");
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  function load() {
    api
      .get<Phase[]>(`/projects/${id}/phases`)
      .then(setPhases)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load phases"));
  }

  useEffect(load, [id]);

  async function onAdd(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setAdding(true);
    try {
      await api.post(`/projects/${id}/phases`, { name, estimatedCost: Number(estimatedCost), weight: Number(weight) });
      setName("");
      setEstimatedCost("0");
      setWeight("0");
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to add phase");
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardContent>
          <form onSubmit={onAdd} className="flex flex-wrap items-end gap-3">
            <div className="min-w-[220px] flex-1">
              <Label htmlFor="name">Phase name</Label>
              <Input id="name" required value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="w-32">
              <Label htmlFor="estimatedCost">Est. cost</Label>
              <Input id="estimatedCost" type="number" min={0} value={estimatedCost} onChange={(e) => setEstimatedCost(e.target.value)} />
            </div>
            <div className="w-28">
              <Label htmlFor="weight">Weight %</Label>
              <Input id="weight" type="number" min={0} max={100} value={weight} onChange={(e) => setWeight(e.target.value)} />
            </div>
            <Button type="submit" disabled={adding}>
              {adding ? "Adding…" : "Add phase"}
            </Button>
          </form>
          <FormError message={error} />
        </CardContent>
      </Card>

      {phases.length === 0 ? (
        <p className="font-sans text-sm text-fg-subtle">No phases yet.</p>
      ) : (
        <div className="space-y-3">
          {phases.map((phase) => (
            <Card key={phase.id}>
              <CardContent className="flex items-center justify-between gap-4">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="font-sans text-sm font-bold text-fg">{phase.name}</h3>
                    <StatusChip status={phase.status} />
                  </div>
                  <div className="mt-2 max-w-xs">
                    <ProgressBar value={Number(phase.progressPct)} />
                  </div>
                </div>
                <div className="text-right font-mono text-xs text-fg-muted">
                  <Money amount={phase.estimatedCost} />
                  <br />
                  weight {phase.weight}%
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
