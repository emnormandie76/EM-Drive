// src/components/dashboard/FleetOverview.tsx — Les chiffres de l'état de la flotte. Ce sont des états à l'instant
// présent, d'où « Actuellement » (demande 1 du chantier « améliorations et défauts ») ; la flotte totale n'est pas
// un état et garde son libellé.
import React, { useMemo } from "react";
import { VehicleWithPosition } from "@/hooks/use-vehicles";
import { Car, CheckCircle2, AlertTriangle, Wrench } from "lucide-react";
import { Card, CardBody } from "@/components/ui/Card";
import { computeFleetStats } from "@/lib/utils/fleet-stats";
import "./dashboard.css";

interface FleetOverviewProps {
  vehicles: VehicleWithPosition[];
}

export function FleetOverview({ vehicles }: FleetOverviewProps) {
  const stats = useMemo(() => computeFleetStats(vehicles), [vehicles]);

  return (
    <div className="grid-4">
      <Card>
        <CardBody className="stat-card-body">
          <div className="stat-icon primary">
            <Car size={24} />
          </div>
          <div>
            <p className="stat-label">Flotte totale</p>
            <p className="stat-value">{stats.total}</p>
          </div>
        </CardBody>
      </Card>
      
      <Card>
        <CardBody className="stat-card-body">
          <div className="stat-icon success">
            <CheckCircle2 size={24} />
          </div>
          <div>
            <p className="stat-label">Actuellement disponibles</p>
            <p className="stat-value">{stats.available}</p>
          </div>
        </CardBody>
      </Card>
      
      <Card>
        <CardBody className="stat-card-body">
          <div className="stat-icon info">
            <AlertTriangle size={24} />
          </div>
          <div>
            <p className="stat-label">Actuellement en trajet</p>
            <p className="stat-value">{stats.inTrip}</p>
          </div>
        </CardBody>
      </Card>
      
      <Card>
        <CardBody className="stat-card-body">
          <div className="stat-icon danger">
            <Wrench size={24} />
          </div>
          <div>
            <p className="stat-label">Actuellement indisponibles</p>
            <p className="stat-value">{stats.unavailable}</p>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
