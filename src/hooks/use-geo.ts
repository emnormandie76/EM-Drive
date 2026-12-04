// src/hooks/use-geo.ts
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import useSWR from "swr";
import {
  AUTOCOMPLETE_DEBOUNCE_MS,
  autocompleteQuery,
  autocompleteReducer,
  initialAutocompleteState,
} from "@/lib/utils/address-autocomplete";
import { fetchJson } from "@/lib/utils/fetch-json";
import { loadRouteMinutes, type LngLat } from "@/lib/utils/route-duration";
import type { RouteDuration } from "@/lib/utils/trip-estimate";

export interface GeoLocation {
  label: string;
  latitude: number;
  longitude: number;
  city?: string;
  postcode?: string;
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

/**
 * La durée d'un trajet entre deux points, lue par `/api/geo/directions` **une fois par paire** puis gardée en mémoire
 * de la page (`loadRouteMinutes`, piège 4 : service à quota, 20 calculs par minute et par personne, D44). Sans paire,
 * rien n'est lu (`idle`). Un échec rend la cause (message du serveur), et `retry` relance la lecture à la main.
 * Employé par l'étape Recherche de la réservation (demande 5) et la modale admin d'un trajet (défaut 13).
 */
export function useRouteDuration(origin: LngLat | null, destination: LngLat | null) {
  const routeKey: RouteKey | null =
    origin && destination ? ["route-minutes", origin[0], origin[1], destination[0], destination[1]] : null;
  const { data, error, mutate } = useSWR<number, Error, RouteKey | null>(routeKey, fetchRouteKey, ROUTE_SWR_OPTIONS);

  const duration: RouteDuration = !routeKey
    ? { status: "idle" }
    : data !== undefined
      ? { status: "known", minutes: data }
      : error
        ? { status: "unknown", message: error.message || "Le serveur n'a pas répondu comme prévu." }
        : { status: "loading" };

  const retry = useCallback(() => {
    void mutate();
  }, [mutate]);

  return { duration, retry };
}

/**
 * Autocomplétion des adresses « Autre » (BAN, par `/api/geo/autocomplete`). Défaut 14 (D89) : la requête part 300 ms
 * après la dernière frappe, une même recherche à une espace près ne repart pas, et seule la réponse de la dernière
 * recherche envoyée s'affiche (`autocompleteReducer`), quel que soit l'ordre d'arrivée des réponses.
 * `setQuery` change le texte affiché sans chercher (après un choix dans la liste) ; `search` le change et cherche.
 */
export function useAddressAutocomplete() {
  const [query, setQuery] = useState("");
  const [state, dispatch] = useReducer(autocompleteReducer<GeoLocation>, undefined, initialAutocompleteState<GeoLocation>);
  // Une frappe attend 300 ms avant de partir : la liste dit « Recherche en cours » pendant ce temps
  const [waiting, setWaiting] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const search = useCallback((text: string) => {
    setQuery(text);
    if (timer.current) clearTimeout(timer.current);
    const next = autocompleteQuery(text);
    if (next === null) {
      setWaiting(false);
      dispatch({ type: "typed", query: null });
      return;
    }
    setWaiting(true);
    timer.current = setTimeout(() => {
      setWaiting(false);
      dispatch({ type: "typed", query: next });
    }, AUTOCOMPLETE_DEBOUNCE_MS);
  }, []);

  // Une recherche part quand la dernière recherche envoyée change ; sa réponse ne compte que si elle l'est encore
  useEffect(() => {
    const sent = state.sent;
    if (sent === null) return;
    fetchJson<GeoLocation[]>(`/api/geo/autocomplete?q=${encodeURIComponent(sent)}`)
      .then((results) => dispatch({ type: "responded", query: sent, results: Array.isArray(results) ? results : [] }))
      .catch(() => dispatch({ type: "failed", query: sent }));
  }, [state.sent]);

  // Pas de recherche après le démontage
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  return { query, setQuery, results: state.results, isLoading: waiting || state.loading, search };
}
