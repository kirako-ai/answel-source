import type { Id } from "@answel/convex/dataModel";
import { Map } from "../icons";
import { checkElementsAvailable } from "../utils/dom";
import { useT } from "../i18n";
import { Badge, Card, Row, type BadgeVariant } from "./ui";

interface TourData {
  tour: { _id: Id<"tours">; name: string; description?: string };
  elementSelectors: string[];
  tourStatus: string;
}

interface TourPickerProps {
  allTours: TourData[] | undefined;
  onSelectTour: (tourId: Id<"tours">) => void;
}

function getTourStatusVariant(status: string): BadgeVariant {
  if (status === "completed") return "ok";
  if (status === "in_progress") return "warn";
  return "neutral";
}

export function TourPicker({ allTours, onSelectTour }: TourPickerProps) {
  const t = useT();
  return (
    <div className="answel-tour-picker">
      {allTours && allTours.length > 0 ? (
        <Card>
          {allTours.map((tourData) => {
            const elementsAvailable = checkElementsAvailable(tourData.elementSelectors);
            const statusLabel =
              tourData.tourStatus === "completed"
                ? t("tours.status.completed")
                : tourData.tourStatus === "in_progress"
                  ? t("tours.status.inProgress")
                  : t("tours.status.new");
            return (
              <Row
                key={tourData.tour._id}
                data-testid={`tour-item-${tourData.tour._id}`}
                className="answel-tour-item"
                leading={
                  <span className="answel-tile">
                    <Map size={16} />
                  </span>
                }
                title={tourData.tour.name}
                description={
                  elementsAvailable ? tourData.tour.description : t("tours.unavailableOnPage")
                }
                trailing={
                  <Badge
                    variant={getTourStatusVariant(tourData.tourStatus)}
                    className={`answel-tour-status answel-tour-status-${tourData.tourStatus}`}
                  >
                    {statusLabel}
                  </Badge>
                }
                chevron={elementsAvailable}
                disabled={!elementsAvailable}
                onClick={() => elementsAvailable && onSelectTour(tourData.tour._id)}
              />
            );
          })}
        </Card>
      ) : (
        <div className="answel-empty-list answel-list-empty">
          <span className="answel-tile">
            <Map size={16} />
          </span>
          <h3>{t("tours.emptyTitle")}</h3>
          <p>{t("tours.emptyBody")}</p>
        </div>
      )}
    </div>
  );
}
