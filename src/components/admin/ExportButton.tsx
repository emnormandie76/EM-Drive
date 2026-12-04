"use client";

// Bouton « Exporter » de /admin/trips et /admin/audit (demande 9 du chantier « améliorations et défauts », D95 à D98) :
// exporte en CSV ce que les filtres de l'écran montrent. Le fichier se lit par `fetch` : un refus du serveur affiche
// son message (un simple lien montrerait le JSON d'erreur). Peu de texte (D92) : le bouton seul.

import React, { useState } from "react";
import { toast } from "sonner";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { fetchExport, saveFile } from "@/lib/utils/export-download";

interface ExportButtonProps {
  /** L'adresse de la route d'export, filtres compris (`adminTripsExportUrl`, `auditExportUrl`). */
  href: string;
  /** Le nom du fichier si le serveur n'en donne pas. */
  fallbackName: string;
  style?: React.CSSProperties;
}

export function ExportButton({ href, fallbackName, style }: ExportButtonProps) {
  const [isExporting, setIsExporting] = useState(false);

  const handleExport = async () => {
    setIsExporting(true);
    try {
      const { blob, fileName } = await fetchExport(href, fallbackName);
      saveFile(blob, fileName);
    } catch (error) {
      toast.error((error instanceof Error && error.message) || "L'export a échoué.");
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <Button
      type="button"
      variant="secondary"
      onClick={handleExport}
      disabled={isExporting}
      title="Exporter en CSV (Excel) ce que les filtres montrent"
      style={style}
    >
      <Download size={16} aria-hidden="true" />
      {isExporting ? "Export…" : "Exporter"}
    </Button>
  );
}
