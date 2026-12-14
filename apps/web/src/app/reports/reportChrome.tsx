"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Download } from "lucide-react";
import {
  Button,
  PageHeader,
  PeriodSegmentedControl,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  buttonVariants,
} from "@answel/ui";
import { REPORT_PERIODS, type ReportGranularity, type ReportPeriod } from "./reportFormat";

export function WorkspaceRequired() {
  return (
    <div className="flex h-full items-center justify-center">
      <p className="text-muted-foreground">Select a workspace to view reports</p>
    </div>
  );
}

export function ReportPeriodControl({
  value,
  onValueChange,
}: {
  value: ReportPeriod;
  onValueChange: (value: ReportPeriod) => void;
}) {
  return (
    <PeriodSegmentedControl
      ariaLabel="Period"
      value={value}
      onValueChange={onValueChange}
      options={REPORT_PERIODS.map((period) => ({
        value: period.value,
        label: (
          <>
            <span className="sr-only">{period.accessibleName}</span>
            <span aria-hidden="true">{period.label}</span>
          </>
        ),
      }))}
    />
  );
}

export function GranularitySelect({
  value,
  onValueChange,
}: {
  value: ReportGranularity;
  onValueChange: (value: ReportGranularity) => void;
}) {
  return (
    <Select value={value} onValueChange={(next) => onValueChange(next as ReportGranularity)}>
      <SelectTrigger aria-label="Granularity" className="h-9 w-[8.5rem]">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="day">Daily</SelectItem>
        <SelectItem value="week">Weekly</SelectItem>
        <SelectItem value="month">Monthly</SelectItem>
      </SelectContent>
    </Select>
  );
}

export function ExportCsvButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="outline" size="sm" onClick={onClick}>
      <Download className="h-4 w-4" />
      Export CSV
    </Button>
  );
}

export function ReportPageHeader({
  title,
  description,
  testId,
  period,
  onPeriodChange,
  actions,
}: {
  title: string;
  description: string;
  testId?: string;
  period: ReportPeriod;
  onPeriodChange: (value: ReportPeriod) => void;
  actions?: ReactNode;
}) {
  return (
    <PageHeader
      eyebrow="ANALYTICS"
      title={
        <span className="inline-flex items-center gap-2">
          <Link
            href="/reports"
            aria-label="Back to reports"
            className={buttonVariants({ variant: "ghost", size: "icon" })}
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          {title}
        </span>
      }
      description={description}
      data-testid={testId}
      actions={
        <>
          {actions}
          <ReportPeriodControl value={period} onValueChange={onPeriodChange} />
        </>
      }
    />
  );
}
