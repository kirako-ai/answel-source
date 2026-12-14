// Surveys, campaigns and product messages (#33): read, and change of status only (pause,
// resume, activate, archive). They are built in the app's visual editors, so they are neither
// created, edited nor sent through the API (decision of 2026-12-13).

import { z } from "zod";
import type { Doc, Id, TableNames } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { setCarouselStatus } from "../../carousels/authoring";
import { pauseEmailCampaign, resumeEmailCampaign } from "../../emailCampaigns";
import { setOutboundMessageStatus } from "../../outboundMessages";
import { pausePushCampaign } from "../../pushCampaigns";
import { activateSeries, setSeriesStatus } from "../../series/authoring";
import { setSurveyStatus } from "../../surveys/authoring";
import { setTourStatus } from "../../tours";
import {
  idParam,
  isoDate,
  listOf,
  loadOwned,
  paginate,
  paginationQuery,
  readRoute,
  writeRoute,
  type ApiRoute,
} from "../route";
import {
  serializeCarousel,
  serializeChecklist,
  serializeEmailCampaign,
  serializeInAppMessage,
  serializePushCampaign,
  serializeSeries,
  serializeSurvey,
  serializeSurveyResponse,
  serializeTooltip,
  serializeTour,
} from "../serializers";

type OutboundTable =
  | "surveys"
  | "emailCampaigns"
  | "pushCampaigns"
  | "series"
  | "outboundMessages"
  | "carousels"
  | "tours"
  | "tooltips"
  | "checklists";

type Paginatable<T extends TableNames> = {
  order: (order: "asc" | "desc") => {
    paginate: Parameters<typeof paginate<Doc<T>>>[0]["paginate"];
  };
};

type ResourceConfig<T extends OutboundTable> = {
  table: T;
  // URL segment and labels
  segment: string;
  idName: string;
  label: string;
  plural: string;
  tag: string;
  item: string;
  list: string;
  statuses: readonly string[] | null;
  query: (ctx: QueryCtx, workspaceId: Id<"workspaces">, status: string | undefined) => Paginatable<T>;
  serialize: (doc: Doc<T>) => unknown;
  actions: Record<string, { summary: string; run: (ctx: MutationCtx, doc: Doc<T>) => Promise<void> }>;
};

function resourceRoutes<T extends OutboundTable>(config: ResourceConfig<T>): ApiRoute[] {
  const idPath = z.object({ [config.idName]: idParam(`Id of the ${config.label}.`) });
  const statusFilter = config.statuses
    ? { status: z.enum(config.statuses as [string, ...string[]]).optional() }
    : {};
  const routes: ApiRoute[] = [
    readRoute({
      operationId: `list${config.item}${config.item.endsWith("s") ? "" : "s"}`,
      method: "GET",
      path: `/v1/${config.segment}`,
      tag: config.tag,
      summary: `List ${config.plural}`,
      description: "Most recently created first.",
      input: { query: z.object({ ...paginationQuery, ...statusFilter }).strict() },
      response: config.list,
      handler: async (ctx, api, input) => {
        const filters = input.query as { limit?: number; cursor?: string; status?: string };
        const { page, nextCursor } = await paginate(
          config.query(ctx, api.workspaceId, filters.status).order("desc"),
          filters
        );
        return listOf(
          page
            .filter(
              (doc) => (doc as unknown as { workspaceId: Id<"workspaces"> }).workspaceId === api.workspaceId
            )
            .map(config.serialize),
          nextCursor
        );
      },
    }),
    readRoute({
      operationId: `get${config.item}`,
      method: "GET",
      path: `/v1/${config.segment}/{${config.idName}}`,
      tag: config.tag,
      summary: `Get a ${config.label}`,
      input: { path: idPath },
      response: config.item,
      handler: async (ctx, api, input) =>
        config.serialize(
          await loadOwned(ctx, api, config.table, (input.path as Record<string, string>)[config.idName], config.label)
        ),
    }),
  ];
  for (const [action, { summary, run }] of Object.entries(config.actions)) {
    routes.push(
      writeRoute({
        operationId: `${action}${config.item}`,
        method: "POST",
        path: `/v1/${config.segment}/{${config.idName}}/${action}`,
        tag: config.tag,
        summary,
        input: { path: idPath },
        response: config.item,
        handler: async (ctx, api, input) => {
          const doc = await loadOwned(
            ctx,
            api,
            config.table,
            (input.path as Record<string, string>)[config.idName],
            config.label
          );
          await run(ctx, doc);
          return config.serialize((await ctx.db.get(doc._id))!);
        },
      })
    );
  }
  return routes;
}

