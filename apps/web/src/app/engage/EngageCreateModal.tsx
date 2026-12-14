"use client";

import Link from "next/link";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  cn,
} from "@answel/ui";

// Wireframe primitives, drawn with design tokens so they follow light and dark themes.
function Line({ className }: { className?: string }): React.JSX.Element {
  return <span className={cn("block h-1 rounded-full bg-muted-foreground/35", className)} />;
}

function Accent({ className }: { className?: string }): React.JSX.Element {
  return <span className={cn("block rounded-full bg-primary/70", className)} />;
}

function Panel({ className, children }: { className?: string; children?: React.ReactNode }) {
  return (
    <div
      className={cn(
        "rounded-md border border-border-strong bg-surface-2 shadow-[inset_0_1px_0_rgb(255_255_255/0.05)]",
        className
      )}
    >
      {children}
    </div>
  );
}

function AppFrame({ children }: { children?: React.ReactNode }): React.JSX.Element {
  return (
    <Panel className="absolute inset-x-3 bottom-0 top-3 rounded-b-none border-b-0 bg-background">
      <div className="flex items-center gap-1 border-b border-border px-2 py-1">
        <span className="h-1 w-1 rounded-full bg-border-strong" />
        <span className="h-1 w-1 rounded-full bg-border-strong" />
        <span className="h-1 w-1 rounded-full bg-border-strong" />
      </div>
      <div className="relative p-2">{children}</div>
    </Panel>
  );
}

function InAppThumb(): React.JSX.Element {
  return (
    <AppFrame>
      <div className="space-y-1.5">
        <Line className="w-1/2" />
        <Line className="w-3/4" />
      </div>
      <Panel className="absolute -top-0.5 left-1/2 flex w-[78%] -translate-x-1/2 items-center gap-1.5 border-primary/50 bg-card px-2 py-1.5">
        <Accent className="h-2 w-2" />
        <Line className="w-2/3 bg-foreground/50" />
      </Panel>
    </AppFrame>
  );
}

function EmailThumb(): React.JSX.Element {
  return (
    <div className="absolute inset-3 flex items-center justify-center">
      <Panel className="w-4/5 space-y-1.5 p-2">
        <div className="flex items-center gap-1.5">
          <Accent className="h-2 w-2" />
          <Line className="w-1/3 bg-foreground/50" />
        </div>
        <Line className="w-full" />
        <Line className="w-5/6" />
        <Accent className="h-2.5 w-1/3 rounded-sm" />
      </Panel>
    </div>
  );
}

function PushThumb(): React.JSX.Element {
  return (
    <div className="absolute inset-y-2 left-1/2 w-16 -translate-x-1/2 rounded-xl border border-border-strong bg-background p-1.5">
      <Panel className="flex items-start gap-1 border-primary/50 bg-card p-1">
        <Accent className="mt-0.5 h-2 w-2 shrink-0 rounded-sm" />
        <div className="min-w-0 flex-1 space-y-1">
          <Line className="w-2/3 bg-foreground/50" />
          <Line className="w-full" />
        </div>
      </Panel>
      <div className="mt-2 space-y-1.5">
        <Line className="w-3/4" />
        <Line className="w-1/2" />
      </div>
    </div>
  );
}

function SeriesThumb(): React.JSX.Element {
  return (
    <div className="absolute inset-0 flex items-center justify-center gap-1.5 px-4">
      <Panel className="h-5 w-8 border-primary/50 p-1">
        <Accent className="h-1 w-full" />
      </Panel>
      <Line className="w-2 bg-border-strong" />
      <Panel className="flex h-5 w-6 items-center justify-center rotate-45 scale-75">
        <Accent className="h-1 w-1" />
      </Panel>
      <div className="space-y-1.5">
        <Panel className="h-3 w-8 p-0.5">
          <Line className="w-full" />
        </Panel>
        <Panel className="h-3 w-8 p-0.5">
          <Line className="w-2/3" />
        </Panel>
      </div>
    </div>
  );
}

function TourThumb(): React.JSX.Element {
  return (
    <AppFrame>
      <div className="grid grid-cols-3 gap-1.5">
        <Panel className="h-5 ring-1 ring-primary/70" />
        <Panel className="h-5" />
        <Panel className="h-5" />
      </div>
      <Panel className="mt-1.5 w-2/3 border-primary/50 bg-card p-1.5">
        <Line className="mb-1 w-full bg-foreground/50" />
        <div className="flex items-center justify-between">
          <span className="font-mono text-[7px] text-muted-foreground">1/3</span>
          <Accent className="h-2 w-5 rounded-sm" />
        </div>
      </Panel>
    </AppFrame>
  );
}

function TooltipThumb(): React.JSX.Element {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-0">
      <Panel className="w-20 border-primary/50 bg-card px-2 py-1.5">
        <Line className="w-full bg-foreground/50" />
        <Line className="mt-1 w-2/3" />
      </Panel>
      <span className="-mt-px h-2 w-2 rotate-45 border-b border-r border-primary/50 bg-card" />
      <Panel className="mt-1 flex h-5 w-14 items-center justify-center ring-1 ring-primary/60">
        <Line className="w-1/2" />
      </Panel>
    </div>
  );
}

