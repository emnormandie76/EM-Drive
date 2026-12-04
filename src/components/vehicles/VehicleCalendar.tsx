// src/components/vehicles/VehicleCalendar.tsx — Calendrier d'un véhicule, vues Semaine et Mois.
// La page tient la vue et la date, et charge les trajets de la période affichée (défaut 6). Chaque trajet est un
// lien vers sa page (demande 2) ; la place d'un trajet dans la grille de 6 h à 23 h vient de `layoutWeekTripBlock`
// (défaut 12a). Depuis l'étape 4 (demande 7, D87) : un créneau libre est un lien vers la réservation préremplie,
// au clavier comme à la souris (date et heure en vue Semaine, date seule en vue Mois) ; seuls les créneaux à venir,
// hors trajet (battement compris) et hors indisponibilité, le sont (`calendar-slots.ts`). Une indication : le serveur décide.

import React from 'react';
import Link from 'next/link';
import {
  format, startOfWeek, endOfWeek, eachDayOfInterval,
  isSameDay, isSameMonth, startOfMonth, endOfMonth,
  addWeeks, subWeeks, addMonths, subMonths
} from 'date-fns';
import { fr } from 'date-fns/locale';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import {
  formatPeriod, layoutUnavailabilityBars, UNAVAILABILITY_LABELS,
  type BarSegment, type UnavailabilityItem, type UnavailabilityReasonName
} from '@/lib/utils/unavailability';
import {
  layoutWeekTripBlock, tripOverlapsDay, WEEK_GRID_END_HOUR, WEEK_GRID_START_HOUR, WEEK_HOUR_HEIGHT,
  WEEK_MIN_BLOCK_HEIGHT, type CalendarView
} from '@/lib/utils/calendar';
import { isDayBookable, toVehicleSchedule, weekDaySlots } from '@/lib/utils/calendar-slots';
import { buildBookingHref } from '@/lib/utils/booking-prefill';
import { toLocalFields } from '@/lib/utils/local-datetime';
import { formatDay, formatTime } from '@/lib/utils/time-text';
import './vehicles.css';

/** Couleurs d'une période d'indisponibilité, distinctes de celles des trajets (D58). */
const UNAVAILABILITY_COLORS: Record<UnavailabilityReasonName, { background: string; border: string; text: string }> = {
  MAINTENANCE: { background: 'var(--color-danger-bg)', border: 'var(--color-danger)', text: 'var(--color-danger)' },
  CAR_BOOKING: { background: 'var(--color-warning-bg)', border: 'var(--color-warning)', text: 'var(--color-text)' },
};

/** Un bandeau continu pour une période de plusieurs jours : libellé une fois, flèche s'il déborde de la rangée (D71). */
function UnavailabilityBar({ segment, height }: { segment: BarSegment; height: number }) {
  const { item, startCol, endCol, lane, continuesBefore, continuesAfter } = segment;
  const colors = UNAVAILABILITY_COLORS[item.reason];
  const label = UNAVAILABILITY_LABELS[item.reason];

  return (
    <div
      data-unavailability={item.reason}
      title={`${label} — ${formatPeriod(item.startsAt, item.endsAt)}${item.comment ? ` — ${item.comment}` : ''}`}
      style={{
        gridColumn: `${startCol + 1} / ${endCol + 2}`,
        gridRow: lane + 1,
        height: `${height}px`,
        boxSizing: 'border-box',
        margin: '0 2px',
        padding: '0 6px',
        display: 'flex',
        alignItems: 'center',
        backgroundColor: colors.background,
        borderLeft: continuesBefore ? 'none' : `4px solid ${colors.border}`,
        borderRight: continuesAfter ? 'none' : undefined,
        borderRadius: `${continuesBefore ? 0 : 4}px ${continuesAfter ? 0 : 4}px ${continuesAfter ? 0 : 4}px ${continuesBefore ? 0 : 4}px`,
        color: colors.text,
        fontSize: '0.75rem',
        fontWeight: 600,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis'
      }}
    >
      {continuesBefore && '◀ '}{label}{continuesAfter && ' ▶'}
    </div>
  );
}

/** Hauteur d'un bandeau et écart entre deux voies, en pixels. */
const WEEK_BAR_HEIGHT = 22;
const MONTH_BAR_HEIGHT = 18;
const BAR_GAP = 2;

