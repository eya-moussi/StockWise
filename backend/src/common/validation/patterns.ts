// Lettres (accents inclus) séparées par des espaces : pas de chiffres ni de symboles.
export const PERSON_NAME_PATTERN = /^[\p{L}]+(?: [\p{L}]+)*$/u;
export const PERSON_NAME_MESSAGE =
  'Le nom ne doit contenir que des lettres et des espaces';

// Les comptes internes doivent utiliser le domaine @erp.local.
export const ERP_EMAIL_PATTERN = /^[A-Za-z0-9._%+-]+@erp\.local$/;
export const ERP_EMAIL_MESSAGE = "L'email doit se terminer par @erp.local";
