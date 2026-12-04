// src/hooks/use-geo.ts
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import {
  AUTOCOMPLETE_DEBOUNCE_MS,
  autocompleteQuery,
  autocompleteReducer,
  initialAutocompleteState,
} from "@/lib/utils/address-autocomplete";
import { fetchJson } from "@/lib/utils/fetch-json";

export interface GeoLocation {
  label: string;
  latitude: number;
  longitude: number;
  city?: string;
  postcode?: string;
}

export interface RouteStats {
  distanceKm: number;
  durationMin: number;
  fallback: boolean;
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

export async function getDirections(origin: [number, number], destination: [number, number]): Promise<RouteStats | null> {
  try {
    const sp = new URLSearchParams({
      originLng: origin[0].toString(),
      originLat: origin[1].toString(),
      destLng: destination[0].toString(),
      destLat: destination[1].toString(),
    });
    
    const res = await fetch(`/api/geo/directions?${sp.toString()}`);
    
    if (res.ok) {
      const data = await res.json();
      return {
        distanceKm: data.distanceKm,
        durationMin: data.durationMinutes,
        fallback: false,
      };
    }
    return null;
  } catch {
    return null;
  }
}
