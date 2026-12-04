// src/components/trips/TripCard.tsx — Carte d'un trajet de la page Trajets. Badge de temps et lignes écrits par
// `trip-card.ts` (étape 5 du chantier « améliorations et défauts » : « En cours » pendant le trajet, défaut 12d ;
// lieu d'arrivée du retour, défaut 8 ; heures avec leur jour quand il change, D81).
import React from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Users, ChevronRight, Car, ArrowRight, ArrowLeftRight } from 'lucide-react';
import { DashboardTrip } from '@/hooks/use-trips';
import { describeTripCard, tripTimeBadge, type TripTimeBadge } from '@/lib/utils/trip-card';

/** Couleurs du badge de temps : vert à venir, bleu en cours, rouge passé. */
const TIME_BADGE_COLORS: Record<TripTimeBadge, string> = {
  'À venir': '#166534',
  'En cours': '#1d4ed8',
  'Passé': '#991b1b',
};

export function TripCard({ trip }: { trip: DashboardTrip }) {
  const seatsAvailable = trip.seatsAvailable;
  const { day, legs } = describeTripCard(trip);
  const [outbound, inbound] = legs;
  const timeBadge = tripTimeBadge(trip, new Date());

  return (
    <Card className="hover-lift" style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: '24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px', gap: '16px' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
            {trip.status === 'CANCELLED' ? (
              <Badge variant="danger">Annulé</Badge>
            ) : trip.type === 'ONE_WAY' ? (
              <Badge variant="info" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                Aller simple <ArrowRight size={12} />
              </Badge>
            ) : (
              <Badge variant="info" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', backgroundColor: 'var(--color-primary)', color: 'white' }}>
                Aller-retour <ArrowLeftRight size={12} />
              </Badge>
            )}
            
            {timeBadge && (
              <Badge style={{ backgroundColor: TIME_BADGE_COLORS[timeBadge], color: 'white', borderColor: TIME_BADGE_COLORS[timeBadge] }}>
                {timeBadge}
              </Badge>
            )}
          </div>
          <h3 style={{ fontSize: '1.125rem', fontWeight: 600, color: 'var(--color-primary)' }}>
            {day}
          </h3>
        </div>
        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <Badge variant={seatsAvailable > 0 ? 'success' : 'warning'} style={{ whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center' }}>
            <Users size={12} style={{ marginRight: '4px' }} />
            {seatsAvailable} place{seatsAvailable > 1 ? 's' : ''}
          </Badge>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', flexGrow: 1 }}>
        {/* Trajet Aller */}
        <div style={{ display: 'flex', gap: '12px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ width: '12px', height: '12px', borderRadius: '50%', backgroundColor: 'var(--color-primary)', border: '2px solid white', zIndex: 1 }} />
            <div style={{ width: '2px', height: '40px', backgroundColor: 'var(--color-border)' }} />
            <div style={{ width: '12px', height: '12px', borderRadius: '50%', backgroundColor: 'var(--color-text-secondary)', border: '2px solid white', zIndex: 1 }} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', paddingBottom: '2px' }}>
            <div>
              <span style={{ fontWeight: 600, marginRight: '8px' }}>{outbound.from.time}</span>
              <span style={{ color: 'var(--color-text-secondary)' }}>{outbound.from.place}</span>
            </div>
            <div>
              <span style={{ fontWeight: 600, marginRight: '8px' }}>{outbound.to.time}</span>
              <span style={{ color: 'var(--color-text-secondary)' }}>{outbound.to.place}</span>
            </div>
          </div>
        </div>

        {/* Trajet Retour (si applicable) */}
        {inbound && (
          <div style={{ display: 'flex', gap: '12px', marginTop: '4px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <div style={{ width: '12px', height: '12px', borderRadius: '50%', backgroundColor: 'var(--color-text-secondary)', border: '2px solid white', zIndex: 1 }} />
              <div style={{ width: '2px', height: '40px', backgroundColor: 'var(--color-border)', borderLeft: '2px dashed var(--color-border)', marginLeft: '-2px' }} />
              <div style={{ width: '12px', height: '12px', borderRadius: '50%', backgroundColor: 'var(--color-primary)', border: '2px solid white', zIndex: 1 }} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', paddingBottom: '2px' }}>
              <div>
                <span style={{ fontWeight: 600, marginRight: '8px' }}>{inbound.from.time}</span>
                <span style={{ color: 'var(--color-text-secondary)' }}>{inbound.from.place}</span>
              </div>
              <div>
                <span style={{ fontWeight: 600, marginRight: '8px' }}>{inbound.to.time}</span>
                <span style={{ color: 'var(--color-text-secondary)' }}>{inbound.to.place}</span>
              </div>
            </div>
          </div>
        )}

        {/* Conducteur et Vehicule */}
        <div style={{ marginTop: 'auto', paddingTop: '16px', borderTop: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{ width: '32px', height: '32px', borderRadius: '50%', backgroundColor: 'var(--color-primary-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-primary)', fontWeight: 600 }}>
              {trip.driverDisplayName.charAt(0)}
            </div>
            <div>
              <div style={{ fontSize: '0.875rem', fontWeight: 500 }}>{trip.driverDisplayName}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Car size={12} /> {trip.vehicle.name}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div style={{ marginTop: '16px' }}>
        <Link href={`/trips/${trip.id}`} className="btn btn-secondary" style={{ width: '100%' }}>
          Voir le trajet <ChevronRight size={16} />
        </Link>
      </div>
    </Card>
  );
}