const surveyResponseRoute = readRoute({
  operationId: "listSurveyResponses",
  method: "GET",
  path: "/v1/surveys/{surveyId}/responses",
  tag: "Surveys",
  summary: "List the responses to a survey",
  description:
    "Most recent first. since keeps the responses started from that date: to fetch NPS answers into your own tool.",
  input: {
    path: z.object({ surveyId: idParam("Id of the survey.") }),
    query: z
      .object({
        ...paginationQuery,
        since: isoDate.optional(),
        status: z.enum(["completed", "partial"]).optional(),
      })
      .strict(),
  },
  response: "SurveyResponseList",
  handler: async (ctx, api, input) => {
    const survey = await loadOwned(ctx, api, "surveys", input.path.surveyId, "Survey");
    const since = input.query.since;
    const { page, nextCursor } = await paginate(
      ctx.db
        .query("surveyResponses")
        .withIndex("by_survey_started_at", (q) =>
          since === undefined ? q.eq("surveyId", survey._id) : q.eq("surveyId", survey._id).gte("startedAt", since)
        )
        .order("desc"),
      input.query
    );
    return listOf(
      page
        .filter((response) => !input.query.status || response.status === input.query.status)
        .map(serializeSurveyResponse),
      nextCursor
    );
  },
});

// Tooltips and checklists have no dedicated status function: their `update` patches the status
async function setTooltipStatus(
  ctx: MutationCtx,
  tooltip: Doc<"tooltips">,
  status: "draft" | "active"
): Promise<void> {
  await ctx.db.patch(tooltip._id, { status, updatedAt: Date.now() });
}

async function setChecklistStatus(
  ctx: MutationCtx,
  checklist: Doc<"checklists">,
  status: Doc<"checklists">["status"]
): Promise<void> {
  await ctx.db.patch(checklist._id, { status, updatedAt: Date.now() });
}

