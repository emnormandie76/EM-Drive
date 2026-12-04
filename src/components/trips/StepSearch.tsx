// src/components/trips/StepSearch.tsx — Étape Recherche de la réservation
// Depuis l'étape 3 du chantier « améliorations et défauts » :
//   - l'heure estimée s'affiche sous l'heure de départ et sous l'heure de retour, dès la saisie (demande 5, D82) ; la
//     durée du trajet se lit une fois par paire départ-destination (piège 4), un changement d'heure se recalcule sans
//     appel (`estimateTrip`) ; sans durée, aucune heure n'est inventée et l'écran le dit (défaut 3) ;
//   - le prochain départ disponible s'affiche sous le formulaire (demande 6, D83 à D85) ;
//   - la date minimale est la date locale (défaut 11) ; la recherche rend le message du serveur (défaut 4) et envoie
//     la destination (défaut 2).
import React, { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { ErrorState } from "@/components/ui/PageState";
import { AddressAutocomplete } from "./AddressAutocomplete";
import { CarpoolTripCard } from "./CarpoolTripCard";
import { fetchAvailability } from "./trip-request";
import { GeoLocation } from "@/hooks/use-geo";
import type { Campus } from "@/hooks/use-vehicles";
import { toast } from "sonner";
import { RefreshCw, Search } from "lucide-react";
import { DatePickerInput } from "@/components/ui/CustomCalendarPicker";
import { fetchJson } from "@/lib/utils/fetch-json";
import { todayLocalDate } from "@/lib/utils/local-datetime";
import type { NextTripView } from "@/lib/utils/next-trip";
import { loadRouteMinutes, type LngLat } from "@/lib/utils/route-duration";
import { formatDay } from "@/lib/utils/time-text";
import { estimateTrip, nextDepartureFrom, type RouteDuration } from "@/lib/utils/trip-estimate";
import "./trips.css";

import useSWR from "swr";

export interface TripSearchParams {
  originCampusId: string;
  /** Nom du campus de départ, où le retour ramène. */
  originLabel: string;
  destinationText: string;
  /** Absent pour une adresse « Autre ». */
  destinationCampusId?: string;
  /** Coordonnées d'une adresse « Autre », envoyées avec la réservation (défaut 1). */
  destinationLatitude?: number;
  destinationLongitude?: number;
  departureTime: Date;
  estimatedArrivalTime: Date;
  returnDepartureTime?: Date;
  estimatedReturnArrivalTime?: Date;
  isRoundTrip: boolean;
}

/** Véhicule libre rendu par GET /api/vehicles/availability. */
export interface AvailableVehicle {
  id: string;
  name: string;
  licensePlate: string;
  seats: number;
}

/** Covoiturage proposé par GET /api/vehicles/availability, décrit comme l'encart de l'accueil (dates en texte ISO). */
export type SuggestedTrip = NextTripView;

interface StepSearchProps {
  onResults: (
    params: TripSearchParams,
    vehicles: AvailableVehicle[],
    suggestedTrips: SuggestedTrip[]
  ) => void;
  initialParams?: Partial<TripSearchParams>;
  /** Appelé à chaque changement du formulaire : les résultats affichés ne correspondent plus aux critères. */
  onFormChange?: () => void;
}

/** La durée ne se relit pas d'elle-même : elle est en mémoire (`loadRouteMinutes`), et un échec se relance à la main. */
const ROUTE_SWR_OPTIONS = {
  revalidateOnFocus: false,
  revalidateOnReconnect: false,
  revalidateIfStale: false,
  shouldRetryOnError: false,
};

type RouteKey = readonly ["route-minutes", number, number, number, number];

const fetchRouteKey = ([, originLng, originLat, destinationLng, destinationLat]: RouteKey) =>
  loadRouteMinutes([originLng, originLat], [destinationLng, destinationLat]);

export function StepSearch({ onResults, initialParams, onFormChange }: StepSearchProps) {
  const { data: campuses, error: campusesError, mutate: retryCampuses } = useSWR<Campus[]>("/api/campuses", fetchJson);
  const CAMPUSES = useMemo(() => campuses ?? [], [campuses]);

  const [originCampusId, setOriginCampusId] = useState(
    initialParams?.originCampusId || ""
  );

  const [destinationMode, setDestinationMode] = useState<"CAMPUS" | "OTHER">("CAMPUS");
  const [destCampusId, setDestCampusId] = useState("");

  // Set default values once campuses are loaded
  React.useEffect(() => {
    if (CAMPUSES.length > 0) {
      if (!originCampusId) setOriginCampusId(CAMPUSES[0].id);
      if (!destCampusId) setDestCampusId(CAMPUSES[1]?.id || CAMPUSES[0].id);
    }
  }, [CAMPUSES, originCampusId, destCampusId]);
  const [destinationGeo, setDestinationGeo] = useState<GeoLocation | null>(null);

  const [isRoundTripState, setIsRoundTripState] = useState(initialParams?.isRoundTrip ?? false);
  const isRoundTrip = destinationMode === "OTHER" ? true : isRoundTripState;

  const [departureDate, setDepartureDate] = useState("");
  const [departureTime, setDepartureTime] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [returnTime, setReturnTime] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  // Version du formulaire : une recherche lancée avant un changement ne rend pas ses résultats
  const formVersion = useRef(0);

  /** Signale un changement du formulaire : l'assistant efface les résultats devenus périmés. */
  const markChanged = () => {
    formVersion.current += 1;
    onFormChange?.();
  };

  const update = <T,>(setter: React.Dispatch<React.SetStateAction<T>>, value: T) => {
    setter(value);
    markChanged();
  };

  const handleIsRoundTripChange = (checked: boolean) => {
    if (destinationMode === "OTHER") return; // Forcé si "Autre"
    update(setIsRoundTripState, checked);
  };

  // ── Départ et destination choisis ──
  const originCampus = CAMPUSES.find((c) => c.id === originCampusId);
  const destCampus = destinationMode === "CAMPUS" ? CAMPUSES.find((c) => c.id === destCampusId) : undefined;
  const sameCampus = destinationMode === "CAMPUS" && !!originCampusId && originCampusId === destCampusId;
  const destinationLabel = destinationMode === "CAMPUS" ? destCampus?.name ?? "" : destinationGeo?.label ?? "";

  const origin: LngLat | null = originCampus ? [originCampus.longitude, originCampus.latitude] : null;
  const destination: LngLat | null =
    destinationMode === "CAMPUS"
      ? destCampus && !sameCampus
        ? [destCampus.longitude, destCampus.latitude]
        : null
      : destinationGeo
        ? [destinationGeo.longitude, destinationGeo.latitude]
        : null;

  // ── Durée du trajet : une lecture par paire départ-destination (piège 4) ──
  const routeKey: RouteKey | null =
    origin && destination ? ["route-minutes", origin[0], origin[1], destination[0], destination[1]] : null;
  const {
    data: routeMinutes,
    error: routeError,
    mutate: retryRoute,
  } = useSWR<number, Error, RouteKey | null>(routeKey, fetchRouteKey, ROUTE_SWR_OPTIONS);

  const duration: RouteDuration = !routeKey
    ? { status: "idle" }
    : routeMinutes !== undefined
      ? { status: "known", minutes: routeMinutes }
      : routeError
        ? { status: "unknown", message: routeError.message || "Le serveur n'a pas répondu comme prévu." }
        : { status: "loading" };

  // Recalculé à chaque rendu, donc à chaque frappe, sans appel
  const estimate = estimateTrip({
    departureDate,
    departureTime,
    isRoundTrip,
    returnDate,
    returnTime,
    duration,
    destinationLabel,
    returnLabel: originCampus?.name ?? "",
  });

  // ── Prochain départ disponible (demande 6, D83 à D85) ──
  const nextFrom = nextDepartureFrom(departureDate, new Date());
  let nextDepartureKey: string | null = null;
  if (originCampus && destination) {
    const query = new URLSearchParams({ originCampusId: originCampus.id });
    if (destinationMode === "CAMPUS" && destCampus) query.set("destinationCampusId", destCampus.id);
    else if (destinationGeo) query.set("destinationOtherLabel", destinationGeo.label);
    if (nextFrom) query.set("from", nextFrom);
    nextDepartureKey = `/api/trips/next-departure?${query}`;
  }
  const { data: nextDepartureData } = useSWR<{ nextDeparture: NextTripView | null }>(nextDepartureKey, fetchJson, {
    revalidateOnFocus: false,
  });
  const nextDeparture = nextDepartureKey ? nextDepartureData?.nextDeparture ?? null : null;

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();

    if (CAMPUSES.length === 0) return;
    const searchedVersion = formVersion.current;

    if (sameCampus) {
      toast.error("L'origine et la destination ne peuvent pas être le même campus.");
      return;
    }
    if (!originCampus) {
      toast.error("Campus de départ invalide.");
      return;
    }
    // Jamais d'heure d'arrivée inventée (défaut 3) : sans durée connue, la recherche ne part pas
    if (estimate.blocker || !estimate.departure || !estimate.arrival) {
      toast.error(estimate.blocker ?? "Veuillez renseigner la date et l'heure de départ.");
      return;
    }

    const params: TripSearchParams = {
      originCampusId,
      originLabel: originCampus.name,
      destinationText: destinationLabel,
      destinationCampusId: destinationMode === "CAMPUS" ? destCampusId : undefined,
      destinationLatitude: destinationMode === "OTHER" ? destinationGeo?.latitude : undefined,
      destinationLongitude: destinationMode === "OTHER" ? destinationGeo?.longitude : undefined,
      departureTime: estimate.departure,
      estimatedArrivalTime: estimate.arrival,
      returnDepartureTime: estimate.returnDeparture ?? undefined,
      estimatedReturnArrivalTime: estimate.returnArrival ?? undefined,
      isRoundTrip,
    };

    setIsLoading(true);
    try {
      // fetchJson : une erreur porte le message du serveur (défaut 4)
      const data = await fetchAvailability(params);

      // Le formulaire a changé pendant la recherche : ces résultats ne valent plus pour lui
      if (searchedVersion !== formVersion.current) return;
      onResults(params, data.availableVehicles, data.suggestedTrips);
    } catch (error) {
      toast.error((error instanceof Error && error.message) || "Erreur lors de la recherche des véhicules.");
    } finally {
      setIsLoading(false);
    }
  };

  if (campusesError) {
    return (
      <ErrorState
        title="Impossible de charger les campus"
        description={campusesError.message}
        onRetry={() => retryCampuses()}
        compact
      />
    );
  }

  const today = todayLocalDate();

  return (
    <form onSubmit={handleSearch} className="flex flex-col gap-4">
      {!campuses ? (
        <div className="text-center p-4 text-muted" role="status">Chargement des campus…</div>
      ) : (
        <div className="grid-2">
          <Select
            label="Campus de départ"
            options={CAMPUSES.map(c => ({ value: c.id, label: c.name }))}
            value={originCampusId}
            onChange={(e) => update(setOriginCampusId, e.target.value)}
            required
          />

          <div className="form-field">
            <label className="form-label">Destination</label>
            <div className="flex flex-col gap-2">
              <Select
                options={[
                  ...CAMPUSES.map(c => ({ value: c.id, label: c.name })),
                  { value: "OTHER", label: "Autre adresse externe..." }
                ]}
                value={destinationMode === "CAMPUS" ? destCampusId : "OTHER"}
                onChange={(e) => {
                  if (e.target.value === "OTHER") {
                    setDestinationMode("OTHER");
                  } else {
                    setDestinationMode("CAMPUS");
                    setDestCampusId(e.target.value);
                  }
                  markChanged();
                }}
              />
              {destinationMode === "OTHER" && (
                <div className="animate-slide-up mt-1">
                  <AddressAutocomplete
                    placeholder="Rechercher une adresse (API BAN)..."
                    onSelect={(location) => update<GeoLocation | null>(setDestinationGeo, location)}
                    defaultValue={initialParams?.destinationText}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="grid-2">
        <DatePickerInput
          label="Date de départ"
          value={departureDate}
          onChange={(value) => update(setDepartureDate, value)}
          minDate={today}
        />
        <div>
          <Input
            type="time"
            label="Heure de départ"
            value={departureTime}
            onChange={(e) => update(setDepartureTime, e.target.value)}
            required
          />
          {/* Demande 5 : l'arrivée estimée sous l'heure de départ, recalculée à chaque changement d'heure */}
          <div className="trip-estimate" aria-live="polite">
            {estimate.arrivalText && <div className="trip-estimate-arrival">{estimate.arrivalText}</div>}
            {estimate.durationText && <div>{estimate.durationText}</div>}
            {estimate.durationError && (
              <div className="trip-estimate-error" role="alert">
                <span>{estimate.durationError}</span>
                <Button type="button" variant="secondary" size="sm" onClick={() => retryRoute()}>
                  <RefreshCw size={14} aria-hidden="true" />
                  Réessayer le calcul
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3 mt-4 mb-6">
        <div className="trip-type-toggle">
          <button
            type="button"
            className={`toggle-btn ${!isRoundTrip ? "active" : ""}`}
            onClick={() => handleIsRoundTripChange(false)}
            disabled={destinationMode === "OTHER"}
          >
            Aller simple
          </button>
          <button
            type="button"
            className={`toggle-btn ${isRoundTrip ? "active" : ""}`}
            onClick={() => handleIsRoundTripChange(true)}
            disabled={destinationMode === "OTHER"}
          >
            Aller-retour
          </button>
        </div>
      </div>

      {isRoundTrip && (
        <div className="grid-2" style={{ background: 'var(--color-background)', padding: '1rem', borderRadius: 'var(--radius-md)' }}>
          <DatePickerInput
            label="Date de retour"
            value={returnDate}
            onChange={(value) => update(setReturnDate, value)}
            minDate={departureDate || today}
          />
          <div>
            <Input
              type="time"
              label="Heure de retour"
              value={returnTime}
              onChange={(e) => update(setReturnTime, e.target.value)}
              required
            />
            {/* L'arrivée du retour, ou le refus d'un retour avant l'arrivée de l'aller, avant tout clic */}
            <div className="trip-estimate" aria-live="polite">
              {estimate.returnArrivalText && <div className="trip-estimate-arrival">{estimate.returnArrivalText}</div>}
              {estimate.returnError && (
                <div className="trip-estimate-error" role="alert">
                  {estimate.returnError}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Demande 6 : le prochain covoiturage du campus vers la destination choisie, rien s'il n'y en a pas */}
      {nextDeparture && originCampus && (
        <div className="next-departure">
          <div className="next-departure-title">Prochain départ disponible</div>
          <p className="text-sm mb-2" style={{ color: "var(--color-text-secondary)" }}>
            De {originCampus.name} vers {destinationLabel}, à partir{" "}
            {nextFrom ? `du ${formatDay(new Date(nextFrom))}` : "de maintenant"} : un collègue part déjà, vous
            pouvez le rejoindre.
          </p>
          <CarpoolTripCard trip={nextDeparture} title="Covoiturage" />
        </div>
      )}

      <div className="search-submit-container">
        <Button
          type="submit"
          variant="primary"
          isLoading={isLoading}
          className="search-submit-btn"
        >
          <Search size={20} className="mr-2" />
          Rechercher des véhicules disponibles
        </Button>
      </div>
    </form>
  );
}