/** Trajets affichés par jour en vue Mois ; au-delà, « +n autres » mène à la vue Semaine de ce jour. */
const MONTH_TRIPS_PER_DAY = 3;

export interface CalendarTrip {
  id: string;
  departureTime: string;
  endTime: string;
  type: string;
  driverName: string;
  origin: string;
  destination: string;
}

/** Ce que lit un lecteur d'écran, et la bulle au survol : quand, d'où à où, et qui conduit. */
function describeTrip(trip: CalendarTrip): string {
  const start = new Date(trip.departureTime);
  const end = new Date(trip.endTime);
  const when = `${format(start, 'EEE d MMM HH:mm', { locale: fr })} → ${format(end, isSameDay(start, end) ? 'HH:mm' : 'EEE d MMM HH:mm', { locale: fr })}`;
  return `Trajet ${trip.origin} → ${trip.destination || 'destination inconnue'}, ${when}, conducteur : ${trip.driverName}. Ouvrir le trajet`;
}

/** Le véhicule du calendrier, pour mener à sa réservation préremplie (D87). */
export interface CalendarBooking {
  vehicleId: string;
  vehicleName: string;
  /** Le battement réglé par l'admin : un créneau qui ne le laisse pas avant un trajet n'est pas proposé. */
  bufferMinutes: number;
}

interface VehicleCalendarProps {
  trips: CalendarTrip[];
  unavailabilities?: UnavailabilityItem[];
  view: CalendarView;
  date: Date;
  /** Changement de vue ou de date : la page charge alors la nouvelle période. */
  onNavigate: (view: CalendarView, date: Date) => void;
  /** Une ligne d'état sous la légende (chargement, période vide ou trop chargée). */
  notice?: React.ReactNode;
  /** Sans lui (ou pendant le chargement des trajets), aucun créneau n'est cliquable. */
  booking?: CalendarBooking | null;
}

