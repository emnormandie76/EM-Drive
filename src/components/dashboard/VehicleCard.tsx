// src/components/dashboard/VehicleCard.tsx
import React from "react";
import { ArrowRight, Ban, Car, MapPin, Users, Calendar, UserPlus } from "lucide-react";
import { Card, CardBody, CardHeader, CardTitle, CardFooter } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import Link from "next/link";
import { VehicleWithPosition } from "@/hooks/use-vehicles";
import { VehicleStatusBadge } from "@/components/vehicles/VehicleStatusBadge";
import { bookButtonLabel, describeNextTrip, nextTripLinkLabel } from "@/lib/utils/next-trip";
import { formatPeriod, UNAVAILABILITY_LABELS } from "@/lib/utils/unavailability";
import "./dashboard.css";

interface VehicleCardProps {
  vehicle: VehicleWithPosition;
  hideActions?: boolean;
}

export function VehicleCard({ vehicle, hideActions = false }: VehicleCardProps) {
  const nextTrip = vehicle.nextTrip;
  const next = nextTrip ? describeNextTrip(nextTrip) : null;
  const linkLabel = nextTrip ? nextTripLinkLabel(nextTrip, new Date()) : null;
  const bookLabel = bookButtonLabel(nextTrip);

  return (
    <Card hover className="vehicle-card">
      <CardHeader className="vc-header">
        <div>
          <CardTitle className="vc-title">
            <Car size={20} />
            {vehicle.name}
          </CardTitle>
          <div className="vc-plate">
            {vehicle.licensePlate}
          </div>
        </div>
        <VehicleStatusBadge status={vehicle.displayStatus} />
      </CardHeader>
      
      <CardBody className="vc-body">
        <div className="vc-info-row">
          <MapPin size={16} />
          <span>Position actuelle : <strong>{vehicle.currentCampus.name}</strong></span>
        </div>
        <div className="vc-info-row">
          <Users size={16} />
          <span>Places totales : <strong>{vehicle.seats}</strong></span>
        </div>
        
        {vehicle.currentUnavailability && (
          <div className="vc-info-row">
            <Ban size={16} />
            <span>
              <strong>{UNAVAILABILITY_LABELS[vehicle.currentUnavailability.reason]}</strong>{" "}
              {formatPeriod(vehicle.currentUnavailability.startsAt, vehicle.currentUnavailability.endsAt)}
            </span>
          </div>
        )}

        {/* D81 : tout l'encart mène au trajet ; D79 : « Rejoindre ce trajet » y applique les règles, le serveur décide */}
        {nextTrip && next && (
          <Link
            href={`/trips/${nextTrip.id}`}
            className="vc-next-trip vc-next-trip-link"
            aria-label={`${linkLabel} : ${next.text}`}
          >
            <div className="vc-next-trip-title">
              <Calendar size={14} aria-hidden="true" />
              Prochain trajet · {next.kind}
            </div>
            {next.legs.map((leg) => (
              <div key={leg.label ?? "aller-simple"} className={leg.label ? "vc-next-trip-leg" : "vc-next-trip-leg vc-next-trip-leg-single"}>
                {leg.label && <span className="vc-next-trip-leg-label">{leg.label}</span>}
                <div>
                  <div className="vc-next-trip-route">{leg.route}</div>
                  <div>{leg.schedule}</div>
                </div>
              </div>
            ))}
            <div className="vc-next-trip-meta">{next.driver}</div>
            <div className="vc-next-trip-meta">
              {next.seats}
              {next.role && <> · {next.role}</>}
            </div>
            {linkLabel === "Devenir passager" ? (
              <span className="btn btn-primary btn-sm vc-next-trip-cta">
                <UserPlus size={16} aria-hidden="true" />
                Devenir passager
              </span>
            ) : (
              <span className="vc-next-trip-more">
                Voir le trajet
                <ArrowRight size={14} aria-hidden="true" />
              </span>
            )}
          </Link>
        )}
      </CardBody>
      
      {!hideActions && (
        <CardFooter>
          <div className="vc-actions">
            <Link href={`/vehicles/${vehicle.id}/calendar`} className="btn btn-secondary w-full">
              Calendrier
            </Link>
            {/* Indisponible (maintenance, Car Booking), pas de lien : un bouton désactivé dans un lien laisse passer le clic */}
            {/* D80 : « Réserver un autre trajet » quand l'encart du prochain trajet s'affiche */}
            {vehicle.displayStatus === "maintenance" || vehicle.displayStatus === "car_booking" ? (
              <Button variant="primary" className="w-full" disabled>
                {bookLabel}
              </Button>
            ) : (
              <Link href={`/trips/new?vehicleId=${vehicle.id}&originCampusId=${vehicle.currentCampus.id}`} className="btn btn-primary w-full">
                {bookLabel}
              </Link>
            )}
          </div>
        </CardFooter>
      )}
    </Card>
  );
}
