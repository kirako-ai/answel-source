"use client";

import { useState, useTransition } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { getHelpCenterViewerKey } from "@/app/help/helpCenterViewerKey";
import { submitArticleFeedback } from "./actions";

export type ArticleFeedbackLabels = {
  question: string;
  yes: string;
  no: string;
  thanks: string;
};

export function ArticleFeedback({
  helpCenterSlug,
  articleSlug,
  language,
  labels,
}: {
  helpCenterSlug: string;
  articleSlug: string;
  /** Language of the article's URL, absent for the default language. */
  language?: string;
  labels: ArticleFeedbackLabels;
}): React.JSX.Element {
  const [submitted, setSubmitted] = useState(false);
  const [isPending, startTransition] = useTransition();

  const send = (helpful: boolean) => {
    startTransition(async () => {
      try {
        const viewerKey = getHelpCenterViewerKey();
        if (viewerKey) {
          await submitArticleFeedback(helpCenterSlug, articleSlug, helpful, language, viewerKey);
        }
      } catch (error) {
        // Feedback is optional: never break the article for it.
        console.error("Failed to send article feedback", error);
      }
      setSubmitted(true);
    });
  };

  if (submitted) {
    return <div className="text-green-700 font-medium">{labels.thanks}</div>;
  }

  return (
    <>
      <p className="text-gray-600 mb-4">{labels.question}</p>
      <div className="flex justify-center gap-4">
        <button
          type="button"
          disabled={isPending}
          onClick={() => send(true)}
          className="inline-flex items-center gap-2 rounded-md border px-4 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
        >
          <ThumbsUp className="h-4 w-4" />
          {labels.yes}
        </button>
        <button
          type="button"
          disabled={isPending}
          onClick={() => send(false)}
          className="inline-flex items-center gap-2 rounded-md border px-4 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
        >
          <ThumbsDown className="h-4 w-4" />
          {labels.no}
        </button>
      </div>
    </>
  );
}