export const outboundRoutes: ApiRoute[] = [
  ...resourceRoutes({
    table: "surveys",
    segment: "surveys",
    idName: "surveyId",
    label: "survey",
    plural: "surveys",
    tag: "Surveys",
    item: "Survey",
    list: "SurveyList",
    statuses: ["draft", "active", "paused", "archived"],
    query: (ctx, workspaceId, status) =>
      status
        ? ctx.db
            .query("surveys")
            .withIndex("by_workspace_status", (q) =>
              q.eq("workspaceId", workspaceId).eq("status", status as Doc<"surveys">["status"])
            )
        : ctx.db.query("surveys").withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId)),
    serialize: serializeSurvey,
    actions: {
      activate: { summary: "Activate a survey", run: (ctx, doc) => setSurveyStatus(ctx, doc, "active") },
      pause: { summary: "Pause a survey", run: (ctx, doc) => setSurveyStatus(ctx, doc, "paused") },
      archive: { summary: "Archive a survey", run: (ctx, doc) => setSurveyStatus(ctx, doc, "archived") },
    },
  }),
  surveyResponseRoute,
  ...resourceRoutes({
    table: "emailCampaigns",
    segment: "email-campaigns",
    idName: "campaignId",
    label: "e-mail campaign",
    plural: "e-mail campaigns",
    tag: "Campaigns",
    item: "EmailCampaign",
    list: "EmailCampaignList",
    statuses: ["draft", "scheduled", "sending", "sent", "paused"],
    query: (ctx, workspaceId, status) =>
      status
        ? ctx.db
            .query("emailCampaigns")
            .withIndex("by_workspace_status", (q) =>
              q.eq("workspaceId", workspaceId).eq("status", status as Doc<"emailCampaigns">["status"])
            )
        : ctx.db.query("emailCampaigns").withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId)),
    serialize: serializeEmailCampaign,
    actions: {
      pause: { summary: "Pause an e-mail campaign", run: pauseEmailCampaign },
      resume: {
        summary: "Resume a paused e-mail campaign",
        run: resumeEmailCampaign,
      },
    },
  }),
  ...resourceRoutes({
    table: "pushCampaigns",
    segment: "push-campaigns",
    idName: "campaignId",
    label: "push campaign",
    plural: "push campaigns",
    tag: "Campaigns",
    item: "PushCampaign",
    list: "PushCampaignList",
    statuses: ["draft", "scheduled", "sending", "sent", "paused"],
    query: (ctx, workspaceId, status) =>
      status
        ? ctx.db
            .query("pushCampaigns")
            .withIndex("by_workspace_status", (q) =>
              q.eq("workspaceId", workspaceId).eq("status", status as Doc<"pushCampaigns">["status"])
            )
        : ctx.db.query("pushCampaigns").withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId)),
    serialize: serializePushCampaign,
    actions: {
      pause: { summary: "Pause a push campaign", run: pausePushCampaign },
    },
  }),
  ...resourceRoutes({
    table: "series",
    segment: "series",
    idName: "seriesId",
    label: "series",
    plural: "series",
    tag: "Campaigns",
    item: "Series",
    list: "SeriesList",
    statuses: ["draft", "active", "paused", "archived"],
    query: (ctx, workspaceId, status) =>
      status
        ? ctx.db
            .query("series")
            .withIndex("by_workspace_status", (q) =>
              q.eq("workspaceId", workspaceId).eq("status", status as Doc<"series">["status"])
            )
        : ctx.db.query("series").withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId)),
    serialize: serializeSeries,
    actions: {
      activate: {
        summary: "Activate a series",
        run: activateSeries,
      },
      pause: { summary: "Pause a series", run: (ctx, doc) => setSeriesStatus(ctx, doc, "paused") },
      archive: { summary: "Archive a series", run: (ctx, doc) => setSeriesStatus(ctx, doc, "archived") },
    },
  }),
  ...resourceRoutes({
    table: "outboundMessages",
    segment: "in-app-messages",
    idName: "messageId",
    label: "in-app message",
    plural: "in-app messages",
    tag: "Product messages",
    item: "InAppMessage",
    list: "InAppMessageList",
    statuses: ["draft", "active", "paused", "archived"],
    query: (ctx, workspaceId, status) =>
      status
        ? ctx.db
            .query("outboundMessages")
            .withIndex("by_workspace_status", (q) =>
              q.eq("workspaceId", workspaceId).eq("status", status as Doc<"outboundMessages">["status"])
            )
        : ctx.db.query("outboundMessages").withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId)),
    serialize: serializeInAppMessage,
    actions: {
      activate: {
        summary: "Activate an in-app message",
        run: (ctx, doc) => setOutboundMessageStatus(ctx, doc, "active"),
      },
      pause: {
        summary: "Pause an in-app message",
        run: (ctx, doc) => setOutboundMessageStatus(ctx, doc, "paused"),
      },
    },
  }),
  ...resourceRoutes({
    table: "carousels",
    segment: "carousels",
    idName: "carouselId",
    label: "carousel",
    plural: "carousels",
    tag: "Product messages",
    item: "Carousel",
    list: "CarouselList",
    statuses: ["draft", "active", "paused", "archived"],
    query: (ctx, workspaceId, status) =>
      status
        ? ctx.db
            .query("carousels")
            .withIndex("by_workspace_status", (q) =>
              q.eq("workspaceId", workspaceId).eq("status", status as Doc<"carousels">["status"])
            )
        : ctx.db.query("carousels").withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId)),
    serialize: serializeCarousel,
    actions: {
      activate: { summary: "Activate a carousel", run: (ctx, doc) => setCarouselStatus(ctx, doc, "active") },
      pause: { summary: "Pause a carousel", run: (ctx, doc) => setCarouselStatus(ctx, doc, "paused") },
      archive: { summary: "Archive a carousel", run: (ctx, doc) => setCarouselStatus(ctx, doc, "archived") },
    },
  }),
  ...resourceRoutes({
    table: "tours",
    segment: "tours",
    idName: "tourId",
    label: "tour",
    plural: "tours",
    tag: "Product messages",
    item: "Tour",
    list: "TourList",
    statuses: ["draft", "active", "archived"],
    query: (ctx, workspaceId, status) =>
      status
        ? ctx.db
            .query("tours")
            .withIndex("by_workspace_status", (q) =>
              q.eq("workspaceId", workspaceId).eq("status", status as Doc<"tours">["status"])
            )
        : ctx.db.query("tours").withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId)),
    serialize: serializeTour,
    actions: {
      activate: { summary: "Activate a tour", run: (ctx, doc) => setTourStatus(ctx, doc, "active") },
      deactivate: {
        summary: "Deactivate a tour (back to draft)",
        run: (ctx, doc) => setTourStatus(ctx, doc, "draft"),
      },
    },
  }),
  ...resourceRoutes({
    table: "tooltips",
    segment: "tooltips",
    idName: "tooltipId",
    label: "tooltip",
    plural: "tooltips",
    tag: "Product messages",
    item: "Tooltip",
    list: "TooltipList",
    statuses: null,
    query: (ctx, workspaceId) =>
      ctx.db.query("tooltips").withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId)),
    serialize: serializeTooltip,
    actions: {
      activate: { summary: "Activate a tooltip", run: (ctx, doc) => setTooltipStatus(ctx, doc, "active") },
      deactivate: {
        summary: "Deactivate a tooltip (back to draft)",
        run: (ctx, doc) => setTooltipStatus(ctx, doc, "draft"),
      },
    },
  }),
  ...resourceRoutes({
    table: "checklists",
    segment: "checklists",
    idName: "checklistId",
    label: "checklist",
    plural: "checklists",
    tag: "Product messages",
    item: "Checklist",
    list: "ChecklistList",
    statuses: ["draft", "active", "archived"],
    query: (ctx, workspaceId, status) =>
      status
        ? ctx.db
            .query("checklists")
            .withIndex("by_workspace_status", (q) =>
              q.eq("workspaceId", workspaceId).eq("status", status as Doc<"checklists">["status"])
            )
        : ctx.db.query("checklists").withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId)),
    serialize: serializeChecklist,
    actions: {
      activate: {
        summary: "Activate a checklist",
        run: (ctx, doc) => setChecklistStatus(ctx, doc, "active"),
      },
      deactivate: {
        summary: "Deactivate a checklist (back to draft)",
        run: (ctx, doc) => setChecklistStatus(ctx, doc, "draft"),
      },
      archive: {
        summary: "Archive a checklist",
        run: (ctx, doc) => setChecklistStatus(ctx, doc, "archived"),
      },
    },
  }),
];
