// src/components/trips/CarpoolTripCard.tsx — Un covoiturage proposé par l'étape Recherche de la réservation : un
// covoiturage suggéré (défaut 2) ou le prochain départ disponible (demande 6, D83). Écrit comme l'encart de l'accueil
// (D81) : un trajet par ligne, chacun avec son jour, son départ et son arrivée ; le conducteur ; les places. Toute la
// carte mène à la page du trajet, où « Rejoindre ce trajet » applique les règles (D79) : le serveur décide.

import React from "react";
import Link from "next/link";
import { ArrowRight, UserPlus } from "lucide-react";
import { describeNextTrip, nextTripLinkLabel, type NextTripView } from "@/lib/utils/next-trip";
import "./trips.css";

interface CarpoolTripCardProps {
  trip: NextTripView;
  /** « Prochain départ », « Covoiturage » : suivi du type (« Aller simple », « Aller-retour »). */
  title: string;
}

export function CarpoolTripCard({ trip, title }: CarpoolTripCardProps) {
  const description = describeNextTrip(trip);
  const linkLabel = nextTripLinkLabel(trip, new Date());

  return (
    <Link href={`/trips/${trip.id}`} prefetch={false} className="carpool-card" aria-label={`${linkLabel} : ${description.text}`}>
      <div className="carpool-card-title">
        {title} · {description.kind}
      </div>
      {description.legs.map((leg) => (
        <div key={leg.label ?? "aller-simple"} className={leg.label ? "carpool-card-leg" : "carpool-card-leg carpool-card-leg-single"}>
          {leg.label && <span className="carpool-card-leg-label">{leg.label}</span>}
          <div>
            <div className="carpool-card-route">{leg.route}</div>
            <div>{leg.schedule}</div>
          </div>
        </div>
      ))}
      <div className="carpool-card-meta">
        {description.driver} · {description.seats}
      </div>
      <span className="carpool-card-more">
        {linkLabel === "Devenir passager" ? <UserPlus size={14} aria-hidden="true" /> : null}
        {linkLabel}
        <ArrowRight size={14} aria-hidden="true" />
      </span>
    </Link>
  );
}
