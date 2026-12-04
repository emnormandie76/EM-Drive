// Modale admin d'un trajet. Défaut 13 du chantier « améliorations et défauts » (D90, D97, règle de D86) : elle ne lit
// plus l'itinéraire à son ouverture ; les durées du trajet enregistré servent tant que le départ et la destination ne
// changent pas (D61) ; sinon la durée se lit une fois par paire, et si elle manque, la modale dit la cause, propose
// « Réessayer le calcul » et l'enregistrement ne part pas (règles dans `admin-trip-times.ts`, testées).
import React, { useState, useEffect } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import {
  UserSearchAutocomplete,
  UserSuggestion,
} from "@/components/ui/UserSearchAutocomplete";
import { DatePickerInput } from "@/components/ui/CustomCalendarPicker";
import { useRouteDuration } from "@/hooks/use-geo";
import type { AdminTrip } from "@/hooks/use-trips";
import type { Campus, VehicleWithPosition } from "@/hooks/use-vehicles";
import type { TripType } from "@/generated/prisma/enums";
import { adminDurationSource, adminTripEstimate, type AdminDurationSource } from "@/lib/utils/admin-trip-times";
import { fetchJson } from "@/lib/utils/fetch-json";
import { toLocalFields, todayLocalDate } from "@/lib/utils/local-datetime";
import { tripReturnPlace } from "@/lib/utils/trip-places";
import "@/components/trips/trips.css";

interface AdminEditTripModalProps {
  isOpen: boolean;
  onClose: () => void;
  trip: AdminTrip | null; // The trip object to edit
  onSuccess: () => void;
}

/** Corps envoyé à PATCH /api/trips/[id] (validé côté serveur par updateTripSchema). */
interface TripUpdatePayload {
  vehicleId: string;
  type: string;
  originCampusId: string;
  departureTime: string;
  estimatedArrivalTime: string;
  status: string;
  driverSub?: string;
  driverEmail?: string;
  destinationCampusId: string | null;
  destinationOtherLabel: string | null;
  returnDepartureTime: string | null;
  estimatedReturnArrivalTime: string | null;
}

