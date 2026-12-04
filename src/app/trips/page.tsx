"use client";

// Page Trajets : liste filtrable (statut, campus de départ, véhicule, date). Étape 5 du chantier « améliorations et
// défauts » : filtre par véhicule (demande 8, D93) ; le total, et les trajets chargés par tranches de 20 avec
// « Afficher plus » (défaut 7, D94 : la page s'arrêtait aux 20 premiers sans le dire). Règles dans `trip-list.ts`.

import React, { useState } from 'react';
import useSWR from 'swr';
import useSWRInfinite from 'swr/infinite';
import { SearchX } from 'lucide-react';
import { TripCard } from '@/components/trips/TripCard';
import { DatePickerInput } from '@/components/ui/CustomCalendarPicker';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/PageState';
import type { Campus, VehicleWithPosition } from '@/hooks/use-vehicles';
import type { TripsResponse } from '@/hooks/use-trips';
import { fetchJson } from '@/lib/utils/fetch-json';
import { mergeTripPages, tripCountLabel, tripsPageKey, vehicleFilterOptions } from '@/lib/utils/trip-list';

// Une carte fait 320 px au plus étroit, sauf sur un écran plus étroit qu'elle
const CARD_GRID: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(min(320px, 100%), 1fr))',
  gap: '24px',
};

export default function TripsPage() {
  const [statusFilter, setStatusFilter] = useState('upcoming');
  const [campusFilter, setCampusFilter] = useState('');
  const [vehicleFilter, setVehicleFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');

  // Sans campus ni véhicules (erreur de lecture), les filtres ne proposent que « Tous »
  const { data: campuses = [] } = useSWR<Campus[]>('/api/campuses', fetchJson);
  const { data: vehicles } = useSWR<VehicleWithPosition[]>('/api/vehicles', fetchJson);

  // Tranches de 20 ; un changement de filtre change l'adresse de la première, et la liste repart de 20 (D94)
  const filters = { status: statusFilter, originCampusId: campusFilter, vehicleId: vehicleFilter, date: dateFilter };
  const { data: pages, error, isLoading, size, setSize, mutate } = useSWRInfinite<TripsResponse>(
    (pageIndex, previousPage) => tripsPageKey(filters, pageIndex, previousPage),
    fetchJson,
    { revalidateOnFocus: true }
  );

  const { trips, total, hasMore } = mergeTripPages(pages);
  // La tranche demandée par « Afficher plus » n'est pas encore arrivée
  const isLoadingMore = pages !== undefined && pages.length < size;

  const resetFilters = () => {
    setStatusFilter('upcoming');
    setCampusFilter('');
    setVehicleFilter('');
    setDateFilter('');
  };

  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '24px 0' }}>
      <div style={{ marginBottom: '32px' }}>
        <h1 style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--color-primary)', marginBottom: '8px' }}>
          Rechercher un trajet
        </h1>
        <p style={{ color: 'var(--color-text-secondary)', fontSize: '1.1rem' }}>
          Trouvez un trajet existant pour faire du covoiturage.
        </p>
      </div>

      {/* Filtres */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
        gap: '16px',
        marginBottom: '32px',
        backgroundColor: 'var(--color-surface)',
        padding: '24px',
        borderRadius: 'var(--radius-lg)',
        boxShadow: 'var(--shadow-sm)'
      }}>
        <Select
          label="Statut"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          options={[
            { value: "upcoming", label: "À venir" },
            { value: "past", label: "Passés" },
            { value: "all", label: "Tous" }
          ]}
        />

        <Select
          label="Campus de départ"
          value={campusFilter}
          onChange={(e) => setCampusFilter(e.target.value)}
          options={[
            { value: "", label: "Tous les campus" },
            ...campuses.map(c => ({ value: c.id, label: c.name }))
          ]}
        />

        <Select
          label="Véhicule"
          value={vehicleFilter}
          onChange={(e) => setVehicleFilter(e.target.value)}
          options={vehicleFilterOptions(vehicles)}
        />

        {/* Un filtre, pas une réservation : les jours passés se choisissent aussi (« Passés », « Tous ») */}
        <DatePickerInput
          label="Date du trajet"
          value={dateFilter}
          onChange={(val) => setDateFilter(val)}
          allowPastDates
        />
      </div>

      {/* Liste des trajets */}
      {isLoading ? (
        <div style={CARD_GRID} role="status" aria-label="Chargement des trajets">
          {[1, 2, 3].map(i => (
            <div key={i} className="skeleton" style={{ height: '300px' }} />
          ))}
        </div>
      ) : error && trips.length === 0 ? (
        <ErrorState
          title="Impossible de charger les trajets"
          description={error.message}
          onRetry={() => mutate()}
        />
      ) : trips.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="Aucun trajet ne correspond à vos critères"
          description="Changez de statut, de campus, de véhicule ou de date, ou repartez de zéro."
          action={
            <button onClick={resetFilters} className="btn btn-outline">
              Réinitialiser les filtres
            </button>
          }
        />
      ) : (
        <>
          <p role="status" style={{ marginBottom: '16px', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
            {tripCountLabel(total)}
          </p>
          <div style={CARD_GRID}>
            {trips.map(trip => (
              <TripCard key={trip.id} trip={trip} />
            ))}
          </div>
          {error ? (
            <div style={{ marginTop: '24px' }}>
              <ErrorState
                title="Impossible de charger la suite"
                description={error.message}
                onRetry={() => mutate()}
              />
            </div>
          ) : hasMore && (
            <div style={{ display: 'flex', justifyContent: 'center', marginTop: '32px' }}>
              <Button variant="secondary" onClick={() => setSize(size + 1)} disabled={isLoadingMore}>
                {isLoadingMore ? 'Chargement…' : 'Afficher plus'}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
