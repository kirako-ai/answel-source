import type { Id } from "@answel/convex/dataModel";
import { Map } from "../icons";
import { checkElementsAvailable } from "../utils/dom";
import { useT } from "../i18n";

interface TourData {
  tour: { _id: Id<"tours">; name: string; description?: string };
  elementSelectors: string[];
  tourStatus: string;
}

interface TourPickerProps {
  allTours: TourData[] | undefined;
  onSelectTour: (tourId: Id<"tours">) => void;
}

export function TourPicker({ allTours, onSelectTour }: TourPickerProps) {
  const t = useT();
  return (
    <div className="answel-tour-picker">
      {allTours && allTours.length > 0 ? (
        allTours.map((tourData) => {
          const elementsAvailable = checkElementsAvailable(tourData.elementSelectors);
          return (
            <button
              key={tourData.tour._id}
              data-testid={`tour-item-${tourData.tour._id}`}
              className={`answel-tour-item ${!elementsAvailable ? "answel-tour-item-unavailable" : ""}`}
              onClick={() => elementsAvailable && onSelectTour(tourData.tour._id)}
              disabled={!elementsAvailable}
            >
              <div className="answel-tour-item-icon">
                <Map />
              </div>
              <div className="answel-tour-item-content">
                <span className="answel-tour-item-name">{tourData.tour.name}</span>
                {tourData.tour.description && (
                  <span className="answel-tour-item-description">{tourData.tour.description}</span>
                )}
                <div className="answel-tour-item-meta">
                  <span className={`answel-tour-status answel-tour-status-${tourData.tourStatus}`}>
                    {tourData.tourStatus === "completed"
                      ? t("tours.status.completed")
                      : tourData.tourStatus === "in_progress"
                        ? t("tours.status.inProgress")
                        : t("tours.status.new")}
                  </span>
                  {!elementsAvailable && (
                    <span className="answel-tour-unavailable-text">
                      {t("tours.unavailableOnPage")}
                    </span>
                  )}
                </div>
              </div>
            </button>
          );
        })
      ) : (
        <div className="answel-empty-list">
          <div className="answel-empty-icon">
            <Map />
          </div>
          <h3>{t("tours.emptyTitle")}</h3>
          <p>{t("tours.emptyBody")}</p>
        </div>
      )}
    </div>
  );
}