function ChecklistThumb(): React.JSX.Element {
  return (
    <div className="absolute inset-3 flex items-center justify-center">
      <Panel className="w-4/5 space-y-1.5 p-2">
        {[true, true, false, false].map((done, index) => (
          <div key={index} className="flex items-center gap-1.5">
            <span
              className={cn(
                "h-2 w-2 shrink-0 rounded-sm border",
                done ? "border-primary bg-primary/70" : "border-border-strong"
              )}
            />
            <Line className={cn(index % 2 === 0 ? "w-3/4" : "w-1/2", done && "opacity-50")} />
          </div>
        ))}
      </Panel>
    </div>
  );
}

function CarouselThumb(): React.JSX.Element {
  return (
    <div className="absolute inset-y-2 left-1/2 flex w-24 -translate-x-1/2 flex-col items-center">
      <div className="flex w-full flex-1 items-stretch justify-center gap-1">
        <Panel className="w-2 opacity-50" />
        <Panel className="flex-1 border-primary/50 bg-card p-1.5">
          <Accent className="mb-1 h-5 w-full rounded-sm opacity-40" />
          <Line className="w-3/4" />
        </Panel>
        <Panel className="w-2 opacity-50" />
      </div>
      <div className="mt-1 flex gap-1">
        <Accent className="h-1 w-1" />
        <span className="h-1 w-1 rounded-full bg-border-strong" />
        <span className="h-1 w-1 rounded-full bg-border-strong" />
      </div>
    </div>
  );
}

function SurveyThumb(): React.JSX.Element {
  return (
    <div className="absolute inset-3 flex items-center justify-center">
      <Panel className="w-4/5 space-y-1.5 p-2">
        <Line className="w-3/4 bg-foreground/50" />
        <div className="flex gap-0.5">
          {Array.from({ length: 10 }, (_, index) => (
            <span
              key={index}
              className={cn(
                "h-2.5 flex-1 rounded-[2px] border",
                index === 8 ? "border-primary bg-primary/70" : "border-border-strong bg-background"
              )}
            />
          ))}
        </div>
        <div className="flex justify-between">
          <Line className="w-3" />
          <Line className="w-3" />
        </div>
      </Panel>
    </div>
  );
}

type Format = {
  title: string;
  description: string;
  href: string;
  thumb: () => React.JSX.Element;
};

type Section = { label: string; formats: Format[] };

const SECTIONS: Section[] = [
  {
    label: "Messaging",
    formats: [
      {
        title: "In-app Message",
        description: "Banner, chat or post right inside your product",
        href: "/outbound",
        thumb: InAppThumb,
      },
      {
        title: "Email Campaign",
        description: "Announcements and lifecycle updates",
        href: "/campaigns?tab=email",
        thumb: EmailThumb,
      },
      {
        title: "Push Campaign",
        description: "Native mobile alerts for iOS & Android",
        href: "/campaigns?tab=push",
        thumb: PushThumb,
      },
      {
        title: "Automated Series",
        description: "Visual multi-step journeys with rules & waits",
        href: "/campaigns?tab=series",
        thumb: SeriesThumb,
      },
    ],
  },
  {
    label: "Product Guidance",
    formats: [
      {
        title: "Product Tour",
        description: "Interactive step-by-step walkthroughs",
        href: "/tours",
        thumb: TourThumb,
      },
      {
        title: "Tooltip",
        description: "Contextual hints pinned to UI elements",
        href: "/tooltips",
        thumb: TooltipThumb,
      },
      {
        title: "Checklist",
        description: "Onboarding tasks that drive activation",
        href: "/checklists",
        thumb: ChecklistThumb,
      },
      {
        title: "Mobile Carousel",
        description: "Swipeable onboarding screens on mobile",
        href: "/campaigns?tab=carousels",
        thumb: CarouselThumb,
      },
    ],
  },
  {
    label: "Feedback",
    formats: [
      {
        title: "Survey",
        description: "In-app NPS, CSAT and custom feedback",
        href: "/surveys",
        thumb: SurveyThumb,
      },
    ],
  },
];

export function EngageCreateModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl" data-testid="engage-create-modal">
        <DialogHeader>
          <DialogTitle>Create something new</DialogTitle>
          <DialogDescription>
            Pick a format to reach your users. You can edit everything before it goes live.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          {SECTIONS.map((section) => (
            <section key={section.label} aria-label={section.label}>
              <h3 className="label-mono mb-2 text-muted-foreground">{section.label}</h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {section.formats.map((format) => {
                  const Thumb = format.thumb;
                  return (
                    <Link
                      key={format.href}
                      href={format.href}
                      onClick={() => onOpenChange(false)}
                      className="terminal-card terminal-card-interactive group flex flex-col overflow-hidden rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div
                        className="terminal-dot-grid relative h-24 border-b border-border/60 bg-background"
                        aria-hidden="true"
                      >
                        <Thumb />
                      </div>
                      <div className="space-y-0.5 p-3">
                        <div className="text-sm font-medium text-foreground">{format.title}</div>
                        <p className="text-xs text-muted-foreground">{format.description}</p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