export function AdminEditTripModal({
  isOpen,
  onClose,
  trip,
  onSuccess,
}: AdminEditTripModalProps) {
  const { data: campuses } = useSWR<Campus[]>("/api/campuses", fetchJson);
  const { data: vehicles } = useSWR<VehicleWithPosition[]>("/api/vehicles", fetchJson);

  const [isLoading, setIsLoading] = useState(false);

  // Champs du formulaire, remplis dès le premier rendu (la modale se monte avec son trajet) : vide, le calcul de la
  // durée dirait une cause fausse le temps d'un rendu. L'effet ci-dessous les remet si le trajet change.
  const [vehicleId, setVehicleId] = useState(trip?.vehicleId ?? "");
  const [type, setType] = useState<string>(trip?.type ?? "ONE_WAY");
  const [originCampusId, setOriginCampusId] = useState(trip?.originCampusId ?? "");
  const [destinationCampusId, setDestinationCampusId] = useState(trip?.destinationCampusId ?? "");
  const [destinationOtherLabel, setDestinationOtherLabel] = useState(trip?.destinationOtherLabel ?? "");
  const [status, setStatus] = useState<string>(trip?.status ?? "SCHEDULED");

  const [departureDate, setDepartureDate] = useState(() => (trip ? toLocalFields(trip.departureTime).date : ""));
  const [departureTime, setDepartureTime] = useState(() => (trip ? toLocalFields(trip.departureTime).time : ""));

  const [returnDate, setReturnDate] = useState(() =>
    trip?.returnDepartureTime ? toLocalFields(trip.returnDepartureTime).date : "",
  );
  const [returnTime, setReturnTime] = useState(() =>
    trip?.returnDepartureTime ? toLocalFields(trip.returnDepartureTime).time : "",
  );

  const [driver, setDriver] = useState<UserSuggestion | null>(() =>
    trip?.driverSub ? { sub: trip.driverSub, name: trip.driverDisplayName || "", email: trip.driverEmail || "" } : null,
  );

  useEffect(() => {
    if (trip && isOpen) {
      setVehicleId(trip.vehicleId || "");
      setType(trip.type || "ONE_WAY");
      setOriginCampusId(trip.originCampusId || "");
      setDestinationCampusId(trip.destinationCampusId || "");
      setDestinationOtherLabel(trip.destinationOtherLabel || "");

      // Date (AAAA-MM-JJ) et heure (HH:MM) à l'heure du navigateur
      const departure = toLocalFields(trip.departureTime);
      setDepartureDate(departure.date);
      setDepartureTime(departure.time);

      const returnFields = trip.returnDepartureTime ? toLocalFields(trip.returnDepartureTime) : null;
      setReturnDate(returnFields?.date ?? "");
      setReturnTime(returnFields?.time ?? "");

      setStatus(trip.status || "SCHEDULED");

      if (trip.driverSub) {
        setDriver({
          sub: trip.driverSub,
          name: trip.driverDisplayName || "",
          email: trip.driverEmail || "",
        });
      } else {
        setDriver(null);
      }
    }
  }, [trip, isOpen]);

  // ── Durée du trajet (défaut 13) : celles du trajet enregistré, ou l'itinéraire d'une nouvelle paire ──
  const isRoundTrip = type !== "ONE_WAY";
  const durationSource: AdminDurationSource = trip
    ? adminDurationSource(trip, { originCampusId, destinationCampusId }, campuses)
    : { kind: "waiting" };
  const { duration: routeDuration, retry: retryRoute } = useRouteDuration(
    durationSource.kind === "route" ? durationSource.origin : null,
    durationSource.kind === "route" ? durationSource.destination : null,
  );

  const originName = campuses?.find((c) => c.id === originCampusId)?.name ?? trip?.originCampus.name ?? "";
  const destinationLabel = destinationCampusId
    ? (campuses?.find((c) => c.id === destinationCampusId)?.name ?? "")
    : destinationOtherLabel;
  const returnLabel =
    tripReturnPlace({ type: type as TripType, originCampus: { name: originName }, returnCampus: trip?.returnCampus }) ??
    originName;

  // Recalculé à chaque rendu, donc à chaque frappe, sans appel
  const estimate = adminTripEstimate({
    source: durationSource,
    route: routeDuration,
    departureDate,
    departureTime,
    isRoundTrip,
    returnDate,
    returnTime,
    destinationLabel,
    returnLabel,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trip) return;

    // Jamais d'heure d'arrivée inventée (défaut 13, D86) : sans durée connue, rien ne part
    const { departure, arrival, returnDeparture, returnArrival } = estimate;
    if (estimate.blocker || !departure || !arrival) {
      toast.error(estimate.blocker ?? "Veuillez renseigner la date et l'heure de départ.");
      return;
    }
    if (isRoundTrip && (!returnDeparture || !returnArrival)) {
      toast.error("Veuillez renseigner la date et l'heure de retour.");
      return;
    }

    setIsLoading(true);

    const payload: TripUpdatePayload = {
      vehicleId,
      type,
      originCampusId,
      departureTime: departure.toISOString(),
      estimatedArrivalTime: arrival.toISOString(),
      status,
      // Le sub et l'adresse seulement : un nouveau conducteur est relu dans l'annuaire, un conducteur inchangé
      // garde ses valeurs en base (D24)
      ...(driver && { driverSub: driver.sub, driverEmail: driver.email }),
      destinationCampusId: destinationCampusId || null,
      destinationOtherLabel: destinationCampusId ? null : destinationOtherLabel,
      returnDepartureTime: isRoundTrip && returnDeparture ? returnDeparture.toISOString() : null,
      estimatedReturnArrivalTime: isRoundTrip && returnArrival ? returnArrival.toISOString() : null,
    };

    try {
      const res = await fetch(`/api/trips/${trip.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Erreur lors de la modification.");
      }

      toast.success("Trajet modifié avec succès.");
      onSuccess();
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erreur lors de la modification.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Modifier le trajet (Admin)">
      <form
        onSubmit={handleSubmit}
        style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
      >
        <div>
          <label
            style={{
              display: "block",
              marginBottom: "0.5rem",
              fontWeight: "500",
            }}
          >
            Conducteur
          </label>
          <UserSearchAutocomplete
            placeholder="Rechercher un conducteur..."
            defaultValue={
              trip?.driverDisplayName
                ? `${trip.driverDisplayName} (${trip.driverEmail})`
                : ""
            }
            // Un passager du trajet ne peut pas en devenir le conducteur (le serveur le refuse aussi)
            excludeSubs={trip?.passengers.map((p) => p.userSub)}
            onSelect={(user) => setDriver(user)}
          />
        </div>

        <div>
          <label
            style={{
              display: "block",
              marginBottom: "0.5rem",
              fontWeight: "500",
            }}
          >
            Véhicule
          </label>
          <Select
            value={vehicleId}
            onChange={(e) => setVehicleId(e.target.value)}
            options={[
              { value: "", label: "Sélectionner un véhicule" },
              ...(vehicles || []).map((v) => ({
                value: v.id,
                label: `${v.name} (${v.licensePlate})`,
              })),
            ]}
            required
            style={{ width: "100%" }}
          />
        </div>

        <div>
          <label
            style={{
              display: "block",
              marginBottom: "0.5rem",
              fontWeight: "500",
            }}
          >
            Statut
          </label>
          <Select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            options={[
              { value: "SCHEDULED", label: "Planifié" },
              { value: "CANCELLED", label: "Annulé" },
            ]}
            required
            style={{ width: "100%" }}
          />
        </div>

        <div>
          <label
            style={{
              display: "block",
              marginBottom: "0.5rem",
              fontWeight: "500",
            }}
          >
            Type de trajet
          </label>
          <Select
            value={type}
            onChange={(e) => setType(e.target.value)}
            options={[
              { value: "ONE_WAY", label: "Aller simple" },
              { value: "ROUND_TRIP", label: "Aller-retour" },
              { value: "ROUND_TRIP_OTHER", label: "Aller-retour prolongé" },
            ]}
            required
            style={{ width: "100%" }}
          />
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "0 1rem" }}>
          <div style={{ flex: 1, minWidth: "140px" }}>
            <label
              style={{
                display: "block",
                marginBottom: "0.5rem",
                fontWeight: "500",
              }}
            >
              Origine
            </label>
            <Select
              value={originCampusId}
              onChange={(e) => setOriginCampusId(e.target.value)}
              options={[
                { value: "", label: "Sélectionner un campus" },
                ...(campuses || []).map((c) => ({
                  value: c.id,
                  label: c.name,
                })),
              ]}
              required
              style={{ width: "100%" }}
            />
          </div>
          <div style={{ flex: 1, minWidth: "140px" }}>
            <label
              style={{
                display: "block",
                marginBottom: "0.5rem",
                fontWeight: "500",
              }}
            >
              Destination Campus
            </label>
            <Select
              value={destinationCampusId}
              onChange={(e) => {
                setDestinationCampusId(e.target.value);
                if (e.target.value) setDestinationOtherLabel("");
              }}
              options={[
                { value: "", label: "Autre destination..." },
                ...(campuses || []).map((c) => ({
                  value: c.id,
                  label: c.name,
                })),
              ]}
              style={{ width: "100%" }}
            />
          </div>
        </div>

        {!destinationCampusId && (
          <div>
            <label
              style={{
                display: "block",
                marginBottom: "0.5rem",
                fontWeight: "500",
              }}
            >
              Destination (Autre)
            </label>
            <Input
              type="text"
              value={destinationOtherLabel}
              onChange={(e) => setDestinationOtherLabel(e.target.value)}
              placeholder="Adresse ou nom du lieu"
              required={!destinationCampusId}
              style={{ width: "100%" }}
            />
          </div>
        )}

        <div
          style={{
            display: "flex",
            gap: "1rem",
            alignItems: "flex-start",
            flexDirection: "column",
          }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "0 1rem",
              width: "100%",
              // En haut : le calendrier ouvert sous la date ne fait pas descendre l'heure
              alignItems: "flex-start",
            }}
          >
            <div style={{ flex: 1, minWidth: "140px" }}>
              <DatePickerInput
                label="Date de départ"
                value={departureDate}
                onChange={setDepartureDate}
                minDate={todayLocalDate()}
                inline
              />
            </div>
            <div style={{ flex: 1, minWidth: "140px" }}>
              <Input
                label="Heure de départ"
                type="time"
                value={departureTime}
                onChange={(e) => setDepartureTime(e.target.value)}
                required
                style={{ width: "100%" }}
              />
            </div>
          </div>
          {/* L'arrivée estimée, comme dans la réservation ; sans durée, la cause et rien d'inventé (défaut 13) */}
          <div className="trip-estimate" aria-live="polite" style={{ marginBottom: 0 }}>
            {estimate.arrivalText && <div className="trip-estimate-arrival">{estimate.arrivalText}</div>}
            {estimate.durationText && <div>{estimate.durationText}</div>}
            {estimate.durationError && (
              <div className="trip-estimate-error" role="alert">
                <span>{estimate.durationError}</span>
                {durationSource.kind === "route" && (
                  <Button type="button" variant="secondary" size="sm" onClick={retryRoute}>
                    <RefreshCw size={14} aria-hidden="true" />
                    Réessayer le calcul
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>

        {type !== "ONE_WAY" && (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "1rem",
              backgroundColor: "var(--color-bg-secondary)",
              borderRadius: "10px",
              padding: "1rem",
            }}
          >
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "0 1rem",
                width: "100%",
                alignItems: "flex-start",
              }}
            >
              <div style={{ flex: 1, minWidth: "140px" }}>
                <DatePickerInput
                  label="Date de retour"
                  value={returnDate}
                  onChange={setReturnDate}
                  minDate={departureDate || todayLocalDate()}
                  inline
                />
              </div>
              <div style={{ flex: 1, minWidth: "140px" }}>
                <Input
                  label="Heure de retour"
                  type="time"
                  value={returnTime}
                  onChange={(e) => setReturnTime(e.target.value)}
                  required
                  style={{ width: "100%" }}
                />
              </div>
            </div>
            {/* L'arrivée du retour, ou le refus d'un retour avant l'arrivée de l'aller, avant tout clic */}
            <div className="trip-estimate" aria-live="polite" style={{ marginBottom: 0 }}>
              {estimate.returnArrivalText && <div className="trip-estimate-arrival">{estimate.returnArrivalText}</div>}
              {estimate.returnError && (
                <div className="trip-estimate-error" role="alert">
                  {estimate.returnError}
                </div>
              )}
            </div>
          </div>
        )}

        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: "1rem",
            marginTop: "1rem",
          }}
        >
          <Button
            variant="ghost"
            type="button"
            onClick={onClose}
            disabled={isLoading}
          >
            Annuler
          </Button>
          <Button variant="primary" type="submit" disabled={isLoading}>
            {isLoading ? "Enregistrement..." : "Enregistrer"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
