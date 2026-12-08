const movementLabels: Record<string, string> = {
  IN: "Entrée",
  OUT: "Sortie",
  TRANSFER: "Transfert",
  RETURN_CLIENT: "Retour client",
  RETURN_SUPPLIER: "Retour fournisseur",
  CORRECTION: "Correction",
};

export function getMovementLabel(type: string): string {
  return movementLabels[type] ?? type;
}