export function VehicleCalendar({ trips, unavailabilities = [], view, date, onNavigate, notice, booking = null }: VehicleCalendarProps) {
  // Les créneaux libres, à l'heure de ce rendu : une indication, que la recherche et l'écriture revérifient (D87)
  const now = new Date();
  const schedule = booking ? toVehicleSchedule(trips, unavailabilities, booking.bufferMinutes) : null;

  /** « Réserver Peugeot 308 Grise le jeu. 17 déc. à 10 h 00 » : ce que dit le lien d'un créneau libre. */
  const slotLabel = (start: Date, withTime: boolean) =>
    `Réserver ${booking?.vehicleName ?? 'ce véhicule'} le ${formatDay(start)}${withTime ? ` à ${formatTime(start)}` : ''}`;

  const handlePrevious = () => {
    onNavigate(view, view === 'week' ? subWeeks(date, 1) : subMonths(date, 1));
  };

  const handleNext = () => {
    onNavigate(view, view === 'week' ? addWeeks(date, 1) : addMonths(date, 1));
  };

  const handleToday = () => {
    onNavigate(view, new Date());
  };

  const getDayTrips = (day: Date) =>
    trips.filter(t => tripOverlapsDay(new Date(t.departureTime), new Date(t.endTime), day));

  const renderWeekView = () => {
    const start = startOfWeek(date, { weekStartsOn: 1 });
    const end = endOfWeek(date, { weekStartsOn: 1 });
    const days = eachDayOfInterval({ start, end });

    // Une rangée par heure, de 6 h à 22 h : la grille finit à 23 h
    const hours = Array.from({ length: WEEK_GRID_END_HOUR - WEEK_GRID_START_HOUR }, (_, i) => i + WEEK_GRID_START_HOUR);

    // Les indisponibilités : un bandeau continu par période, au-dessus des colonnes de jours (D71)
    const { segments, lanes } = layoutUnavailabilityBars(days, unavailabilities);

    return (
      <div>
        {lanes > 0 && (
          <div style={{ display: 'flex', borderTop: '1px solid var(--color-border)', borderLeft: '1px solid var(--color-border)', borderBottom: '1px solid var(--color-border)' }}>
            <div style={{ width: '60px', flexShrink: 0, borderRight: '1px solid var(--color-border)' }}></div>
            <div style={{ flexGrow: 1, minWidth: 0, display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', rowGap: `${BAR_GAP}px`, padding: '4px 0' }}>
              {segments.map(segment => (
                <UnavailabilityBar key={segment.item.id} segment={segment} height={WEEK_BAR_HEIGHT} />
              ))}
            </div>
          </div>
        )}
      <div style={{ display: 'flex', borderTop: '1px solid var(--color-border)', borderLeft: '1px solid var(--color-border)' }}>
        {/* Time column */}
        <div style={{ width: '60px', flexShrink: 0, borderRight: '1px solid var(--color-border)' }}>
          <div style={{ height: '40px', borderBottom: '1px solid var(--color-border)' }}></div>
          {hours.map(hour => (
            <div key={hour} style={{ height: `${WEEK_HOUR_HEIGHT}px`, borderBottom: '1px solid var(--color-border)', position: 'relative' }}>
              <span style={{ position: 'absolute', top: '-10px', right: '8px', fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>
                {hour}:00
              </span>
            </div>
          ))}
        </div>

        {/* Days columns */}
        <div style={{ display: 'flex', flexGrow: 1 }}>
          {days.map(day => {
            const dayTrips = getDayTrips(day);
            const isToday = isSameDay(day, new Date());

            return (
              <div key={day.toString()} style={{ flex: 1, minWidth: 0, borderRight: '1px solid var(--color-border)', position: 'relative' }}>
                {/* Header */}
                <div style={{ height: '40px', borderBottom: '1px solid var(--color-border)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', backgroundColor: isToday ? 'var(--color-primary-light)' : 'transparent' }}>
                  <span style={{ fontSize: '0.75rem', fontWeight: 600, color: isToday ? 'var(--color-primary)' : 'var(--color-text-secondary)' }}>
                    {format(day, 'EEE', { locale: fr }).toUpperCase()}
                  </span>
                  <span style={{ fontSize: '1.125rem', fontWeight: isToday ? 700 : 400, color: isToday ? 'var(--color-primary)' : 'var(--color-text)' }}>
                    {format(day, 'd')}
                  </span>
                </div>

                {/* Grid */}
                <div style={{ position: 'relative' }}>
                  {hours.map(hour => (
                    <div key={hour} style={{ height: `${WEEK_HOUR_HEIGHT}px`, borderBottom: '1px solid var(--color-border)' }}></div>
                  ))}

                  {/* D87 : un créneau d'une demi-heure libre mène à la réservation, date et heure préremplies */}
                  {booking && schedule && weekDaySlots(day, schedule, now).map(slot => {
                    if (!slot.bookable) return null;
                    const fields = toLocalFields(slot.start);
                    const label = slotLabel(slot.start, true);
                    return (
                      <Link
                        key={slot.start.getTime()}
                        href={buildBookingHref({ vehicleId: booking.vehicleId, date: fields.date, time: fields.time })}
                        prefetch={false}
                        className="calendar-slot"
                        style={{ top: `${slot.top}px`, height: `${slot.height}px` }}
                        title={label}
                        aria-label={label}
                      >
                        <span className="calendar-slot-hint" aria-hidden="true">+ {formatTime(slot.start)}</span>
                      </Link>
                    );
                  })}

                  {/* Un lien par trajet ; un trajet coupé par la grille dit son heure réelle (défaut 12a) */}
                  {dayTrips.map(trip => {
                    const block = layoutWeekTripBlock(new Date(trip.departureTime), new Date(trip.endTime), day);
                    if (!block) return null;

                    // Bloc réduit, hors de la grille : ses deux heures sur une ligne
                    const outsideGrid = block.height === WEEK_MIN_BLOCK_HEIGHT && block.startLabel !== null && block.endLabel !== null;
                    const description = describeTrip(trip);

                    return (
                      <Link
                        key={`${trip.id}-${day.toString()}`}
                        href={`/trips/${trip.id}`}
                        prefetch={false}
                        className={`calendar-trip${block.startLabel ? ' cut-start' : ''}${block.endLabel ? ' cut-end' : ''}`}
                        style={{ top: `${block.top}px`, height: `${block.height}px` }}
                        title={description}
                        aria-label={description}
                      >
                        {outsideGrid ? (
                          <span className="calendar-trip-cut">
                            {block.top === 0 ? '▲' : '▼'} {block.startLabel} → {block.endLabel}
                          </span>
                        ) : (
                          <>
                            {block.startLabel && <span className="calendar-trip-cut">▲ depuis {block.startLabel}</span>}
                            <span className="calendar-trip-title">{trip.destination}</span>
                            <span className="calendar-trip-driver">{trip.driverName}</span>
                            {block.endLabel && <span className="calendar-trip-cut at-end">▼ jusqu&apos;à {block.endLabel}</span>}
                          </>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      </div>
    );
  };

  const renderMonthView = () => {
    const start = startOfWeek(startOfMonth(date), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(date), { weekStartsOn: 1 });
    const days = eachDayOfInterval({ start, end });
    const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));

    return (
      <div style={{ borderTop: '1px solid var(--color-border)', borderLeft: '1px solid var(--color-border)' }}>
        {/* Header */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', backgroundColor: 'var(--color-surface-hover)' }}>
          {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map(d => (
            <div key={d} style={{ padding: '8px', textAlign: 'center', fontWeight: 600, fontSize: '0.85rem', color: 'var(--color-text-secondary)', borderRight: '1px solid var(--color-border)', borderBottom: '1px solid var(--color-border)' }}>
              {d}
            </div>
          ))}
        </div>

        {/* Une rangée par semaine : les indisponibilités y courent en un bandeau continu (D71) */}
        {weeks.map(weekDays => {
          const { segments, lanes } = layoutUnavailabilityBars(weekDays, unavailabilities);

          return (
            <div key={weekDays[0].toString()} style={{ position: 'relative', display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)' }}>
              {weekDays.map(day => {
                const isCurrentMonth = isSameMonth(day, date);
                const isToday = isSameDay(day, new Date());
                const dayTrips = getDayTrips(day);
                const hiddenCount = dayTrips.length - MONTH_TRIPS_PER_DAY;
                // D87 : un jour qui a un créneau libre mène à la réservation, la date seule préremplie
                const bookable = booking !== null && schedule !== null && isDayBookable(day, schedule, now);
                const dayLabel = slotLabel(day, false);

                return (
                  <div
                    key={day.toString()}
                    className={bookable ? 'calendar-day bookable' : 'calendar-day'}
                    style={{
                      minHeight: '100px',
                      padding: '4px',
                      borderRight: '1px solid var(--color-border)',
                      borderBottom: '1px solid var(--color-border)',
                      backgroundColor: isCurrentMonth ? 'transparent' : 'var(--color-surface-hover)'
                    }}
                  >
                    {bookable && booking && (
                      <Link
                        href={buildBookingHref({ vehicleId: booking.vehicleId, date: toLocalFields(day).date })}
                        prefetch={false}
                        className="calendar-day-book"
                        title={dayLabel}
                        aria-label={dayLabel}
                      >
                        <span className="calendar-day-book-hint" aria-hidden="true">+</span>
                      </Link>
                    )}
                    <div className="calendar-day-content">
                      <div style={{
                        display: 'flex', justifyContent: 'center', alignItems: 'center',
                        width: '24px', height: '24px', borderRadius: '50%', margin: '0 auto 4px auto',
                        backgroundColor: isToday ? 'var(--color-primary)' : 'transparent',
                        color: isToday ? 'white' : (isCurrentMonth ? 'var(--color-text)' : 'var(--color-text-tertiary)'),
                        fontWeight: isToday ? 700 : 500,
                        fontSize: '0.85rem'
                      }}>
                        {format(day, 'd')}
                      </div>

                      {/* Laisse la place des bandeaux, posés par-dessus, sous le numéro du jour */}
                      {lanes > 0 && <div style={{ height: `${lanes * (MONTH_BAR_HEIGHT + BAR_GAP)}px` }} />}

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                        {dayTrips.slice(0, MONTH_TRIPS_PER_DAY).map(trip => {
                          const description = describeTrip(trip);
                          return (
                            <Link
                              key={trip.id}
                              href={`/trips/${trip.id}`}
                              prefetch={false}
                              className="calendar-trip-chip"
                              title={description}
                              aria-label={description}
                            >
                              {format(new Date(trip.departureTime), 'HH:mm')} {trip.destination}
                            </Link>
                          );
                        })}
                        {hiddenCount > 0 && (
                          <button
                            type="button"
                            className="calendar-more"
                            onClick={() => onNavigate('week', day)}
                            aria-label={`Voir les ${dayTrips.length} trajets du ${format(day, 'd MMMM', { locale: fr })} en vue Semaine`}
                          >
                            +{hiddenCount} {hiddenCount > 1 ? 'autres' : 'autre'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {lanes > 0 && (
                <div style={{ position: 'absolute', top: '36px', left: 0, right: 0, display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', rowGap: `${BAR_GAP}px` }}>
                  {segments.map(segment => (
                    <UnavailabilityBar key={segment.item.id} segment={segment} height={MONTH_BAR_HEIGHT} />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const title = view === 'week'
    ? `Semaine du ${format(startOfWeek(date, { weekStartsOn: 1 }), 'd MMMM', { locale: fr })}`
    : format(date, 'MMMM yyyy', { locale: fr });

  const viewButtonStyle = (active: boolean): React.CSSProperties => ({
    padding: '6px 16px', borderRadius: '4px', border: 'none', cursor: 'pointer',
    fontWeight: 500, fontSize: '0.85rem',
    backgroundColor: active ? 'var(--color-surface)' : 'transparent',
    color: active ? 'var(--color-primary)' : 'var(--color-text-secondary)',
    boxShadow: active ? 'var(--shadow-sm)' : 'none'
  });

  return (
    <Card style={{ padding: '0', overflow: 'hidden' }}>
      <div style={{ padding: '16px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', borderBottom: '1px solid var(--color-border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px 16px' }}>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 600, textTransform: 'capitalize', minWidth: '200px' }}>
            {title}
          </h2>
          <div style={{ display: 'flex', gap: '4px' }}>
            <Button variant="ghost" size="icon" onClick={handlePrevious} aria-label="Période précédente">
              <ChevronLeft size={20} />
            </Button>
            <Button variant="secondary" size="sm" onClick={handleToday}>
              Aujourd&apos;hui
            </Button>
            <Button variant="ghost" size="icon" onClick={handleNext} aria-label="Période suivante">
              <ChevronRight size={20} />
            </Button>
          </div>
        </div>

        <div style={{ display: 'flex', backgroundColor: 'var(--color-surface-hover)', padding: '4px', borderRadius: 'var(--radius-sm)' }}>
          <button type="button" onClick={() => onNavigate('week', date)} aria-pressed={view === 'week'} style={viewButtonStyle(view === 'week')}>
            Semaine
          </button>
          <button type="button" onClick={() => onNavigate('month', date)} aria-pressed={view === 'month'} style={viewButtonStyle(view === 'month')}>
            Mois
          </button>
        </div>
      </div>

      <div style={{ padding: '8px 24px', display: 'flex', gap: '16px', flexWrap: 'wrap', fontSize: '0.8rem', color: 'var(--color-text-secondary)', borderBottom: '1px solid var(--color-border)' }}>
        <span><span style={{ display: 'inline-block', width: '10px', height: '10px', borderRadius: '2px', marginRight: '6px', backgroundColor: 'var(--color-primary)' }} />Trajet (cliquer pour l&apos;ouvrir)</span>
        {booking && (
          <span><span style={{ display: 'inline-block', width: '10px', height: '10px', borderRadius: '2px', marginRight: '6px', border: '1px dashed var(--color-primary)' }} />{view === 'week' ? 'Créneau libre (cliquer pour réserver à cette heure)' : 'Jour libre (cliquer pour réserver ce jour-là)'}</span>
        )}
        {(Object.keys(UNAVAILABILITY_LABELS) as UnavailabilityReasonName[]).map(reason => (
          <span key={reason}><span style={{ display: 'inline-block', width: '10px', height: '10px', borderRadius: '2px', marginRight: '6px', backgroundColor: UNAVAILABILITY_COLORS[reason].border }} />{UNAVAILABILITY_LABELS[reason]}</span>
        ))}
      </div>

      {notice && (
        <div style={{ padding: '8px 24px', fontSize: '0.85rem', color: 'var(--color-text-secondary)', borderBottom: '1px solid var(--color-border)' }} role="status">
          {notice}
        </div>
      )}

      <div style={{ overflowX: 'auto' }}>
        <div style={{ minWidth: '800px' }}>
          {view === 'week' ? renderWeekView() : renderMonthView()}
        </div>
      </div>
    </Card>
  );
}
