"use client";

import React, { use, useState } from 'react';
import useSWR from 'swr';
import { VehicleCalendar, type CalendarTrip } from '@/components/vehicles/VehicleCalendar';
import { ErrorState } from '@/components/ui/PageState';
import { ArrowLeft, Car } from 'lucide-react';
import Link from 'next/link';
import type { TripsResponse } from '@/hooks/use-trips';
import type { VehicleWithPosition } from '@/hooks/use-vehicles';
import { FetchError, fetchJson } from '@/lib/utils/fetch-json';
import { Badge } from '@/components/ui/Badge';
import { getCalendarRange, type CalendarView } from '@/lib/utils/calendar';
import { formatPeriod, UNAVAILABILITY_LABELS, type UnavailabilityItem } from '@/lib/utils/unavailability';

// Les périodes d'indisponibilité (motif et dates ; le commentaire seulement pour un admin, D67) viennent avec le véhicule,
// et le battement réglé par l'admin, pour les créneaux cliquables (D87)
type VehicleData = Pick<VehicleWithPosition, 'id' | 'name' | 'licensePlate'> & {
  unavailabilities?: UnavailabilityItem[];
  bufferMinutes?: number;
};

/** Le battement par défaut (`buffer_minutes`), si la route ne le rend pas. */
const DEFAULT_BUFFER_MINUTES = 30;

/** Trajets lus par période : la route en rend 100 au plus ; au-delà, l'écran le dit. */
const TRIPS_PER_PERIOD = 100;

export default function VehicleCalendarPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);

  // La vue et la date affichées : elles décident de la période chargée (défaut 6)
  const [view, setView] = useState<CalendarView>('week');
  const [date, setDate] = useState(() => new Date());
  const { from, to } = getCalendarRange(view, date);

  const { data: vehicleData, error: vehicleError, isLoading: vehicleLoading, mutate: mutateVehicle } = useSWR<VehicleData>(
    `/api/vehicles/${resolvedParams.id}`,
    fetchJson
  );

  // Tous les trajets du véhicule qui chevauchent la période affichée : passés, en cours et à venir
  const tripsQuery = new URLSearchParams({
    vehicleId: resolvedParams.id,
    from: from.toISOString(),
    to: to.toISOString(),
    limit: String(TRIPS_PER_PERIOD),
  });
  const { data: tripsData, error: tripsError, isLoading: tripsLoading, mutate: mutateTrips } = useSWR<TripsResponse>(
    `/api/trips?${tripsQuery.toString()}`,
    fetchJson,
    // Garde les trajets affichés pendant le chargement de la période suivante (pas de saut de l'écran)
    { keepPreviousData: true }
  );

  const backLink = (
    <Link href="/dashboard" className="btn btn-secondary">
      Retour au tableau de bord
    </Link>
  );

  if (vehicleLoading) {
    return (
      <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '24px 0' }} role="status" aria-label="Chargement du calendrier">
        <div className="skeleton" style={{ height: '600px' }} />
      </div>
    );
  }

  if (vehicleError || !vehicleData) {
    const notFound = vehicleError instanceof FetchError && vehicleError.status === 404;
    return (
      <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '24px 0' }}>
        <ErrorState
          title={notFound ? "Véhicule introuvable" : "Impossible de charger le calendrier de ce véhicule"}
          description={notFound ? "Ce véhicule n'existe pas, ou il a été supprimé." : vehicleError?.message}
          onRetry={notFound ? undefined : () => mutateVehicle()}
          action={backLink}
        />
      </div>
    );
  }

  const trips = tripsData?.trips ?? [];
  const total = tripsData?.pagination.total ?? 0;
  const unavailabilities = vehicleData.unavailabilities ?? [];

  const calendarTrips: CalendarTrip[] = trips.map((t) => ({
    id: t.id,
    departureTime: t.departureTime,
    endTime: t.estimatedReturnArrivalTime ?? t.estimatedArrivalTime,
    type: t.type,
    driverName: t.driverDisplayName,
    origin: t.originCampus.name,
    // Campus, sinon l'adresse « Autre » : un trajet enregistré avec le mauvais type garde sa destination (défaut 1)
    destination: t.destinationCampus?.name ?? t.destinationOtherLabel ?? "",
  }));

  // Ligne d'état sous la légende : jamais un calendrier incomplet ou en chargement sans le dire
  let notice: React.ReactNode = null;
  if (tripsLoading) {
    notice = "Chargement des trajets de la période…";
  } else if (total > trips.length) {
    notice = `Cette période compte ${total} trajets : le calendrier n'affiche que les ${trips.length} premiers.`;
  } else if (total === 0) {
    notice = "Aucun trajet sur cette période.";
  }

  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '24px 0' }}>
      <div style={{ marginBottom: '24px' }}>
        <Link href="/dashboard" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: 'var(--color-text-secondary)', fontWeight: 500, textDecoration: 'none', marginBottom: '16px' }}>
          <ArrowLeft size={18} /> Retour au tableau de bord
        </Link>
        <h1 style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--color-primary)', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <Car size={32} /> Calendrier - {vehicleData.name}
        </h1>
        <p style={{ color: 'var(--color-text-secondary)', fontSize: '1.1rem' }}>
          Immatriculation : {vehicleData.licensePlate}
        </p>
      </div>

      {unavailabilities.length > 0 && (
        <ul style={{ listStyle: 'none', margin: '0 0 16px', padding: 0, display: 'flex', flexDirection: 'column', gap: '8px' }} aria-label="Indisponibilités du véhicule">
          {unavailabilities.map((u) => (
            <li key={u.id} style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <Badge variant={u.reason === 'MAINTENANCE' ? 'danger' : 'warning'}>{UNAVAILABILITY_LABELS[u.reason]}</Badge>
              <span>{formatPeriod(u.startsAt, u.endsAt)}</span>
              {u.comment && <span style={{ color: 'var(--color-text-secondary)' }}>— {u.comment}</span>}
            </li>
          ))}
        </ul>
      )}

      {tripsError ? (
        <ErrorState
          title="Impossible de charger les trajets de ce véhicule"
          description={tripsError.message}
          onRetry={() => mutateTrips()}
          action={backLink}
        />
      ) : (
        <VehicleCalendar
          trips={calendarTrips}
          unavailabilities={unavailabilities}
          view={view}
          date={date}
          onNavigate={(nextView, nextDate) => {
            setView(nextView);
            setDate(nextDate);
          }}
          notice={notice}
          // D87 : créneaux libres cliquables, une fois tous les trajets de la période chargés (jamais sur ceux d'une
          // autre période, ni sur une période de plus de 100 trajets, dont le calendrier ne voit qu'une partie)
          booking={tripsLoading || total > trips.length ? null : {
            vehicleId: vehicleData.id,
            vehicleName: vehicleData.name,
            bufferMinutes: vehicleData.bufferMinutes ?? DEFAULT_BUFFER_MINUTES,
          }}
        />
      )}
    </div>
  );
}
