// src/app/trips/new/page.tsx
// Étape 4 du chantier « améliorations et défauts » (demande 7, défaut 5, D87, D88) : l'adresse peut préremplir le
// véhicule demandé, le campus de départ, la date et l'heure (`parseBookingPrefill` : une valeur illisible s'ignore).
// Avec un véhicule, le campus de départ est celui où il sera à l'heure choisie, lu une fois par le serveur, avant
// d'afficher le formulaire (sinon la durée de la paire par défaut se lirait pour rien, piège 4), sans texte
// d'explication (D92). Préremplir n'est jamais réserver : la recherche et l'écriture décident.
"use client";

import React, { Suspense, useMemo, useState } from "react";
import useSWR from "swr";
import { TripWizard } from "@/components/trips/TripWizard";
import { LoadingState } from "@/components/ui/PageState";
import { useSearchParams } from "next/navigation";
import { parseBookingPrefill, positionInstant } from "@/lib/utils/booking-prefill";
import { FetchError, fetchJson } from "@/lib/utils/fetch-json";
import type { VehiclePositionView } from "@/components/trips/requested-vehicle";
import "@/components/dashboard/dashboard.css";

/** La position se lit une fois, à l'ouverture (D88) : jamais relue d'elle-même. */
const POSITION_SWR_OPTIONS = {
  revalidateOnFocus: false,
  revalidateOnReconnect: false,
  revalidateIfStale: false,
  shouldRetryOnError: false,
};

function TripWizardWrapper() {
  const searchParams = useSearchParams();
  // L'instant d'ouverture : la lecture de l'adresse et l'heure de la position n'en dépendent qu'une fois
  const [openedAt] = useState(() => new Date());
  const prefill = useMemo(() => parseBookingPrefill(searchParams, openedAt), [searchParams, openedAt]);
  const instant = positionInstant(prefill, openedAt);

  let positionKey: string | null = null;
  if (prefill.vehicleId) {
    const at = instant.kind === "now" ? "" : `?at=${encodeURIComponent(instant.at.toISOString())}`;
    positionKey = `/api/vehicles/${encodeURIComponent(prefill.vehicleId)}/position${at}`;
  }
  const { data: position, error: positionError, isLoading } = useSWR<VehiclePositionView, Error>(
    positionKey,
    fetchJson,
    POSITION_SWR_OPTIONS
  );

  if (positionKey && isLoading) return <LoadingState label="Lecture de la position du véhicule…" />;

  // Véhicule inconnu (404) : ignoré, sans erreur (piège 6). Autre échec : il reste demandé (en tête s'il est libre),
  // sans nom au-dessus du formulaire, et le campus de départ reste celui de l'adresse
  const unknownVehicle = positionError instanceof FetchError && positionError.status === 404;
  const vehicleId = prefill.vehicleId && !unknownVehicle ? prefill.vehicleId : null;

  return (
    <TripWizard
      prefill={{
        originCampusId: position?.campus.id ?? prefill.originCampusId,
        departureDate: prefill.date,
        departureTime: prefill.time,
        requestedVehicleId: vehicleId,
        requestedVehicle: vehicleId && position ? position.vehicle : null,
      }}
    />
  );
}

export default function NewTripPage() {
  return (
    <div className="dashboard-page animate-fade-in">
      <div className="dashboard-header">
        <div>
          <h1>Réserver un véhicule</h1>
          <p>Trouvez un véhicule disponible ou rejoignez un covoiturage en cours.</p>
        </div>
      </div>

      <section className="dashboard-section">
        {/* Next.js utilise useSearchParams, il faut l'envelopper dans Suspense sinon
           le composant force le rendu dynamique sur toute la route au moment du build */}
        <Suspense fallback={<LoadingState label="Chargement du formulaire…" />}>
          <TripWizardWrapper />
        </Suspense>
      </section>
    </div>
  );
}
