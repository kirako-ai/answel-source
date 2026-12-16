import { defineSchema } from "convex/server";
import { authTables } from "@convex-dev/auth/server";
import { authWorkspaceTables } from "./schema/authWorkspaceTables";
import { billingTables } from "./schema/billingTables";
import { campaignTables } from "./schema/campaignTables";
import { dataDeletionTables } from "./schema/dataDeletionTables";
import { engagementTables } from "./schema/engagementTables";
import { helpCenterTables } from "./schema/helpCenterTables";
import { inboxNoteTables } from "./schema/inboxNoteTables";
import { inboxNotificationTables } from "./schema/inboxNotificationTables";
import { operationsTables } from "./schema/operationsTables";
import { outboundSupportTables } from "./schema/outboundSupportTables";
import { platformAdminTables } from "./schema/platformAdminTables";
import { supportAttachmentTables } from "./schema/supportAttachmentTables";
import { visitorAgentTables } from "./schema/visitorAgentTables";
import { webhookTables } from "./schema/webhookTables";

export default defineSchema({
  ...authTables,
  ...authWorkspaceTables,
  ...billingTables,
  ...inboxNotificationTables,
  ...helpCenterTables,
  ...engagementTables,
  ...outboundSupportTables,
  ...supportAttachmentTables,
  ...campaignTables,
  ...operationsTables,
  ...dataDeletionTables,
  ...inboxNoteTables,
  ...visitorAgentTables,
  ...webhookTables,
  ...platformAdminTables,
});
