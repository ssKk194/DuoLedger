import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export function ModulePlaceholder({
  title,
  description,
  phase,
  capabilities,
}: {
  title: string;
  description: string;
  phase: number;
  capabilities: string[];
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle>{title}</CardTitle>
          <Badge variant="secondary">Scheduled for Phase {phase}</Badge>
        </div>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm text-slate-600 dark:text-slate-400">
        <p className="font-medium text-slate-800 dark:text-slate-200">
          Planned capabilities:
        </p>
        <ul className="list-inside list-disc space-y-1">
          {capabilities.map((cap) => (
            <li key={cap}>{cap}</li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
