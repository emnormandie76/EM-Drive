// src/lib/utils/next-trip.ts — L'encart bleu « Prochain trajet » d'une carte de véhicule (accueil, demande 4 du
// chantier « améliorations et défauts », D79, D80, D81). Fonctions pures, testées : le texte de l'encart et les
// libellés des boutons. Composants client : aucun import de la base. Les dates s'écrivent à l'heure du navigateur.

import { format, isSameDay } from "date-fns";
import { fr } from "date-fns/locale";

/** Le prochain trajet tel que `GET /api/vehicles` le rend (`NextTripSummary`, dates en ISO). */
export interface NextTripView {
  id: string;
  type: "ONE_WAY" | "ROUND_TRIP" | "ROUND_TRIP_OTHER";
  origin: string;
  destination: string;
  /** Où le retour ramène ; null pour un aller simple. */
  returnTo: string | null;
  departureTime: string;
  /** Arrivée de l'aller. */
  estimatedArrivalTime: string;
  /** Départ du retour ; null pour un aller simple. */
  returnDepartureTime: string | null;
  /** Arrivée de l'aller, ou du retour pour un aller-retour. */
  endTime: string;
  driverName: string;
  seatsAvailable: number;
  /** Place de l'appelant, calculée par le serveur à partir de sa session. */
  callerRole: "driver" | "passenger" | null;
  /** Calculé par le serveur : prévu, pas parti, pas complet, ni conduit par l'appelant ni déjà rejoint. */
  canJoin: boolean;
}

/** Un trajet de l'encart : l'aller (ou l'aller simple), puis le retour. */
export interface NextTripLeg {
  /** « Aller », « Retour » ; null pour un aller simple, qui n'a qu'une ligne. */
  label: "Aller" | "Retour" | null;
  /** « Caen → Paris » */
  route: string;
  /** « ven. 4 déc., 7 h 00 → 9 h 45 » : le jour du départ toujours, celui de l'arrivée s'il change. */
  schedule: string;
}

export interface NextTripDescription {
  /** « Aller simple », « Aller-retour » */
  kind: string;
  legs: NextTripLeg[];
  /** « Conducteur : Camille Martin », « Conducteur : vous » */
  driver: string;
  /** « 3 places libres », « 1 place libre », « Complet » */
  seats: string;
  /** « Vous êtes passager de ce trajet » ; null sinon (le conducteur se lit dans `driver`). */
  role: string | null;
  /** Tout l'encart en une phrase, pour un lecteur d'écran. */
  text: string;
}

/** Espace insécable : la ligne ne se coupe pas là. */
const NBSP = "\u00a0";

/** Un groupe de mots qui ne se coupe pas en fin de ligne. */
const keepTogether = (text: string) => text.replace(/ /g, NBSP);

/** « ven. 4 déc. » */
const formatDay = (date: Date) => keepTogether(format(date, "EEE d MMM", { locale: fr }));
/** « 9 h 00 » */
const formatTime = (date: Date) => keepTogether(format(date, "H 'h' mm"));

/** « ven. 4 déc., 7 h 00 → 9 h 45 » ; la flèche reste avec l'heure d'arrivée : la ligne se coupe avant elle. */
function formatSpan(start: Date, end: Date): string {
  const endText = isSameDay(start, end) ? formatTime(end) : `${formatDay(end)}, ${formatTime(end)}`;
  return `${formatDay(start)}, ${formatTime(start)} →${NBSP}${endText}`;
}

/**
 * L'encart, à l'heure locale (D81) : chaque trajet sur sa ligne, avec son jour, son départ et son arrivée ; pour un
 * aller-retour, l'aller jusqu'à son arrivée, puis le retour, du lieu de destination au lieu où il ramène.
 */
export function describeNextTrip(trip: NextTripView): NextTripDescription {
  const departure = new Date(trip.departureTime);
  const outboundArrival = new Date(trip.estimatedArrivalTime);
  const isRoundTrip = trip.type !== "ONE_WAY" && trip.returnDepartureTime !== null;

  const legs: NextTripLeg[] = [
    {
      label: isRoundTrip ? "Aller" : null,
      route: `${trip.origin} → ${trip.destination}`,
      schedule: formatSpan(departure, outboundArrival),
    },
  ];
  if (isRoundTrip && trip.returnDepartureTime) {
    legs.push({
      label: "Retour",
      route: `${trip.destination} → ${trip.returnTo ?? trip.origin}`,
      schedule: formatSpan(new Date(trip.returnDepartureTime), new Date(trip.endTime)),
    });
  }

  const kind = trip.type === "ONE_WAY" ? "Aller simple" : "Aller-retour";
  const driver = `Conducteur : ${trip.callerRole === "driver" ? "vous" : trip.driverName}`;
  const seats =
    trip.seatsAvailable <= 0
      ? "Complet"
      : `${trip.seatsAvailable} place${trip.seatsAvailable > 1 ? "s" : ""} libre${trip.seatsAvailable > 1 ? "s" : ""}`;
  const role = trip.callerRole === "passenger" ? "Vous êtes passager de ce trajet" : null;

  const text = `${kind}. ${legs
    .map((leg) => `${leg.label ? `${leg.label} : ` : ""}${leg.route}, ${leg.schedule}.`)
    .join(" ")}`;

  return { kind, legs, driver, seats, role, text };
}

/**
 * « Devenir passager » (D79) : quand le serveur le permet, et tant que le trajet n'est pas parti, même si la flotte
 * n'a pas encore été relue (toutes les 30 s). Ce n'est qu'une indication : l'inscription se fait sur la page du
 * trajet, et le serveur décide.
 */
export function showJoinButton(trip: NextTripView, now: Date): boolean {
  return trip.canJoin && new Date(trip.departureTime) > now;
}

/** L'encart mène toujours à la page du trajet (D81) ; son appel dit « Devenir passager » quand on le peut. */
export function nextTripLinkLabel(trip: NextTripView, now: Date): "Devenir passager" | "Voir le trajet" {
  return showJoinButton(trip, now) ? "Devenir passager" : "Voir le trajet";
}

/** D80 : « Réserver un autre trajet » quand l'encart bleu s'affiche, pour ne pas le confondre avec ce trajet-là. */
export function bookButtonLabel(nextTrip: NextTripView | null): string {
  return nextTrip ? "Réserver un autre trajet" : "Réserver";
}
